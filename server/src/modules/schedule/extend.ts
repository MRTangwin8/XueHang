/**
 * 班课按周自动续排：对每个「进行中」的班课，按它最近四周的上课规律（星期、时间、教室、老师）
 * 往后补齐课次，保证未来 N 周都有课。
 *
 * - 只处理班课（VIP 课时包涉及课时账本，不自动续排）；状态改为「已结课」的班课不再续排。
 * - 单独改过的课次（临时调课）和已改规则的旧组不算规律；隔周、是否避开节假日按原来的重复规则。
 * - 只往今天之后补，不补过去的空档；同一班课在同一时刻已有课次（含已取消的）时跳过，重复运行不会重复排。
 * - 与已有课次在教室或老师上冲突的时段直接跳过，不强制排入。
 * - 班课设置了起止日期且结束日期早于续排到的日期时，把结束日期顺延到最后一节课。
 *
 * 调用方：后台「业务规则 → 排课看板 → 班课按周自动续排」（定时任务），以及命令行
 *   node --import tsx scripts/extend-classes.ts --weeks 12
 */
import { RULES } from '../../dict'
import { withLock } from '../../lib/lock'
import { inPeriod, periods } from '../../lib/membership'
import { holidays } from '../../lib/holidays'
import { prisma } from '../../lib/prisma'
import { DEFAULT_TZ, dayjs } from '../../lib/time'
import { findConflicts, localParts, round2, zoned } from './service'

export interface ExtendResult {
  classes: number
  created: number
  skippedConflicts: number
}

interface Pattern {
  /** 最近出现的次数 */
  count: number
  interval: number
  skipHolidays: boolean
  seriesId: number | null
  weekday: number
  startTime: string
  endTime: string
  roomId: number | null
  teacherId: number | null
  hours: number
  title: string
  /** 该规律最近一次上课的日期（校区时区） */
  lastDate: string
  /** 重复课已经排到哪天：这天及以前的不再补（最后一节可能单独改到了别的日子，或已删除） */
  doneUntil: string
}

