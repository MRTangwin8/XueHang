/**
 * 学习概况（学员详情「学习概况」标签）：出勤、作业、测验、课程资料、VIP、面谈、当前预警。
 * 每块一两个按学员索引的查询，并行执行；列表都截断（最近缺席 5 条、逾期作业 10 条、测验 30 次、错题标签 5 个）。
 */
import { prisma } from '../../lib/prisma'
import { RULES } from '../../dict'
import type { Prisma } from '../../generated/prisma/client'
import { campusLimit, hasPerm, type StaffPrincipal } from '../../plugins/auth'
import { studentAccess } from '../students/service'
import { remainingOf } from '../schedule/service'
import { visibleUnitWhere } from '../course/service'
import { groupPeriods, isExpected } from '../../lib/attslots'
import { alertsLastRun } from './alerts'

const DAY = 86_400_000
type StudentLite = { id: number; campusId: number; salesId: number | null; mainTeacherId: number | null; contractTeacherId: number | null }

/** 学习概况与预警只给担当 / 签约老师和数据范围内的教务（只有销售身份看不到） */
export function canViewLearning(me: StaffPrincipal, s: StudentLite) {
  const a = studentAccess(me, s)
  return a.byTeacher || a.byAll
}

/** 当前账号能看到预警的学员范围（与学习概况一致：担当 / 签约老师 + 数据范围内的教务） */
export function alertStudentWhere(me: StaffPrincipal): Prisma.StudentWhereInput | null {
  const or: Prisma.StudentWhereInput[] = []
  if (hasPerm(me, 'student.all')) {
    const lim = campusLimit(me)
    // 不限校区：直接全部（注意 Prisma 里 OR: [{}] 匹配不到任何记录）
    if (lim == null) return { deletedAt: null }
    or.push({ campusId: { in: lim } })
  }
  if (hasPerm(me, 'teacher.students')) or.push({ OR: [{ mainTeacherId: me.id }, { contractTeacherId: me.id }] })
  if (!or.length) return null
  return { deletedAt: null, OR: or }
}

/** 信息中心待办：未知悉 / 静默已过的预警数 */
export async function alertTodoCount(me: StaffPrincipal) {
  const where = alertStudentWhere(me)
  if (!where || !RULES.alertEnabled) return 0
  const now = new Date()
  return prisma.studentAlert.count({ where: { resolvedAt: null, student: where, OR: [{ snoozeUntil: null }, { snoozeUntil: { lte: now } }] } })
}

export const parseJson = <T>(s: string | null | undefined, fallback: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : fallback
  } catch {
    return fallback
  }
}

export function alertDto(a: { id: number; kind: string; detail: string; firstAt: Date; updatedAt: Date; ackAt: Date | null; ackNote: string | null; snoozeUntil: Date | null; ackById: number | null }, now = new Date(), names?: Map<number, string>) {
  return {
    id: a.id, kind: a.kind, detail: parseJson<Record<string, unknown>>(a.detail, {}), firstAt: a.firstAt, updatedAt: a.updatedAt,
    ackAt: a.ackAt, ackNote: a.ackNote, ackBy: a.ackById ? names?.get(a.ackById) ?? null : null,
    snoozed: !!a.snoozeUntil && a.snoozeUntil > now, snoozeUntil: a.snoozeUntil,
  }
}

