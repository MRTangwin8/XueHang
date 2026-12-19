<script setup lang="ts">
/** 截止时间：未完成的显示「还剩 N 天 / N 小时」或「已过截止」；退回重交的过了截止也能交、不算迟交，不显示「已过截止」 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { fmtDateTime } from '@/utils/time'

const { t } = useI18n()
const props = defineProps<{ due: string; done?: boolean; returned?: boolean }>()
const left = computed(() => {
  const ms = new Date(props.due).getTime() - Date.now()
  if (ms < 0) return props.returned ? null : { text: t('homework.portal.overdue'), cls: 'danger' }
  const h = Math.floor(ms / 3_600_000)
  if (h < 24) return { text: t('homework.portal.hoursLeft', { n: Math.max(1, h) }), cls: 'warn' }
  return { text: t('homework.portal.daysLeft', { n: Math.floor(h / 24) }), cls: '' }
})
</script>

<template>
  <span>
    {{ t('homework.dueAt') }} {{ fmtDateTime(due) }}
    <b v-if="!done && left" :class="['left', left.cls]">{{ left.text }}</b>
  </span>
</template>

<style scoped>
.left { margin-left: 6px; font-weight: 600; }
.warn { color: var(--el-color-warning); }
.danger { color: var(--el-color-danger); }
</style>
