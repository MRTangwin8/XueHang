/**
 * 课程空间 · 业务核心：权限、可见性、测验指派、文件鉴权。
 *
 * 权限：
 *   course.manage —— 数据范围（可管理校区）内全部班课
 *   course.own    —— 本人是主讲老师（ClassGroup.teacherId）的班课；代课老师不能改整班的课程内容
 * 学生：当前在班（ClassGroupStudent）才能看；退出班级即不能再看，结课不影响
 * 单元可见 = 未删除、不是草稿、到了定时公开时间。测验条目在单元可见时才指派给本班（幂等，不撤销已有指派）。
 */
import type { Prisma } from '../../generated/prisma/client'
import { prisma } from '../../lib/prisma'
import { ensureMembers } from '../../lib/membership'
import { RULES } from '../../dict'
import { campusLimit, hasPerm, inCampus, type Principal, type StaffPrincipal } from '../../plugins/auth'

export const SECTIONS = ['PRE', 'CLASS', 'REVIEW'] as const
export const KINDS = ['FILE', 'LINK', 'TEXT', 'QUIZ', 'HOMEWORK'] as const
/** 资料类条目：记录阅览 */
export const MATERIAL_KINDS: readonly string[] = ['FILE', 'LINK', 'TEXT']

/** 课程资料地址：/uploads/course/YYYYMM/<32 位随机>.<扩展名> */
export const COURSE_URL = /^\/uploads\/course\/\d{6}\/[0-9a-f]{32}\.[a-z0-9]{1,5}$/

export type ClassCore = { id: number; campusId: number; teacherId: number | null }

/** 能否编辑这个班课的课程内容 */
export function canManageClass(me: StaffPrincipal, g: { campusId: number; teacherId: number | null }): boolean {
  if (hasPerm(me, 'course.manage') && inCampus(me, g.campusId)) return true
  return hasPerm(me, 'course.own') && g.teacherId === me.id
}

/** 能编辑课程内容的班课范围 */
export function classScope(me: StaffPrincipal): Prisma.ClassGroupWhereInput {
  const ors: Prisma.ClassGroupWhereInput[] = []
  if (hasPerm(me, 'course.manage')) {
    const lim = campusLimit(me)
    if (lim == null) return { deletedAt: null }
    ors.push({ campusId: { in: lim } })
  }
  if (hasPerm(me, 'course.own')) ors.push({ teacherId: me.id })
  return ors.length ? { deletedAt: null, OR: ors } : { id: -1 }
}

type UnitVis = { deletedAt: Date | null; hidden: boolean; publishAt: Date | null }

export const visibleUnitWhere = (now = new Date()): Prisma.CourseUnitWhereInput => ({
  deletedAt: null,
  hidden: false,
  OR: [{ publishAt: null }, { publishAt: { lte: now } }],
})
export const isUnitVisible = (u: UnitVis, now = new Date()) => !u.deletedAt && !u.hidden && (!u.publishAt || u.publishAt <= now)

export function unitState(u: UnitVis, now = new Date()): 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' {
  if (u.hidden) return 'DRAFT'
  if (u.publishAt && u.publishAt > now) return 'SCHEDULED'
  return 'PUBLISHED'
}

/** 「新内容」的起算时间：单元首次公开时间（定时任务没跑到时用定时时间 / 最近修改时间） */
export const unitPublishedTime = (u: { publishedAt: Date | null; publishAt: Date | null; updatedAt: Date }) => u.publishedAt ?? u.publishAt ?? u.updatedAt

type PortalRef = { kind: string; paperId: number | null; assignmentId: number | null }

/** 课程列表和解锁通知与详情一致：作业只对发布名单里的学员可见。 */
export async function visibleContent(items: PortalRef[], studentId?: number) {
  const paperIds = RULES.portalModules.includes('quiz') ? items.flatMap((i) => i.paperId ? [i.paperId] : []) : []
  const asgIds = RULES.portalModules.includes('homework') ? items.flatMap((i) => i.assignmentId ? [i.assignmentId] : []) : []
  const [papers, targets] = await Promise.all([
    paperIds.length ? prisma.paper.findMany({ where: { id: { in: paperIds }, deletedAt: null, status: { in: ['PUBLISHED', 'CLOSED'] } }, select: { id: true } }) : [],
    asgIds.length ? prisma.assignmentTarget.findMany({
      where: { studentId, assignmentId: { in: asgIds }, assignment: { deletedAt: null, status: { not: 'DRAFT' } } },
      select: { studentId: true, assignmentId: true },
    }) : [],
  ])
  const quizzes = new Set(papers.map((p) => p.id))
  const homework = new Set(targets.map((t) => t.assignmentId + ':' + t.studentId))
  return (unit: { items: PortalRef[] }, sid: number) => unit.items.some((i) => MATERIAL_KINDS.includes(i.kind) ||
    (i.kind === 'QUIZ' && i.paperId && quizzes.has(i.paperId)) || (i.kind === 'HOMEWORK' && homework.has(i.assignmentId + ':' + sid)))
}

