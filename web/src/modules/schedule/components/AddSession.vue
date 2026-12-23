<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '@/stores/auth'
import type { SessionPreset } from '../api'
import type { ScheduleFilters } from '../useScheduleFilters'
import SessionDialog from './SessionDialog.vue'
import BatchDialog from './BatchDialog.vue'

const props = defineProps<{ q: ScheduleFilters }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const auth = useAuth()
const single = ref(false)
const batch = ref(false)
const preset = ref<SessionPreset>({})
function open(extra: SessionPreset = {}, weekly = false) {
  const { campusId, date, teacherId, classGroupId, roomId, kinds } = props.q
  const kind = extra.kind ?? (kinds.length === 1 ? kinds[0] : undefined)
  const canClass = auth.can(['schedule.edit', 'schedule.class_own'])
  preset.value = {
    date, teacherId, classGroupId, roomId, ...extra,
    campusId: extra.campusId ?? campusId ?? (extra.roomId || roomId || classGroupId ? null : undefined),
    kind: kind === 'CLASS' && !canClass ? undefined : kind,
  }
  if (weekly) batch.value = true
  else single.value = true
}
function command(action: string) {
  if (action === 'VIP' || action === 'OTHER') open({ kind: action })
  else open({}, action === 'batch')
}
defineExpose({ open })
</script>

<template>
  <el-dropdown split-button type="primary" trigger="click" @click="open()" @command="command">
    <el-icon><Plus /></el-icon>{{ t('schedule.addSession') }}
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item command="single">{{ t('schedule.singleSession') }}</el-dropdown-item>
        <el-dropdown-item command="batch">{{ t('schedule.weeklyBatch') }}</el-dropdown-item>
        <el-dropdown-item command="VIP">{{ t('schedule.bookVip') }}</el-dropdown-item>
        <el-dropdown-item command="OTHER">{{ t('schedule.otherUsage') }}</el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
  <SessionDialog v-model="single" :preset="preset" allow-batch @batch="open($event, true)" @saved="emit('saved')" />
  <BatchDialog v-model="batch" :preset="preset" @saved="emit('saved')" />
</template>
