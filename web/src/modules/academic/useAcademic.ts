import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuth } from '@/stores/auth'
import { dayjs } from '@/utils/time'
import { t } from '@/i18n'
import { academic, type Label, type Term } from './api'

export const weekday = (n: number) => dayjs().isoWeekday(n).format('ddd')
export const local = (value: string | null, zone: string, format = 'YYYY-MM-DD HH:mm') => value ? dayjs(value).tz(zone).format(format) : ''
export function useQuery() {
  const route = useRoute(), router = useRouter()
  const query = (values: Record<string, string | number | undefined>) => router.replace({ query: { ...route.query, ...values } })
  return { route, query }
}
export function useTerms(portal = false) {
  const { route, query } = useQuery()
  const terms = ref<Term[]>([])
  const termsReady = ref(false), termsFailed = ref(false)
  const term = computed(() => terms.value.find(r => r.id === Number(route.query.termId)) ?? terms.value.find(r => {
    const zone = r.campus.timezone
    const today = dayjs().tz(zone).format('YYYY-MM-DD')
    return local(r.startDate, zone, 'YYYY-MM-DD') <= today && today <= local(r.endDate, zone, 'YYYY-MM-DD')
  }) ?? terms.value.find(r => r.status === 'ACTIVE') ?? terms.value[0])
  const termId = computed({ get: () => term.value?.id, set: value => { void query({ termId: value, teacher: undefined, room: undefined, section: undefined }) } })
  onMounted(async () => {
    try { terms.value = await academic.terms(portal); termsReady.value = true }
    catch { termsFailed.value = true }
  })
  return { termId, term, terms, termsReady, termsFailed, route, query }
}
export function useManagement() {
  const auth = useAuth()
  const writable = computed(() => auth.can('academic.manage') && !auth.me?.readOnly)
  const busy = ref(false)
  async function run(fn: () => Promise<void>) {
    if (busy.value) return
    busy.value = true
    try { await fn(); ElMessage.success(t('common.operationSuccess')) } finally { busy.value = false }
  }
  async function remove(kind: string, row: Label, reload: () => Promise<void>) {
    if (await ElMessageBox.confirm(t('common.confirmDelete', { name: row.name }), t('common.confirmTitle'), { type: 'warning' }).catch(() => false)) {
      await run(async () => { await academic.remove(kind, row.id); await reload() })
    }
  }
  return { writable, busy, run, remove }
}
