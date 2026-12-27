import { inPeriod } from '../../lib/membership'
/**
 * 缺席补课包 · 业务核心：资格判断、内容收集、权限与链接校验。
 *
 * - 资格实时按当前点名状态判断：课次 kind=CLASS、status≠CANCELLED、Attendance.status ∈ RULES.makeupStatuses。
 * - 补课内容 = 关联且已公开的课程单元（只给标题和跳转链接）+ 学生可见的课堂记录 + 本人应交的已发布作业 + 老师的补课说明 / 录像链接。
 * - 以上全都没有时不算补课（不列出、不通知）。
 */
import { zVersion } from '../../lib/version-guard'
import { z } from 'zod'
import { prisma, type Tx } from '../../lib/prisma'
import { RULES } from '../../dict'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { hasPerm, inCampus, type StaffPrincipal } from '../../plugins/auth'
import { unitState } from '../course/service'

export interface MakeupLink {
  title: string
  url: string
}

export function isHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

export const makeupPackInput = z.object({
  updatedAt: zVersion.nullable(),
  note: z
    .string()
    .trim()
    .max(2000, '补课说明最多 2000 字')
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
  links: z
    .array(
      z.object({
        title: z.string().trim().min(1, '请填写链接标题').max(60, '链接标题最多 60 字'),
        url: z
          .string()
          .trim()
          .min(1, '请填写链接地址')
          .max(2000, '链接地址过长')
          .refine(isHttpUrl, '链接只允许 http:// 或 https:// 开头'),
      }),
    )
    .max(5, '最多添加 5 个链接')
    .default([]),
})

export function parseLinks(raw: string | null | undefined): MakeupLink[] {
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    return arr
      .filter(
        (x): x is MakeupLink =>
          !!x &&
          typeof x === 'object' &&
          typeof x.title === 'string' &&
          typeof x.url === 'string' &&
          isHttpUrl(x.url),
      )
      .slice(0, 5)
      .map((x) => ({ title: x.title.trim().slice(0, 60), url: x.url.trim() }))
  } catch {
    return []
  }
}

/** 课次本身是否能产生补课 */
export function isEligibleSession(s: { kind: string; status: string; classGroup?: { deletedAt: Date | null } | null }): boolean {
  if (s.kind !== 'CLASS' || s.status === 'CANCELLED') return false
  if (s.classGroup && s.classGroup.deletedAt) return false
  return true
}

/** 点名状态是否符合当前补课对象规则 */
export function isEligibleAttendance(status: string | null | undefined): boolean {
  return !!status && RULES.makeupStatuses.includes(status)
}

/**
 * 学员对某节课的补课资格（所有学生端接口与定时任务共用）。
 * 返回 null 表示无资格（调用方按 404 处理，不泄露课次或链接是否存在）。
 */
export async function checkStudentEligibility(sessionId: number, studentId: number) {
  const [session, attendance] = await Promise.all([
    prisma.session.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        kind: true,
        status: true,
        title: true,
        startAt: true,
        endAt: true,
        campusId: true,
        classGroupId: true,
        teacherId: true,
        classGroup: { select: { id: true, name: true, deletedAt: true } },
        teacher: { select: { id: true, name: true } },
        lessonRecord: { select: { content: true, homework: true, studentVisible: true } },
        makeupPack: { select: { note: true, links: true, updatedAt: true } },
      },
    }),
    prisma.attendance.findUnique({
      where: { sessionId_studentId: { sessionId, studentId }, student:{...(RULES.academicEnabled && { status: 'ENROLLED' })} },
      select: { status: true },
    }),
  ])
  if (!session || !isEligibleSession(session) || !isEligibleAttendance(attendance?.status)) return null
  if (!session.classGroupId || !(await prisma.classMembership.findMany({ where: { studentId, classGroupId: session.classGroupId } })).some(p => inPeriod(p, session))) return null
  return { session, attendanceStatus: attendance!.status }
}

/** 教职工能否查看 / 编辑某节课的补课包：任课老师（含代课）、班课主讲老师，或数据范围内有 course.manage / homework.manage 的教务 */
export function canManageSessionMakeup(
  me: StaffPrincipal,
  s: { campusId: number; teacherId: number | null; classGroup: { teacherId: number | null } | null },
): boolean {
  if (s.teacherId === me.id) return true
  if (s.classGroup?.teacherId === me.id) return true
  if ((hasPerm(me, 'course.manage') || hasPerm(me, 'homework.manage')) && inCampus(me, s.campusId)) return true
  return false
}

/** 加载教职工有权限管理的班课课次 */
export async function loadManagedSession(me: StaffPrincipal, sessionId: number, tx: Tx = prisma) {
  const s = await tx.session.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      kind: true,
      status: true,
      title: true,
      startAt: true,
      endAt: true,
      campusId: true,
      classGroupId: true,
      teacherId: true,
      classGroup: { select: { id: true, name: true, teacherId: true, deletedAt: true } },
      lessonRecord: { select: { content: true, homework: true, studentVisible: true } },
      makeupPack: { select: { note: true, links: true, updatedAt: true } },
    },
  })
  if (!s) throw notFound('课次不存在')
  if (s.kind !== 'CLASS') throw badRequest('只有班课课次支持缺席补课包')
  if (!canManageSessionMakeup(me, s)) throw forbidden('没有权限管理该课次的补课内容')
  return s
}

