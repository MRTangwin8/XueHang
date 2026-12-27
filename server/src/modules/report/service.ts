import { prisma } from '../../lib/prisma'
import { badRequest } from '../../lib/errors'
import { dayjs, zonedDateTime, startOfZonedDay, fmtZoned } from '../../lib/time'
import { groupPeriods, isExpected, ATTENDED_STATUSES } from '../../lib/attslots'
import { campusTz } from '../service/util'
import { remainingOf } from '../schedule/service'
import { assessmentFullMark, readSubjects } from '../grades/service'
import { parseScores } from '../../lib/educonfig'

export const REPORT_LOCALES = ['zh-CN', 'en', 'ja', 'fr', 'es', 'ru', 'pt', 'de'] as const
export type ReportLocale = (typeof REPORT_LOCALES)[number]

export const COMMENT_SECTIONS = ['summary', 'attendance', 'homework', 'quiz', 'nextGoal'] as const
export type CommentSection = (typeof COMMENT_SECTIONS)[number]

export type ReportComments = Partial<Record<CommentSection, Partial<Record<ReportLocale, string>>>>
export type ReportInclude = { interviewIds: number[] }

export interface InterviewCandidate {
  id: number
  heldAt: string
  kind: string
  nextAction: string
  nextActionDue: string | null
  teacherName: string | null
}

export interface ReportSnapshot {
  generatedAt: string
  timezone: string
  from: string
  to: string
  student: {
    id: number
    name: string
    studentNo: string
    nameAlt: string | null
    subjectCategory: string | null
    targetUniversity: string | null
  }
  campus: { id: number; name: string }
  attendance: {
    sessions: number
    recorded: number
    unrecorded: number
    attended: number
    counts: { PRESENT: number; LATE: number; EARLY_LEAVE: number; ABSENT: number; LEAVE: number }
    rate: number | null
    recordedRate: number | null
  }
  homework: {
    due: number
    submitted: number
    onTime: number
    late: number
    missing: number
    upcoming: number
    pendingGrade: number
    returned: number
    avgRate: number | null
    items: {
      id: number
      title: string
      dueAt: string
      submittedAt: string | null
      status: string
      late: boolean
      score: number | null
      maxScore: number | null
      rate: number | null
    }[]
  }
  quiz: {
    count: number
    pendingGrade: number
    avgRate: number | null
    items: {
      id: number
      paperId: number | null
      title: string
      submittedAt: string
      score: number
      maxScore: number
      rate: number | null
      needsGrading: boolean
    }[]
  }
  exams: {
    assessmentId: number
    name: string
    kind: string
    examDate: string
    total: number | null
    fullMark: number
    absent: boolean
    subjects: { key: string; name: string; max: number; score: number | null }[]
  }[]
  vip: {
    periodUsedHours: number
    periodSessionCount: number
    remainingHours: number
    packages: {
      id: number
      name: string
      totalHours: number
      usedHours: number
      pendingHours: number
      remaining: number
      expireAt: string | null
    }[]
  }
  interviews: InterviewCandidate[]
}

const round1 = (n: number) => Math.round(n * 10) / 10
const round2 = (n: number) => Math.round(n * 100) / 100

export function parseJsonObj<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function parseLangs(raw: string): ReportLocale[] {
  const valid = raw.split(',').map((s) => s.trim()).filter((s): s is ReportLocale => (REPORT_LOCALES as readonly string[]).includes(s))
  const uniq = [...new Set(valid)].slice(0, 2)
  return uniq.length ? uniq : ['zh-CN']
}

export function normalizeLangs(input: string[] | string): ReportLocale[] {
  const arr = Array.isArray(input) ? input : input.split(',')
  const cleaned = arr.map((s) => s.trim()).filter(Boolean)
  if (!cleaned.length || cleaned.length > 2) throw badRequest('请选择 1 到 2 种报告语言')
  for (const code of cleaned) {
    if (!(REPORT_LOCALES as readonly string[]).includes(code)) throw badRequest(`不支持的报告语言：${code}`)
  }
  const uniq = [...new Set(cleaned)] as ReportLocale[]
  return uniq
}

