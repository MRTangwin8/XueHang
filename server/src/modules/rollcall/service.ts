import { RULES } from '../../dict'
import { inPeriod, periods } from '../../lib/membership'
import { prisma, type Tx } from '../../lib/prisma'
import { dayjs, fmtZoned, zonedDateTime } from '../../lib/time'
import { attendanceEligibility, groupPeriods } from '../../lib/attslots'
import { hasPerm, scopeWhere, type StaffPrincipal } from '../../plugins/auth'
import { offsetMonth } from '../learning/residence'
import { sessionScope } from '../service/attendance'

type Filter = { month?: string; campusId?: number; teacherId?: number; sessionId?: number }
type Student = { id: number; enrolledAt: Date | null; campus: { timezone: string } }
export const reviewPath = '/service/attendance/review'
export const recipientKey = (id: number) => `rollcall.recipient.${id}`

export async function review(me: StaffPrincipal, q: Filter, now = new Date(), db: Tx = prisma, student?: Student) {
  const campuses = await db.campus.findMany({ where: { deletedAt: null, id: q.campusId }, select: { id: true, timezone: true } })
  const windows = campuses.map(c => {
    const tz = student?.campus.timezone ?? c.timezone
    const month = q.month ?? fmtZoned(now, 'YYYY-MM', tz)
    const gte = zonedDateTime((q.month ?? offsetMonth(month, -1)) + '-01', '00:00', tz)
    const lt = zonedDateTime(offsetMonth(month, 1) + '-01', '00:00', tz)
    return { campusId: c.id, startAt: { gte, lt, lte: now } }
  })
  const studentPeriods = student && await periods(db, { studentIds: [student.id], from: windows[0]?.startAt.gte })
  const sessions = await db.session.findMany({ where: {
    id: q.sessionId, status: { not: 'CANCELLED' }, endAt: student ? undefined : { lte: now },
    AND: [student && me.identity !== 'TEACHER' ? scopeWhere(me) : sessionScope(me),
      { teacherId: q.teacherId }, { OR: windows }],
    OR: [{ kind: 'CLASS', classGroup: { deletedAt: null }, classGroupId: studentPeriods && { in: studentPeriods.map(p => p.classGroupId) } },
      ...(RULES.residenceEnabled && RULES.residenceIncludeVip ? [{ kind: 'VIP', ...scopeWhere(me), vipPackage: { deletedAt: null, studentId: student?.id, student: { deletedAt: null, ...scopeWhere(me) } } }] : [])],
  }, select: {
    id: true, title: true, campusId: true, startAt: true, endAt: true, status: true, campus: { select: { timezone: true, name: true } },
    teacher: { select: { id: true, name: true, staffNo: true } }, classGroup: { select: { id: true, name: true } },
    vipPackage: { select: { id: true, studentId: true, student: { select: { name: true } } } }, attendances: { select: { studentId: true } },
    rollCallReminder: { select: { count: true, remindedAt: true } },
  }, orderBy: { startAt: 'asc' } })
  if (!sessions.length) return []
  const classGroupIds = [...new Set(sessions.flatMap(s => s.classGroup ? [s.classGroup.id] : []))]
  const links = studentPeriods ?? await periods(db, { classGroupIds, from: sessions[0]!.startAt })
  const active = new Map((await db.student.findMany({ where: { id: { in: [...new Set(links.map(l => l.studentId))] }, deletedAt: null }, select: { id: true, name: true } })).map(s => [s.id, s.name]))
  const keys = sessions.filter(s => s.rollCallReminder).map(s => recipientKey(s.id))
  const recipients = new Map<string, string>()
  for (let i = 0; i < keys.length; i += 500) {
    for (const r of await db.setting.findMany({ where: { key: { in: keys.slice(i, i + 500) } } })) recipients.set(r.key, r.value)
  }
  const byClass = groupPeriods(links.filter(l => active.has(l.studentId)), l => l.classGroupId)
  const eligible = await attendanceEligibility(db, [...active.keys(), ...sessions.flatMap(s => s.vipPackage ? [s.vipPackage.studentId] : [])])
  const enrolled = student?.enrolledAt && fmtZoned(student.enrolledAt, 'YYYY-MM-DD', student.campus.timezone)
  return sessions.flatMap(s => {
    const marked = new Set(s.attendances.map(a => a.studentId))
    const missing = new Set<number>()
    if (s.classGroup) {
      for (const l of byClass.get(s.classGroup.id) ?? []) if (!marked.has(l.studentId) && inPeriod(l, s) && eligible(l.studentId, s)) missing.add(l.studentId)
    } else if (s.vipPackage && !marked.has(s.vipPackage.studentId) && eligible(s.vipPackage.studentId, s)) missing.add(s.vipPackage.studentId)
    if (student && (!missing.has(student.id) || (enrolled && fmtZoned(s.startAt, 'YYYY-MM-DD', student.campus.timezone) < enrolled))) return []
    const tz = s.campus.timezone, reminder = recipients.get(recipientKey(s.id)) === String(s.teacher?.id) ? s.rollCallReminder : null
    return [{ id: s.id, key: s.classGroup ? 'C' + s.classGroup.id : 'V' + s.vipPackage!.id,
      name: s.classGroup?.name ?? s.title, campusId: s.campusId, campus: s.campus.name, teacher: s.teacher,
      time: fmtZoned(s.startAt, 'YYYY-MM-DD HH:mm', tz), confirmed: s.status === 'CONFIRMED',
      recorded: marked.size, missing: missing.size, count: reminder?.count ?? 0,
      missingNames: [...missing].map(id => active.get(id) ?? s.vipPackage?.student.name),
      canRollCall: !me.readOnly && hasPerm(me, 'attendance.manage') && (hasPerm(me, 'schedule.edit') || s.teacher?.id === me.id),
      canView: hasPerm(me, 'schedule.view') || (hasPerm(me, 'schedule.own') && s.teacher?.id === me.id),
      remindedAt: reminder?.remindedAt ?? null, cooldownMs: reminder ? Math.max(0, +reminder.remindedAt + 600000 - +now) : 0,
      last: reminder && fmtZoned(reminder.remindedAt, 'YYYY-MM-DD HH:mm', tz),
      yesterday: !!reminder && fmtZoned(reminder.remindedAt, 'YYYY-MM-DD', tz) === dayjs(now).tz(tz).subtract(1, 'day').format('YYYY-MM-DD'),
      cooling: !!reminder && +now - +reminder.remindedAt < 600000 }]
  })
}

export function summarize(rows: Awaited<ReturnType<typeof review>>) {
  const groups = new Map<string, { key: string; name: string; campus: string; expected: number; recorded: number; missing: number; teachers: string[]; sessions: typeof rows }>()
  for (const r of rows) {
    if (!groups.has(r.key)) groups.set(r.key, { key: r.key, name: r.name, campus: r.campus, expected: 0, recorded: 0, missing: 0, teachers: [], sessions: [] })
    const g = groups.get(r.key)!
    g.expected += r.recorded + r.missing
    g.recorded += r.recorded
    g.missing += r.missing
    if (r.teacher && !g.teachers.includes(r.teacher.name)) g.teachers.push(r.teacher.name)
    if (r.missing || (r.recorded && !r.confirmed)) g.sessions.push(r)
  }
  return [...groups.values()].filter(g => g.sessions.length)
}
