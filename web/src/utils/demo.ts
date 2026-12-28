import { onBeforeUnmount, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { isAxiosError } from 'axios'
import { api, setToken } from '@/api/http'
import { t } from '@/i18n'

export const isDemo = typeof document !== 'undefined' && !!document.head.querySelector('meta[name="xh-demo"][content="1"]')
export const roles = ['admin', 'office', 'sales', 'teacher', 'affairs', 'student'] as const
export type DemoRole = typeof roles[number]
interface Status {
  active: boolean
  role: DemoRole | null
  idleMinutes: number
  maxMinutes: number
  expiresAt: string | null
  full: boolean
  fallbackUrl: string | null
}

const roleKey = 'xh_demo_role'
const revisionKey = 'xh_demo_revision'
const revision = isDemo && localStorage.getItem(revisionKey)
export const currentRole = isDemo ? localStorage.getItem(roleKey) as DemoRole | null : null
let leaving = false

function clearSession() {
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith('xh_qpub_') || key === 'yh_weak_pw') sessionStorage.removeItem(key)
  }
}

// 请求也要检查：后台标签可能还没收到 storage 事件。
export function staleDemo() {
  return isDemo && (leaving || revision !== localStorage.getItem(revisionKey))
}

if (isDemo) {
  const check = () => {
    if (leaving || !staleDemo()) return
    leaving = true
    clearSession()
    window.alert(t('demo.changed'))
    location.reload()
  }
  window.addEventListener('storage', check)
  window.addEventListener('pageshow', e => {
    if (e.persisted && leaving) location.reload()
    else check()
  })
  window.addEventListener('beforeunload', e => {
    if (staleDemo()) e.stopImmediatePropagation()
  }, true)
}

// wipe：数据已换成新的一份，旧的测验草稿要清掉；只换身份时保留
function replaceIdentity(role: DemoRole | null, token: string | null, wipe: boolean) {
  leaving = true
  localStorage.setItem(revisionKey, crypto.getRandomValues(new Uint32Array(4)).join('-'))
  clearSession()
  if (wipe) for (const key of Object.keys(localStorage)) {
    if (/^xh_quiz_(pub_)?\d+$/.test(key)) localStorage.removeItem(key)
  }
  if (role) localStorage.setItem(roleKey, role)
  else localStorage.removeItem(roleKey)
  setToken(token)
}

export function leaveDemo(expired = false) {
  if (!isDemo || staleDemo()) return
  replaceIdentity(null, null, expired)
  location.assign(expired ? '/demo?expired=1' : '/demo')
}

export async function logoutDemo() {
  // 只撤销文件访问凭证，保留网关分配的数据。
  await api.post('/auth/logout', undefined, { silent: true, timeout: 3000 }).catch(() => undefined)
  leaveDemo()
}

export function useDemo() {
  const status = ref<Status>()
  const busy = ref<DemoRole>()
  const full = ref(false)
  const fallback = ref<string | null>(null)
  const failed = ref(false)
  const loading = ref(false)
  let timer: number | undefined
  let disposed = false
  onBeforeUnmount(() => {
    disposed = true
    window.clearTimeout(timer)
  })

  async function load() {
    if (loading.value || busy.value) return
    loading.value = true
    failed.value = false
    try {
      const s = await api.get<Status>('/demo/status', undefined, { silent: true })
      if (disposed) return
      window.clearTimeout(timer)
      status.value = s
      full.value = !s.active && s.full
      fallback.value = s.fallbackUrl
      if (!s.active || !s.expiresAt) return
      const end = s.expiresAt
      const warn = () => {
        if (staleDemo() || Date.parse(end) <= Date.now() || localStorage.getItem('xh_demo_warned') === end) return
        localStorage.setItem('xh_demo_warned', end)
        ElMessage.warning(t('demo.ending'))
      }
      timer = window.setTimeout(warn, Math.max(0, Date.parse(end) - Date.now() - 300000))
    } catch {
      failed.value = true
    } finally {
      loading.value = false
    }
  }

  // 两个标签页同时切换时排队，后一个会发现身份已变而放弃
  function enter(role: DemoRole, reset = false) {
    const run = () => change(role, reset)
    return navigator.locks ? navigator.locks.request('xh_demo', run) : run()
  }

  async function change(role: DemoRole, reset: boolean) {
    if (busy.value || staleDemo()) return
    busy.value = role
    try {
      if (reset) {
        const ok = await ElMessageBox.confirm(t('demo.confirm'), t('demo.reset'), {
          type: 'warning', confirmButtonText: t('demo.reset'), cancelButtonText: t('common.cancel'),
        }).catch(() => false)
        if (!ok) return
      }
      const result = await api.post<{ token: string; type: 'staff' | 'student'; path: '/' | '/portal'; fresh: boolean }>(
        reset ? '/demo/reset' : '/demo/enter', { role }, { silent: true, timeout: 75_000 }, // 首次要等样板和进程启动
      )
      if (staleDemo()) return
      replaceIdentity(role, result.token, result.fresh)
      location.assign(result.path)
    } catch (err) {
      const data = isAxiosError(err) && err.response?.data
      if (data?.code === 'DEMO_FULL') {
        full.value = true
        fallback.value = data.details?.fallbackUrl ?? null
      } else if (!staleDemo()) ElMessage.error(data?.message || t('demo.failed'))
    } finally {
      if (!leaving) busy.value = undefined
    }
  }
  return { status, busy, full, fallback, failed, loading, load, enter }
}
