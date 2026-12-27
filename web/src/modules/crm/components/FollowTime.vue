<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { dayjs, TZ } from '@/utils/time'

const props = defineProps<{ date: string | null; status: string; zone?: string }>()
const { t } = useI18n()
const value = computed(() => props.date ? dayjs(props.date).tz(props.zone || TZ) : null)
const state = computed(() => {
  if (!value.value || ['SIGNED', 'LOST'].includes(props.status)) return ''
  const now = dayjs().tz(props.zone || TZ)
  return value.value.isBefore(now, 'day') ? 'overdue' : value.value.isSame(now, 'day') ? 'today' : ''
})
</script>
<template>
  <span v-if="state === 'overdue'" class="text-danger">{{ t('crm.messages.overdue') }} <span style="white-space: nowrap">{{ value?.format('YYYY-MM-DD HH:mm') }}</span></span>
  <el-text v-else-if="state === 'today'" type="warning">{{ t('common.today') }} {{ value?.format('HH:mm') }}</el-text>
  <span v-else>{{ value?.format('YYYY-MM-DD HH:mm') || '—' }}</span>
</template>
