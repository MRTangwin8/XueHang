<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { dayjs } from '@/utils/time'
import { hm, layoutColumns, REASON_LABEL } from '../utils'
import type { Plan } from '../api'

const props = defineProps<{
  date: string; timezone: string; busy?: Plan['day']['busy']; start: string; end: string; disabled: boolean; checking: boolean
}>()
const emit = defineEmits<{ pick: [start: string, end: string] }>()
const { t } = useI18n()
const height = 28, step = 15, latestEnd = 23 * 60 + 45
const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
const snap = (m: number) => Math.round(m / step) * step
const clamp = (m: number, low: number, high: number) => Math.max(low, Math.min(high, m))
const current = computed(() => ({ start: minutes(props.start), end: minutes(props.end) }))
const layout = computed(() => {
  const minute = (iso: string) => {
    const d = dayjs(iso).tz(props.timezone)
    const date = d.format('YYYY-MM-DD')
    return date < props.date ? 0 : date > props.date ? 1440 : d.hour() * 60 + d.minute()
  }
  const rows = (props.busy ?? []).map((b, id) => ({ ...b, id }))
  const lanes = layoutColumns(rows)
  const blocks = rows.map(b => ({ ...lanes.get(b.id)!, start: minute(b.startAt), end: minute(b.endAt),
    label: t('schedule.busyLabel', { reason: b.reasons.map(r => REASON_LABEL[r]).join(t('schedule.listSeparator')),
      title: b.hidden ? t('schedule.occupied') : b.title }) }))
  const first = Math.floor(Math.min(480, current.value.start, ...blocks.map(b => b.start)) / 60)
  const last = Math.ceil(Math.max(1320, current.value.end, ...blocks.map(b => b.end)) / 60)
  return { first, last, blocks }
})

