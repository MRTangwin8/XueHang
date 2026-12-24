import { RULES } from '../../dict'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { prisma } from '../../lib/prisma'
import { dayjs, DEFAULT_TZ, fmtZoned } from '../../lib/time'
import { assertCampus, campusLimit, type StaffPrincipal } from '../../plugins/auth'

type Range = { from?: string; to?: string }
type Filter = Range & { campusId?: number; q?: string; classIds?: number[] }
const day = 86400000
const date = (ms: number) => new Date(ms).toISOString().slice(0, 10)

function period(q: Range, now: Date, timezone: string) {
  const today = fmtZoned(now, 'YYYY-MM-DD', timezone)
  const year = Number(today.slice(0, 4)) - Number(today.slice(5) < '04-01')
  const from = q.from ?? `${year}-04-01`, to = q.to ?? `${year + 1}-03-31`
  const days = (Date.parse(to) - Date.parse(from)) / day + 1
  if (!(days >= 1 && days <= 400)) throw badRequest('请选择不超过 400 天的有效期间')
  const scaled = days < 300
  const target = (n: number) => scaled ? Math.ceil(n * days / 365) : n
  return { from, to, days, scaled, target: target(RULES.lessonHoursYear), weekTarget: target(RULES.lessonHoursWeeks), weekly: RULES.lessonHoursWeekly }
}

export function units(minutes: number, unit = RULES.residenceUnitMinutes, pause = RULES.lessonBreakMinutes) {
  return Math.max(0, Math.floor((minutes + pause) / (unit + pause)))
}

type Lesson = { id: number; classId: number; start: string; end: string; units: number; done: boolean;
  missing: boolean; outside: boolean; overlap: boolean }
const totals = () => ({ done: 0, planned: 0, total: 0 })
function add(t: ReturnType<typeof totals>, s: Lesson) {
  t[s.done ? 'done' : 'planned'] += s.units
  t.total += s.units
}

// 一次批量读取班级和课次。UTC 查询多留一天，再按各校区的本地开课日精确筛选。
export async function load(me: StaffPrincipal, q: Filter) {
  if (me.dataScope === 'SELF') throw forbidden('需要校区或全部数据范围')
  if (q.campusId) assertCampus(me, q.campusId)
  const limit = campusLimit(me), now = new Date()
  const range = period(q, now, DEFAULT_TZ)
  // 4 月 1 日附近，不同时区的默认学年可能相差一年。
  const margin = !q.from && ['03-31', '04-01', '04-02'].includes(fmtZoned(now, 'MM-DD')) ? 368 : 1
  const campusId = q.campusId ?? (limit ? { in: limit } : undefined)
  const groups = await prisma.classGroup.findMany({
    where: { deletedAt: null, campus: { deletedAt: null }, campusId, id: q.classIds && { in: q.classIds }, name: q.q ? { contains: q.q } : undefined },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, campusId: true, campus: { select: { name: true, timezone: true } },
      sessions: {
        where: { campusId, kind: 'CLASS', status: { not: 'CANCELLED' },
          startAt: { gte: new Date(Date.parse(range.from) - margin * day), lt: new Date(Date.parse(range.to) + (margin + 1) * day) } },
        select: { id: true, startAt: true, endAt: true, _count: q.classIds ? { select: { attendances: true } } : false },
        orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      } },
  })
  if (q.classIds && groups.length !== q.classIds.length) throw notFound('班级不存在')
  const classes = [], lessons: (Lesson & { timestamp: number; until: number })[] = []
  const formatters = new Map<string, Intl.DateTimeFormat>()
  const periods = new Map<string, ReturnType<typeof period>>()
  const reference = groups.find(g => g.campusId === me.campusId) ?? groups[0]
  const selectedPeriod = period(q, now, reference?.campus.timezone ?? DEFAULT_TZ)
  for (const g of groups) {
    const tz = g.campus.timezone
    const p = q.classIds ? selectedPeriod : periods.get(tz) ?? period(q, now, tz)
    periods.set(tz, p)
    let fmt = formatters.get(tz)
    if (!fmt) {
      fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23' })
      formatters.set(tz, fmt)
    }
    const stats = totals()
    let last = -Infinity, count = 0
    for (const s of g.sessions) {
      const start = fmt.format(s.startAt), d = start.slice(0, 10)
      if (d < p.from || d > p.to) continue
      const timestamp = +s.startAt, until = +s.endAt, done = until < +now
      const n = units((until - timestamp) / 60000)
      if (timestamp >= last) {
        stats[done ? 'done' : 'planned'] += n
        stats.total += n
        last = until
        count++
      }
      if (!q.classIds) continue
      const end = fmt.format(s.endAt)
      lessons.push({ id: s.id, classId: g.id, timestamp, until, start: start.slice(0, 16), end: end.slice(0, 16), units: n, done,
        missing: done && !s._count.attendances, overlap: false,
        outside: start.slice(11) < '08:00:00' || end > `${d} 18:00:00` || (end === `${d} 18:00:00` && until % 1000 !== 0) })
    }
    if (count || q.classIds) classes.push({ id: g.id, name: g.name, campusId: g.campusId, campus: g.campus.name, timezone: tz, ...stats })
  }
  return { classes, lessons, period: selectedPeriod }
}

