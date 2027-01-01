<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 课程表：周视图（时间 × 星期），可按校区 / 老师 / 班课 / 教室 / 类型筛选；点课次直接确认或修改 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useIsMobile } from '@/utils/format'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { dayjs, fmtTime, today, tz } from '@/utils/time'
import { scheduleApi, type SessionItem } from '../api'
import { weekdayLabel, addDays, dateOf, hm, kindStyle, layoutColumns, minutesOfDay, mondayOf, timeRange } from '../utils'
import { useScheduleFilters } from '../useScheduleFilters'
import ScheduleToolbar from '../components/ScheduleToolbar.vue'
import KindLegend from '../components/KindLegend.vue'
import SessionDrawer from '../components/SessionDrawer.vue'

const { t } = useI18n()

const { q, canCreate, list, loading, failed, sessions } = useScheduleFilters('week')
const toolbar = ref<InstanceType<typeof ScheduleToolbar>>()
const isMobile = useIsMobile()
const week = computed(() => mondayOf(q.date))
const load = sessions(() => ({ from: week.value, to: addDays(week.value, 7) }))

// ---------------- 网格 ----------------
const START_H = 8, END_H = 22, HOUR_H = 52
const hours = Array.from({ length: END_H - START_H }, (_, i) => START_H + i)
const days = computed(() => Array.from({ length: 7 }, (_, i) => addDays(week.value, i)))
const grid = ref<HTMLElement>()
let positioned = false
watch(loading, busy => {
  if (busy || failed.value || positioned || !grid.value || !days.value.includes(today())) return
  positioned = true
  if (isMobile.value) grid.value.querySelector('.m-day-head.today')?.scrollIntoView({ block: 'center' })
  else grid.value.scrollTop = Math.max(0, tz().hour() - START_H - 1) * HOUR_H
}, { flush: 'post' })
const byDay = computed(() => {
  const m = new Map<string, SessionItem[]>()
  for (const s of list.value) {
    const d = dateOf(s.startAt)
    m.set(d, [...(m.get(d) ?? []), s])
  }
  return m
})
function blocks(d: string) {
  const items = byDay.value.get(d) ?? []
  const lay = layoutColumns(items)
  return items.map((s) => {
    const a = Math.max(minutesOfDay(s.startAt), START_H * 60)
    const b = Math.min(Math.max(dateOf(s.endAt) === d ? minutesOfDay(s.endAt) : 24 * 60, a + 20), END_H * 60)
    const { lane, lanes } = lay.get(s.id)!
    return { s, top: ((a - START_H * 60) / 60) * HOUR_H, height: Math.max(((b - a) / 60) * HOUR_H - 2, 22), left: (lane / lanes) * 100, width: 100 / lanes }
  })
}

const isPast = (s: SessionItem) => new Date(s.endAt).getTime() < Date.now()
const auth = useAuth()
const dict = useDict()
const canQuickConfirm = (s: SessionItem) => !auth.me?.readOnly && s.canEdit && s.status === 'SCHEDULED' && new Date(s.startAt).getTime() <= Date.now()
  && !(s.kind === 'VIP' && dict.rules?.vipRecordRequired && !s.hasRecord)

async function quickConfirm(s: SessionItem) {
  try {
    await ElMessageBox.confirm(t('schedule.quickConfirmPrompt', { p0: s.title, p1: timeRange(s), p2: s.kind === 'VIP' ? t('schedule.hWillBeConfirmed',
      { p0: s.hours }) : '' }), t('schedule.confirmSession'), { type: 'info' })
  } catch {
    return
  }
  await scheduleApi.confirm(s.id, s.updatedAt)
  ElMessage.success(t('schedule.confirmed'))
  load()
}

