<script setup lang="ts">
/** 预警情况的文字说明（列表、学习概况、知悉对话框共用） */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { tz } from '@/utils/time'
import type { Alert } from '../api'

const { t } = useI18n()
const props = defineProps<{ alert: Pick<Alert, 'kind' | 'detail'> }>()
const md = (d: string) => tz(d).format('M/D')

const lines = computed(() => {
  const d = props.alert.detail
  if (props.alert.kind === 'ABSENCE')
    return (d.classes ?? []).map((c) => t('learning.alerts.absenceText', { name: c.name, n: c.dates.length, dates: [...c.dates].reverse().map(md).join('、') }))
  if (props.alert.kind === 'HOMEWORK') {
    const items = d.items ?? []
    const titles = items.slice(0, 3).map((i) => `${i.title}（${md(i.dueAt)}）`).join('、') + (items.length > 3 ? '…' : '')
    return [t('learning.alerts.homeworkText', { n: items.length, titles })]
  }
  return [t('learning.alerts.lowRateText', { rate: d.rate ?? 0, recorded: d.recorded ?? 0, attended: d.attended ?? 0 })]
})
</script>

<template>
  <div class="alert-text">
    <div v-for="(l, i) in lines" :key="i">{{ l }}</div>
  </div>
</template>

<style scoped>
.alert-text { line-height: 1.6; }
</style>
