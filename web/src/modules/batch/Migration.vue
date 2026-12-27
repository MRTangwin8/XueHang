<script setup lang="ts">
import { computed, ref, onUnmounted } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { ElMessageBox, type UploadFile } from 'element-plus'
import { useI18n } from 'vue-i18n'
import CampusSelect from '@/components/CampusSelect.vue'
import { api } from '@/api/http'
import { studentsApi } from '@/modules/students/api'
import { useAuth } from '@/stores/auth'
import { useDialogWidth, useIsMobile } from '@/utils/format'
import { migrationWorkbook } from './migration-export'

type Line = { row: number; sources: number[]; studentNo: string; name: string; classes: string[]; values: Record<string, string>;
  status: 'add' | 'skip' | 'problem' | 'saved'; version: string; issues: string[]; warnings: string[]; hidden: boolean;
  history: { name: string; count: number }[]; recover?: boolean; resetId?: number }
type Preview = { error?: string; token: string; lines: Line[]; missing: string[]; missingVersion: string; fields: Record<string, string>;
  ignored: string[]; errors: string[]; sheet: string; header: number; defaultVisa: boolean; leftRows: number }
const emit = defineEmits<{ done: [] }>()
const auth = useAuth(), { t } = useI18n(), width = useDialogWidth('1120px'), mobile = useIsMobile()
const open = ref(false), busy = ref(false), campus = ref(auth.me?.campusId), file = ref<File>()
const result = ref<Preview>(), only = ref(false), checked = ref(false), interrupted = ref(false)
const accounts = ref<string[][]>([]), progress = ref(0), downloaded = ref(false)
const query = computed(() => `kind=migration&id=${campus.value}`)
const lines = computed(() => result.value?.lines ?? [])
const pending = computed(() => lines.value.filter(l => l.status === 'add'))
const hidden = computed(() => pending.value.filter(l => l.hidden).length)
const review = computed(() => pending.value.some(l => l.warnings.length))
const flagged = computed(() => lines.value.filter(l => l.issues.length || l.warnings.length))
const shown = computed(() => only.value ? flagged.value : lines.value)
const lost = computed(() => lines.value.filter(l => l.recover && !accounts.value.some(a => a[0] === l.studentNo)))
const recoverable = computed(() => lost.value.filter(l => l.resetId))
const groups = computed(() => {
  const totals = new Map<string, { total: number; add: number; saved: number; skip: number; problem: number; lessons: number; visits: number }>()
  for (const l of lines.value) for (const name of l.classes) {
    const g = totals.get(name) ?? { total: 0, add: 0, saved: 0, skip: 0, problem: 0, lessons: 0, visits: 0 }
    g.total++; g[l.status]++
    const n = l.history.find(h => h.name === name)?.count ?? 0
    g.lessons = Math.max(g.lessons, n); g.visits += n
    totals.set(name, g)
  }
  return [...totals].map(([name, g]) => ({ name, ...g }))
})
function message(s: string) {
  const [code, ...parts] = s.split(':'), value = parts.join(':')
  const field = ['date', 'range', 'formula', 'cell', 'required', 'numeric', 'duplicate'].includes(code) ? result.value?.fields[value] : ''
  return t(`batch.${code}`) + (value ? ` (${field || value})` : '')
}
function details(l: Line) { return [...l.issues, ...l.warnings].map(message).join(' · ') }
function reset() {
  file.value = result.value = undefined; only.value = checked.value = interrupted.value = downloaded.value = false
  accounts.value = []; progress.value = 0
}
async function canClose() {
  if (busy.value) return false
  if (!accounts.value.length || downloaded.value) return true
  return ElMessageBox.confirm(t('batch.leave'), t('batch.passwords'), { type: 'warning' }).then(() => true, () => false)
}
async function close() { if (await canClose()) open.value = false }
onBeforeRouteLeave(() => open.value ? canClose() : true)
function unload(e: BeforeUnloadEvent) {
  if (open.value && (busy.value || (accounts.value.length && !downloaded.value))) { e.preventDefault(); e.returnValue = true }
}
window.addEventListener('beforeunload', unload)
onUnmounted(() => window.removeEventListener('beforeunload', unload))
function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
async function template() {
  save(await api.get<Blob>(`/batch/template?${query.value}`, {}, { responseType: 'blob' }), 'migration.xlsx')
}
async function exportRows(passwords: boolean) {
  busy.value = true
  try {
    const content = await migrationWorkbook(passwords ? [[t('auth.studentNo'), t('students.messages.initialPortalPassword')], ...accounts.value] :
      [['#', t('auth.studentNo'), t('crm.messages.name'), t('common.status')], ...flagged.value.map(l => [l.sources.join(', '), l.studentNo, l.name, details(l)])])
    save(new Blob([content], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), passwords ? 'accounts.xlsx' : 'issues.xlsx')
    if (passwords) downloaded.value = true
  } finally { busy.value = false }
}
async function upload<T>(suffix = '') {
  const url = `/batch/excel?${query.value}${suffix}`
  if (suffix) {
    const response = await api.post<T & { upload?: boolean }>(url, {}, { timeout: 120000 })
    if (!response.upload) return response
  }
  const form = new FormData()
  form.append('file', file.value!)
  return api.post<T>(url, form, { timeout: 120000 })
}
function choose(f: UploadFile) {
  if (!f.raw || busy.value || accounts.value.length) return
  reset(); file.value = f.raw; preview()
}
async function preview(create = false) {
  if (busy.value || !file.value) return
  busy.value = true
  try {
    if (create) await upload(`&confirm=${result.value!.token}&create=${result.value!.missingVersion}`)
    const next = await upload<Preview>()
    for (const l of next.lines) if (l.recover && accounts.value.some(a => a[0] === l.studentNo)) l.status = 'saved'
    result.value = next; checked.value = interrupted.value = false; progress.value = 0
  } finally { busy.value = false }
}
async function recover() {
  if (busy.value) return
  busy.value = true
  try {
    for (const l of recoverable.value) {
      const account = await studentsApi.resetPassword(l.resetId!)
      accounts.value.push([account.studentNo, account.password]); downloaded.value = false; l.recover = false
    }
  } finally { busy.value = false }
}
async function commit() {
  if (busy.value || !result.value || (review.value && !checked.value)) return
  busy.value = true; interrupted.value = false
  const total = pending.value.length
  progress.value = 0
  try {
    while (pending.value.length) {
      const chunk = pending.value.slice(0, 10), batch = chunk.map(l => `${l.row}:${l.version}`).join(',')
      const { results } = await upload<{ results: (Partial<Line> & { row: number; password?: string })[] }>(`&confirm=${result.value.token}&batch=${batch}${checked.value ? '&checked=1' : ''}`)
      for (const { password, ...r } of results) {
        const l = chunk.find(l => l.row === r.row)!
        Object.assign(l, r); l.status = password || r.recover ? 'saved' : 'skip'
        if (password) { accounts.value.push([l.studentNo, password]); downloaded.value = false }
      }
      progress.value = Math.round(100 * (total - pending.value.length) / total)
    }
  } catch { interrupted.value = true } finally { busy.value = false; emit('done') }
}
</script>

