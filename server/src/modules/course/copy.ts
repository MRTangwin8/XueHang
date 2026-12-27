/**
 * 课程内容复制到其他班课（如 4 月生 → 10 月生）。先预览再复制：
 *   - 单元复制为草稿，清空定时公开 / 首次公开 / 通知记录，由老师检查后再公开
 *   - 关联课次的单元按顺序对应到目标班的课次（从选定的起始课次开始，跳过已有单元的课次）；对应不上的不关联课次
 *   - 文件共享同一份（不复制实体）；文字、链接原样复制
 *   - 测验只复制引用（目标班单元公开时才指派）；没有权限的测验跳过；已截止的测验在预览里提示
 *   - 作业可选复制为目标班的「草稿」作业（附件复制一份），不复制提交和成绩；截止时间按原作业相对课次的时间推算
 *   - 阅览记录不复制
 */
import { copyFile, mkdir } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { stale } from '../../lib/version-guard'
import { withLock } from '../../lib/lock'
import { prisma, type Tx } from '../../lib/prisma'
import { badRequest } from '../../lib/errors'
import { dayjs, startOfZonedDay } from '../../lib/time'
import { HOMEWORK_DIR, uploadPath } from '../../lib/upload'
import { hasPerm, type StaffPrincipal } from '../../plugins/auth'
import { campusTz } from '../service/util'
import { canManage as canManageHomework, parseFiles } from '../homework/service'
import { paperScope } from '../quiz/service'
import type { ClassCore } from './service'

type Plan = Awaited<ReturnType<typeof planCopy>>

export async function planCopy(me: StaffPrincipal, src: ClassCore, dst: ClassCore, unitIds: number[], startSessionId?: number | null) {
  const units = await prisma.courseUnit.findMany({
    where: { classGroupId: src.id, deletedAt: null, id: { in: unitIds } },
    orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    include: {
      session: { select: { id: true, startAt: true } },
      items: { where: { deletedAt: null }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] },
    },
  })
  if (!units.length) throw badRequest('请选择要复制的单元')
  const now = new Date()
  const sessions = await prisma.session.findMany({
    where: { classGroupId: dst.id, status: { not: 'CANCELLED' } },
    orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    select: { id: true, startAt: true, endAt: true, courseUnits: { where: { deletedAt: null }, select: { id: true } } },
  })
  const free = sessions.filter((s) => !s.courseUnits.length)
  let from = startSessionId ? free.findIndex((s) => s.id === startSessionId) : -1
  if (startSessionId && from < 0) throw stale()
  if (from < 0) {
    const today = startOfZonedDay(now, await campusTz(dst.campusId))
    from = free.findIndex((s) => s.startAt >= today)
    if (from < 0) from = free.length
  }
  let cursor = from
  const mapping = units.map((u) => {
    const to = u.session ? free[cursor++] ?? null : null
    return { unitId: u.id, title: u.title, from: u.session?.startAt ?? null, to: to ? { sessionId: to.id, startAt: to.startAt } : null }
  })

  const paperIds = [...new Set(units.flatMap((u) => u.items.filter((i) => i.kind === 'QUIZ' && i.paperId).map((i) => i.paperId!)))]
  const allowed = hasPerm(me, 'quiz.manage') && paperIds.length
    ? await prisma.paper.findMany({ where: { id: { in: paperIds }, deletedAt: null, AND: [paperScope(me)] }, select: { id: true, title: true, status: true, closeAt: true } })
    : []
  const okPapers = new Map(allowed.map((p) => [p.id, p]))
  const count = (k: string) => units.reduce((n, u) => n + u.items.filter((i) => i.kind === k).length, 0)
  const hwIds = [...new Set(units.flatMap((u) => u.items.filter((i) => i.kind === 'HOMEWORK' && i.assignmentId).map((i) => i.assignmentId!)))]
  return {
    units,
    mapping,
    okPapers,
    hwIds,
    counts: { units: units.length, files: count('FILE'), links: count('LINK'), texts: count('TEXT'), quizzes: count('QUIZ'), homework: hwIds.length },
    closedQuizzes: allowed.filter((p) => p.status === 'CLOSED' || (p.closeAt && p.closeAt <= now)).map((p) => p.title),
    skippedQuizzes: paperIds.filter((id) => !okPapers.has(id)).length,
    targetSessions: sessions.map((s) => ({ id: s.id, startAt: s.startAt, hasUnit: s.courseUnits.length > 0 })),
    startSessionId: free[from]?.id ?? null,
  }
}

export function previewDto(p: Plan) {
  return {
    mapping: p.mapping,
    counts: p.counts,
    closedQuizzes: p.closedQuizzes,
    skippedQuizzes: p.skippedQuizzes,
    targetSessions: p.targetSessions,
    startSessionId: p.startSessionId,
  }
}

