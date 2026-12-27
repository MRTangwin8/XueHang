import { RULES } from '../../dict'
import { prisma, type Tx } from '../../lib/prisma'
import { dayjs, fmtZoned, zonedDateTime } from '../../lib/time'
import { attendanceEligibility, ATTENDED_STATUSES, isExpected } from '../../lib/attslots'
import { periods } from '../../lib/membership'

export const offsetMonth = (month: string, delta: number) => dayjs.utc(month + '-01').add(delta, 'month').format('YYYY-MM')
export const dateOnly = (d?: Date | null) => d?.toISOString().slice(0, 10) ?? null
export function remaining(d: Date | null | undefined, now: Date, tz: string) {
  return d ? dayjs.utc(dateOnly(d)).diff(dayjs.utc(fmtZoned(now, 'YYYY-MM-DD', tz)), 'day') : null
}

function empty(month: string) {
  return { month, expected: 0, attended: 0, leave: 0, missing: 0, late: 0, early: 0, absent: 0, present: 0, excused: 0, rate: null as number | null }
}
export type Monthly = ReturnType<typeof empty>
export function aggregate(rows: Monthly[]) {
  const expected = rows.reduce((n, r) => n + r.expected, 0)
  const attended = rows.reduce((n, r) => n + r.attended, 0)
  return expected ? 100 * attended / expected : null
}

type Learner = { id: number; enrolledAt: Date | null; leftAt?: Date | null }
export type Lesson = { id: number; campusId: number; teacherId: number | null; time: string; title: string; classId: number | null; group: string; mark: string | null; minutes: number; pending: boolean }
export async function historyMonths(s: Learner, tz: string, month: string, now: Date) {
  const first = await prisma.session.findFirst({
    where: { startAt: { lte: now }, status: { not: 'CANCELLED' }, OR: [
      { kind: 'CLASS', attendances: { some: { studentId: s.id } } },
      ...(s.enrolledAt ? [] : (await periods(prisma, { studentIds: [s.id] }))
        .map(l => ({ kind: 'CLASS', classGroup: { deletedAt: null }, classGroupId: l.classGroupId, endAt: { gt: l.startAt }, startAt: { lt: l.endAt ?? undefined, lte: now } }))),
      ...(RULES.residenceIncludeVip ? [{ kind: 'VIP', vipPackage: { studentId: s.id, deletedAt: null }, ...(s.enrolledAt && { attendances: { some: { studentId: s.id } } }) }] : [])
    ] }, orderBy: { startAt: 'asc' }, select: { startAt: true }
  })
  const start = first && (!s.enrolledAt || first.startAt < s.enrolledAt) ? first.startAt : s.enrolledAt ?? now
  const saved = await prisma.attendanceMonth.findFirst({ where: { rows: { some: { studentId: s.id } } }, orderBy: { month: 'asc' }, select: { month: true } })
  const earliest = [fmtZoned(start, 'YYYY-MM', tz), saved?.month ?? month].sort()[0]!
  return Math.max(1, dayjs.utc(month + '-01').diff(dayjs.utc(earliest + '-01'), 'month') + 1)
}

