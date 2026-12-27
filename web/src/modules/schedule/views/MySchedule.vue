<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 教师中心 · 我的课表：待处理（已上未确认 / 未填课堂记录）+ 未来 14 天课次 */
import { computed, watch, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import DictTag from '@/components/DictTag.vue'
import { useAuth } from '@/stores/auth'
import { dayjs, today, toApi } from '@/utils/time'
import { scheduleApi, type SessionItem } from '../api'
import { weekdayLabel, addDays, dateOf, kindStyle, KIND_LABEL, timeRange } from '../utils'
import SessionDrawer from '../components/SessionDrawer.vue'
import CalendarSubscribe from '../components/CalendarSubscribe.vue'
import { useDict } from '@/stores/dict'
import { fmtTime } from '@/utils/time'
import { canCheckIn, canCheckOut, useScheduleClock } from '../utils-check'

const { t } = useI18n()

const auth = useAuth()
const list = ref<SessionItem[]>([])
const loading = ref(false)
const PAST_DAYS = 14

const { now, day } = useScheduleClock()
const failed = ref(false)
let request = 0
async function load() {
  const seq = ++request
  loading.value = true
  failed.value = false
  try {
    const rows = await scheduleApi.sessions({ from: toApi(addDays(day.value, -PAST_DAYS)), to: toApi(addDays(day.value, 15)), teacherId: auth.me!.id })
    if (seq === request) list.value = rows
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}
watch(day, load, { immediate: true })
const dict = useDict()
const checkOn = computed(() => !auth.me?.readOnly && !!dict.rules?.teacherCheckIn)
const missing = (s: SessionItem) => s.kind !== 'OTHER' && !s.hasRecord
const started = (s: SessionItem) => Date.parse(s.startAt) <= now.value
const ended = (s: SessionItem) => Date.parse(s.endAt) <= now.value
function sessionTitle(s: SessionItem) {
  return s.kind === 'VIP' ? s.title.replace(/^VIP\s+(?=\S)/, '') : s.title
}
function showStudent(s: SessionItem) {
  const name = s.vipPackage?.student.name
  const title = sessionTitle(s)
  return name && title !== name && !title.startsWith(`${name} · `)
}
const groups = computed(() => {
  const current: SessionItem[] = [], past: SessionItem[] = []
  const future = new Map<string, SessionItem[]>()
  for (const s of list.value) {
    const d = dateOf(s.startAt)
    if (d === day.value || (started(s) && !ended(s))) current.push(s)
    else if (d < day.value) {
      if (s.status === 'SCHEDULED' || missing(s) || (checkOn.value && canCheckOut(s, now.value))) past.push(s)
    } else future.set(d, [...(future.get(d) ?? []), s])
  }
  current.sort((a, b) => Number(ended(a)) - Number(ended(b)))
  return [
    { key: 'today', title: t('common.today') + ' · ' + day.value, rows: current, empty: t('schedule.portalTimetable.dayEmpty') },
    { key: 'past', title: t('schedule.afterClass'), rows: past.reverse(), empty: t('schedule.noSessionsToProcess') },
    ...[...future].map(([d, rows]) => ({ key: d, title: d.slice(5) + ' ' + dayLabel(d), rows, empty: '' })),
  ]
})
const nextId = computed(() => list.value.find(s => !started(s))?.id)
const weekCount = computed(() => list.value.filter(s => !started(s) && dateOf(s.startAt) < addDays(day.value, 7)).length)

async function confirm(s: SessionItem) {
  try {
    await ElMessageBox.confirm(t('schedule.confirmHasBeenCompleted', { p0: s.title, p1: timeRange(s) }), t('schedule.confirmSession'), { type: 'info' })
  } catch {
    return
  }
  await scheduleApi.confirm(s.id, s.updatedAt)
  ElMessage.success(t('schedule.confirmed'))
  load()
}
const checking = ref<number | null>(null)
async function doCheck(s: SessionItem, kind: 'in' | 'out') {
  checking.value = s.id
  try {
    if (kind === 'in') await scheduleApi.checkIn(s.id)
    else await scheduleApi.checkOut(s.id)
    ElMessage.success(kind === 'in' ? t('schedule.check.inDone') : t('schedule.check.outDone'))
    load()
  } finally {
    checking.value = null
  }
}
const drawer = ref(false)
const currentId = ref<number | null>(null)
const editRecord = ref(false)
function open(id: number, edit = false) {
  editRecord.value = edit
  currentId.value = id
  drawer.value = true
}
const dayLabel = (d: string) => (d === today() ? t('common.today') : d === addDays(today(), 1) ? t('schedule.tomorrow') : weekdayLabel(dayjs(d).isoWeekday()))
</script>

<template>
  <div class="page">
    <el-result v-if="failed" icon="error" :title="t('schedule.loadFailed')">
      <template #extra><el-button @click="load">{{ t('common.refresh') }}</el-button></template>
    </el-result>
    <div v-else v-loading="loading" class="page-card">
      <template v-for="(group, index) in groups" :key="group.key">
        <div v-if="index === 2" class="head"><h3 class="page-title">{{ t('schedule.next14Days') }}</h3><CalendarSubscribe size="small" /></div>
        <section class="day">
          <div class="day-head" :class="{ today: !index }">
            {{ group.title }} <span class="muted">{{ t('schedule.sessionCount', { p0: group.rows.length }) }}</span>
            <span v-if="index === 1" class="muted">{{ t('schedule.pendingConfirmation') }} {{ group.rows.filter(s => s.status === 'SCHEDULED').length }} · {{ t('schedule.lessonRecordsToComplete') }} {{ group.rows.filter(missing).length }}</span>
          </div>
          <div v-if="!loading && !group.rows.length" class="muted">{{ group.empty }}</div>
          <div class="list">
            <div v-for="s in group.rows" :key="s.id" class="item" :style="kindStyle(s.kind)" @click="open(s.id)">
              <div class="when"><b v-if="index === 1">{{ dateOf(s.startAt).slice(5) }}</b><span>{{ timeRange(s) }}</span>
                <small v-if="started(s) && !ended(s)">{{ t('schedule.live') }}</small>
                <small v-else-if="nextId === s.id">{{ t('schedule.portalTimetable.next') }}</small>
              </div>
              <div class="body">
                <div class="title"><span class="kind">{{ KIND_LABEL[s.kind] }}</span>{{ sessionTitle(s) }}</div>
                <div class="muted">{{ s.room?.name ?? t('schedule.noRoomAssigned') }}<template v-if="s.vipPackage"><template v-if="showStudent(s)"> · {{ s.vipPackage.student.name }}</template> · {{ s.hours }}h</template></div>
              </div>
              <div class="ops" @click.stop>
                <DictTag dict="sessionStatuses" :value="s.status" />
                <span v-if="s.checkInAt" class="muted">{{ fmtTime(s.checkInAt) }}–{{ s.checkOutAt ? fmtTime(s.checkOutAt) : '' }}</span>
                <el-button v-if="checkOn && canCheckIn(s, now)" type="primary" :loading="checking === s.id" @click="doCheck(s, 'in')">{{ t('schedule.check.in') }}</el-button>
                <el-button v-if="!auth.me?.readOnly && started(s) && missing(s) && s.canEdit" @click="open(s.id, true)">{{ t('schedule.writeRecord') }}</el-button>
                <el-button v-if="checkOn && canCheckOut(s, now)" :type="ended(s) ? 'primary' : 'default'" :loading="checking === s.id" @click="doCheck(s, 'out')">{{ t('schedule.check.out') }}</el-button>
                <el-button v-if="!auth.me?.readOnly && started(s) && s.status === 'SCHEDULED' && s.canEdit && !(dict.rules?.vipRecordRequired && s.kind === 'VIP' && missing(s))" @click="confirm(s)">{{ t('schedule.confirmSession') }}</el-button>
              </div>
            </div>
          </div>
        </section>
      </template>
      <div v-if="groups.length === 2" class="head"><h3 class="page-title">{{ t('schedule.next14Days') }}</h3><CalendarSubscribe size="small" /></div>
      <div v-if="!loading" class="muted">{{ groups.length === 2 ? t('schedule.noSessionsInTheNext14Days') : t('schedule.next7Days') + ' · ' + weekCount }}</div>
    </div>
    <SessionDrawer v-model="drawer" :edit-record="editRecord" :session-id="currentId" @changed="load" />
  </div>
</template>

<style scoped>
.head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 12px; }
.head .page-title { margin: 0; }
.list { display: flex; flex-direction: column; gap: 8px; }
.item { display: flex; align-items: center; gap: 14px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--xh-border); border-left: 4px solid var(--c); cursor: pointer; transition: box-shadow 0.15s; }
.item:hover { box-shadow: var(--xh-shadow); }
.when { display: flex; flex-direction: column; min-width: 92px; font-variant-numeric: tabular-nums; }
.when span { color: var(--c); font-weight: 650; }
.body { flex: 1; min-width: 0; }
.title { font-weight: 550; display: flex; align-items: center; gap: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kind { font-size: 11px; color: var(--c); background: var(--bg); padding: 0 6px; border-radius: 4px; flex: none; }
.ops { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; }
.ops .el-button { margin-left: 0; }
.day { margin-bottom: 18px; }
.day-head { flex-wrap: wrap; font-weight: 650; margin-bottom: 8px; display: flex; gap: 8px; align-items: baseline; }
.day-head.today { color: var(--xh-primary); }
@media (max-width: 767px) {
  .title { white-space: normal; overflow-wrap: anywhere; }
  .body { flex-basis: 100%; overflow-wrap: anywhere; }
  .ops .el-button { min-height: 44px; }
  .item { flex-wrap: wrap; gap: 8px; }
  .when { min-width: 0; flex-direction: row; gap: 8px; }
  .ops { width: 100%; justify-content: flex-start; }
}
</style>
