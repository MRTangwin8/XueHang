import type { Repeat, SessionItem } from './api'

/** 只改现有课次时走范围更新，不按重复规则重新生成。 */
export function needsRepeat(series: SessionItem['series'], rule: Omit<Repeat, 'end'> & { mode: string; until: string }, date: string) {
  return !series || rule.mode !== 'UNTIL' || rule.until !== (series.endDate < date ? date : series.endDate)
    || rule.interval !== series.interval || rule.weekdays.join(',') !== series.weekdays || rule.skipHolidays !== series.skipHolidays
    || !!(rule.includeDates.length || rule.excludeDates.length || rule.forceDates.length)
}
