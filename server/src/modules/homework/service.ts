/**
 * 作业 · 业务核心：权限、应交名单、提交规则、文件鉴权、统计。
 *
 * 权限：
 *   homework.manage —— 数据范围（可管理校区）内的全部作业
 *   homework.own    —— 本人相关的作业：负责批改 / 本人布置 / 本人任课的班课 / 本人负责的 VIP 课时包 / 本人上的课次
 * 状态：每个学员以最新一次提交（version 最大）为准：无 → 待提交；SUBMITTED 待批改；GRADED 已批改；RETURNED 退回重交。
 *   批改前修改提交时，旧版本标为 REPLACED，所以 status = SUBMITTED 的记录都是「当前待批改」。
 */
import type { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import { prisma, type Tx } from '../../lib/prisma'
import { ensureMembers } from '../../lib/membership'
import { badRequest } from '../../lib/errors'
import { campusLimit, hasPerm, inCampus, type Principal, type StaffPrincipal } from '../../plugins/auth'

export interface FileRef { url: string; name: string; size: number }

/** 作业文件地址：/uploads/hw/YYYYMM/<32 位随机>.<扩展名> */
export const HW_URL = /^\/uploads\/hw\/\d{6}\/[0-9a-f]{32}\.[a-z0-9]{1,5}$/

export const zFileUrls = z.array(z.string().regex(HW_URL, '文件地址无效，请重新上传')).max(20, '最多 20 个文件').default([])

export function parseFiles(s: string | null | undefined): FileRef[] {
  if (!s) return []
  try {
    const v = JSON.parse(s)
    return Array.isArray(v) ? v.filter((f) => f && typeof f.url === 'string') : []
  } catch {
    return []
  }
}

// ============================================================
// 权限
// ============================================================

export type AsgCore = {
  campusId: number
  teacherId: number | null
  createdById: number | null
  classGroupId: number | null
  sessionId: number | null
  vipPackageId: number | null
}

/** 能否管理（编辑、批改、催交）这份作业 */
export async function canManage(me: StaffPrincipal, a: AsgCore): Promise<boolean> {
  if (hasPerm(me, 'homework.manage') && inCampus(me, a.campusId)) return true
  if (!hasPerm(me, 'homework.own')) return false
  if (a.teacherId === me.id || a.createdById === me.id) return true
  if (a.classGroupId) {
    const g = await prisma.classGroup.findUnique({ where: { id: a.classGroupId }, select: { teacherId: true } })
    if (g?.teacherId === me.id) return true
  }
  if (a.sessionId) {
    const s = await prisma.session.findUnique({ where: { id: a.sessionId }, select: { teacherId: true } })
    if (s?.teacherId === me.id) return true
  }
  if (a.vipPackageId) {
    const t = await prisma.vipPackageTeacher.findUnique({ where: { vipPackageId_teacherId: { vipPackageId: a.vipPackageId, teacherId: me.id } } })
    if (t) return true
  }
  return false
}

export async function pendingHomework(me: StaffPrincipal): Promise<Prisma.AssignmentWhereInput> {
  return pendingWhere({ deletedAt: null, status: { not: 'DRAFT' }, AND: [await scopeWhere(me, true)] })
}

export async function pendingWhere(where: Prisma.AssignmentWhereInput): Promise<Prisma.AssignmentWhereInput> {
  const candidates = await prisma.assignment.findMany({
    where: { ...where, submissions: { some: { status: 'SUBMITTED' } } },
    select: { id: true, targets: { where: { exempt: false }, select: { studentId: true } },
      submissions: { select: { studentId: true, version: true, status: true } } },
  })
  const pending = candidates.filter((a) => {
    const latest = latestByStudent(a.submissions)
    return a.targets.some((t) => latest.get(t.studentId)?.status === 'SUBMITTED')
  })
  return { ...where, id: { in: pending.map((a) => a.id) } }
}

/** 作业列表的数据范围；mine = 只看本人相关的（「待批改」工作台用） */
export async function scopeWhere(me: StaffPrincipal, mine = false): Promise<Prisma.AssignmentWhereInput> {
  const ors: Prisma.AssignmentWhereInput[] = []
  const own = hasPerm(me, 'homework.own')
  if (hasPerm(me, 'homework.manage') && !(mine && own)) {
    const lim = campusLimit(me)
    if (lim == null) return {}
    ors.push({ campusId: { in: lim } })
  }
  if (own) {
    const [groups, vips] = await Promise.all([
      prisma.classGroup.findMany({ where: { teacherId: me.id, deletedAt: null }, select: { id: true } }),
      prisma.vipPackageTeacher.findMany({ where: { teacherId: me.id }, select: { vipPackageId: true } }),
    ])
    ors.push({ teacherId: me.id }, { createdById: me.id })
    if (groups.length) ors.push({ classGroupId: { in: groups.map((g) => g.id) } })
    if (vips.length) ors.push({ vipPackageId: { in: vips.map((v) => v.vipPackageId) } })
  }
  return ors.length ? { OR: ors } : { id: -1 }
}

// ============================================================
// 名单与状态
// ============================================================

/** 当前应交名单：班课的在籍名单，或 VIP 课时包的学员 */
export async function rosterOf(a: { classGroupId: number | null; vipPackageId: number | null }, tx: Tx = prisma): Promise<number[]> {
  if (a.classGroupId) {
    if (tx === prisma) await ensureMembers()
    const rows = await tx.classGroupStudent.findMany({
      where: { classGroupId: a.classGroupId, student: { deletedAt: null } },
      select: { studentId: true },
    })
    return rows.map((r) => r.studentId)
  }
  if (a.vipPackageId) {
    const p = await tx.vipPackage.findUnique({ where: { id: a.vipPackageId }, select: { studentId: true } })
    return p ? [p.studentId] : []
  }
  return []
}

export type HwState = 'TODO' | 'SUBMITTED' | 'GRADED' | 'RETURNED' | 'EXEMPT'

type SubLite = { id: number; studentId: number; assignmentId: number; version: number; status: string; submittedAt: Date; late: boolean; score: number | null }

/** 每个学员的最新一次提交 */
export function latestByStudent<T extends { studentId: number; version: number }>(subs: T[]): Map<number, T> {
  const m = new Map<number, T>()
  for (const s of subs) {
    const cur = m.get(s.studentId)
    if (!cur || s.version > cur.version) m.set(s.studentId, s)
  }
  return m
}

export function stateOf(exempt: boolean, latest: { status: string } | undefined | null): HwState {
  if (exempt) return 'EXEMPT'
  if (!latest) return 'TODO'
  return latest.status === 'GRADED' ? 'GRADED' : latest.status === 'RETURNED' ? 'RETURNED' : 'SUBMITTED'
}

export const effectiveDue = (a: { dueAt: Date }, t?: { dueAt: Date | null } | null) => t?.dueAt ?? a.dueAt

export interface Counts { total: number; submitted: number; toGrade: number; graded: number; returned: number; missing: number; late: number }

/** 各作业的提交统计（免交的不计入） */
export async function summarize(ids: number[], oldest?: Map<number, Date>): Promise<Map<number, Counts>> {
  const out = new Map<number, Counts>()
  if (!ids.length) return out
  const [targets, subs] = await Promise.all([
    prisma.assignmentTarget.findMany({ where: { assignmentId: { in: ids } }, select: { assignmentId: true, studentId: true, exempt: true } }),
    prisma.submission.findMany({
      where: { assignmentId: { in: ids } },
      select: { id: true, assignmentId: true, studentId: true, version: true, status: true, submittedAt: true, late: true, score: true },
    }),
  ])
  const subsBy = new Map<number, SubLite[]>()
  for (const s of subs) (subsBy.get(s.assignmentId) ?? subsBy.set(s.assignmentId, []).get(s.assignmentId)!).push(s)
  for (const id of ids) out.set(id, { total: 0, submitted: 0, toGrade: 0, graded: 0, returned: 0, missing: 0, late: 0 })
  const latest = new Map<number, Map<number, SubLite>>()
  for (const [aid, list] of subsBy) latest.set(aid, latestByStudent(list))
  for (const t of targets) {
    if (t.exempt) continue
    const c = out.get(t.assignmentId)!
    const l = latest.get(t.assignmentId)?.get(t.studentId)
    const st = stateOf(false, l)
    c.total++
    if (st === 'SUBMITTED' || st === 'GRADED') c.submitted++
    if (st === 'SUBMITTED') {
      c.toGrade++
      const prev = oldest?.get(t.assignmentId)
      if (oldest && l && (!prev || l.submittedAt < prev)) oldest.set(t.assignmentId, l.submittedAt)
    }
    if (st === 'GRADED') c.graded++
    if (st === 'RETURNED') c.returned++
    if (st === 'TODO' || st === 'RETURNED') c.missing++
    if (l?.late && st !== 'RETURNED') c.late++
  }
  return out
}

/** 学生能否提交；不能时返回原因 */
export function submitBlock(
  a: { status: string; dueAt: Date; allowLate: boolean; allowResubmit: boolean; deletedAt: Date | null },
  t: { exempt: boolean; dueAt: Date | null },
  latest: { status: string } | undefined | null,
  now = new Date(),
): string | null {
  if (a.deletedAt || a.status === 'DRAFT') return '作业不存在'
  if (a.status === 'CLOSED') return '作业已结束，不能再提交'
  if (t.exempt) return '这份作业已为你免交'
  if (latest?.status === 'GRADED') return '作业已批改，不能再提交'
  if (latest?.status === 'SUBMITTED' && !a.allowResubmit) return '已经提交，老师批改前不能修改'
  const returned = latest?.status === 'RETURNED'
  if (!returned && now > effectiveDue(a, t) && !a.allowLate) return '已超过截止时间，不能再提交'
  return null
}

// ============================================================
// 文件
// ============================================================

/**
 * 把上传的文件绑定到作业 / 提交 / 批改上。只能用本人上传的文件；
 * 已绑定在同一份作业上的文件可以再次使用（重交时沿用上一版的文件）。
 */
export async function bindFiles(
  tx: Prisma.TransactionClient,
  urls: string[],
  owner: { studentId?: number; userId?: number },
  target: { role: 'ATTACHMENT' | 'SUBMISSION' | 'FEEDBACK'; assignmentId: number; submissionId?: number; retained?: FileRef[] },
): Promise<FileRef[]> {
  const uniq = [...new Set(urls)]
  if (!uniq.length) return []
  const rows = await tx.homeworkFile.findMany({ where: { url: { in: uniq } } })
  const byUrl = new Map(rows.map((r) => [r.url, r]))
  const out: FileRef[] = []
  for (const url of uniq) {
    const f = byUrl.get(url)
    const mine = f && (owner.studentId ? f.studentId === owner.studentId : f.userId === owner.userId)
    const retained = f && f.role === target.role && f.assignmentId === target.assignmentId && target.retained?.some((x) => x.url === url)
    if (!f || (!mine && !retained) || (f.role && f.role !== target.role) || (f.assignmentId != null && f.assignmentId !== target.assignmentId) ||
      (f.role === 'FEEDBACK' && f.submissionId !== target.submissionId)) throw badRequest('文件地址无效，请重新上传')
    out.push({ url: f.url, name: f.name, size: f.size })
  }
  const bound = await tx.homeworkFile.updateMany({
    where: { url: { in: uniq }, role: null },
    data: { role: target.role, assignmentId: target.assignmentId, submissionId: target.submissionId ?? null },
  })
  if (bound.count !== rows.filter((f) => !f.role).length) throw badRequest('文件地址无效，请重新上传')
  return out
}

/** /uploads/hw/* 的访问校验 */
export async function canReadFile(p: Principal, url: string): Promise<boolean> {
  const f = await prisma.homeworkFile.findUnique({ where: { url } })
  if (!f) return false
  if (p.type === 'student') {
    if (f.studentId === p.id) return true
    if (f.role === 'ATTACHMENT' && f.assignmentId) {
      const t = await prisma.assignmentTarget.findUnique({
        where: { assignmentId_studentId: { assignmentId: f.assignmentId, studentId: p.id } },
        select: { assignment: { select: { status: true, deletedAt: true } } },
      })
      return !!t && t.assignment.status !== 'DRAFT' && !t.assignment.deletedAt
    }
    if (f.role === 'FEEDBACK' && f.submissionId) {
      const s = await prisma.submission.findUnique({ where: { id: f.submissionId }, select: { studentId: true, status: true } })
      return !!s && s.studentId === p.id && (s.status === 'GRADED' || s.status === 'RETURNED')
    }
    return false
  }
  if (f.userId === p.id) return true
  if (!f.assignmentId) return false
  const a = await prisma.assignment.findUnique({ where: { id: f.assignmentId } })
  return !!a && (await canManage(p, a))
}
