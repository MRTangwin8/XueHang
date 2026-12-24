<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '@/stores/auth'
import type { SessionPreset } from '../api'
import type { ScheduleFilters } from '../useScheduleFilters'
import SessionDialog from './SessionDialog.vue'

const props = defineProps<{ q: ScheduleFilters }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const auth = useAuth()
const single = ref(false)
const preset = ref<SessionPreset>({})
function open(extra: SessionPreset = {}) {
  const { campusId, date, teacherId, classGroupId, roomId, kinds } = props.q
  const kind = extra.kind ?? (kinds.length === 1 ? kinds[0] : undefined)
  const canClass = auth.can(['schedule.edit', 'schedule.class_own'])
  preset.value = {
    date, teacherId, classGroupId, roomId, ...extra,
    campusId: extra.campusId ?? campusId ?? (extra.roomId || roomId || classGroupId ? null : undefined),
    kind: kind === 'CLASS' && !canClass ? undefined : kind,
  }
  single.value = true
}
defineExpose({ open })
</script>

<template>
  <el-button type="primary" icon="Plus" @click="open()">{{ t('schedule.addSession') }}</el-button>
  <SessionDialog v-model="single" :preset="preset" @saved="emit('saved')" />
</template>
