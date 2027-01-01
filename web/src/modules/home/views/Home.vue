<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import CustomerForm from '@/modules/crm/components/CustomerForm.vue'
import { useAuth } from '@/stores/auth'
import { useRouter } from 'vue-router'
import { useDict } from '@/stores/dict'
import { useSite } from '@/stores/site'
import { useIsMobile } from '@/utils/format'
import { fmtDate, fmtTime, tz } from '@/utils/time'
import { dashboardApi, fileSize, type Dashboard, type DashTodo, type ExceptionColumn } from '@/modules/service/api'

const { t: tr, locale } = useI18n()

const auth = useAuth()
const dict = useDict()
const site = useSite()
const router = useRouter()
const mobile = useIsMobile()
const SessionDrawer = defineAsyncComponent(() => import('@/modules/schedule/components/SessionDrawer.vue'))
const RollCallDialog = defineAsyncComponent(() => import('@/modules/service/components/RollCallDialog.vue'))
const customerOpen = ref(false)
const drawer = ref(false)
const sessionId = ref<number | null>(null)
const rollCallId = ref<number | null>(null)
const canOpen = computed(() => auth.can(['schedule.view', 'schedule.own']))
function openSession(id: number) {
  if (!canOpen.value) return
  sessionId.value = id
  drawer.value = true
}
type HomeSession = Dashboard['todaySessions'][number] & { classGroupName?: string | null }
const data = ref<Dashboard | null>(null)
const loading = ref(true)
const failed = ref(false)

const now = shallowRef(tz())
const greeting = computed(() => {
  const h = now.value.hour()
  if (h < 6) return tr('home.text.itSLate')
  if (h < 11) return tr('home.text.goodMorning')
  if (h < 13) return tr('home.text.goodAfternoon')
  if (h < 18) return tr('home.text.goodAfternoon2')
  return tr('home.text.goodEvening')
})
const dateText = computed(() => now.value.locale(locale.value === 'zh-CN' ? 'zh-cn' : locale.value === 'pt' ? 'pt-br' : locale.value)
  .format(tr('home.text.mmmmDYyyy') + ' ddd'))
const todoKinds = computed(() => (data.value?.todos ?? []).filter(t => !t.key.startsWith('today') && t.count > 0).length)
const units: Record<string, string> = {
  docAssigned: 'documents', docUnassigned: 'documents', studentAlerts: 'alerts', homeworkPending: 'assignments',
  todayInterviews: 'interviews', followDue: 'customers', lateOrders: 'orders', gradeReview: 'classes',
  printPending: 'requests', reviewRequests: 'requests', finishRequests: 'requests', wagePending: 'claims',
  renewDue: 'packages', residence: 'cases',
}

const quick = computed(() => {
  const actions: { title: string; icon: string; to?: string }[] = []
  const writable = !auth.me?.readOnly
  if (auth.can('schedule.edit')) {
    if (auth.can('schedule.view')) actions.push({ title: tr('home.text.board'), icon: 'Calendar', to: '/schedule/board' })
    if (auth.can('attendance.manage')) actions.push({ title: tr('home.text.checkRoll'), icon: 'Checked', to: '/service/attendance?progress=pending' })
  } else if (writable && auth.can('crm.customer.view')) {
    actions.push({ title: tr('crm.messages.newCustomer'), icon: 'Plus' })
  } else if (writable && dict.rules?.billingEnabled && (auth.can('order.all') || (auth.can('order.pay') && auth.can(['order.refund', 'wage.review'])))) {
    if (auth.can('order.pay')) actions.push({ title: tr('home.text.reconcile'), icon: 'Money', to: '/orders/billing?view=ledger&kind=INVOICE' })
    actions.push({ title: tr('home.text.issue'), icon: 'Tickets', to: '/orders/billing' })
  }
  if (!mobile.value && auth.can('daily.write')) actions.push({ title: tr('home.text.writeDailyReport'), icon: 'EditPen', to: '/crm/daily' })
  return actions
})

