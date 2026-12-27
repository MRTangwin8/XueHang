/**
 * 作业定时任务（每 30 分钟）：
 * 1. 截止前提醒：24 小时内截止、还没交的作业，每个学员合并成一条提醒（每份作业只提醒一次）
 * 2. 清理：上传后 3 天还没用上的作业文件
 */
import type { FastifyInstance } from 'fastify'
import { unlink } from 'node:fs/promises'
import { prisma } from '../../lib/prisma'
import { notifyStudent } from '../../lib/notify'
import { fmtZoned } from '../../lib/time'
import { uploadPath } from '../../lib/upload'
import { effectiveDue, latestByStudent, stateOf } from './service'

export async function remindDueSoon(now = new Date()) {
  const soon = new Date(now.getTime() + 24 * 3_600_000)
  const list = await prisma.assignment.findMany({
    where: { deletedAt: null, status: 'PUBLISHED', dueRemindedAt: null, dueAt: { gt: now, lte: soon } },
    select: { id: true, title: true, dueAt: true, campusId: true },
    take: 500,
  })
  if (!list.length) return 0
  const ids: number[] = []
  for (const a of list) {
    const claimed = await prisma.assignment.updateMany({
      where: { id: a.id, deletedAt: null, status: 'PUBLISHED', dueAt: a.dueAt, dueRemindedAt: null }, data: { dueRemindedAt: now },
    })
    if (claimed.count) ids.push(a.id)
  }
  if (!ids.length) return 0
  const [targets, subs] = await Promise.all([
    prisma.assignmentTarget.findMany({ where: { assignmentId: { in: ids }, exempt: false }, select: { assignmentId: true, studentId: true, dueAt: true } }),
    prisma.submission.findMany({ where: { assignmentId: { in: ids } }, select: { assignmentId: true, studentId: true, version: true, status: true } }),
  ])
  const byAsg = new Map<number, typeof subs>()
  for (const s of subs) (byAsg.get(s.assignmentId) ?? byAsg.set(s.assignmentId, []).get(s.assignmentId)!).push(s)
  const latest = new Map([...byAsg].map(([aid, l]) => [aid, latestByStudent(l)]))
  const perStudent = new Map<number, { title: string; due: Date; campusId: number; id: number }[]>()
  for (const t of targets) {
    const a = list.find((x) => x.id === t.assignmentId)!
    const st = stateOf(false, latest.get(a.id)?.get(t.studentId))
    const due = effectiveDue(a, t)
    // 单独延期到 24 小时以后的不提醒
    if ((st !== 'TODO' && st !== 'RETURNED') || due <= now || due > soon) continue
    ;(perStudent.get(t.studentId) ?? perStudent.set(t.studentId, []).get(t.studentId)!).push({ title: a.title, due, campusId: a.campusId, id: a.id })
  }
  for (const [sid, items] of perStudent) {
    const lines = items.map((i) => `${i.title}（截止 ${fmtZoned(i.due, 'MM-DD HH:mm')}）`).join('\n')
    const title = items.length === 1 ? `作业即将截止：${items[0]!.title}` : `有 ${items.length} 份作业将在 24 小时内截止`
    await notifyStudent(sid, title, { content: lines, link: items.length === 1 ? `/portal/homework/${items[0]!.id}` : '/portal/homework' }).catch(() => undefined)
  }
  return perStudent.size
}

async function cleanOrphans() {
  const old = await prisma.homeworkFile.findMany({ where: { role: null, createdAt: { lt: new Date(Date.now() - 3 * 86_400_000) } }, take: 500 })
  for (const f of old) {
    await unlink(uploadPath(f.url)).catch(() => undefined)
    await prisma.homeworkFile.delete({ where: { id: f.id } }).catch(() => undefined)
  }
  return old.length
}

export default function (app: FastifyInstance) {
  const tick = async () => {
    try {
      const n = await remindDueSoon()
      if (n) app.log.info(`作业截止提醒：${n} 名学员`)
      const c = await cleanOrphans()
      if (c) app.log.info(`清理未使用的作业文件 ${c} 个`)
    } catch (e) {
      app.log.error(e, '作业定时任务失败')
    }
  }
  setTimeout(tick, 30_000).unref()
  setInterval(tick, 30 * 60_000).unref()
}
