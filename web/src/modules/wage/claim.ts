import type { WageClaim } from '../service/api'

export function claimDetail(row: WageClaim, time: (value: string) => string, sessionLabel: string) {
  const start = row.startAt ?? row.session?.startAt
  const end = row.endAt ?? row.session?.endAt
  return [start && end ? `${time(start)}–${time(end)}` : '', row.content,
    row.sessionId ? `${sessionLabel} #${row.sessionId} ${row.session?.title ?? ''}` : ''].filter(Boolean).join(' · ')
}