export interface MakeupUnitRef {
  id: number
  title: string
  link: string
}

export interface MakeupRecordRef {
  content: string
  homework: string | null
}

export interface MakeupAssignmentRef {
  id: number
  title: string
  dueAt: Date
  link: string
}

export interface MakeupContent {
  units: MakeupUnitRef[]
  record: MakeupRecordRef | null
  assignments: MakeupAssignmentRef[]
  note: string | null
  links: MakeupLink[]
  hasContent: boolean
}

function visibleRecordOf(r: { content: string; homework: string | null; studentVisible: boolean } | null | undefined): MakeupRecordRef | null {
  if (!r || !r.studentVisible) return null
  const hasText = !!r.content.trim() || !!r.homework?.trim()
  if (!hasText) return null
  return { content: r.content, homework: r.homework || null }
}

/** 收集单节课次的补课内容。传入 studentId 时按该学员的作业应交名单过滤；不传则用于教职工预览。 */
export async function collectMakeupContent(
  session: {
    id: number
    lessonRecord: { content: string; homework: string | null; studentVisible: boolean } | null
    makeupPack: { note: string | null; links: string | null } | null
  },
  studentId?: number,
  now = new Date(),
): Promise<MakeupContent> {
  const [rawUnits, assignments] = await Promise.all([
    prisma.courseUnit.findMany({
      where: { sessionId: session.id, deletedAt: null },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      select: { id: true, classGroupId: true, title: true, hidden: true, publishAt: true, deletedAt: true },
    }),
    !RULES.portalModules.includes('homework') ? [] : studentId != null
      ? prisma.assignment
          .findMany({
            where: { sessionId: session.id, deletedAt: null, status: { not: 'DRAFT' }, targets: { some: { studentId } } },
            orderBy: { dueAt: 'asc' },
            select: { id: true, title: true, dueAt: true, targets: { where: { studentId }, select: { dueAt: true } } },
          })
          .then((rows) =>
            rows.map((a) => ({
              id: a.id,
              title: a.title,
              dueAt: a.targets[0]?.dueAt ?? a.dueAt,
              link: `/portal/homework/${a.id}`,
            })),
          )
      : prisma.assignment
          .findMany({
            where: { sessionId: session.id, deletedAt: null, status: { not: 'DRAFT' } },
            orderBy: { dueAt: 'asc' },
            select: { id: true, title: true, dueAt: true },
          })
          .then((rows) =>
            rows.map((a) => ({
              id: a.id,
              title: a.title,
              dueAt: a.dueAt,
              link: `/portal/homework/${a.id}`,
            })),
          ),
  ])

  const units: MakeupUnitRef[] = rawUnits
    .filter((u) => unitState(u, now) === 'PUBLISHED')
    .map((u) => ({ id: u.id, title: u.title, link: `/portal/course/${u.classGroupId}?unit=${u.id}` }))

  const record = visibleRecordOf(session.lessonRecord)
  const note = session.makeupPack?.note?.trim() ? session.makeupPack.note : null
  const links = parseLinks(session.makeupPack?.links)
  const hasContent = units.length > 0 || !!record || assignments.length > 0 || !!note || links.length > 0

  return { units, record, assignments, note, links, hasContent }
}

/**
 * 批量判断多个课次对指定学员是否有补课内容（学生端列表与定时通知共用，避免 N+1）。
 * 返回一个判断函数 hasContentFor(sessionId, studentId)。
 */
export async function buildContentChecker(
  sessions: {
    id: number
    lessonRecord: { content: string; homework: string | null; studentVisible: boolean } | null
    makeupPack: { note: string | null; links: string | null } | null
  }[],
  now = new Date(),
): Promise<(sessionId: number, studentId: number) => boolean> {
  if (!sessions.length) return () => false
  const sessionIds = sessions.map((s) => s.id)
  const sharedReady = new Set<number>()
  for (const s of sessions) {
    const rec = visibleRecordOf(s.lessonRecord)
    const note = s.makeupPack?.note?.trim()
    const links = parseLinks(s.makeupPack?.links)
    if (rec || note || links.length > 0) sharedReady.add(s.id)
  }

  const [units, assignments] = await Promise.all([
    prisma.courseUnit.findMany({
      where: { sessionId: { in: sessionIds }, deletedAt: null },
      select: { sessionId: true, hidden: true, publishAt: true, deletedAt: true },
    }),
    !RULES.portalModules.includes('homework') ? [] : prisma.assignment.findMany({
      where: { sessionId: { in: sessionIds }, deletedAt: null, status: { not: 'DRAFT' } },
      select: { sessionId: true, targets: { select: { studentId: true } } },
    }),
  ])

  for (const u of units) {
    if (u.sessionId && unitState(u, now) === 'PUBLISHED') sharedReady.add(u.sessionId)
  }

  const studentAssignments = new Set<string>()
  for (const a of assignments) {
    if (!a.sessionId) continue
    for (const t of a.targets) studentAssignments.add(`${a.sessionId}:${t.studentId}`)
  }

  return (sessionId: number, studentId: number) => sharedReady.has(sessionId) || studentAssignments.has(`${sessionId}:${studentId}`)
}

/** 待办窗口截止时间：课次结束时间 >= 此时间才算最近 makeupDays 天内 */
export const makeupCutoff = (now = new Date()) => new Date(now.getTime() - RULES.makeupDays * 86_400_000)