// ---------------- 对话框 ----------------
const drawer = ref(false)
const currentId = ref<number | null>(null)
const drag = ref<{ date: string; anchor: number; start: number; end: number; pointer: number }>()
let captureEl: HTMLElement | undefined
function cancelDrag() {
  const d = drag.value
  if (!d) return
  drag.value = undefined
  window.removeEventListener('keydown', onEscape, true)
  window.removeEventListener('blur', cancelDrag)
  if (captureEl?.hasPointerCapture(d.pointer)) captureEl.releasePointerCapture(d.pointer)
  captureEl = undefined
}
function onEscape(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !drag.value) return
  e.preventDefault()
  e.stopPropagation()
  cancelDrag()
}
function pointerCancelled(e: PointerEvent) {
  if (drag.value?.pointer === e.pointerId) cancelDrag()
}
watch([week, canCreate, isMobile], cancelDrag, { flush: 'sync' })
onBeforeUnmount(cancelDrag)
function slot(e: PointerEvent) {
  const y = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top
  return Math.max(START_H * 60, Math.min(END_H * 60 - 30, START_H * 60 + Math.floor(y * 2 / HOUR_H) * 30))
}
function begin(date: string, e: PointerEvent) {
  if (!canCreate.value || e.button || drag.value) return
  const anchor = slot(e)
  drag.value = { date, anchor, start: anchor, end: Math.min(END_H * 60, anchor + 60), pointer: e.pointerId }
  captureEl = e.currentTarget as HTMLElement
  captureEl.setPointerCapture(e.pointerId)
  window.addEventListener('keydown', onEscape, true)
  window.addEventListener('blur', cancelDrag)
}
function select(e: PointerEvent) {
  const d = drag.value
  if (!d || d.pointer !== e.pointerId) return
  const m = slot(e)
  d.start = Math.min(m, d.anchor)
  d.end = Math.min(END_H * 60, Math.max(m, d.anchor) + (m === d.anchor ? 60 : 30))
}
function finish(e: PointerEvent) {
  const d = drag.value
  if (!d || d.pointer !== e.pointerId) return
  select(e)
  cancelDrag()
  toolbar.value?.open({ date: d.date, startTime: hm(d.start), endTime: hm(d.end) })
}
function open(id: number) {
  currentId.value = id
  drawer.value = true
}
const weekLabel = computed(() => `${week.value} ~ ${addDays(week.value, 6).slice(5)}`)
function hint(e: MouseEvent) {
  const el = e.currentTarget as HTMLElement
  el.style.setProperty('--hint', e.offsetY + 'px')
}
</script>

