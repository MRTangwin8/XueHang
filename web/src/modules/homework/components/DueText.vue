<script setup lang="ts">
/** 截止时间：未完成的显示「还剩 N 天 / N 小时」或「已过截止」；退回重交的过了截止也能交、不算迟交，不显示「已过截止」 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { fmtDateTime, tz } from '@/utils/time'

const { t } = useI18n()
const props = defineProps<{ due: string; done?: boolean; returned?: boolean }>()
const now = ref(Date.now())
let timer: ReturnType<typeof setTimeout>
function tick() {
  clearTimeout(timer)
  now.value = Date.now()
  const ms = Date.parse(props.due) - now.value
  if (!props.done && ms > 0) timer = setTimeout(tick, Math.min(ms, ms % 60_000 + 1))
}
watch(() => [props.due, props.done], tick, { immediate: true })
onBeforeUnmount(() => clearTimeout(timer))
const day = computed(() => {
  const date = tz(props.due).format('YYYY-MM-DD')
  const today = tz(now.value)
  if (date === today.format('YYYY-MM-DD')) return t('common.today')
  if (date === today.add(1, 'day').format('YYYY-MM-DD')) return t('homework.portal.tomorrow')
  return ''
})
const left = computed(() => {
  const ms = Date.parse(props.due) - now.value
  if (ms <= 0) return props.returned ? null : { text: t('homework.portal.overdue'), cls: 'danger' }
  if (ms < 60_000) return { text: t('homework.portal.soon'), cls: 'danger' }
  if (ms < 3_600_000) return { text: t('homework.portal.minutesLeft', { n: Math.floor(ms / 60_000) }), cls: 'warn' }
  const h = Math.floor(ms / 3_600_000)
  if (h < 24) return { text: t('homework.portal.hoursLeft', { n: h }), cls: 'warn' }
  return { text: t('homework.portal.daysLeft', { n: Math.floor(h / 24) }), cls: '' }
})
</script>

<template>
  <span>
    {{ t('homework.dueAt') }} {{ !done && day ? day + ' ' : '' }}{{ fmtDateTime(due) }}
    <b v-if="!done && left" :class="['left', left.cls]">{{ left.text }}</b>
  </span>
</template>

<style scoped>
.left { margin-left: 6px; font-weight: 600; }
.warn { color: var(--el-color-warning); }
.danger { color: var(--el-color-danger); }
</style>
