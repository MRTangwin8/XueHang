import type { Tx } from './prisma'
import { startOfZonedDay } from './time'

// 离校按学生所在校区的当天零点生效；已有点名始终允许更正。出勤统计沿用原分母。
export async function attendanceEligibility(db: Tx, ids: number[]) {
  const left = new Map<number, Date>()
  const unique = [...new Set(ids)]
  for (let i = 0; i < unique.length; i += 500) {
    const rows = await db.student.findMany({ where: { id: { in: unique.slice(i, i + 500) }, leftAt: { not: null } },
      select: { id: true, leftAt: true, campus: { select: { timezone: true } } } })
    for (const s of rows) left.set(s.id, startOfZonedDay(s.leftAt!, s.campus.timezone))
  }
  return (id: number, session: { startAt: Date }, recorded = false) => recorded || !left.has(id) || session.startAt < left.get(id)!
}

export type Period = { startAt: Date; endAt: Date | null }
export const inPeriod = (p: Period, s: { startAt: Date; endAt: Date }) => +s.endAt > +p.startAt && (!p.endAt || +s.startAt < +p.endAt)

export const ATTENDED_STATUSES = new Set(['PRESENT', 'LATE', 'EARLY_LEAVE'])

// 旧名单无法还原时仍保留已有点名；多次进出同一班按课次只算一次。
export function isExpected(hasRecord: boolean, member: Period | Period[] | undefined | null, session: { startAt: Date; endAt: Date }): boolean {
  return hasRecord || !!member && (Array.isArray(member) ? member.some(p => inPeriod(p, session)) : inPeriod(member, session))
}

export function groupPeriods<T extends Period, K>(rows: T[], key: (row: T) => K) {
  const map = new Map<K, T[]>()
  for (const row of rows) {
    const k = key(row)
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(row)
  }
  return map
}