export async function extendWeeklyClasses(weeks: number, log: (msg: string) => void = () => undefined, automatic = false): Promise<ExtendResult> {
  const result: ExtendResult = { classes: 0, created: 0, skippedConflicts: 0 }
  if (weeks <= 0) return result
  const off = await holidays()
  const groups = await prisma.classGroup.findMany({
    // 学期制的开讲科目按学期时间割生成课次，不参与按周续排
    where: { deletedAt: null, status: 'ACTIVE', section: null },
    select: { id: true, name: true, campusId: true, endDate: true, campus: { select: { timezone: true, deletedAt: true } } },
  })
  for (const g of groups) {
    if (g.campus.deletedAt) continue
    const tz = g.campus.timezone || DEFAULT_TZ
    const regular = { classGroupId: g.id, kind: 'CLASS', status: { not: 'CANCELLED' }, detached: false, OR: [{ seriesId: null }, { series: { ended: false } }] }
    const latest = await prisma.session.findFirst({
      where: regular,
      orderBy: { startAt: 'desc' },
      select: { startAt: true },
    })
    if (!latest) continue
    // 最近四周的课次 → 每周固定的上课规律；间隔更长的重复课（最多 8 周）回看一个间隔
    const recent = await prisma.session.findMany({
      where: { ...regular, startAt: { gte: new Date(latest.startAt.getTime() - 55 * 86_400_000), lte: latest.startAt } },
      orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      select: { id: true, updatedAt: true, startAt: true, endAt: true, roomId: true, teacherId: true, hours: true, title: true, seriesId: true, series: { select: { interval: true, skipHolidays: true, endDate: true } } },
    })
    const patterns = new Map<string, Pattern>()
    for (const s of recent) {
      if (latest.startAt.getTime() - s.startAt.getTime() >= Math.max(4, s.series?.interval ?? 1) * 7 * 86_400_000) continue
      const a = localParts(s.startAt, tz)
      const b = localParts(s.endAt, tz)
      if (a.date !== b.date) continue // 跨天的课次不按周续排
      const key = [a.weekday, a.time, b.time, s.roomId ?? '', s.teacherId ?? ''].join('|')
      if (!s.seriesId && patterns.get(key)?.seriesId) continue // 同一时段的补课不改变原来的间隔
      patterns.set(key, {
        interval: s.series?.interval ?? 1, skipHolidays: s.series?.skipHolidays ?? true, seriesId: s.seriesId, weekday: a.weekday, startTime: a.time, endTime: b.time, roomId: s.roomId, teacherId: s.teacherId,
        hours: s.hours, title: s.title || g.name, lastDate: a.date, doneUntil: s.series?.endDate ?? '',
        count: (patterns.get(key)?.count ?? 0) + 1,
      })
    }
    // 从某一周起换了教室或老师：旧规律该上的那次已经被新规律取代，只按一条续排。
    // 手动排的课只改了一次时当作临时代课 / 换教室，仍按原来的续排；隔周交替上课的两条规律互不取代。
    for (const [oldKey, old] of patterns) for (const [newKey, now] of patterns) {
      if (!patterns.has(oldKey)) break
      if (old.weekday !== now.weekday || old.startTime !== now.startTime || old.endTime !== now.endTime) continue
      if (dayjs.utc(old.lastDate).add(7 * old.interval, 'day').format('YYYY-MM-DD') > now.lastDate) continue
      patterns.delete(now.seriesId || now.count > 1 ? oldKey : newKey)
    }
    if (!patterns.size) continue

    const today = dayjs().tz(tz).format('YYYY-MM-DD')
    const horizon = dayjs.utc(today).add(weeks * 7, 'day')
    const planned: { pattern: Pattern; startAt: Date; endAt: Date }[] = []
    for (const p of patterns.values()) {
      let d = dayjs.utc(p.lastDate).add(7 * p.interval, 'day')
      while (d.format('YYYY-MM-DD') < today) d = d.add(7 * p.interval, 'day')
      for (; !d.isAfter(horizon); d = d.add(7 * p.interval, 'day')) {
        const date = d.format('YYYY-MM-DD')
        if (date <= p.doneUntil || (p.skipHolidays && off.has(date))) continue
        planned.push({ pattern: p, startAt: zoned(date, p.startTime, tz), endAt: zoned(date, p.endTime, tz) })
      }
    }
    if (!planned.length) continue

    let made = 0
    let lastEnd: Date | null = null
    await withLock('schedule', async (tx) => {
      if (automatic && RULES.classAutoExtendWeeks !== weeks) return
      const current = await tx.classGroup.findFirst({ where: { id: g.id, deletedAt: null, status: 'ACTIVE', section: null,
        campusId: g.campusId, campus: { deletedAt: null, timezone: g.campus.timezone } }, select: { endDate: true } })
      if (!current) return
      // 扫描后有人调课、换教室或取消时，留到下一轮按新规律续排。
      const live = await tx.session.findMany({ where: { ...regular, startAt: { gte: recent[0]!.startAt } },
        orderBy: [{ startAt: 'asc' }, { id: 'asc' }], select: { id: true, updatedAt: true } })
      if (live.length !== recent.length || live.some((s, i) => s.id !== recent[i]!.id || +s.updatedAt !== +recent[i]!.updatedAt)) return
      const rooms = new Set((await tx.room.findMany({ where: { campusId: g.campusId, active: true }, select: { id: true } })).map(r => r.id))
      const activeSeries = new Set((await tx.sessionSeries.findMany({ where: { ended: false, sessions: { some: { classGroupId: g.id } } }, select: { id: true } })).map(r => r.id))
      // 已有课次（同一班课同一开始时刻）不重复排；教务取消掉的那一节也不补回来
      const existing = await tx.session.findMany({
        where: { classGroupId: g.id, startAt: { in: planned.map((x) => x.startAt) } },
        select: { startAt: true },
      })
      const taken = new Set(existing.map((s) => s.startAt.getTime()))
      const todo = planned.filter((x) => !taken.has(x.startAt.getTime()))
      const conflicts = await findConflicts(tx, todo.map((x) => ({ classGroupId: g.id, roomId: x.pattern.roomId, teacherId: x.pattern.teacherId, startAt: x.startAt, endAt: x.endAt })))
      // 同一批之间也可能互相冲突（两个规律落在同一教室同一时段）：按时间顺序逐个占用
      const members = await periods(tx, { classGroupIds: [g.id], excludeDeleted: true })
      const busy: { roomId: number | null; teacherId: number | null; start: number; end: number; ids: Set<number> }[] = []
      const order = todo.map((x, i) => ({ x, c: conflicts[i] })).sort((a, b) => a.x.startAt.getTime() - b.x.startAt.getTime())
      for (const { x, c } of order) {
        if (x.startAt <= new Date() || (x.pattern.seriesId && !activeSeries.has(x.pattern.seriesId))) continue
        if (x.pattern.roomId ? !rooms.has(x.pattern.roomId) : RULES.sessionRoomRequired) {
          log(`「${g.name}」跳过 ${localParts(x.startAt, tz).date}：教室不可用或未选择教室`)
          continue
        }
        const s = x.startAt.getTime(), e = x.endAt.getTime()
        const ids = members.filter(p => inPeriod(p, x)).map(p => p.studentId)
        const clash = busy.some((o) => o.start < e && s < o.end && ((x.pattern.roomId && o.roomId === x.pattern.roomId) || (x.pattern.teacherId && o.teacherId === x.pattern.teacherId) || ids.some(id => o.ids.has(id))))
        if (c.length || clash) {
          result.skippedConflicts++
          continue
        }
        busy.push({ roomId: x.pattern.roomId, teacherId: x.pattern.teacherId, start: s, end: e, ids: new Set(ids) })
        await tx.session.create({
          data: {
            campusId: g.campusId, kind: 'CLASS', title: x.pattern.title, roomId: x.pattern.roomId, teacherId: x.pattern.teacherId,
            classGroupId: g.id, seriesId: x.pattern.seriesId, startAt: x.startAt, endAt: x.endAt, hours: round2(x.pattern.hours), status: 'SCHEDULED', note: '按周自动续排',
          },
        })
        if (x.pattern.seriesId) {
          const endDate = localParts(x.startAt, tz).date
          await tx.sessionSeries.updateMany({ where: { id: x.pattern.seriesId, endDate: { lt: endDate } }, data: { endDate } })
        }
        made++
        if (!lastEnd || x.endAt > lastEnd) lastEnd = x.endAt
      }
      if (lastEnd && current.endDate) {
        const endDate = new Date(localParts(lastEnd, tz).date)
        if (endDate > current.endDate) await tx.classGroup.update({ where: { id: g.id }, data: { endDate } })
      }
    })
    if (made) {
      result.classes++
      result.created += made
      log(`「${g.name}」续排 ${made} 节`)
    }
  }
  return result
}