function priority(todo: DashTodo) {
  if (!todo.count) return 5
  if (['lateOrders', 'studentAlerts', 'residence'].includes(todo.key)) return 0
  if (todo.tone === 'danger' || ['followDue', 'renewDue'].includes(todo.key)) return 1
  if (['reviewRequests', 'wagePending', 'gradeReview'].includes(todo.key)) return 2
  return todo.key === 'todayInterviews' ? 4 : 3
}
const todos = computed(() => (data.value?.todos ?? [])
  .filter(t => t.key !== 'todaySessions' && (t.key !== 'todayInterviews' || t.count))
  .sort((a, b) => priority(a) - priority(b)))

const todoGroups = computed(() => [todos.value.filter(t => t.count), todos.value.filter(t => !t.count)].filter(group => group.length))
const TONE: Record<string, string> = { warning: '#d97706', danger: '#dc2626', success: '#059669', info: '#0891b2' }
const toneColor = (t: string) => TONE[t] ?? site.config.primaryColor
const todoLabel = (todo: DashTodo) => todo.key === 'rollcall' ? tr('rollcall.todo') : todo.key === 'residence' ? tr('res.cases') : tr(`home.todos.${todo.key}`, todo.label)

const exceptions = computed(() => failed.value ? undefined : data.value?.campusExceptions)
const exceptionRows = computed(() => {
  const group = exceptions.value
  if (!group) return []
  const totals = Object.fromEntries(group.columns.map(key => [key, data.value?.todos.find(t => t.key === key)?.count ?? 0]))
  return [
    ...group.items.map(row => ({ id: row.campusId, name: row.campusName, counts: row })),
    ...(group.remainder ? [{ id: null, name: tr('home.outsideCampus'), counts: group.remainder }] : []),
    { id: 0, name: tr('home.campusTotal'), counts: totals },
  ]
})
function exceptionLink(key: ExceptionColumn, id: number) {
  const campusId = id || undefined
  if (key === 'rollcall') return { path: '/service/attendance/review', query: { campusId } }
  return { path: key === 'lateOrders' ? '/orders/debts' : '/orders/renewals', query: { due: '1', campusId } }
}

let requestId = 0
async function load() {
  const id = ++requestId
  loading.value = true
  failed.value = false
  try {
    const result = await dashboardApi.get()
    if (id === requestId) data.value = result
  } catch {
    if (id === requestId) failed.value = true
  } finally {
    if (id === requestId) loading.value = false
  }
}
let timer: number
function tick(refresh = false) {
  const previous = now.value.format('YYYY-MM-DD')
  now.value = tz()
  const changed = previous !== now.value.format('YYYY-MM-DD')
  if (changed) data.value = null
  if (changed || refresh) void load()
}
function onVisibility() {
  if (!document.hidden) tick(true)
}
onMounted(() => {
  tick(true)
  timer = window.setInterval(tick, 60_000)
  document.addEventListener('visibilitychange', onVisibility)
})
onUnmounted(() => {
  window.clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisibility)
})

const interviewRef = ref<HTMLElement | null>(null)

const kindLabel = (k: string) => (k === 'CLASS' ? tr('home.text.groupClass') : k === 'VIP' ? 'VIP' : tr('home.text.other'))
const kindClass = (k: string) => (k === 'CLASS' ? 'k-class' : k === 'VIP' ? 'k-vip' : 'k-other')
const isNow = (s: { startAt: string; endAt: string }) => {
  const t = now.value.valueOf()
  return +new Date(s.startAt) <= t && t < +new Date(s.endAt)
}
const isPast = (s: { endAt: string }) => +new Date(s.endAt) <= now.value.valueOf()
// 接口已按开始时间升序，保留同组内的顺序。
const sessions = computed<HomeSession[]>(() => [...(data.value?.todaySessions ?? [])].sort((a, b) => Number(isPast(a)) - Number(isPast(b))))
const nextId = computed(() => sessions.value.find(s => !isPast(s) && !isNow(s))?.id)

