<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessageBox } from 'element-plus'
import StudentSelect from '@/components/StudentSelect.vue'
import { useDialogWidth } from '@/utils/format'
import { registration, type BatchResult, type Pupil, type SectionItem } from '../registration'
import type { Label } from '../api'

const props = defineProps<{ row: SectionItem; campusId: number; programs: Label[] }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const { t } = useI18n(), width = useDialogWidth('600px')
const mode = ref('manual'), ids = ref<number[]>([]), programId = ref<number>(), year = ref<number>()
const matched = ref<Pupil[]>([]), loading = ref(false), saving = ref(false), force = ref(false), reason = ref('')
const result = ref<BatchResult>()
const selected = computed(() => mode.value === 'manual' ? ids.value : matched.value.map(s => s.id))
let revision = 0
watch([mode, programId, year], async () => {
  const version = ++revision
  matched.value = []; loading.value = false
  if (mode.value !== 'filter' || !(programId.value || year.value)) return
  loading.value = true
  try {
    const rows = await registration.candidates(props.row.id, { programId: programId.value, academicYear: year.value || undefined })
    if (version === revision) matched.value = rows
  } finally { if (revision === version) loading.value = false }
})
async function save() {
  const studentIds = selected.value.slice()
  if (!studentIds.length || saving.value || !await ElMessageBox.confirm(t('academic.reg.batchConfirm', { n: studentIds.length, name: props.row.name }), t('common.confirmTitle')).catch(() => false)) return
  saving.value = true
  try {
    result.value = await registration.batch(props.row.id, { studentIds, force: force.value, reason: reason.value,
      ...(mode.value === 'filter' && { programId: programId.value, academicYear: year.value || undefined }) })
    emit('saved')
  } finally { saving.value = false }
}
</script>
<template>
  <el-dialog :model-value="true" append-to-body :title="t('academic.reg.batch') + ' · ' + row.name" :width="width" :close-on-click-modal="false" @close="emit('close')">
    <el-form v-if="!result" label-position="top" :disabled="saving">
      <el-form-item><el-radio-group v-model="mode">
        <el-radio-button v-for="k in ['manual', 'filter']" :key="k" :value="k">{{ t('academic.reg.' + k) }}</el-radio-button>
      </el-radio-group></el-form-item>
      <el-form-item v-if="mode === 'manual'" :label="t('search.student')"><StudentSelect v-model="ids" :campus-id="campusId" status="ENROLLED" multiple /></el-form-item>
      <template v-else>
        <el-form-item :label="t('academic.reg.program')"><el-select v-model="programId" clearable filterable>
          <el-option v-for="p in programs" :key="p.id" :value="p.id" :label="p.name" />
        </el-select></el-form-item>
        <el-form-item :label="t('academic.reg.year')"><el-input-number v-model="year" :min="1" :max="99" :precision="0" /></el-form-item>
        <p>{{ t('academic.reg.matched', { n: matched.length }) }}</p>
        <div class="names" v-loading="loading"><span v-for="r in matched" :key="r.id">{{ r.name }} ({{ r.studentNo }})</span></div>
      </template>
      <el-checkbox v-model="force">{{ t('academic.reg.force') }}</el-checkbox>
      <el-form-item v-if="force" :label="t('academic.reason')" required><el-input v-model="reason" type="textarea" maxlength="500" /></el-form-item>
    </el-form>
    <template v-else>
      <el-alert :type="result.items.length === result.count ? 'success' : 'warning'" :closable="false"
        :title="t('academic.reg.result', { ok: result.count, fail: result.items.length - result.count })" />
      <el-table :data="result.items" max-height="360">
        <el-table-column prop="studentNo" :label="t('auth.studentNo')" />
        <el-table-column prop="name" :label="t('search.student')" />
        <el-table-column :label="t('common.status')" min-width="150"><template #default="{ row }: any">{{ row.ok ? t('academic.reg.status.CONFIRMED') : row.reason }}</template></el-table-column>
      </el-table>
    </template>
    <template #footer>
      <el-button @click="emit('close')">{{ t('common.close') }}</el-button>
      <el-button v-if="!result" type="primary" :disabled="loading || !selected.length || (force && !reason.trim())" :loading="saving" @click="save">{{ t('academic.reg.batch') }} ({{ selected.length }})</el-button>
    </template>
  </el-dialog>
</template>
<style scoped>
.names { display:flex; gap:6px 12px; flex-wrap:wrap; min-height:28px; max-height:160px; overflow:auto; color:var(--xh-text-2) }
.el-checkbox { white-space:normal; height:auto; min-height:40px }
</style>