<template>
  <div class="page">
    <div class="page-card">
      <ScheduleToolbar ref="toolbar" page="week" :q="q" :can-create="canCreate"
        :empty="!failed && !loading && !list.length" @saved="load" />
      <div v-if="failed" class="summary">{{ t('schedule.loadFailed') }} <el-button @click="load">{{ t('common.refresh') }}</el-button></div>
      <template v-else>
      <div class="summary">
        <b>{{ weekLabel }}</b>
        <span class="muted">{{ t('schedule.totalSessions', { p0: list.length }) }}</span>
        <span class="spacer" />
        <KindLegend />
        <span v-if="canCreate && !isMobile" class="muted">{{ t('schedule.dragHint') }}</span>
      </div>

      <!-- 手机：按日期列表 -->
      <div v-if="isMobile" ref="grid" v-loading="loading">
        <div v-for="d in days" :key="d" class="m-day">
          <div class="m-day-head" :class="{ today: d === today() }">{{
            d.slice(5)
          }} {{
            weekdayLabel(dayjs(d).isoWeekday())
          }}<span class="muted">{{
            t('schedule.sessionCount', { p0: (byDay.get(d) ?? []).length })
          }}</span>
          </div>
          <div
            v-for="s in byDay.get(d) ?? []"
            :key="s.id"
            class="m-item"
            :class="[s.status, { past: isPast(s) }]"
            :style="kindStyle(s.kind)"
            @click="open(s.id)"
          >
            <span class="t">{{ timeRange(s) }}</span>
            <span class="n">{{ s.title }}<small class="muted"> {{ s.room?.name }} · {{ s.teacher?.name }}</small></span>
            <el-button v-if="canQuickConfirm(s)" size="small" type="primary" plain @click.stop="quickConfirm(s)">{{ t('common.confirmTitle') }}</el-button>
            <el-icon v-else-if="s.status === 'CONFIRMED'" class="ok"><CircleCheckFilled /></el-icon>
          </div>
        </div>
      </div>

      <!-- 桌面：时间 × 星期 -->
      <div v-else ref="grid" v-loading="loading" class="tt-scroll">
        <div class="tt">
          <div class="tt-head">
            <div class="tt-corner" />
            <div v-for="d in days" :key="d" class="tt-day" :class="{ today: d === today() }">
              <b>{{ weekdayLabel(dayjs(d).isoWeekday()) }}</b><span>{{ d.slice(5) }}</span>
            </div>
          </div>
          <div class="tt-body" :style="{ height: `${hours.length * HOUR_H}px` }">
            <div class="tt-times">
              <div v-for="h in hours" :key="h" class="tt-time" :style="{ height: `${HOUR_H}px` }">{{ String(h).padStart(2, '0') }}:00</div>
            </div>
            <div
              v-for="d in days"
              :key="d"
              class="tt-col"
              :class="{ today: d === today(), creatable: canCreate }"
              :style="{ '--hh': `${HOUR_H}px` }"
              @mousemove.self="hint" @pointerdown.self="begin(d, $event)" @pointermove="select"
              @pointerup="finish" @lostpointercapture="pointerCancelled" @pointercancel="pointerCancelled"
            >
              <div v-if="drag?.date === d" class="selection" :style="{ top: (drag.start / 60 - START_H) * HOUR_H + 'px', height: (drag.end - drag.start) * HOUR_H / 60 + 'px' }">
                {{ hm(drag.start) }}–{{ hm(drag.end) }}
              </div>
              <div
                v-for="b in blocks(d)"
                :key="b.s.id"
                class="tt-block"
                :class="[b.s.status, { past: isPast(b.s) }]"
                :style="
                  
                  { ...kindStyle(b.s.kind), top: `${b.top}px`, height: `${b.height}px`, left: `calc(${b.left}% +
                  
                    2px)`, width: `calc(${b.width}% - 4px)` }
                
                "
                :title="`${timeRange(b.s)} ${b.s.title} ${b.s.room?.name ?? ''} ${b.s.teacher?.name ?? ''}`"
                @click="open(b.s.id)"
              >
                <div class="bt"><span>{{ fmtTime(b.s.startAt) }}–<wbr />{{ fmtTime(b.s.endAt) }}</span><el-icon v-if="b.s.status === 'CONFIRMED'" class="ok"><CircleCheckFilled /></el-icon></div>
                <div class="bn">{{ b.s.title }}</div>
                <div class="bm">{{ b.s.room?.name }}<template v-if="b.s.teacher"> · {{ b.s.teacher.name }}</template></div>
                <button v-if="canQuickConfirm(b.s)" class="quick" :title="t('schedule.confirmSession')" @click.stop="quickConfirm(b.s)">
                <el-icon>
                <Select />
                </el-icon>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      </template>
    </div>

    <SessionDrawer v-model="drawer" :session-id="currentId" @changed="load" />
  </div>
</template>

