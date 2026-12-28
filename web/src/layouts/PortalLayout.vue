<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { portalChildren } from '@/router'
import { useAuth } from '@/stores/auth'
import NotificationBell from '@/components/NotificationBell.vue'
import BrandLogo from '@/components/BrandLogo.vue'
import { useSite } from '@/stores/site'
import LangSwitcher from '@/components/LangSwitcher.vue'
import { tt } from '@/i18n'
import { useDict } from '@/stores/dict'
import { portalOn, ruleOn } from '@/utils/portal'
import { useIsMobile } from '@/utils/format'
import { isDemo, logoutDemo } from '@/utils/demo'

const DemoBar = defineAsyncComponent(() => import('@/modules/demo/DemoBar.vue'))

const { t } = useI18n()

const site = useSite()

const auth = useAuth()
const route = useRoute()
const router = useRouter()

const nav = computed(() =>
  portalChildren
    .filter((r) => r.meta?.portalNav && portalOn(r.meta.needs ?? r.path.split('/')[0]!) && ruleOn(r.meta.rule))
    .map((r) => ({ path: '/portal/' + r.path, title: tt(r.meta?.title), icon: r.meta?.icon ?? 'Grid' })),
)

useDict().load()

/**
 * 菜单放不下时，多出来的收进「更多」：桌面按实际宽度计算（随语言、窗口变化），手机底栏固定 4 个 + 更多。
 * 当前页面在「更多」里时，「更多」显示为选中。
 */
const mobile = useIsMobile()
const navEl = ref<HTMLElement>()
const measureEl = ref<HTMLElement>()
const fit = ref(99)
const MORE_W = 100
function relayout() {
  const n = nav.value.length
  if (mobile.value) return
  const box = navEl.value?.clientWidth ?? 0
  const ws = Array.from(measureEl.value?.children ?? []).map((e) => (e as HTMLElement).offsetWidth + 4)
  if (!box || !ws.length || ws.reduce((a, b) => a + b, 0) <= box) {
    fit.value = n
    return
  }
  let used = MORE_W
  let k = 0
  while (k < ws.length && used + ws[k] <= box) used += ws[k++]
  fit.value = Math.max(1, k)
}
const priority = ['home', 'timetable', 'homework', 'grades', 'course'].map((key) => `/portal/${key}`)
const shown = computed(() => {
  if (!mobile.value) return nav.value.slice(0, fit.value)
  const rank = (path: string) => priority.includes(path) ? priority.indexOf(path) : priority.length
  return nav.value.filter((n) => n.path !== '/portal/makeup')
    .sort((a, b) => rank(a.path) - rank(b.path)).slice(0, 4)
    .map((n) => ({ ...n, title: priority.includes(n.path) ? t(`service.tabs.${n.path.split('/')[2]}`) : n.title }))
})
const more = computed(() => nav.value.filter((n) => !shown.value.some((item) => item.path === n.path)))
const isActive = (path: string) => route.path === path || route.path.startsWith(path + '/')
const moreActive = computed(() => more.value.some((n) => isActive(n.path)))
let ro: ResizeObserver | undefined
onMounted(() => {
  ro = new ResizeObserver(() => relayout())
  if (navEl.value) ro.observe(navEl.value)
  nextTick(relayout)
})
onBeforeUnmount(() => ro?.disconnect())
watch([() => nav.value.map((n) => n.title).join('|'), mobile], () => nextTick(relayout))

function logout() {
  if (isDemo) return logoutDemo()
  auth.logout()
  router.push('/portal/login')
}
</script>