/** 复制一份作业附件（作业文件按作业逐个鉴权，不能跨作业共用） */
async function cloneHwFile(tx: Tx, f: { url: string; name: string; size: number }, userId: number, assignmentId: number) {
  const month = dayjs().format('YYYYMM')
  const ext = path.extname(f.url).toLowerCase()
  const url = `/uploads/${HOMEWORK_DIR}/${month}/${randomBytes(16).toString('hex')}${ext}`
  const dst = uploadPath(url)
  await mkdir(path.dirname(dst), { recursive: true })
  await copyFile(uploadPath(f.url), dst)
  await tx.homeworkFile.create({ data: { url, name: f.name, size: f.size, userId, role: 'ATTACHMENT', assignmentId } })
  return { url, name: f.name, size: f.size }
}

export async function runCopy(me: StaffPrincipal, dst: ClassCore, plan: Plan, copyHomework: boolean) {
  const tz = await campusTz(dst.campusId)
  const canHw = copyHomework && (await canManageHomework(me, { campusId: dst.campusId, teacherId: dst.teacherId, createdById: null, classGroupId: dst.id, sessionId: null, vipPackageId: null }))

  return withLock('schedule', async (tx) => {
    const targets = plan.mapping.flatMap((m) => m.to ? [m.to] : [])
    if (targets.length) {
      const where = { classGroupId: dst.id, status: { not: 'CANCELLED' }, id: { in: targets.map((t) => t.sessionId) } }
      const free = await tx.session.findMany({ where: { ...where, courseUnits: { none: { deletedAt: null } } }, select: { id: true, startAt: true } })
      if (targets.some((t) => !free.some((s) => s.id === t.sessionId && +s.startAt === +t.startAt))) throw stale()
    }
    const maxSort = await tx.courseUnit.aggregate({ where: { classGroupId: dst.id, deletedAt: null }, _max: { sort: true } })
    let sort = (maxSort._max.sort ?? 0) + 1
    const sessionOf = new Map(plan.mapping.map((m) => [m.unitId, m.to]))

    // 作业：同一份作业只复制一次
    const hwMap = new Map<number, number>()
    let hwSkipped = 0
    const srcAsg = copyHomework && plan.hwIds.length
      ? await tx.assignment.findMany({ where: { id: { in: plan.hwIds }, deletedAt: null }, include: { session: { select: { startAt: true } } } })
      : []
    async function cloneAssignment(srcId: number, unitId: number): Promise<number | null> {
      if (hwMap.has(srcId)) return hwMap.get(srcId)!
      const a = srcAsg.find((x) => x.id === srcId)
      if (!a || !canHw) return null
      const to = sessionOf.get(unitId) ?? null
      const due = to && a.session
        ? new Date(to.startAt.getTime() + (a.dueAt.getTime() - a.session.startAt.getTime()))
        : new Date(startOfZonedDay(dayjs().add(8, 'day').toDate(), tz).getTime() - 60_000)
      const created = await tx.assignment.create({
        data: {
          campusId: dst.campusId, classGroupId: dst.id, sessionId: to?.sessionId ?? null, teacherId: dst.teacherId ?? me.id, createdById: me.id,
          title: a.title, body: a.body, dueAt: due, allowLate: a.allowLate, allowResubmit: a.allowResubmit, submitType: a.submitType, maxScore: a.maxScore,
        },
      })
      const files = []
      for (const f of parseFiles(a.attachments)) {
        try {
          files.push(await cloneHwFile(tx, f, me.id, created.id))
        } catch {
          // 原文件丢失时跳过这个附件
        }
      }
      if (files.length) await tx.assignment.update({ where: { id: created.id }, data: { attachments: JSON.stringify(files) } })
      hwMap.set(srcId, created.id)
      return created.id
    }

    let units = 0
    for (const u of plan.units) {
      const to = sessionOf.get(u.id) ?? null
      const nu = await tx.courseUnit.create({
        data: { classGroupId: dst.id, title: u.title, summary: u.summary, sort: sort++, sessionId: to?.sessionId ?? null, hidden: true, notify: u.notify, createdById: me.id },
      })
      units++
      let itemSort = 0
      for (const i of u.items) {
        const base = { unitId: nu.id, section: i.section, kind: i.kind, title: i.title, body: i.body, sort: itemSort, createdById: me.id }
        if (i.kind === 'QUIZ') {
          if (!i.paperId || !plan.okPapers.has(i.paperId)) continue
          await tx.courseItem.create({ data: { ...base, paperId: i.paperId } })
        } else if (i.kind === 'HOMEWORK') {
          if (!i.assignmentId) continue
          const id = await cloneAssignment(i.assignmentId, u.id)
          if (!id) {
            hwSkipped++
            continue
          }
          await tx.courseItem.create({ data: { ...base, assignmentId: id } })
        } else {
          await tx.courseItem.create({ data: { ...base, url: i.url, fileId: i.fileId } })
        }
        itemSort++
      }
    }
    return { units, homework: hwMap.size, homeworkSkipped: copyHomework ? hwSkipped : 0 }
  }, { timeout: 30_000 })
}
