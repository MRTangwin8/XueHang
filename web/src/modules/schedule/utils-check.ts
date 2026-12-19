/** 老师签到 / 签退的时间窗口（与后端一致：上课前 1 小时起可签到，下课后 6 小时内可签退） */
import type { SessionItem } from './api'

type S = Pick<SessionItem, 'status' | 'startAt' | 'endAt' | 'checkInAt' | 'checkOutAt'>
export const canCheckIn = (s: S, now = Date.now()) =>
  s.status !== 'CANCELLED' && !s.checkInAt && now >= new Date(s.startAt).getTime() - 3_600_000 && now <= new Date(s.endAt).getTime()
export const canCheckOut = (s: S, now = Date.now()) =>
  s.status !== 'CANCELLED' && !!s.checkInAt && !s.checkOutAt && now <= new Date(s.endAt).getTime() + 6 * 3_600_000