const panel = ref<HTMLElement>()
const axis = ref<HTMLElement>()
const blue = ref<HTMLElement>()
type Mode = 'move' | 'start' | 'end' | 'draw'
// 检查结果可能在拖动中返回，固定本次手势的刻度和冲突列。
const drag = shallowRef<{ id: number; mode: Mode; y: number; anchor: number; layout: typeof layout.value }>()
const scale = computed(() => drag.value?.layout ?? layout.value)
const preview = ref<typeof current.value>()
const shown = computed(() => preview.value ?? current.value)
const limit = computed(() => Math.min(latestEnd, scale.value.last * 60))
const maxStart = computed(() => Math.max(shown.value.start, limit.value - (shown.value.end - shown.value.start)))
const label = computed(() => `${hm(shown.value.start)}–${hm(shown.value.end)}`)
function position({ start, end }: typeof current.value) {
  const size = Math.max(1, (end - start) * height / 60)
  return { top: (start / 60 - scale.value.first) * height + 'px', height: size + 'px' }
}
function at(y: number) {
  return scale.value.first * 60 + (y - axis.value!.getBoundingClientRect().top) * 60 / height
}
function range(mode: Mode, value: number, anchor = value) {
  const low = scale.value.first * 60, high = limit.value
  const { start, end } = current.value
  if (mode === 'move') {
    const duration = Math.max(step, end - start)
    if (duration > high - low) return current.value
    const from = clamp(value, low, high - duration)
    return { start: from, end: from + duration }
  }
  if (mode === 'start') {
    const to = Math.min(end, high)
    return to < low + step ? current.value : { start: clamp(value, low, to - step), end: to }
  }
  if (mode === 'end') return start > high - step ? current.value : { start, end: clamp(value, start + step, high) }
  const from = clamp(Math.min(value, anchor), low, high - step)
  return { start: from, end: clamp(Math.max(value, anchor), from + step, high) }
}
function commit({ start, end }: typeof current.value) {
  if (!props.disabled && (start !== current.value.start || end !== current.value.end)) emit('pick', hm(start), hm(end))
}
let frame = 0, pointerY = 0
function begin(e: PointerEvent) {
  if (props.disabled || drag.value || !e.isPrimary || e.button !== 0) return
  e.preventDefault()
  const target = e.target as HTMLElement
  const edge = target.dataset.edge
  const mode = edge === 'start' || edge === 'end' ? edge : blue.value?.contains(target) ? 'move' : 'draw'
  axis.value!.setPointerCapture(e.pointerId)
  blue.value?.focus({ preventScroll: true })
  drag.value = { id: e.pointerId, mode, y: e.clientY, anchor: at(e.clientY), layout: layout.value }
  window.addEventListener('keydown', escape, true)
}
function update() {
  const d = drag.value!
  const m = at(pointerY)
  preview.value = d.mode === 'draw' ? range('draw', snap(m), snap(d.anchor))
    : range(d.mode, snap(current.value[d.mode === 'end' ? 'end' : 'start'] + m - d.anchor))
}
function scroll() {
  const el = panel.value!
  const { top, bottom } = el.getBoundingClientRect()
  const delta = pointerY < top + 26 ? -5 : pointerY > bottom - 26 ? 5 : 0
  const before = el.scrollTop
  el.scrollTop += delta
  frame = 0
  if (el.scrollTop !== before) {
    update()
    frame = requestAnimationFrame(scroll)
  }
}
function select(e: PointerEvent) {
  const d = drag.value
  if (!d || e.pointerId !== d.id || (!preview.value && Math.abs(e.clientY - d.y) < 3)) return
  pointerY = e.clientY
  update()
  if (!frame) frame = requestAnimationFrame(scroll)
}
function finish(e: PointerEvent) {
  const d = drag.value
  if (!d || e.pointerId !== d.id) return
  select(e)
  if (preview.value) commit(preview.value)
  else if (d.mode === 'draw') commit(range('move', Math.floor(d.anchor / step) * step))
  cancel()
}
function cancel(e?: PointerEvent) {
  const d = drag.value
  if (!d || (e && e.pointerId !== d.id)) return
  drag.value = undefined
  preview.value = undefined
  cancelAnimationFrame(frame)
  frame = 0
  window.removeEventListener('keydown', escape, true)
  if (axis.value?.hasPointerCapture(d.id)) axis.value.releasePointerCapture(d.id)
}
function escape(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.preventDefault()
  e.stopPropagation()
  cancel()
}
function key(e: KeyboardEvent) {
  if (props.disabled || drag.value || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
  e.preventDefault()
  const delta = e.key === 'ArrowUp' ? -step : step
  commit(e.shiftKey ? range('end', current.value.end + delta) : range('move', current.value.start + delta))
  nextTick(() => blue.value?.scrollIntoView({ block: 'nearest' }))
}
watch([() => props.disabled, () => props.date, () => props.start, () => props.end], () => cancel())
onBeforeUnmount(cancel)
</script>
<template>
  <aside ref="panel" :class="{ disabled, checking: checking && !drag }">
    <strong>{{ date }}</strong><div v-if="!disabled" class="muted">{{ t('schedule.timelineHint') }}</div>
    <div ref="axis" class="axis" :class="[drag?.mode, { dragging: drag }]" @pointerdown="begin" @pointermove="select" @pointerup="finish"
      @pointercancel="cancel" @lostpointercapture="cancel">
      <div v-for="n in scale.last - scale.first" :key="n" class="hour" :style="{ height: height + 'px' }"><span>{{ hm((scale.first + n - 1) * 60) }}</span></div>
      <div v-if="scale.blocks.length" class="busy">
        <div v-for="(b, i) in scale.blocks" :key="i" class="block" :title="b.label"
          :style="{ ...position(b), left: b.lane * 100 / b.lanes + '%', width: 100 / b.lanes + '%' }">{{ b.label }}</div>
      </div>
      <div ref="blue" class="current" :class="{ short: shown.end - shown.start <= 30 }" :style="position(shown)" :tabindex="disabled ? -1 : 0" role="slider" aria-orientation="vertical" :aria-disabled="disabled"
        :aria-label="`${t('schedule.time')} ${date}`" :aria-valuenow="shown.start" :aria-valuetext="label" :aria-valuemin="scale.first * 60"
        :aria-valuemax="maxStart" aria-keyshortcuts="ArrowUp ArrowDown Shift+ArrowUp Shift+ArrowDown" @keydown="key">
        <span>{{ label }}</span><i data-edge="start"/><i data-edge="end"/>
      </div>
    </div>
  </aside>
</template>
<style scoped>
aside { flex:0 0 214px; font-size:12px; text-align:center; max-height:68vh; overflow:auto; scrollbar-gutter:stable; -webkit-user-select:none; user-select:none; overscroll-behavior:contain }
.checking { opacity:.78 }
.axis { position:relative; margin:12px 2px 10px 40px; cursor:crosshair; touch-action:none }
.hour { pointer-events:none; box-sizing:border-box; border-top:1px solid var(--el-border-color-lighter); text-align:left }
.hour span { display:inline-block; transform:translate(-39px,-9px); color:var(--el-text-color-secondary) }
.busy { position:absolute; inset:0 0 0 52% }
.block { position:absolute; box-sizing:border-box; overflow:hidden; text-align:left; padding:0 3px; border-radius:4px; background:#ffe4e6; color:#9f1239; line-height:14px; overflow-wrap:anywhere }
.current { position:absolute; inset-inline:0; display:grid; place-items:center; border-radius:4px; background:#dbeafe; box-shadow:inset 3px 0 #2563eb; color:#1e40af; cursor:grab }
.busy + .current { right:49% }
.current span { position:absolute; background:#dbeafe; border-radius:3px; font:600 11px/14px system-ui; white-space:nowrap }
.current i { position:absolute; inset-inline:0; height:10px; cursor:ns-resize }
.current i:first-of-type { top:-6px }
.current i:last-of-type { bottom:-6px }
.current i::after { content:''; position:absolute; left:35%; right:35%; top:4px; height:2px; background:#6095ef; border-radius:2px }
.current i:first-of-type::after { top:6px }
.current i:last-of-type::after { top:2px }
.short i:first-of-type { top:-10px }
.short i:last-of-type { bottom:-10px }
.current.short i::after { top:4px }
.current:focus-visible { outline:2px solid #2563eb; outline-offset:2px }
.axis.move { cursor:grabbing }
.axis.start,.axis.end { cursor:ns-resize }
.dragging .current,.disabled .current { pointer-events:none }
.disabled .axis { cursor:default; touch-action:auto }
.disabled i { display:none }
@media(max-width:899px) { aside { display:none } }
</style>