export async function learningProfile(studentId: number, days: number, now = new Date()) {
  const since = new Date(now.getTime() - days * DAY)

  // ---------------- 出勤 ----------------
  const links = await prisma.classMembership.findMany({ where: { studentId, classGroup: { deletedAt: null } }, select: { classGroupId: true, startAt: true, endAt: true } })
  const atts = await prisma.attendance.findMany({
    where: { studentId, session: { kind: 'CLASS', status: { not: 'CANCELLED' }, startAt: { gte: since, lte: now } } },
    select: { sessionId: true, status: true, source: true },
  })
  const sessions = await prisma.session.findMany({
    where: {
      kind: 'CLASS', status: { not: 'CANCELLED' }, startAt: { gte: since, lte: now },
      OR: [{ classGroupId: { in: links.map((l) => l.classGroupId) } }, { id: { in: atts.map((a) => a.sessionId) } }],
    },
    select: { id: true, classGroupId: true, startAt: true, endAt: true, classGroup: { select: { name: true } } },
    orderBy: { startAt: 'desc' },
  })
  const attMap = new Map(atts.map((a) => [a.sessionId, a]))
  const linkMap = groupPeriods(links, l => l.classGroupId)
  const att = { sessions: 0, present: 0, late: 0, early: 0, absent: 0, leave: 0, unrecorded: 0, self: 0, rate: null as number | null, recentAbsences: [] as { date: Date; className: string }[], vipDone: 0 }
  for (const s of sessions) {
    const a = attMap.get(s.id)
    if (!isExpected(!!a, s.classGroupId ? linkMap.get(s.classGroupId) : null, s)) continue
    att.sessions++
    if (!a) att.unrecorded++
    else {
      if (a.source === 'SELF') att.self++
      if (a.status === 'PRESENT') att.present++
      else if (a.status === 'LATE') att.late++
      else if (a.status === 'EARLY_LEAVE') att.early++
      else if (a.status === 'ABSENT') {
        att.absent++
        if (att.recentAbsences.length < 5) att.recentAbsences.push({ date: s.startAt, className: s.classGroup?.name ?? '' })
      } else if (a.status === 'LEAVE') att.leave++
    }
  }
  const attended = att.present + att.late + att.early
  if (att.sessions) att.rate = Math.round((attended / att.sessions) * 1000) / 10
  const recorded = att.sessions - att.unrecorded
  // 只按已点名的课次算的出勤率（未点名多时，和上面的出勤率差别会很大）
  const recordedRate = recorded ? Math.round((attended / recorded) * 1000) / 10 : null

  const [vipDone, homework, quiz, course, vip, interview, alerts] = await Promise.all([
    prisma.session.count({ where: { kind: 'VIP', status: 'CONFIRMED', startAt: { gte: since, lte: now }, vipPackage: { studentId } } }),
    homeworkBlock(studentId, since, now),
    quizBlock(studentId, now),
    courseBlock(studentId, links.filter(l => l.startAt <= now && (!l.endAt || l.endAt > now)).map(l => l.classGroupId), since, now),
    vipBlock(studentId, now),
    interviewBlock(studentId, now),
    prisma.studentAlert.findMany({ where: { studentId, resolvedAt: null }, orderBy: { firstAt: 'asc' } }),
  ])
  att.vipDone = vipDone
  const ackers = await prisma.user.findMany({ where: { id: { in: alerts.map((a) => a.ackById).filter((x): x is number => !!x) } }, select: { id: true, name: true } })
  const names = new Map(ackers.map((u) => [u.id, u.name]))
  return {
    days, since,
    attendance: { ...att, recordedRate },
    homework, quiz, course, vip, interview,
    alerts: alerts.map((a) => alertDto(a, now, names)),
    alertsUpdatedAt: alertsLastRun(),
    alertEnabled: RULES.alertEnabled,
  }
}

async function homeworkBlock(studentId: number, since: Date, now: Date) {
  const targets = await prisma.assignmentTarget.findMany({
    where: {
      studentId, exempt: false,
      assignment: { deletedAt: null, status: { in: ['PUBLISHED', 'CLOSED'] } },
      OR: [{ dueAt: { gte: since } }, { dueAt: null, assignment: { dueAt: { gte: since } } }],
    },
    select: { assignmentId: true, dueAt: true, assignment: { select: { id: true, title: true, dueAt: true, maxScore: true, allowLate: true, status: true } } },
  })
  const subs = targets.length
    ? await prisma.submission.findMany({
      where: { studentId, assignmentId: { in: targets.map((t) => t.assignmentId) } },
      orderBy: { submittedAt: 'desc' },
      select: { assignmentId: true, status: true, score: true },
    })
    : []
  const latest = new Map<number, (typeof subs)[number]>()
  for (const s of subs) if (!latest.has(s.assignmentId)) latest.set(s.assignmentId, s)
  const out = { due: 0, submitted: 0, overdue: 0, returned: 0, pendingGrade: 0, upcoming: 0, avgRate: null as number | null, overdueList: [] as { id: number; title: string; dueAt: Date; canSubmit: boolean }[] }
  const rates: number[] = []
  for (const t of targets) {
    const due = t.dueAt ?? t.assignment.dueAt
    const sub = latest.get(t.assignmentId)
    if (due > now) {
      if (!sub) out.upcoming++
      continue
    }
    out.due++
    if (!sub) {
      out.overdue++
      out.overdueList.push({ id: t.assignment.id, title: t.assignment.title, dueAt: due, canSubmit: t.assignment.status === 'PUBLISHED' && t.assignment.allowLate })
      continue
    }
    out.submitted++
    if (sub.status === 'RETURNED') out.returned++
    else if (sub.status === 'SUBMITTED') out.pendingGrade++
    else if (sub.status === 'GRADED' && sub.score != null && t.assignment.maxScore) rates.push(sub.score / t.assignment.maxScore)
  }
  out.overdueList.sort((a, b) => b.dueAt.getTime() - a.dueAt.getTime())
  const overdueTotal = out.overdueList.length
  out.overdueList = out.overdueList.slice(0, 10)
  if (rates.length) out.avgRate = Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 1000) / 10
  return { ...out, overdueTotal }
}