const fileIcon = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'pdf') return { t: 'PDF', c: '#dc2626' }
  if (['doc', 'docx'].includes(ext)) return { t: 'DOC', c: '#2563eb' }
  if (['xls', 'xlsx'].includes(ext)) return { t: 'XLS', c: '#059669' }
  if (['ppt', 'pptx'].includes(ext)) return { t: 'PPT', c: '#ea580c' }
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return { t: 'IMG', c: '#7c3aed' }
  if (ext === 'zip') return { t: 'ZIP', c: '#64748b' }
  return { t: ext.toUpperCase().slice(0, 3) || 'FILE', c: '#64748b' }
}
</script>

<template>
  <div class="page home" v-loading="loading">
    <!-- 顶部问候 + 快捷入口 -->
    <section class="hero">
      <div class="hero-text">
        <div class="hello">
          <span>{{ tr('home.summary.greeting', { greeting, name: auth.me?.name }) }}</span>
          <router-link v-if="mobile && auth.can('daily.write')" class="daily" to="/crm/daily">{{ tr('home.text.writeDailyReport') }}</router-link>
        </div>
        <div class="sub">
          <span>{{ dateText }}</span>
          <span v-if="auth.me?.campusName" class="dot">·</span>
          <span v-if="auth.me?.campusName">{{ auth.me?.campusName }}</span>
        </div>
        <div class="summary" v-if="!loading && data">
          <template v-if="todoKinds">{{ tr('home.summary.todos', { n: todoKinds }) }}</template>
          <template v-else>{{ tr('home.text.nothingPendingHaveAProductiveDay') }}</template>
          <template v-if="data.todaySessions.length">{{ tr('home.summary.classes', { n: data.todaySessions.length }) }}</template>{{ tr('home.summary.period') }}
        </div>
      </div>
      <div v-if="quick.length" class="quick">
        <button v-for="q in quick" :key="q.title" type="button" class="quick-card" @click="q.to ? router.push(q.to) : customerOpen = true">
          <el-icon v-if="!mobile || quick.length < 3" :size="18"><component :is="q.icon" /></el-icon>
          {{ q.title }}
        </button>
      </div>
    </section>
    <el-alert v-if="failed" type="error" :closable="false" show-icon>
      <template #title>{{ tr('home.text.failed') }} <el-button link type="primary" @click="load">{{ tr('common.refresh') }}</el-button></template>
    </el-alert>
    <!-- 本人授课 -->
    <div v-if="sessions.length" class="page-card lessons">
      <div class="card-head">
        <h3 class="page-title">{{ tr('home.todos.todaySessions') }}</h3>
        <router-link v-if="auth.can('schedule.own')" to="/teacher/schedule" class="more">{{ tr('schedule.menu.mySchedule') }}<el-icon><ArrowRight /></el-icon></router-link>
      </div>
      <div class="timeline">
        <div v-for="s in sessions" :key="s.id" class="tl-item" :class="[kindClass(s.kind), { past: isPast(s), now: isNow(s) }]">
          <div class="tl-time">
            <b>{{ fmtTime(s.startAt) }}</b><span>{{ fmtTime(s.endAt) }}</span>
          </div>
          <div class="tl-card">
            <div class="tl-title">
              <span class="kind-chip">{{ kindLabel(s.kind) }}</span>
              {{ s.title }}
              <el-tag v-if="isNow(s)" size="small" type="success" effect="dark" round>{{ tr('home.text.inProgress') }}</el-tag>
              <el-tag v-else-if="s.id === nextId" size="small" round>{{ tr('home.text.next') }}</el-tag>
              <span v-else-if="isPast(s)" class="muted">{{ tr('home.text.ended') }}</span>
            </div>
            <div class="tl-meta">
              <span><el-icon><Location /></el-icon>{{ s.room?.name || tr('home.text.locationNotSpecified') }}</span>
              <span v-if="s.classGroupName && s.classGroupName !== s.title">{{ s.classGroupName }}</span>
              <span v-if="s.kind === 'CLASS'"><el-icon><User /></el-icon>{{ tr('home.summary.students', { n: s.studentCount }) }}</span>
              <span v-if="s.studentName"><el-icon><User /></el-icon>{{ s.studentName }}</span>
            </div>
            <div class="tl-actions">
              <button v-if="canOpen" type="button" class="tl-link details" :aria-label="tr('home.text.details') + ' ' + s.title + ' ' + fmtTime(s.startAt)" @click="openSession(s.id)">{{ tr('home.text.details') }}<el-icon><ArrowRight /></el-icon></button>
              <button v-if="s.kind === 'CLASS' && s.classGroupId && auth.can('attendance.manage')" type="button" class="tl-link roll" @click="rollCallId = s.id">
                {{ s.attendanceRecorded ? tr('home.text.studentsMarked', { v0: s.attendanceRecorded }) : tr('home.text.takeAttendance') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <!-- 待办 -->
    <div v-for="group in todoGroups" :key="group[0]!.key" class="stat-grid todo-grid">
      <button v-for="todo in group" :key="todo.key" type="button" class="stat todo" :class="{ zero: !todo.count }"
        @click="todo.link === '#today' ? interviewRef?.scrollIntoView({ behavior: 'smooth' }) : router.push(todo.link)">
        <span v-if="todo.count" class="todo-icon" :style="{ color: toneColor(todo.tone), background: toneColor(todo.tone) + '14' }">
          <el-icon :size="20"><component :is="todo.icon" /></el-icon>
        </span>
        <span>
          <span class="stat-label">{{ todoLabel(todo) }}</span>
          <span class="stat-value" :style="{ color: todo.count ? toneColor(todo.tone) : undefined }">{{ todo.count }} <small v-if="units[todo.key] && ['zh-CN', 'ja'].includes(locale)">{{ tr(`home.units.${units[todo.key]}`) }}</small></span>
        </span>
      </button>
    </div>
    <section v-if="exceptions" class="page-card exceptions">
      <h3 class="page-title">{{ tr('home.campusExceptions') }}</h3>
      <div class="exception-row headings">
        <strong>{{ tr('common.campus') }}</strong>
        <span v-for="key in exceptions.columns" :key="key">{{ tr('home.byCampus.' + key) }}</span>
      </div>
      <div v-for="row in exceptionRows" :key="row.id ?? 'other'" class="exception-row" :class="{ total: row.id === 0 }">
        <strong>{{ row.name }}</strong>
        <div v-for="key in exceptions.columns" :key="key">
          <span v-if="mobile">{{ tr('home.byCampus.' + key) }}</span>
          <router-link v-if="row.id !== null" :to="exceptionLink(key, row.id)" :class="{ zero: !row.counts[key] }" :aria-label="row.name + ' · ' + tr('home.byCampus.' + key) + ': ' + row.counts[key]">{{ row.counts[key] }}</router-link>
          <b v-else>{{ row.counts[key] }}</b>
        </div>
      </div>
    </section>
    <div v-if="data && !sessions.length && auth.can('schedule.own')" class="card-head">
      <span class="muted">{{ tr('home.text.noClassesScheduledToday') }}</span>
      <router-link to="/teacher/schedule" class="more">{{ tr('schedule.menu.mySchedule') }}<el-icon><ArrowRight /></el-icon></router-link>
    </div>
    <div v-if="data?.todayInterviews.length" ref="interviewRef" class="page-card lessons">
      <h3 class="page-title">{{ tr('home.todos.todayInterviews') }}</h3>
      <div class="timeline">
        <div v-for="i in data?.todayInterviews ?? []" :key="'i' + i.id" class="tl-item k-talk" :class="{ past: isPast(i), now: isNow(i) }">
          <div class="tl-time">
            <b>{{ fmtTime(i.startAt) }}</b><span>{{ fmtTime(i.endAt) }}</span>
          </div>
          <div class="tl-card">
            <div class="tl-title">
              <span class="kind-chip">{{ i.kind === 'EXAM' ? tr('home.text.interview') : tr('home.text.consultation') }}</span>
              {{ i.title }}<template v-if="i.student"> · {{ i.student.name }}</template>
            </div>
            <div class="tl-meta">
              <span><el-icon><Location /></el-icon>{{ i.online ? tr('home.text.online') : i.location || tr('home.text.locationNotSpecified') }}</span>
              <router-link v-if="auth.can('interview.manage')" :to="i.kind === 'EXAM' ? '/service/exams' : '/service/interviews'" class="tl-link">{{ tr('common.view') }}</router-link>
            </div>
          </div>
        </div>
      </div>
    </div>
    <!-- 通知 / 资料 -->
    <div v-if="data" class="two-col">
      <div class="page-card list-card">
        <div class="card-head">
          <h3 class="page-title">{{ tr('home.text.notices') }}</h3>
          <router-link v-if="auth.can('notice.manage') && !auth.me?.readOnly" to="/service/notices?create=1" class="more publish">{{ tr('home.text.publishANotice') }}</router-link>
          <router-link to="/teacher/notices" class="more">{{ tr('common.more') }}<el-icon><ArrowRight /></el-icon></router-link>
        </div>
        <el-empty v-if="!data.notices.length" :description="tr('home.text.noNotices')" :image-size="64" />
        <router-link v-for="n in data.notices" :key="n.id" :to="`/teacher/notices?id=${n.id}`" class="row">
          <el-tag v-if="n.pinned" size="small" type="danger" effect="plain" class="pin">{{ tr('home.text.pinned') }}</el-tag>
          <span class="row-title">{{ n.title }}</span>
          <span class="row-meta">{{ fmtDate(n.publishedAt) }}</span>
        </router-link>
      </div>
      <div class="page-card list-card">
        <div class="card-head">
          <h3 class="page-title">{{ tr('home.text.resources') }}</h3>
          <router-link to="/teacher/files" class="more">{{ tr('common.more') }}<el-icon><ArrowRight /></el-icon></router-link>
        </div>
        <el-empty v-if="!data.files.length" :description="tr('home.text.noResources')" :image-size="64" />
        <a v-for="f in data.files" :key="f.id" :href="f.fileUrl" target="_blank" rel="noopener" :download="f.fileName" class="row">
          <span class="ficon" :style="{ background: fileIcon(f.fileName).c }">{{ fileIcon(f.fileName).t }}</span>
          <span class="row-title">{{ f.title }}</span>
          <span class="row-meta">{{ fileSize(f.fileSize) || fmtDate(f.createdAt) }}</span>
        </a>
      </div>
    </div>
    <CustomerForm v-if="auth.can('crm.customer.view') && !auth.me?.readOnly" v-model="customerOpen" scope="mine" @saved="load" />
    <SessionDrawer v-if="sessionId" v-model="drawer" :session-id="sessionId" @changed="load" />
    <RollCallDialog v-if="rollCallId" :session-id="rollCallId" @close="rollCallId = null" @saved="load" />
  </div>
</template>

<style scoped>
.hero {
  position: relative;
  overflow: hidden;
  display: flex;
  gap: 24px;
  align-items: center;
  padding: 16px 22px;
  margin-bottom: 16px;
  border-radius: 16px;
  color: #fff;
  background: linear-gradient(120deg, var(--xh-primary) 0%, var(--el-color-primary-light-3) 65%, var(--xh-teal) 120%);
  box-shadow: 0 10px 30px rgba(79, 70, 229, 0.22);
}
.hero::after {
  content: '';
  position: absolute;
  right: -60px;
  top: -80px;
  width: 260px;
  height: 260px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  pointer-events: none;
}
.hero-text { flex: 1; min-width: 0; position: relative; z-index: 1; }
.home { overflow-wrap: anywhere; }
.hello { display: flex; align-items: center; justify-content: space-between; gap: 10px; overflow-wrap: anywhere; font-size: 19px; font-weight: 700; letter-spacing: 0.5px; }
.daily { display: flex; align-items: center; flex-shrink: 0; max-width: 44%; min-height: 44px; padding: 0 8px; color: inherit; font-size: 13px; font-weight: 400; text-decoration: underline; text-underline-offset: 3px; }
.sub { margin-top: 6px; opacity: 0.85; font-size: 13px; display: flex; flex-wrap: wrap; gap: 6px; }
.dot { opacity: 0.6; }
.summary { margin-top: 6px; font-size: 14px; opacity: 0.95; }
.quick { display: flex; gap: 8px; max-width: 62%; position: relative; z-index: 1; }
.quick-card {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid #ffffff75;
  background: #ffffff14;
  color: white;
  cursor: pointer;
  font: inherit;
  border-radius: 12px;
  transition: transform 0.15s, box-shadow 0.15s;
}
.quick-card:first-child { background: white; color: var(--xh-primary); font-weight: 600; }
.quick-card:hover { transform: translateY(-2px); box-shadow: 0 8px 20px rgba(15, 23, 42, 0.15); }

.exceptions { margin-bottom: 16px; overflow-wrap: anywhere; }
.exception-row { display: flex; align-items: center; gap: 12px; border-top: 1px solid var(--xh-border); padding: 5px 8px; text-align: right; font-variant-numeric: tabular-nums; }
.exception-row > * { flex: 1; min-width: 0; }
.exception-row strong { text-align: left; }
.exception-row a { display: inline-block; min-width: 44px; line-height: 44px; color: var(--xh-primary); font-weight: 600; }
.exception-row a { text-decoration: none; }
.exception-row a.zero { color: var(--xh-text-2); font-weight: 400; }
.exception-row a:hover { text-decoration: underline; }
.headings { color: var(--xh-text-2); border: 0; }
.exception-row.total { background: var(--el-fill-color-light); }
@media (max-width: 767px) {
  .exception-row { display: block; padding: 12px 8px 4px; }
  .exception-row > div { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 38px; }
  .exception-row, .exception-row span { text-align: left; }
  .exception-row a { text-align: right; }
  .headings { display: none; }
}
.todo-grid { grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); }
.todo { display: flex; align-items: center; gap: 14px; cursor: pointer; transition: border-color 0.15s, transform 0.15s; }
.todo:hover { border-color: var(--el-color-primary-light-5); transform: translateY(-1px); }
.todo { font: inherit; text-align: left; min-width: 0; overflow-wrap: anywhere; }
.stat-value { display: block; }
.stat-value small { font-size: 13px; font-weight: 500; overflow-wrap: anywhere; }
.todo.zero { align-self: start; min-height: 44px; padding: 6px 12px; background: transparent; box-shadow: none; }
.todo.zero .stat-value { display: inline; margin-left: 8px; font-size: 14px; color: var(--xh-text-2); }
.todo-icon { width: 42px; height: 42px; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }

.two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.lessons, .home > .el-alert { margin-bottom: 16px; }
.publish { margin-left: auto; }
.two-col .page-card { margin-bottom: 16px; }
.card-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0 12px; margin-bottom: 8px; }
.card-head .page-title { margin: 0; }
.more { display: inline-flex; align-items: center; gap: 2px; font-size: 13px; color: var(--xh-text-2); text-decoration: none; }
.more:hover { color: var(--xh-primary); }
.list-card { min-height: 236px; }
.row {
  display: flex; align-items: center; gap: 10px; padding: 10px 6px; border-bottom: 1px dashed var(--xh-border);
  color: var(--xh-text); text-decoration: none; border-radius: 6px;
}
.row:last-child { border-bottom: none; }
.row:hover { background: #f7f8fc; }
.row:hover .row-title { color: var(--xh-primary); }
.row-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row-meta { color: var(--xh-text-2); font-size: 12px; flex-shrink: 0; }
.pin { flex-shrink: 0; }
.ficon {
  width: 34px; height: 22px; border-radius: 4px; color: #fff; font-size: 10px; font-weight: 700;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
}

.timeline { display: flex; flex-direction: column; gap: 10px; margin-top: 6px; }
.tl-item { position: relative; display: flex; gap: 14px; align-items: stretch; }
.tl-time { width: 56px; flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; padding-top: 8px; }
.tl-time b { font-size: 15px; }
.tl-time span { font-size: 12px; color: var(--xh-text-2); }
.tl-card { flex: 1; min-width: 0; border-radius: 10px; padding: 10px 14px; border-left: 4px solid; }
.tl-title { font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.kind-chip { font-size: 11px; padding: 1px 8px; border-radius: 10px; color: #fff; font-weight: 600; }
.tl-meta { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 14px; font-size: 12px; color: var(--xh-text-2); }
.tl-meta span { display: inline-flex; align-items: center; gap: 4px; }
.tl-link { display: inline-flex; align-items: center; color: var(--xh-primary); text-decoration: none; font-weight: 500; }
.tl-actions { display: flex; gap: 12px; flex-wrap: wrap; }
button.tl-link { border: 0; padding: 0; background: none; cursor: pointer; display: inline-flex; align-items: center; min-height: 32px; }
.details::after { content: ''; position: absolute; inset: 0; border-radius: 10px; }
.details:hover::after, .details:focus-visible::after { outline: 1px solid var(--xh-primary); }
.roll { position: relative; z-index: 1; }
.k-class .tl-card { background: var(--xh-kind-class-bg); border-color: var(--xh-kind-class); }
.k-class .kind-chip { background: var(--xh-kind-class); }
.k-vip .tl-card { background: var(--xh-kind-vip-bg); border-color: var(--xh-kind-vip); }
.k-vip .kind-chip { background: var(--xh-kind-vip); }
.k-other .tl-card { background: var(--xh-kind-other-bg); border-color: var(--xh-kind-other); }
.k-other .kind-chip { background: var(--xh-kind-other); }
.k-talk .tl-card { background: #ecfdf5; border-color: var(--xh-teal); }
.k-talk .kind-chip { background: var(--xh-teal); }
.tl-item.past { opacity: 0.55; }
.tl-item.now .tl-card { box-shadow: 0 0 0 2px rgba(5, 150, 105, 0.25); }

@media (max-width: 900px) {
  .hero { flex-direction: column; align-items: stretch; gap: 10px; }
  .quick { max-width: none; }
  .quick-card { flex: 1; min-width: 0; padding: 6px; }
  .two-col { grid-template-columns: minmax(0, 1fr); gap: 0; }
}
@media (max-width: 767px) {
  .hero { padding: 12px; border-radius: 14px; }
  .hello { font-size: 17px; }
  .todo-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .todo:last-child:nth-child(odd) { grid-column: 1 / -1; }
  .list-card { min-height: 0; }
  .list-card :deep(.el-empty) { padding: 8px 0; }
  .more, .row, .tl-link, button.tl-link { min-height: 44px; }
  .tl-item, .tl-meta { gap: 6px; }
  .tl-card { padding: 8px; }
  .tl-time { width: 46px; }
  .row-title { white-space: normal; }
  .todo { padding: 12px; gap: 10px; }
  .todo-icon { width: 36px; height: 36px; }
  .stat-value { font-size: 20px; }
}
</style>
