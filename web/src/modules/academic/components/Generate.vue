<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessageBox } from 'element-plus'
import { useDialogWidth } from '@/utils/format'
import { academic, type Batch, type Candidate, type Label, type Section, type Term } from '../api'
import { local } from '../useAcademic'

const props = defineProps<{ row: Section; term: Term }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const width = useDialogWidth('780px')
const result = ref<Batch>(), selected = ref<Batch['obsolete']>([]), rooms = ref<Label[]>([])
const tab = ref<keyof Batch>('generate'), busy = ref(false), done = ref(false)
const tabs = ['generate','conflicts','skipped','obsolete'] as const
const zone = computed(() => props.term.campus.timezone)
function select(rows: Candidate[]) {
  selected.value = result.value?.obsolete.filter(r => rows.includes(r)) ?? []
}
function reasons(row: Candidate) { return (row.reasons ?? (row.reason ? [row.reason] : [])).map(r => t('academic.' + r)).join(' · ') }
async function load(preview: boolean) {
  busy.value = true
  try {
    const data = await academic.generate(props.row.id, preview)
    result.value = data; done.value = !preview; selected.value = []
    tab.value = data.obsolete.length ? 'obsolete' : data.generate.length ? 'generate' : data.conflicts.length ? 'conflicts' : 'skipped'
  } finally { busy.value = false }
}
onMounted(async () => { rooms.value = (await academic.options(props.term.campusId)).rooms; await load(true) })
async function cancel() {
  const chosen = selected.value
  if (!await ElMessageBox.confirm(t('academic.confirmCancel', { n: chosen.length }), t('common.confirmTitle'), { type: 'warning' }).catch(() => false)) return
  busy.value = true
  try { await academic.cancel(props.row.id, chosen); await load(true) } finally { busy.value = false }
}
</script>
<template>
  <el-dialog :model-value="true" :title="row.name + ' · ' + t('academic.preview')" :width="width" @close="emit('close')">
    <div v-loading="busy" style="min-height:160px">
      <template v-if="result">
        <el-alert v-if="result.obsolete.length" type="warning" :closable="false" :title="t('academic.obsoleteHint')" />
        <el-tabs v-model="tab">
          <el-tab-pane v-for="k in tabs" :key="k" :name="k" :label="t('academic.' + (k === 'generate' ? (done ? 'generated' : 'pending') : k)) + ' (' + result[k].length + ')'" />
        </el-tabs>
        <el-table :key="tab" :data="result[tab]" max-height="380" @selection-change="select">
          <el-table-column v-if="tab === 'obsolete'" type="selection" width="44" />
          <el-table-column :label="t('academic.zone', { zone })" min-width="210"><template #default="{ row }: any">{{ local(row.startAt, zone) }}–{{ local(row.endAt, zone, 'HH:mm') }}</template></el-table-column>
          <el-table-column :label="t('academic.room')" min-width="105"><template #default="{ row }: any">{{ rooms.find(r => r.id === row.roomId)?.name ?? row.roomId }}</template></el-table-column>
          <el-table-column v-if="tab === 'conflicts' || tab === 'skipped'" :label="t('academic.reason')" min-width="125"><template #default="{ row }: any">{{ reasons(row) }}</template></el-table-column>
        </el-table>
      </template>
    </div>
    <template #footer>
      <el-button @click="emit('close')">{{ t('common.close') }}</el-button>
      <el-button v-if="tab === 'obsolete'" type="danger" :loading="busy" :disabled="!selected.length" @click="cancel">{{ t('academic.cancelSelected') }}</el-button>
      <el-button v-else-if="!done" type="primary" :disabled="!result?.generate.length" :loading="busy" @click="load(false)">{{ t('academic.generate') }} ({{ result?.generate.length ?? 0 }})</el-button>
    </template>
  </el-dialog>
</template>