async function quizBlock(studentId: number, now: Date) {
  const since = new Date(now.getTime() - 90 * DAY)
  const attempts = await prisma.quizAttempt.findMany({
    where: { studentId, kind: 'PAPER', status: 'SUBMITTED', submittedAt: { gte: since } },
    orderBy: { submittedAt: 'asc' },
    select: { id: true, submittedAt: true, score: true, maxScore: true, needsGrading: true, title: true, paper: { select: { title: true } } },
  })
  const points = attempts
    .filter((a) => !a.needsGrading && a.maxScore > 0)
    .slice(-30)
    .map((a) => ({ id: a.id, at: a.submittedAt!, title: a.paper?.title ?? a.title ?? '', score: a.score, max: a.maxScore, rate: Math.round((a.score / a.maxScore) * 1000) / 10 }))
  // 错题较多的标签（近 90 天，含练习）：最新一次作答答错（且作答过）的题，按题目标签统计，每题每个标签计一次；没有标签时按科目
  const items = await prisma.quizAttemptItem.findMany({
    where: { attempt: { studentId, status: 'SUBMITTED', submittedAt: { gte: since } } },
    orderBy: [{ attempt: { submittedAt: 'desc' } }, { id: 'desc' }],
    take: 5000,
    select: { questionId: true, correct: true, answer: true },
  })
  const latest = new Map<number, boolean>()
  for (const it of items) if (!latest.has(it.questionId)) latest.set(it.questionId, it.correct === false && it.answer != null)
  const wrongIds = [...latest.entries()].filter(([, w]) => w).map(([id]) => id)
  const qs = wrongIds.length ? await prisma.question.findMany({ where: { id: { in: wrongIds }, type: { not: 'essay' } }, select: { tags: true, subject: true } }) : []
  const count = new Map<string, number>()
  for (const q of qs) {
    const tags = (q.tags ?? '').split(/[,，、]/).map((s) => s.trim()).filter(Boolean)
    for (const tag of new Set(tags.length ? tags : q.subject ? [q.subject] : [])) count.set(tag, (count.get(tag) ?? 0) + 1)
  }
  const tags = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([tag, n]) => ({ tag, n }))
  return { points, tags, wrongTotal: qs.length, pendingGrade: attempts.filter((a) => a.needsGrading).length }
}

async function courseBlock(studentId: number, classIds: number[], since: Date, now: Date) {
  if (!RULES.portalModules.includes('course') || !classIds.length) return null
  const items = await prisma.courseItem.findMany({
    where: {
      deletedAt: null, kind: { in: ['FILE', 'LINK', 'TEXT'] },
      unit: { AND: [visibleUnitWhere(now), { classGroupId: { in: classIds }, publishedAt: { gte: since } }] },
    },
    select: { id: true, views: { where: { studentId }, select: { id: true } } },
  })
  if (!items.length) return null
  return { total: items.length, opened: items.filter((i) => i.views.length).length }
}

async function vipBlock(studentId: number, now: Date) {
  const pkgs = await prisma.vipPackage.findMany({
    where: { studentId, deletedAt: null, status: 'ACTIVE' },
    select: {
      id: true, name: true, totalHours: true, usedHours: true, pendingHours: true, expireAt: true,
      sessions: { where: { status: { not: 'CANCELLED' } }, select: { startAt: true }, orderBy: { startAt: 'asc' } },
    },
  })
  return pkgs.map((p) => ({
    id: p.id, name: p.name, totalHours: p.totalHours, usedHours: p.usedHours, pendingHours: p.pendingHours, remaining: remainingOf(p), expireAt: p.expireAt,
    lastAt: [...p.sessions].reverse().find((s) => s.startAt <= now)?.startAt ?? null,
    nextAt: p.sessions.find((s) => s.startAt > now)?.startAt ?? null,
  }))
}

async function interviewBlock(studentId: number, now: Date) {
  const [last, next] = await Promise.all([
    prisma.interviewRecord.findFirst({
      where: { studentId, kind: 'CONSULT' },
      orderBy: { heldAt: 'desc' },
      select: { id: true, heldAt: true, guidance: true, nextAction: true, nextActionDue: true, teacher: { select: { name: true } } },
    }),
    prisma.interviewSlot.findFirst({
      where: { studentId, kind: 'CONSULT', status: 'BOOKED', deletedAt: null, startAt: { gt: now } },
      orderBy: { startAt: 'asc' },
      select: { id: true, startAt: true, location: true, online: true, host: { select: { name: true } } },
    }),
  ])
  return { last, next }
}
