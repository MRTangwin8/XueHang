/** 老师签到 / 签退的时间窗口（与后端一致：上课前 1 小时起可签到，下课后 6 小时内可签退） */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { tz } from '@/utils/time'
import type { SessionItem } from './api'

type S = Pick<SessionItem, 'status' | 'startAt' | 'endAt' | 'checkInAt' | 'checkOutAt'>
export const canCheckIn = (s: S, now = Date.now()) =>
  s.status !== 'CANCELLED' && !s.checkInAt && now >= new Date(s.startAt).getTime() - 3_600_000 && now <= new Date(s.endAt).getTime()
export const canCheckOut = (s: S, now = Date.now()) =>
  s.status !== 'CANCELLED' && !!s.checkInAt && !s.checkOutAt && now <= new Date(s.endAt).getTime() + 6 * 3_600_000

export function useScheduleClock() {
  const now = ref(Date.now())
  const day = computed(() => tz(now.value).format('YYYY-MM-DD'))
  const tick = () => { now.value = Date.now() }
  let timer: ReturnType<typeof setInterval>
  onMounted(() => {
    timer = setInterval(tick, 30_000)
    document.addEventListener('visibilitychange', tick)
  })
  onBeforeUnmount(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', tick)
  })
  return { now, day, tick }
}