<template>
  <el-button icon="Upload" @click="open = true">{{ t('batch.migration') }}</el-button>
  <el-dialog v-model="open" :title="t('batch.migration')" :width="width" append-to-body destroy-on-close :show-close="!busy"
    :close-on-click-modal="false" :close-on-press-escape="!busy" :before-close="close" @closed="reset">
    <p>{{ t('batch.guide') }}</p>
    <div class="toolbar">
      <b>① {{ t('batch.prepare') }}</b>
      <CampusSelect v-model="campus" :clearable="false" :disabled="busy || !!accounts.length" :placeholder="t('common.campus')" style="width:180px" @change="reset" />
      <el-button :disabled="busy || !campus" icon="Download" @click="template">{{ t('quiz.import.template') }}</el-button>
    </div>
    <div class="toolbar">
      <b>②</b>
      <el-upload :auto-upload="false" accept=".xlsx" :show-file-list="false" :disabled="busy || !campus || !!accounts.length" :on-change="choose">
        <el-button icon="Upload" :disabled="busy || !campus || !!accounts.length">{{ t('upload.choose') }}</el-button>
      </el-upload>
      <span>{{ file?.name || '.xlsx · 2 MB' }}</span>
      <el-button v-if="file" :disabled="busy" @click="preview()">{{ t('quiz.import.check') }}</el-button>
    </div>
    <b v-if="file">③ {{ t('batch.check') }}</b>
    <p v-if="result">{{ result.sheet }} · #{{ result.header }} <el-text v-if="result.ignored.length" type="warning">{{ t('batch.ignored') }}: {{ result.ignored.join(' · ') }}</el-text></p>
    <el-alert v-if="result?.defaultVisa" type="info" :closable="false" :title="t('batch.defaultVisa')" />
    <el-alert v-if="result?.leftRows" type="info" :closable="false" :title="t('batch.leftRows', { n: result.leftRows })" />
    <el-alert v-if="result?.error && !result.leftRows" type="error" :closable="false" :title="result.errors.map(message).join(' · ') || t('common.noData')" />
    <el-alert v-if="interrupted" type="warning" :closable="false" :title="t('batch.resume')" />
    <div v-if="lost.length" class="toolbar">
      <el-text type="warning">{{ t('batch.lost') }}: {{ lost.map(l => l.studentNo).join(', ') }}</el-text>
      <el-button v-if="recoverable.length" :disabled="busy" @click="recover">{{ t('batch.recover') }} ({{ recoverable.length }})</el-button>
    </div>
    <div v-if="accounts.length" class="toolbar">
      <el-text type="warning">{{ t('batch.once') }}</el-text>
      <el-button type="primary" :disabled="busy" @click="exportRows(true)">{{ t('batch.passwords') }} ({{ accounts.length }})</el-button>
    </div>
    <template v-if="result && lines.length">
      <div v-if="result.missing.length" class="toolbar">
        <el-text type="warning">{{ t(auth.can('class.manage') ? 'batch.missing' : 'batch.permission') }}: {{ result.missing.join(' · ') }}</el-text>
        <el-button v-if="auth.can('class.manage')" :disabled="busy" @click="preview(true)">{{ t('batch.create') }}</el-button>
      </div>
      <div class="toolbar">
        <b>{{ t('batch.roster') }}: {{ lines.length }}</b>
        <b v-for="key in ['add', 'skip', 'problem', 'saved']" :key="key">{{ t(`batch.${key}`) }}: {{ lines.filter(l => l.status === key).length }}</b>
        <el-checkbox v-model="only">{{ t('batch.only') }}</el-checkbox>
        <el-button v-if="flagged.length" :disabled="busy" @click="exportRows(false)">{{ t('batch.issues') }}</el-button>
      </div>
      <el-alert v-if="hidden" type="warning" :closable="false" :title="t('batch.hidden', { n: hidden })" />
      <div v-if="groups.length" class="groups">
        <div v-for="g in groups" :key="g.name">
          <b>{{ g.name }}</b> · {{ t('batch.roster') }} {{ g.total }} · {{ t('batch.add') }} {{ g.add }} · {{ t('batch.saved') }} {{ g.saved }} · {{ t('batch.skip') }} {{ g.skip }}
          <el-text v-if="g.lessons" type="warning">{{ t('batch.history', { n: g.lessons, m: g.visits }) }}</el-text>
        </div>
      </div>
      <el-progress v-if="progress" :percentage="progress" />
      <div v-if="mobile" class="cards">
        <details v-for="l in shown" :key="l.row">
          <summary>#{{ l.sources.join(', ') }} · {{ l.studentNo }} · {{ l.name }} · {{ t(`batch.${l.status}`) }}
            <div>{{ l.values.classes }}</div><el-text type="warning">{{ details(l) }}</el-text>
          </summary>
          <div v-for="(label, k) in result.fields" :key="k">{{ label }}: {{ l.values[k] || '—' }}</div>
        </details>
      </div>
      <el-table v-else :data="shown" max-height="380" row-key="row">
        <el-table-column label="#" width="80" fixed><template #default="{ row }: any">{{ row.sources.join(', ') }}</template></el-table-column>
        <el-table-column :label="t('common.status')" width="230"><template #default="{ row }: any">
          <b>{{ t(`batch.${row.status}`) }}</b><div><el-text type="warning">{{ details(row) }}</el-text></div>
        </template></el-table-column>
        <el-table-column v-for="(label, k) in result.fields" :key="k" :label="label" min-width="155">
          <template #default="{ row }: any">{{ row.values[k] }}</template>
        </el-table-column>
      </el-table>
      <el-checkbox v-if="review" v-model="checked" :disabled="busy" class="review">{{ t('batch.review') }}</el-checkbox>
    </template>
    <template #footer>
      <el-button :disabled="busy" @click="close">{{ t('common.close') }}</el-button>
      <el-button v-if="file" type="primary" :loading="busy" :disabled="!pending.length || (review && !checked)" @click="commit">{{ t('common.import') }} ({{ pending.length }})</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.toolbar, .groups { margin: 12px 0; overflow-wrap: anywhere; }
.groups { max-height: 16vh; overflow: auto; line-height: 1.7; }
.cards { max-height: 42vh; overflow: auto; }
details { padding: 10px 0; border-bottom: 1px solid var(--xh-border); overflow-wrap: anywhere; line-height: 1.6; }
summary { cursor: pointer; }
.review { white-space: normal; height: auto; margin-top: 12px; }
.toolbar :deep(.el-button) { max-width: 100%; height: auto; white-space: normal; line-height: 1.4; }
</style>