/** 当前在班的学员 */
export async function memberIds(classGroupId: number): Promise<number[]> {
  await ensureMembers()
  const rows = await prisma.classGroupStudent.findMany({ where: { classGroupId, student: { deletedAt: null } }, select: { studentId: true } })
  return rows.map((r) => r.studentId)
}

export async function isMember(studentId: number, classGroupId: number): Promise<boolean> {
  await ensureMembers()
  const r = await prisma.classGroupStudent.findUnique({ where: { classGroupId_studentId: { classGroupId, studentId } }, select: { classGroupId: true } })
  return !!r
}

/**
 * 单元变为对学生可见后：记下首次公开时间，把单元里的测验指派给本班（已指派的不重复）。
 * 保存单元、添加测验、批量公开、定时任务、学生打开课程页时都会调用，所以定时公开不依赖定时任务准点。
 */
export async function syncVisible(where: Prisma.CourseUnitWhereInput, now = new Date()): Promise<void> {
  const units = await prisma.courseUnit.findMany({
    where: { AND: [where, visibleUnitWhere(now), { classGroup: { deletedAt: null } }] },
    select: {
      id: true, classGroupId: true, publishAt: true, publishedAt: true,
      items: { where: { deletedAt: null, kind: 'QUIZ', paperId: { not: null } }, select: { paperId: true } },
    },
  })
  if (!units.length) return
  for (const u of units) {
    if (!u.publishedAt) await prisma.courseUnit.updateMany({ where: { id: u.id, publishedAt: null }, data: { publishedAt: u.publishAt ?? now } })
  }
  const pairs = new Map<string, { paperId: number; classGroupId: number }>()
  for (const u of units) for (const i of u.items) pairs.set(`${i.paperId}:${u.classGroupId}`, { paperId: i.paperId!, classGroupId: u.classGroupId })
  if (!pairs.size) return
  const existing = await prisma.paperTarget.findMany({
    where: { OR: [...pairs.values()].map((p) => ({ paperId: p.paperId, classGroupId: p.classGroupId })) },
    select: { paperId: true, classGroupId: true },
  })
  for (const e of existing) pairs.delete(`${e.paperId}:${e.classGroupId}`)
  if (pairs.size) await prisma.paperTarget.createMany({ data: [...pairs.values()] })
}

/** /uploads/course/* 的访问校验：上传者本人；或引用该文件的条目对此人可见（老师：能管理该班；学生：在班且单元已公开） */
export async function canReadCourseFile(p: Principal, url: string): Promise<boolean> {
  const f = await prisma.courseFile.findUnique({ where: { url }, select: { id: true, userId: true } })
  if (!f) return false
  if (p.type === 'staff' && f.userId === p.id) return true
  const items = await prisma.courseItem.findMany({
    where: { fileId: f.id, deletedAt: null, unit: { deletedAt: null, classGroup: { deletedAt: null } } },
    select: { unit: { select: { hidden: true, publishAt: true, deletedAt: true, classGroup: { select: { id: true, campusId: true, teacherId: true } } } } },
    take: 500,
  })
  if (p.type === 'staff') return items.some((i) => canManageClass(p, i.unit.classGroup))
  if (!RULES.portalModules.includes('course')) return false
  const now = new Date()
  const classIds = [...new Set(items.filter((i) => isUnitVisible(i.unit, now)).map((i) => i.unit.classGroup.id))]
  if (!classIds.length) return false
  return (await prisma.classGroupStudent.count({ where: { studentId: p.id, classGroupId: { in: classIds } } })) > 0
}

/** 作业是否属于这个班课（布置给班课，或布置在这个班课的课次上） */
export async function assignmentOfClass(assignmentId: number, classGroupId: number) {
  return prisma.assignment.findFirst({
    where: { id: assignmentId, deletedAt: null, OR: [{ classGroupId }, { session: { classGroupId } }] },
    select: { id: true, title: true, status: true },
  })
}
