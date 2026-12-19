<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { downloadFile, useDialogWidth } from '@/utils/format'
import CampusSelect from './CampusSelect.vue'

type Line = { row: number; name: string; studentNo?: string; score?: number; error?: string; detail?: string; password?: string }
type Preview = { lines: Line[]; token?: string; count?: number; error?: string }
const props = defineProps<{ kind: 'customers' | 'students' | 'grades'; section?: number }>()
const emit = defineEmits<{ done: [] }>()
const auth = useAuth(), { t } = useI18n(), width = useDialogWidth('850px')
const open = ref(false), busy = ref(false), campus = ref(auth.me?.campusId), result = ref<Preview>(), input = ref<HTMLInputElement>()
const query = computed(() => `kind=${props.kind}&id=${props.section ?? campus.value}`)
const ready = computed(() => !busy.value && !!(props.section ?? campus.value))
const title = computed(() => `Excel · ${t('common.import')} · ${t({ customers: 'crm.menu.myCustomers', students: 'students.messages.studentRecord', grades: 'transcript.grades' }[props.kind])}`)
function reset() {
  result.value = undefined
  if (input.value) input.value.value = ''
}
function download() {
  downloadFile(`/api/batch/template?${query.value}`, `${props.kind}.xlsx`).catch(e => ElMessage.error(String(e)))
}
async function submit(confirm = false) {
  const file = input.value?.files?.[0], token = result.value?.token
  if (!ready.value || !file || (confirm && !token)) return
  busy.value = true
  result.value = undefined
  try {
    const form = new FormData()
    form.append('file', file)
    result.value = await api.post<Preview>(`/batch/excel?${query.value}${confirm ? '&confirm=' + token : ''}`, form, { timeout: 120000 })
    if (result.value.count) emit('done')
  } finally { busy.value = false }
}
</script>

<template>
  <el-button v-if="!auth.me?.readOnly" icon="Upload" @click="open = true">Excel · {{ t('common.import') }}</el-button>
  <el-dialog v-model="open" :width="width" :title="title" append-to-body destroy-on-close :close-on-click-modal="false"
    :close-on-press-escape="!busy && !result?.count" :show-close="!busy" @closed="reset">
    <template v-if="!result?.count">
      <el-alert :closable="false" type="info" :title="t(`batch.${kind}`)" />
      <div class="toolbar" style="margin: 14px 0">
        <CampusSelect v-if="!section" v-model="campus" :placeholder="t('common.campus')" :clearable="false" :disabled="busy" style="width: 180px" @change="reset" />
        <el-button :disabled="!ready" @click="download">{{ t('quiz.import.template') }}</el-button>
        <input ref="input" type="file" accept=".xlsx" :disabled="!ready" style="max-width:100%" @change="result = undefined; submit()" />
        <el-button :disabled="!ready" @click="submit()">{{ t('quiz.import.check') }}</el-button>
      </div>
    </template>
    <el-alert v-else type="success" :closable="false" :title="t('batch.imported', { n: result.count })" :description="kind === 'students' ? t('batch.once') : undefined" />
    <el-alert v-if="result && !result.count && !result.token" type="error" :closable="false" :title="t(result.error ? 'batch.template' : 'batch.failed')" />
    <el-table v-if="result?.lines.length" :data="result.lines" max-height="390" style="margin-top:12px">
      <el-table-column prop="row" label="#" width="60" />
      <el-table-column prop="name" :label="t('crm.messages.name')" min-width="110" />
      <el-table-column v-if="section || (kind === 'students' && result.count)" prop="studentNo" :label="t('auth.studentNo')" min-width="130" />
      <el-table-column v-if="section" prop="score" :label="t('transcript.score')" />
      <template v-else>
        <el-table-column v-for="key in ['phone','wechat','email']" :key="key" :prop="key" :label="t(`crm.messages.${key}`)" min-width="115" />
        <el-table-column prop="note" :label="t('common.remark')" min-width="120" />
      </template>
      <el-table-column v-if="kind === 'students' && result.count" fixed="right" prop="password" :label="t('auth.password')" min-width="135" />
      <el-table-column v-if="!result.count && !result.token" fixed="right" :label="t('common.status')" min-width="160">
        <template #default="{ row }"><el-text v-if="row.error" type="danger">{{ row.detail || t(`batch.${row.error}`) }}</el-text></template>
      </el-table-column>
    </el-table>
    <template #footer>
      <el-button :disabled="busy" @click="open = false">{{ t('common.close') }}</el-button>
      <el-button v-if="!result?.count" type="primary" :loading="busy" :disabled="!result?.token" @click="submit(true)">{{ t('common.import') }} ({{ result?.lines.length ?? 0 }})</el-button>
    </template>
  </el-dialog>
</template>