<style scoped>
.summary { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 10px; }
.summary .spacer { flex: 1; }
.tt-scroll { contain: inline-size; overflow: auto; max-height: calc(100vh - 250px); border: 1px solid var(--xh-border); border-radius: 10px; }
.tt { min-width: 900px; }
.tt-head { display: flex; position: sticky; top: 0; z-index: 3; background: #f7f8fc; border-bottom: 1px solid var(--xh-border); }
.tt-corner { width: 56px; flex: none; }
.tt-day { flex: 1; padding: 6px; text-align: center; display: flex; flex-direction: column; font-size: 13px; color: #475569; border-left: 1px solid var(--xh-border); }
.tt-day span { font-size: 12px; color: var(--xh-text-2); }
.tt-day.today { background: var(--xh-primary-soft); color: var(--xh-primary); }
.tt-body { display: flex; position: relative; }
.tt-times { width: 56px; flex: none; }
.tt-time { font-size: 11px; color: var(--xh-text-2); text-align: right; padding-right: 6px; transform: translateY(-7px); font-variant-numeric: tabular-nums; }
.tt-time:first-child { transform: none; }
.tt-col {
  flex: 1; position: relative; border-left: 1px solid var(--xh-border);
  background-image: repeating-linear-gradient(to bottom, transparent 0, transparent calc(var(--hh) - 1px), #eef0f6 calc(var(--hh) - 1px), #eef0f6 var(--hh));
}
.tt-col.today { background-color: #fafaff; }
.tt-col.creatable { cursor: copy; user-select: none; }
.selection { position: absolute; inset-inline: 2px; z-index: 3; pointer-events: none; background: #bfdbfeaa; border: 1px solid #2563eb; color: #1e40af; border-radius: 6px; text-align: center; font-size: 12px; }
.tt-block {
  position: absolute; border-radius: 7px; padding: 3px 6px; overflow: hidden; cursor: pointer; font-size: 12px; line-height: 1.35;
  background: var(--bg); border-left: 3px solid var(--c); box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
}
.tt-block:hover { box-shadow: 0 4px 12px rgba(15, 23, 42, 0.15); z-index: 2; }
.tt-block.CONFIRMED { background: color-mix(in srgb, var(--bg) 55%, #fff); }
.tt-block.SCHEDULED.past { border-left-style: dashed; }
.bt { color: var(--c); font-weight: 650; display: flex; align-items: center; gap: 3px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.bn { font-weight: 500; overflow-wrap: anywhere; }
.bm { color: var(--xh-text-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ok { color: var(--xh-teal); }
.quick {
  position: absolute; right: 3px; top: 3px; width: 22px; height: 22px; border-radius: 6px; border: none; cursor: pointer;
  background: var(--xh-primary); color: #fff; display: flex; align-items: center; justify-content: center; opacity: 0.85;
}
.quick:hover { opacity: 1; }
/* 同一时段课多时卡片很窄，按钮会盖住课名：平时隐藏，鼠标移上去才出现（点卡片打开详情也能确认） */
.tt-block { container-type: inline-size; }
@container (max-width: 110px) {
  .quick { display: none; }
  .tt-block:hover .quick { display: flex; }
}
@container (max-width: 82px) {
  .bt { white-space: normal; line-height: 1.2; font-size: 11px; align-items: flex-start; gap: 1px; }
  .bn { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
}
.m-day { background: #fff; border: 1px solid var(--xh-border); border-radius: 10px; padding: 8px 10px; margin-bottom: 8px; }
.m-day-head { display: flex; gap: 8px; align-items: center; font-weight: 600; }
.m-day-head.today { color: var(--xh-primary); }
.m-item { display: flex; align-items: center; gap: 8px; padding: 7px 8px; margin-top: 6px; border-radius: 8px; background: var(--bg); border-left: 3px solid var(--c); font-size: 13px; }
.m-item .t { color: var(--c); font-weight: 650; white-space: nowrap; font-variant-numeric: tabular-nums; }
.m-item .n { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.m-item.SCHEDULED.past { border-left-style: dashed; }
.creatable { position: relative }
.creatable:hover:not(:has(> :hover))::after {
  content: '+'; pointer-events: none; position: absolute; transform: translate(-50%, -50%);
  left: 50%; top: 50%; font-size: 21px; color: var(--xh-primary); opacity: .45;
}
.tt-col.creatable:hover:not(:has(> :hover))::after { top: var(--hint, 50%) }
</style>