// 同校区批量读取课次和在班时间；不将未来课程计入分母。迟到、早退按自然月合并折算。
export async function attendance(students: Learner[], tz: string, month: string, count: number, now: Date, db: Tx = prisma, evidence?: Map<number, Lesson[]>): Promise<Map<number, Monthly[]>> {
  if (students.length > 200) {
    const result = new Map<number, Monthly[]>()
    for (let i = 0; i < students.length; i += 200) {
      const batch = await attendance(students.slice(i, i + 200), tz, month, count, now, db, evidence)
      for (const [id, rows] of batch) result.set(id, rows)
    }
    return result
  }
  const first = offsetMonth(month, 1 - count)
  const from = zonedDateTime(first + '-01', '00:00', tz)
  const until = zonedDateTime(offsetMonth(month, 1) + '-01', '00:00', tz)
  const ids = students.map(s => s.id)
  const result = new Map(students.map(s => [s.id, Array.from({ length: count }, (_, i) => empty(offsetMonth(month, -i)))]))
  if (!ids.length) return result
  const links = await periods(db, { studentIds: ids, from, to: until })
  const eligible = await attendanceEligibility(db, ids)
  const groups = new Map<number, typeof links>()
  for (const l of links) {
    if (!groups.has(l.classGroupId)) groups.set(l.classGroupId, [])
    groups.get(l.classGroupId)!.push(l)
  }
  const enrolled = new Map(students.map(s => [s.id, s.enrolledAt ? fmtZoned(s.enrolledAt, 'YYYY-MM-DD', tz) : '']))
  const sessions = await db.session.findMany({
    where: {
      startAt: { gte: from, lt: until, lte: now }, status: { not: 'CANCELLED' }, OR: [
        { kind: 'CLASS', classGroup: { deletedAt: null, memberships: { some: { studentId: { in: ids } } } } },
        { kind: 'CLASS', attendances: { some: { studentId: { in: ids } } } },
        ...(RULES.residenceIncludeVip ? [{ kind: 'VIP', vipPackage: { deletedAt: null, studentId: { in: ids } } }] : []),
      ]
    }, orderBy: [{ startAt: 'asc' }, { id: 'asc' }], select: {
      id: true, campusId: true, teacherId: true, title: true, status: true, classGroup: { select: { name: true, deletedAt: true } },
      startAt: true, endAt: true, classGroupId: true, kind: true, vipPackage: { select: { studentId: true } },
      attendances: { where: { studentId: { in: ids } }, select: { studentId: true, status: true } }
    }
  })
  for (const s of sessions) {
    const time = fmtZoned(s.startAt, 'YYYY-MM-DD HH:mm', tz), date = time.slice(0, 10)
    const index = dayjs.utc(month + '-01').diff(dayjs.utc(date.slice(0, 7) + '-01'), 'month')
    const units = Math.max(1, Math.floor((+s.endAt - +s.startAt) / 60000 / RULES.residenceUnitMinutes))
    const marks = new Map(s.attendances.map(a => [a.studentId, a.status]))
    const roster = s.kind === 'VIP' ? [{ studentId: s.vipPackage!.studentId, startAt: s.startAt, endAt: null }] : groups.get(s.classGroupId!) ?? []
    const participants = new Set<number>(s.kind === 'CLASS' ? marks.keys() : [])
    for (const member of roster) {
      const id = member.studentId
      if (!marks.has(id) && (s.classGroup?.deletedAt || !eligible(id, s))) continue
      if (isExpected(marks.has(id), member, s) && (marks.has(id) || date >= enrolled.get(id)!)) participants.add(id)
    }
    for (const studentId of participants) {
      const r = result.get(studentId)![index]!
      r.expected += units
      const mark = marks.get(studentId)
      if (evidence) {
        if (!evidence.has(studentId)) evidence.set(studentId, [])
        evidence.get(studentId)!.push({ id: s.id, campusId: s.campusId, teacherId: s.teacherId, time, title: s.title,
          classId: s.classGroupId, group: s.classGroup?.name ?? 'VIP', minutes: (+s.endAt - +s.startAt) / 60000, mark: mark ?? null, pending: s.status !== 'CONFIRMED' })
      }
      if (!mark) r.missing++
      else if (mark === 'LEAVE') { r.leave += units; r.excused++ }
      else if (mark === 'LATE') r.late++
      else if (mark === 'EARLY_LEAVE') r.early++
      else if (mark === 'ABSENT') r.absent++
      else if (mark === 'PRESENT') r.present++
      if (mark && (ATTENDED_STATUSES.has(mark) || (mark === 'LEAVE' && RULES.residenceLeaveCounts))) r.attended += units
    }
  }
  for (const rows of result.values()) for (const r of rows) {
    if (RULES.residenceLateRule) r.attended -= Math.floor((r.late + r.early) / RULES.residenceLateRule)
    r.rate = aggregate([r])
  }
  return result
}
