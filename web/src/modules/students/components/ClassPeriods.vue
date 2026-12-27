<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { useDialogWidth } from '@/utils/format'
import RosterImpact from '@/modules/schedule/components/RosterImpact.vue'
import type { StudentDetail } from '../api'

const props = defineProps<{ student: StudentDetail }>()
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const auth = useAuth()
const editable = computed(() => auth.can('class.manage') && !auth.me?.readOnly && !props.student.deletedAt)
const width = useDialogWidth('510px')
const open = ref(false), busy = ref(false)
const impact = ref<InstanceType<typeof RosterImpact>>()
const groups = ref<{ id: number; name: string; campus: { name: string } }[]>([])
const original = ref<StudentDetail['periods'][number]>()
const group = ref<number>(), start = ref(''), end = ref<string | null>(null)
async function edit(p?: StudentDetail['periods'][number]) {
  groups.value = await api.get('/schedule/roster/options')
  original.value = p
  group.value = p?.classGroupId
  start.value = p?.start ?? ''
  end.value = p?.end ?? null
  open.value = true
}
async function save() {
  busy.value = true
  try {
    await api.post(`/schedule/roster/${group.value}/period`, { studentId: props.student.id, periodId: original.value?.periodId,
      updatedAt: original.value?.updatedAt, start: start.value, end: end.value || null })
    open.value = false
    emit('changed')
  } finally { busy.value = false }
}
</script>

<template>
  <h3 class="page-title" style="margin-top: 20px">{{ t('schedule.member.history') }}
    <el-button v-if="editable" link type="primary" @click="edit()">{{ t('schedule.add') }}</el-button>
  </h3>
  <div v-for="(p, i) in student.periods" :key="p.periodId ?? `hidden-${i}`" class="toolbar">
    <strong>{{ p.name ?? t('schedule.member.otherCampus') }}</strong>
    <span>{{ t('schedule.joined') }} {{ p.start }}</span>
    <span v-if="p.end">{{ t('schedule.member.leave') }} {{ p.end }}</span>
    <span v-if="p.reason">{{ p.reason }}</span>
    <el-button v-if="editable && !p.locked" link type="primary" @click="edit(p)">{{ t('common.edit') }}</el-button>
  </div>
  <el-dialog v-model="open" :title="t('schedule.member.history')" :width="width" append-to-body>
    <el-form label-position="top">
      <el-form-item :label="t('students.messages.class')">
        <el-select v-model="group" filterable :disabled="!!original">
          <el-option v-for="g in groups" :key="g.id" :value="g.id" :label="`${g.name} · ${g.campus.name}`" />
        </el-select>
      </el-form-item>
      <el-form-item :label="t('schedule.joined')"><el-date-picker v-model="start" value-format="YYYY-MM-DD" :clearable="false" /></el-form-item>
      <el-form-item :label="t('schedule.member.leave')"><el-date-picker v-model="end" value-format="YYYY-MM-DD" /></el-form-item>
    </el-form>
    <RosterImpact v-if="open && group && start" ref="impact" :group="group" :start="start" :end="end" :period-id="original?.periodId" />
    <template #footer>
      <el-button @click="open = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="busy" :disabled="!group || !start || !impact?.ready" @click="save">{{ t('common.save') }}</el-button>
    </template>
  </el-dialog>
</template>