<template>
  <div class="portal">
    <header class="bar">
      <BrandLogo :size="28" />
      <span class="tag">{{ site.text('portalTitle') }}</span>
      <nav ref="navEl" class="top-nav">
        <router-link v-for="n in shown" :key="n.path" :to="n.path" class="nav-item" :class="{ active: isActive(n.path) }">
          <el-icon><component :is="n.icon" /></el-icon><span>{{ n.title }}</span>
        </router-link>
        <el-dropdown v-if="more.length" trigger="click" :max-height="mobile ? '65vh' : undefined" :placement="mobile ? 'top-end' : 'bottom-end'" @command="(p: string) => router.push(p)">
          <span class="nav-item" :class="{ active: moreActive }">
            <el-icon><MoreFilled /></el-icon><span>{{ t('common.more') }}</span>
          </span>
          <template #dropdown>
            <el-dropdown-menu :class="{ 'mobile-more': mobile }">
              <el-dropdown-item v-for="n in more" :key="n.path" :command="n.path" :class="{ 'more-active': isActive(n.path) }" :style="mobile ? { minHeight: '44px' } : undefined">
                <el-icon><component :is="n.icon" /></el-icon>{{ n.title }}
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <!-- 只用来量每个菜单项的宽度 -->
        <div v-if="!mobile" ref="measureEl" class="measure" aria-hidden="true">
          <span v-for="n in nav" :key="n.path" class="nav-item"><el-icon><component :is="n.icon" /></el-icon><span>{{ n.title }}</span></span>
        </div>
      </nav>
      <LangSwitcher />
      <NotificationBell />
      <el-dropdown trigger="click">
        <span class="user"><span class="avatar">{{ auth.me?.name?.slice(-1) }}</span><el-icon><ArrowDown /></el-icon></span>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item disabled>{{ auth.me?.name }} · {{ auth.me?.studentNo }}</el-dropdown-item>
            <el-dropdown-item icon="Lock" @click="router.push('/portal/password')">{{ t('profile.changePassword') }}</el-dropdown-item>
            <el-dropdown-item v-if="ruleOn('guardianEnabled')" icon="Setting" @click="router.push('/portal/settings')">{{ t('res.privacy') }}</el-dropdown-item>
            <el-dropdown-item divided icon="SwitchButton" @click="logout">{{ t('layout.signOut') }}</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </header>
    <DemoBar v-if="isDemo" />
    <main class="body">
      <el-alert v-if="!isDemo && auth.weakPassword && route.path !== '/portal/password'" type="warning" :closable="false">
        {{ t('layout.weakPassword') }} <router-link to="/portal/password">{{ t('profile.changePassword') }}</router-link>
      </el-alert>
      <router-view />
    </main>
  </div>
</template>

<style scoped>
.portal { min-height: 100%; display: flex; flex-direction: column; }
.bar { height: 60px; background: #fff; border-bottom: 1px solid var(--xh-border); display: flex; align-items: center; padding: 0 20px; gap: 12px; position: sticky; top: 0; z-index: 10; }
.tag { font-size: 12px; color: var(--xh-primary); background: var(--xh-primary-soft); padding: 2px 8px; border-radius: 10px; }
.top-nav { display: flex; gap: 4px; margin-left: 16px; flex: 1; min-width: 0; position: relative; }
.nav-item { display: flex; align-items: center; gap: 6px; padding: 8px 12px; color: #475569; text-decoration: none; white-space: nowrap; border-radius: 8px; cursor: pointer; outline: none; }
.measure > * { flex-shrink: 0; }
.measure { position: absolute; left: 0; top: 0; width: 0; height: 0; overflow: hidden; display: flex; gap: 4px; visibility: hidden; pointer-events: none; }
.bar > :not(.top-nav) { flex-shrink: 0; }
:global(.more-active) { color: var(--xh-primary) !important; font-weight: 600; }
.nav-item:hover { background: #f5f6fb; }
.nav-item.active { color: var(--xh-primary); background: var(--xh-primary-soft); font-weight: 600; }
.user { display: flex; align-items: center; gap: 6px; cursor: pointer; color: #334155; }
.avatar { width: 30px; height: 30px; border-radius: 50%; background: linear-gradient(135deg, #6366f1, #14b8a6); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 600; }
.body { flex: 1; width: 100%; max-width: 1040px; margin: 0 auto; }
@media (max-width: 767px) {
  .bar { padding: 0 12px; height: 54px; gap: 8px; }
  .bar > .brand { flex-shrink: 1; min-width: 0; }
  .brand :deep(.text), .bar > .tag { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .brand :deep(.name) { overflow: hidden; text-overflow: ellipsis; }
  .bar > .tag { max-width: 24vw; margin-right: auto; }
  .bar :deep(.lang-btn), .bar :deep(.bell-btn), .user { min-height: 42px; min-width: 42px; }
  .mobile-more { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: min(94vw, 460px); }
  .mobile-more :deep(.el-dropdown-menu__item) { padding: 6px 12px; white-space: normal; overflow-wrap: anywhere; line-height: 1.4; }
  .mobile-more :deep(.el-icon) { flex-shrink: 0; }
  .top-nav { position: fixed; bottom: 0; left: 0; right: 0; margin: 0; z-index: 10; justify-content: space-around; background: #fff; border-top: 1px solid var(--xh-border); padding: 4px 0 calc(4px + env(safe-area-inset-bottom)); }
  .nav-item { flex-direction: column; gap: 2px; font-size: 11px; padding: 4px 2px; min-height: 44px; justify-content: center; white-space: normal; text-align: center; overflow-wrap: anywhere; background: none !important; }
  .top-nav > * { flex: 1; min-width: 0; justify-content: center; }
  .top-nav .el-dropdown .nav-item { width: 100%; }
  .nav-item .el-icon { font-size: 20px; }
  .body { padding-bottom: calc(80px + env(safe-area-inset-bottom)); }
}
@media (max-width: 359px) { .bar > .tag { display: none; } .bar > .brand { margin-right: auto; } }
</style>