export function sanitizeComments(raw: unknown): ReportComments {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const src = raw as Record<string, unknown>
  const out: ReportComments = {}
  for (const section of COMMENT_SECTIONS) {
    const val = src[section]
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue
    const perLang: Partial<Record<ReportLocale, string>> = {}
    for (const loc of REPORT_LOCALES) {
      const text = (val as Record<string, unknown>)[loc]
      if (typeof text === 'string') {
        const trimmed = text.replace(/\r\n?/g, '\n').trim()
        if (trimmed.length > 3000) throw badRequest('每项评语最多 3000 字')
        if (trimmed) perLang[loc] = trimmed
      }
    }
    if (Object.keys(perLang).length) out[section] = perLang
  }
  return out
}

export function sanitizeInclude(raw: unknown): ReportInclude {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { interviewIds: [] }
  const ids = (raw as Record<string, unknown>).interviewIds
  if (!Array.isArray(ids)) return { interviewIds: [] }
  const clean = [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200)
  return { interviewIds: clean }
}

/** 解析报告日期区间：按校区时区转为 [start, endExcl)，含首尾日，最长 1 年 */
export async function resolveReportPeriod(campusId: number, fromRaw: Date | string, toRaw: Date | string) {
  const tz = await campusTz(campusId)
  const fromStr = typeof fromRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(fromRaw)
    ? fromRaw
    : fmtZoned(new Date(fromRaw), 'YYYY-MM-DD', tz)
  const toStr = typeof toRaw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(toRaw)
    ? toRaw
    : fmtZoned(new Date(toRaw), 'YYYY-MM-DD', tz)

  const fromDay = dayjs.tz(fromStr, 'YYYY-MM-DD', tz).startOf('day')
  const toDay = dayjs.tz(toStr, 'YYYY-MM-DD', tz).startOf('day')
  if (!fromDay.isValid() || !toDay.isValid()) throw badRequest('日期格式无效')
  if (toDay.isBefore(fromDay)) throw badRequest('结束日期不能早于开始日期')
  if (toDay.isAfter(fromDay.add(1, 'year'))) throw badRequest('报告统计期间最长为 1 年')

  return {
    tz,
    fromStr,
    toStr,
    fromDate: fromDay.toDate(),
    toDate: toDay.toDate(),
    rangeStart: startOfZonedDay(fromDay.toDate(), tz),
    rangeEndExcl: dayjs.tz(dayjs.utc(toStr).add(1, 'day').format('YYYY-MM-DD'), tz).toDate(),
  }
}