export function summarize({ classes, lessons, period: p }: Awaited<ReturnType<typeof load>>) {
  type Week = ReturnType<typeof totals> & { from: string; to: string; partial: boolean; dates: Set<string> }
  const weeks: Week[] = [], months = new Map<string, ReturnType<typeof totals>>()
  const first = Date.parse(p.from), monday = first - (dayjs.utc(first).isoWeekday() - 1) * day
  for (let i = monday; i <= Date.parse(p.to); i += 7 * day) {
    const from = date(Math.max(first, i)), to = date(Math.min(Date.parse(p.to), i + 6 * day))
    weeks.push({ from, to, partial: Date.parse(to) - Date.parse(from) < 6 * day, dates: new Set<string>(), ...totals() })
  }
  for (let i = 0; i < p.days; i++) {
    const key = date(first + i * day).slice(0, 7)
    if (!months.has(key)) months.set(key, totals())
  }
  const sum = totals(), counts = { missing: 0, short: 0, outside: 0, overlap: 0 }
  const outsideIds: number[] = []
  let last = -Infinity
  const sessions = lessons.sort((a, b) => a.timestamp - b.timestamp || a.id - b.id).map(({ timestamp, until, ...s }) => {
    s.overlap = timestamp < last
    if (s.missing) counts.missing++
    if (!s.units) counts.short++
    if (s.outside) {
      counts.outside++
      if (outsideIds.length < 50) outsideIds.push(s.id)
    }
    if (s.overlap) counts.overlap++
    else {
      last = until
      const d = s.start.slice(0, 10), week = weeks[Math.floor((Date.parse(d) - monday) / (7 * day))]
      week.dates.add(d)
      add(week, s); add(months.get(d.slice(0, 7))!, s); add(sum, s)
    }
    return s
  })
  const weekly = weeks.map(({ dates, ...w }) => ({ ...w, days: dates.size, empty: !dates.size,
    low: !w.partial && !!dates.size && w.total < p.weekly }))
  const weekCount = weekly.filter(w => w.total > 0).length
  const average = weekCount ? +(sum.total / weekCount).toFixed(2) : 0
  return { ...p, ...sum, classes, weekCount, average, gap: Math.max(0, p.target - sum.total),
    weekGap: Math.max(0, p.weekTarget - weekCount), averageGap: Math.max(0, +(p.weekly - average).toFixed(2)),
    weeks: weekly, months: Array.from(months, ([month, m]) => ({ month, ...m })), counts, outsideIds, sessions }
}
