import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { dayjs, today, toApi } from '@/utils/time'
import { scheduleApi, type SessionItem, type SessionKind } from './api'

export type ScheduleView = 'board' | 'week' | 'month'
const kinds: SessionKind[] = ['CLASS', 'VIP', 'OTHER']

function id(value: unknown) {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

export function useScheduleFilters(page: ScheduleView) {
  const route = useRoute()
  const router = useRouter()
  const auth = useAuth()
  const dict = useDict()
  const path = route.path
  const canCreate = computed(() => (!auth.me?.readOnly || !!dict.rules?.readOnlyCanSchedule) && auth.can(['schedule.edit', 'schedule.own']))
  function read() {
    const r = route.query
    const date = String(r.date || r.week || (r.month && r.month + '-01') || today())
    const selected = String(r.kind || r.kinds || '').split(',')
    return {
      date: dayjs(date).format('YYYY-MM-DD') === date ? date : today(),
      campusId: r.campusId === undefined ? auth.me?.campusId ?? null : id(r.campusId),
      teacherId: id(r.teacherId), classGroupId: id(r.classGroupId), roomId: id(r.roomId),
      kinds: [...new Set(selected.filter((k): k is SessionKind => kinds.some(value => value === k)))],
      view: r.view === 'week' ? 'week' as const : 'day' as const,
      building: String(r.building || ''),
      mode: r.mode === 'room' ? 'room' : 'calendar',
    }
  }
  const q = reactive(read())
  const params = computed(() => ({
    campusId: q.campusId, teacherId: q.teacherId, classGroupId: q.classGroupId,
    roomId: q.roomId, kind: q.kinds.join(',') || undefined,
  }))
  watch(() => route.query, () => {
    if (route.path === path) Object.assign(q, read())
  })
  watch(q, () => {
    if (route.path !== path) return
    const query = {
      // 显式记录「全部校区」，避免切标签时重新套用账号默认校区。
      ...route.query, date: q.date, campusId: q.campusId ?? 'all', kind: params.value.kind,
      teacherId: q.teacherId || undefined, classGroupId: q.classGroupId || undefined,
      roomId: q.roomId || undefined, week: undefined, month: undefined, kinds: undefined,
      ...(page === 'board' && { view: q.view, building: q.building || undefined }),
      ...(page === 'month' && { mode: q.mode }),
    }
    const target = { path, query, hash: route.hash }
    if (router.resolve(target).fullPath !== route.fullPath) void router.replace(target)
  }, { immediate: true })

  const list = ref<SessionItem[]>([])
  const loading = ref(true)
  const failed = ref(false)
  let version = 0
  function sessions(range: () => { from: string; to: string }) {
    const request = computed(() => {
      const { from, to } = range()
      return { ...params.value, from: toApi(from), to: toApi(to) }
    })
    async function load() {
      const current = ++version
      loading.value = true
      failed.value = false
      try {
        const result = await scheduleApi.sessions(request.value)
        if (current === version) list.value = result
      } catch {
        if (current === version) failed.value = true
      } finally {
        if (current === version) loading.value = false
      }
    }
    watch(() => JSON.stringify(request.value), load, { immediate: true })
    return load
  }
  return { q, canCreate, list, loading, failed, sessions }
}
export type ScheduleFilters = ReturnType<typeof useScheduleFilters>['q']