/** 仅查询期间内带有非空「下一步行动」的面谈记录；绝不读取内部备注（content） */
export async function listInterviewCandidates(studentId: number, rangeStart: Date, rangeEndExcl: Date): Promise<InterviewCandidate[]> {
  const rows = await prisma.interviewRecord.findMany({
    where: {
      studentId,
      heldAt: { gte: rangeStart, lt: rangeEndExcl },
      nextAction: { not: null },
    },
    orderBy: [{ heldAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      heldAt: true,
      kind: true,
      nextAction: true,
      nextActionDue: true,
      teacher: { select: { name: true } },
    },
  })
  return rows
    .filter((r) => (r.nextAction ?? '').trim().length > 0)
    .map((r) => ({
      id: r.id,
      heldAt: r.heldAt.toISOString(),
      kind: r.kind,
      nextAction: r.nextAction!.trim(),
      nextActionDue: r.nextActionDue ? r.nextActionDue.toISOString() : null,
      teacherName: r.teacher?.name ?? null,
    }))
}

/** 根据勾选的 interviewIds 过滤并验证归属本学生与期间的下一步行动 */
export async function pickIncludedInterviews(studentId: number, rangeStart: Date, rangeEndExcl: Date, interviewIds: number[]) {
  if (!interviewIds.length) return { ids: [] as number[], items: [] as InterviewCandidate[] }
  const candidates = await listInterviewCandidates(studentId, rangeStart, rangeEndExcl)
  const wanted = new Set(interviewIds)
  const items = candidates.filter((c) => wanted.has(c.id))
  return { ids: items.map((c) => c.id), items }
}

/**
 * 构建双语学习报告统计快照（字典值存原始代码，不含面谈内部备注，不含任何问卷/评价数据）。
 * 所有期间查询严格使用 [rangeStart, rangeEndExcl) 含首尾日。
 */
export async function buildReportSnapshot(
  studentId: number,
  fromRaw: Date | string,
  toRaw: Date | string,
  includeInterviewIds: number[] = [],
  now = new Date(),
): Promise<{ snapshot: ReportSnapshot; fromDate: Date; toDate: Date; include: ReportInclude }> {
  const st = await prisma.student.findFirst({
    where: { id: studentId, deletedAt: null },
    select: {
      id: true,
      name: true,
      studentNo: true,
      nameAlt: true,
      subjectCategory: true,
      targetUniversity: true,
      campusId: true,
      campus: { select: { id: true, name: true } },
    },
  })
  if (!st) throw badRequest('学员不存在')

  const period = await resolveReportPeriod(st.campusId, fromRaw, toRaw)
  const { tz, fromStr, toStr, fromDate, toDate, rangeStart, rangeEndExcl } = period

  // ---------------- 出勤（口径与 learning/service.ts + lib/attslots.ts 一致） ----------------
  const links = await prisma.classMembership.findMany({
    where: { studentId, classGroup: { deletedAt: null } },
    select: { classGroupId: true, startAt: true, endAt: true },
  })
  const atts = await prisma.attendance.findMany({
    where: { studentId, session: { kind: 'CLASS', status: { not: 'CANCELLED' }, startAt: { gte: rangeStart, lt: rangeEndExcl } } },
    select: { sessionId: true, status: true },
  })
  const classIds = links.map((l) => l.classGroupId)
  const attSessionIds = atts.map((a) => a.sessionId)
  const sessions = classIds.length || attSessionIds.length
    ? await prisma.session.findMany({
      where: {
        kind: 'CLASS',
        status: { not: 'CANCELLED' },
        startAt: { gte: rangeStart, lt: rangeEndExcl },
        OR: [
          ...(classIds.length ? [{ classGroupId: { in: classIds } }] : []),
          ...(attSessionIds.length ? [{ id: { in: attSessionIds } }] : []),
        ],
      },
      select: { id: true, classGroupId: true, startAt: true, endAt: true },
    })
    : []

  const attMap = new Map(atts.map((a) => [a.sessionId, a.status]))
  const linkMap = groupPeriods(links, l => l.classGroupId)
  const counts = { PRESENT: 0, LATE: 0, EARLY_LEAVE: 0, ABSENT: 0, LEAVE: 0 }
  let expectedCount = 0
  let unrecorded = 0
  let attended = 0
  for (const s of sessions) {
    const status = attMap.get(s.id)
    // 尚未开始的课次且没有点名记录时不计入应出席
    if (!status && s.startAt > now) continue
    if (!isExpected(!!status, s.classGroupId ? linkMap.get(s.classGroupId) : null, s)) continue
    expectedCount++
    if (!status) {
      unrecorded++
      continue
    }
    if (status === 'PRESENT' || status === 'LATE' || status === 'EARLY_LEAVE' || status === 'ABSENT' || status === 'LEAVE') {
      counts[status]++
    }
    if (ATTENDED_STATUSES.has(status)) attended++
  }
  const recorded = expectedCount - unrecorded
  const attRate = expectedCount ? round1((attended / expectedCount) * 100) : null
  const attRecordedRate = recorded ? round1((attended / recorded) * 100) : null

  // ---------------- 并行统计作业 / 测验 / 考试 / VIP / 面谈勾选行动 ----------------
  const [hwTargets, quizAttempts, examScores, vipSessions, vipPackages, pickedInterviews] = await Promise.all([
    prisma.assignmentTarget.findMany({
      where: {
        studentId,
        exempt: false,
        assignment: { deletedAt: null, status: { in: ['PUBLISHED', 'CLOSED'] } },
        OR: [
          { dueAt: { gte: rangeStart, lt: rangeEndExcl } },
          { dueAt: null, assignment: { dueAt: { gte: rangeStart, lt: rangeEndExcl } } },
        ],
      },
      select: {
        assignmentId: true,
        dueAt: true,
        assignment: { select: { id: true, title: true, dueAt: true, maxScore: true } },
      },
    }),
    prisma.quizAttempt.findMany({
      where: {
        studentId,
        kind: 'PAPER', // 排除 PRACTICE 自由练习 / REVIEW 错题重练
        status: 'SUBMITTED',
        submittedAt: { gte: rangeStart, lt: rangeEndExcl },
        paper: { is: { practiceMode: false, deletedAt: null } }, // 排除练习模式测验
      },
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        paperId: true,
        submittedAt: true,
        score: true,
        maxScore: true,
        needsGrading: true,
        title: true,
        paper: { select: { title: true } },
      },
    }),
    prisma.assessmentScore.findMany({
      where: {
        studentId,
        assessment: {
          deletedAt: null,
          published: true,
          // 考试按业务时区零点保存，把同一日历日期映射到报告期间。
          examDate: { gte: zonedDateTime(fromStr, '00:00'), lt: zonedDateTime(dayjs.utc(toStr).add(1, 'day').format('YYYY-MM-DD'), '00:00') },
        },
      },
      include: { assessment: true },
      orderBy: [{ assessment: { examDate: 'asc' } }, { assessmentId: 'asc' }],
    }),
    prisma.session.findMany({
      where: {
        kind: 'VIP',
        status: 'CONFIRMED',
        startAt: { gte: rangeStart, lt: rangeEndExcl },
        vipPackage: { studentId },
      },
      select: { hours: true },
    }),
    prisma.vipPackage.findMany({
      where: { studentId, deletedAt: null, status: 'ACTIVE' },
      orderBy: { id: 'asc' },
      select: { id: true, name: true, totalHours: true, usedHours: true, pendingHours: true, expireAt: true },
    }),
    pickIncludedInterviews(studentId, rangeStart, rangeEndExcl, includeInterviewIds),
  ])

  // ---------------- 作业统计 ----------------
  const subs = hwTargets.length
    ? await prisma.submission.findMany({
      where: { studentId, assignmentId: { in: hwTargets.map((t) => t.assignmentId) } },
      orderBy: [{ version: 'desc' }, { submittedAt: 'desc' }],
      select: { assignmentId: true, status: true, score: true, late: true, submittedAt: true },
    })
    : []
  const latestSub = new Map<number, (typeof subs)[number]>()
  for (const s of subs) if (!latestSub.has(s.assignmentId)) latestSub.set(s.assignmentId, s)

  const hwRates: number[] = []
  let hwDue = 0
  let hwSubmitted = 0
  let hwOnTime = 0
  let hwLate = 0
  let hwMissing = 0
  let hwUpcoming = 0
  let hwPendingGrade = 0
  let hwReturned = 0
  const hwItems: ReportSnapshot['homework']['items'] = []

  const sortedHw = [...hwTargets].sort((a, b) => +(a.dueAt ?? a.assignment.dueAt) - +(b.dueAt ?? b.assignment.dueAt))
  for (const t of sortedHw) {
    const due = t.dueAt ?? t.assignment.dueAt
    const sub = latestSub.get(t.assignmentId)
    if (!sub) {
      if (due > now) {
        hwUpcoming++
        continue
      }
      hwDue++
      hwMissing++
      hwItems.push({
        id: t.assignment.id,
        title: t.assignment.title,
        dueAt: due.toISOString(),
        submittedAt: null,
        status: 'MISSING',
        late: false,
        score: null,
        maxScore: t.assignment.maxScore,
        rate: null,
      })
      continue
    }
    hwDue++
    hwSubmitted++
    const isLate = sub.late || sub.submittedAt.getTime() > due.getTime()
    if (isLate) hwLate++
    else hwOnTime++
    let rate: number | null = null
    if (sub.status === 'RETURNED') hwReturned++
    else if (sub.status === 'SUBMITTED') hwPendingGrade++
    else if (sub.status === 'GRADED' && sub.score != null && t.assignment.maxScore && t.assignment.maxScore > 0) {
      rate = round1((sub.score / t.assignment.maxScore) * 100)
      hwRates.push(sub.score / t.assignment.maxScore)
    }
    hwItems.push({
      id: t.assignment.id,
      title: t.assignment.title,
      dueAt: due.toISOString(),
      submittedAt: sub.submittedAt.toISOString(),
      status: sub.status,
      late: isLate,
      score: sub.status === 'GRADED' ? sub.score : null,
      maxScore: t.assignment.maxScore,
      rate,
    })
  }
  const hwAvgRate = hwRates.length ? round1((hwRates.reduce((a, b) => a + b, 0) / hwRates.length) * 100) : null

  // ---------------- 测验统计 ----------------
  const quizRates: number[] = []
  let quizPending = 0
  const quizItems: ReportSnapshot['quiz']['items'] = quizAttempts.map((a) => {
    if (a.needsGrading) quizPending++
    const rate = !a.needsGrading && a.maxScore > 0 ? round1((a.score / a.maxScore) * 100) : null
    if (!a.needsGrading && a.maxScore > 0) quizRates.push(a.score / a.maxScore)
    return {
      id: a.id,
      paperId: a.paperId,
      title: a.paper?.title ?? a.title ?? '',
      submittedAt: a.submittedAt!.toISOString(),
      score: a.score,
      maxScore: a.maxScore,
      rate,
      needsGrading: a.needsGrading,
    }
  })
  const quizAvgRate = quizRates.length ? round1((quizRates.reduce((a, b) => a + b, 0) / quizRates.length) * 100) : null

  // ---------------- 成绩管理考试 ----------------
  const exams: ReportSnapshot['exams'] = examScores.map((r) => {
    const a = r.assessment
    const conf = readSubjects(a.subjects)
    const scoresMap = parseScores(r.scores)
    const fullMark = assessmentFullMark(conf)
    return {
      assessmentId: a.id,
      name: a.name,
      kind: a.kind, // 原始字典值（assessmentKinds）
      examDate: fmtZoned(a.examDate, 'YYYY-MM-DD'),
      total: r.total,
      fullMark,
      absent: r.absent,
      subjects: conf.subjects.map((s) => ({
        key: s.key,
        name: s.name,
        max: s.max,
        score: typeof scoresMap[s.key] === 'number' ? scoresMap[s.key] : null,
      })),
    }
  })

  // ---------------- VIP ----------------
  const periodUsedHours = round2(vipSessions.reduce((sum, s) => sum + s.hours, 0))
  const packages = vipPackages.map((p) => ({
    id: p.id,
    name: p.name,
    totalHours: p.totalHours,
    usedHours: p.usedHours,
    pendingHours: p.pendingHours,
    remaining: round2(remainingOf(p)),
    expireAt: p.expireAt ? fmtZoned(p.expireAt, 'YYYY-MM-DD', tz) : null,
  }))
  const remainingHours = round2(packages.reduce((sum, p) => sum + p.remaining, 0))

  return {
    fromDate,
    toDate,
    include: { interviewIds: pickedInterviews.ids },
    snapshot: {
      generatedAt: now.toISOString(),
      timezone: tz,
      from: fromStr,
      to: toStr,
      student: {
        id: st.id,
        name: st.name,
        studentNo: st.studentNo,
        nameAlt: st.nameAlt,
        subjectCategory: st.subjectCategory,
        targetUniversity: st.targetUniversity,
      },
      campus: st.campus,
      attendance: {
        sessions: expectedCount,
        recorded,
        unrecorded,
        attended,
        counts,
        rate: attRate,
        recordedRate: attRecordedRate,
      },
      homework: {
        due: hwDue,
        submitted: hwSubmitted,
        onTime: hwOnTime,
        late: hwLate,
        missing: hwMissing,
        upcoming: hwUpcoming,
        pendingGrade: hwPendingGrade,
        returned: hwReturned,
        avgRate: hwAvgRate,
        items: hwItems,
      },
      quiz: {
        count: quizItems.length,
        pendingGrade: quizPending,
        avgRate: quizAvgRate,
        items: quizItems,
      },
      exams,
      vip: {
        periodUsedHours,
        periodSessionCount: vipSessions.length,
        remainingHours,
        packages,
      },
      interviews: pickedInterviews.items,
    },
  }
}
