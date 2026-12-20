/**
 * 缺席补课包定时任务（每 5 分钟）：
 * 找最近 RULES.makeupDays 天内、有资格且有补课内容、还没通知过的学员，
 * 用条件更新原子占住 notifiedAt 再发通知（一人一节课只通知一次，多进程并发也不重复）。
 */
import type { FastifyInstance } from 'fastify'
import { Prisma } from '../../generated/prisma/client'
import { prisma } from '../../lib/prisma'
import { notifyStudent } from '../../lib/notify'
import { RULES } from '../../dict'
import { buildContentChecker, isEligibleSession, makeupCutoff } from './service'

/** 原子占住某学员某节课的 notifiedAt：成功占住返回 true，已被通知过（或被并发进程占住）返回 false */
async function claimNotified(sessionId: number, studentId: number, now: Date): Promise<boolean> {
  try {
    await prisma.makeupProgress.create({ data: { sessionId, studentId, notifiedAt: now } })
    return true
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const r = await prisma.makeupProgress.updateMany({
        where: { sessionId, studentId, notifiedAt: null },
        data: { notifiedAt: now },
      })
      return r.count > 0
    }
    throw e
  }
}

/** 扫描并发送缺席补课通知；返回本次实际发送的通知数（回归脚本可直接调用） */
export async function scanMakeupNotifications(now = new Date()): Promise<number> {
  if (!RULES.portalModules.includes('course')) return 0
  const cutoff = makeupCutoff(now)

  const sessions = await prisma.session.findMany({
    where: {
      kind: 'CLASS',
      status: { not: 'CANCELLED' },
      endAt: { gte: cutoff },
      // 课还没开始（例如提前登记的请假）不发补课通知
      startAt: { lte: now },
      attendances: {
        some: {
          status: { in: RULES.makeupStatuses },
          student: { deletedAt: null, ...(RULES.academicEnabled && { status: 'ENROLLED' }), portalEnabled: true },
        },
      },
    },
    orderBy: { endAt: 'desc' },
    select: {
      id: true,
      kind: true,
      status: true,
      title: true,
      classGroup: { select: { name: true, deletedAt: true, students: { select: { studentId: true } } } },
      lessonRecord: { select: { content: true, homework: true, studentVisible: true } },
      makeupPack: { select: { note: true, links: true } },
      attendances: {
        where: {
          status: { in: RULES.makeupStatuses },
          student: { deletedAt: null, ...(RULES.academicEnabled && { status: 'ENROLLED' }), portalEnabled: true },
        },
        select: { studentId: true },
      },
    },
    take: 2000,
  })

  const valid = sessions.filter((s) => isEligibleSession(s))
  if (!valid.length) return 0

  const sessionIds = valid.map((s) => s.id)
  const [hasContentFor, notifiedRows] = await Promise.all([
    buildContentChecker(valid, now),
    prisma.makeupProgress.findMany({
      where: { sessionId: { in: sessionIds }, notifiedAt: { not: null } },
      select: { sessionId: true, studentId: true },
    }),
  ])
  const alreadyNotified = new Set(notifiedRows.map((r) => `${r.sessionId}:${r.studentId}`))

  let sent = 0
  for (const s of valid) {
    // 已退班的学员不再收到这个班的补课（与学生端详情的资格判断一致）
    const members = new Set(s.classGroup?.students.map((m) => m.studentId) ?? [])
    for (const att of s.attendances) {
      const key = `${s.id}:${att.studentId}`
      if (alreadyNotified.has(key) || !members.has(att.studentId)) continue
      if (!hasContentFor(s.id, att.studentId)) continue
      const claimed = await claimNotified(s.id, att.studentId, now)
      if (!claimed) continue
      alreadyNotified.add(key)
      const label = s.classGroup?.name ? `${s.classGroup.name} · ${s.title}` : s.title
      await notifyStudent(att.studentId, `缺席补课：${label}`, { link: `/portal/makeup/${s.id}` }).catch(() => undefined)
      sent++
    }
  }
  return sent
}

export default function (app: FastifyInstance) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      const n = await scanMakeupNotifications()
      if (n) app.log.info(`缺席补课通知：${n} 条`)
    } catch (e) {
      app.log.error(e, '缺席补课定时任务失败')
    } finally {
      running = false
    }
  }
  setTimeout(tick, 45_000).unref()
  setInterval(tick, 5 * 60_000).unref()
}
