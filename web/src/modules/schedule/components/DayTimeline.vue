<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { dayjs } from '@/utils/time'
import { hm, layoutColumns, REASON_LABEL } from '../utils'
import type { Plan } from '../api'

const props = defineProps<{ plan: Plan; start: string; end: string }>()
const emit = defineEmits<{ pick: [time: string] }>()
const { t } = useI18n()
const blocks = computed(() => {
  const { day, timezone } = props.plan
  const at = (time: string) => dayjs.tz(`${day.date} ${time}`, timezone).toISOString()
  const minute = (iso: string) => {
    const d = dayjs(iso).tz(timezone)
    const date = d.format('YYYY-MM-DD')
    return date < day.date ? 0 : date > day.date ? 1440 : d.hour() * 60 + d.minute()
  }
  const rows = [{ id: 0, startAt: at(props.start), endAt: at(props.end), label: `${props.start}–${props.end}` },
    ...day.busy.map((b, i) => ({ id: i + 1, ...b, label: t('schedule.busyLabel', {
      reason: b.reasons.map(r => REASON_LABEL[r]).join(t('schedule.listSeparator')), title: b.hidden ? t('schedule.occupied') : b.title,
    }) }))]
  const layout = layoutColumns(rows)
  return rows.map(r => ({ ...r, a: minute(r.startAt), b: minute(r.endAt), ...layout.get(r.id)! }))
})
const first = computed(() => Math.floor(Math.min(480, ...blocks.value.map(b => b.a)) / 60))
const last = computed(() => Math.ceil(Math.max(1320, ...blocks.value.map(b => b.b)) / 60))
const height = 28
function pick(e: MouseEvent) {
  const y = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top
  emit('pick', hm(first.value * 60 + Math.floor(y * 2 / height) * 30))
}
</script>
<template>
  <aside>
    <strong>{{ plan.day.date }}</strong><div class="muted">{{ t('schedule.timelineHint') }}</div>
    <div class="axis" @click.self="pick">
      <div v-for="n in last - first" :key="n" class="hour" :style="{ height: height + 'px' }"><span>{{ hm((first + n - 1) * 60) }}</span></div>
      <div v-for="b in blocks" :key="b.id" class="block" :class="{ current: !b.id }" :title="b.label"
        :style="{ top: (b.a / 60 - first) * height + 'px', height: Math.max(14, (b.b - b.a) * height / 60) + 'px', left: b.lane * 100 / b.lanes + '%', width: 100 / b.lanes + '%' }">{{ b.label }}</div>
    </div>
  </aside>
</template>
<style scoped>
aside { width:202px; font-size:12px; text-align:center; max-height:68vh; overflow:auto }
.axis { position:relative; margin:12px 0 0 40px; cursor:copy }
.hour { pointer-events:none; box-sizing:border-box; border-top:1px solid var(--el-border-color-lighter); text-align:left }
.hour span { display:inline-block; transform:translate(-39px,-9px); color:var(--el-text-color-secondary) }
.block { box-sizing:border-box; position:absolute; overflow:hidden; text-align:left; padding:1px 4px; border-radius:4px; background:#ffe4e6; color:#9f1239; cursor:default; line-height:14px; overflow-wrap:anywhere }
.current { background:#dbeafe; color:#1e40af; border-left:3px solid #2563eb }
@media(max-width:899px) { aside { display:none } }
</style>
