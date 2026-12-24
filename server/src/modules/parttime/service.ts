export type Shift = { date: string; startMin: number; endMin: number; breakMinutes: number; breakNext: number }
export type Range = { fromOn: string; toOn: string }
export type Policy = {
  today: string; weekly: number; daily: number; vacations: Range[]; status?: string | null
  workPermit?: boolean; permitAt?: string | null; expires?: string | null; left?: string | null; suspended?: boolean
  changes: { type: string; effectiveOn: string | null; endOn: string | null }[]
}
type Kind = 'WEEK' | 'DAY' | 'CHECK' | 'PERMIT'
type Point = { kind: Kind; minutes: number }
export type Interval = Point & Range & { peakOn: string }
export const plus = (date: string, days: number) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10)
export const overlaps = (a: Range, b: Range) => a.fromOn <= b.toOn && b.fromOn <= a.toOn
export const limited = (p: Policy) => !p.status || ['留学', '家族滞在'].includes(p.status)
export const holiday = (p: Policy, d: string) => p.status === '留学' && p.vacations.some(v => v.fromOn <= d && d <= v.toOn)
export function permit(p: Policy, d: string) {
  if (!p.status && p.workPermit == null) return 'UNKNOWN'
  if (p.expires && p.expires < d) return 'EXPIRED'
  if (!p.workPermit || (p.permitAt && p.permitAt > d) || (p.left && d > p.left)) return 'NONE'
  if (p.suspended && !p.changes.length && d >= p.today) return 'NONE'
  for (const c of p.changes) {
    const start = c.effectiveOn
    if (c.type !== 'LEAVE' || !start || start > d || (c.endOn && c.endOn < d)) continue
    if (!p.changes.some(r => r.type === 'RETURN' && r.effectiveOn && r.effectiveOn >= start && r.effectiveOn <= d)) return 'NONE'
  }
  return 'VALID'
}
export function split(s: Shift) {
  return [Math.min(1440, s.endMin) - s.startMin - s.breakMinutes, Math.max(0, s.endMin - 1440) - s.breakNext] as const
}
export function collision(a: Shift, b: Shift) {
  const delta = (Date.parse(b.date) - Date.parse(a.date)) / 60000
  return a.startMin < delta + b.endMin && delta + b.startMin < a.endMin
}
export function calculate(shifts: Shift[], p: Policy, from: string, to: string) {
  const totals = new Map<string, number>(), invalid = new Map<string, number>()
  for (const s of shifts) {
    const [a, b] = split(s), next = plus(s.date, 1)
    totals.set(s.date, (totals.get(s.date) ?? 0) + a)
    totals.set(next, (totals.get(next) ?? 0) + b)
    if (limited(p) && permit(p, s.date) !== 'VALID') invalid.set(s.date, (invalid.get(s.date) ?? 0) + a + b)
  }
  const days = [], window: { minutes: number; vacation: boolean }[] = []
  for (let date = plus(from, -6); date <= to; date = plus(date, 1)) {
    const minutes = totals.get(date) ?? 0, vacation = holiday(p, date)
    window.push({ minutes, vacation })
    if (window.length > 7) window.shift()
    if (date < from) continue
    const total = window.reduce((n, d) => n + d.minutes, 0)
    const regular = window.reduce((n, d) => n + (d.vacation ? 0 : d.minutes), 0)
    const flags: Point[] = []
    if (limited(p)) {
      if (regular > p.weekly) flags.push({ kind: 'WEEK', minutes: regular })
      else if ((regular > 0 && total > regular && total > p.weekly) || (window.every(d => d.vacation) && total > 2400)) flags.push({ kind: 'CHECK', minutes: total })
      if (vacation && minutes > p.daily) flags.push({ kind: 'DAY', minutes })
      if (invalid.has(date)) flags.push({ kind: 'PERMIT', minutes: invalid.get(date)! })
    }
    days.push({ date, minutes, vacation, total, regular, flags })
  }
  return days
}
export function intervals(days: ReturnType<typeof calculate>) {
  const result: Interval[] = [], last = new Map<Kind, Interval>()
  for (const { date, flags } of days) for (const point of flags) {
    const row = last.get(point.kind), sum = point.kind === 'PERMIT'
    if (!row || plus(row.toOn, sum ? 31 : 7) < date) {
      const item = { ...point, fromOn: date, toOn: date, peakOn: date }
      result.push(item)
      last.set(point.kind, item)
    } else {
      row.toOn = date
      if (sum) row.minutes += point.minutes
      else if (row.minutes < point.minutes) Object.assign(row, { peakOn: date, minutes: point.minutes })
    }
  }
  return result
}
