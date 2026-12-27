<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useAuth } from '@/stores/auth'
import { LOCALES, ensureLocales } from '@/i18n'
import { fmtDateTime } from '@/utils/time'
import { useDialogWidth } from '@/utils/format'
import { grades, languages, type Options, type Student, type Snapshot, type Issue, type Issued, type Language, type IssueRow } from '../api'
import Transcript from '../components/Transcript.vue'
import Programs from '../components/Programs.vue'

const { t, locale } = useI18n(), auth = useAuth(), width = useDialogWidth('490px')
const writable = computed(() => !auth.me?.readOnly)
const options = ref<Options>(), tab = ref('students'), loading = ref(false), busy = ref(false)
const students = ref<Student[]>([]), selected = ref<Student[]>([]), issues = ref<IssueRow[]>([])
const campusId = ref<number>(), programId = ref<number>(), q = ref(''), serial = ref('')
const page = ref(1), total = ref(0), pageSize = 25
const record = ref<Snapshot>(), issued = ref<Issued>(), dialog = ref('')
type Choice = number | 'keep'
const program = ref<Choice>('keep'), year = ref<Choice>('keep'), course = ref<number>(), credits = ref(1), note = ref('')
const valueOf = (v: Choice) => v === 'keep' ? undefined : v
const lang = ref<Language>('zh-CN'), prior = ref<Issue>()
const language = (code: string) => LOCALES.find(l => l.code === code)?.name
const applicable = computed(() => options.value?.programs.filter(p => p.active && (!p.campusId || selected.value.every(s => s.campusId === p.campusId))))
const courses = computed(() => options.value?.courses.filter(c => !c.campusId || c.campusId === record.value?.student.campus.id))
const name = computed(() => prior.value?.student.name ?? record.value?.student.name ?? '')
async function loadOptions() { options.value = await grades.options() }
const failed = ref(false)
let revision = 0
async function load(p = 1) {
  const v = ++revision
  failed.value = false; page.value = p; selected.value = []; loading.value = true
  try {
    if (tab.value === 'issues') {
      const data = await grades.issues({ page: p, pageSize, q: serial.value.trim() || undefined })
      if (v === revision) { issues.value = data.items; total.value = data.total }
    } else if (tab.value === 'students') {
      const data = await grades.students({ page: p, pageSize, q: q.value.trim() || undefined, campusId: campusId.value, programId: programId.value })
      if (v === revision) { students.value = data.items; total.value = data.total }
    }
  } catch {
    if (v === revision) { failed.value = true; students.value = []; issues.value = []; total.value = 0 }
  } finally { if (v === revision) loading.value = false }
}
onMounted(() => Promise.all([loadOptions(), load()]))
watch(tab, () => { total.value = 0; load() })
async function view(id: number, official = false) {
  const v = ++revision
  loading.value = true
  try {
    const issue = official ? await grades.issued(id) : undefined
    const data = issue?.snapshot ?? await grades.record(id)
    if (issue && !(await ensureLocales([issue.lang]))) return
    if (v === revision) { record.value = data; issued.value = issue }
  } finally { if (v === revision) loading.value = false }
}
function back() { issued.value = undefined; record.value = undefined; load(page.value) }
function assign() {
  program.value = year.value = 'keep'
  dialog.value = 'assign'
}
function transfer() { course.value = undefined; credits.value = 1; note.value = ''; dialog.value = 'transfer' }
function issue(row?: Issue) {
  prior.value = row
  lang.value = row?.lang ?? languages.find(l => l === locale.value) ?? 'zh-CN'
  dialog.value = row ? 'reissue' : 'issue'
}
async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  try { await action(); dialog.value = ''; ElMessage.success(t('common.operationSuccess')) }
  finally { busy.value = false }
}
async function save() {
  await run(async () => {
    if (dialog.value === 'assign') {
      await grades.assign(selected.value.map(s => s.id), valueOf(program.value), valueOf(year.value))
      await load(page.value)
    } else if (dialog.value === 'transfer') {
      const id = record.value!.student.id
      await grades.transfer(id, course.value!, credits.value, note.value)
      dialog.value = ''; await view(id)
    } else {
      const result = await grades.issue(prior.value?.studentId ?? record.value!.student.id, lang.value, prior.value?.id)
      if (await ensureLocales([result.lang])) { issued.value = result; record.value = result.snapshot }
    }
  })
}
async function invalidate(row: Issue) {
  const result = await ElMessageBox.prompt(t('transcript.voidHint'), `${t('transcript.void')} · ${row.serial}`, {
    type: 'warning', inputPattern: /\S/, inputErrorMessage: t('application.reason'),
  }).catch(() => null)
  if (result) await run(async () => { await grades.void(row.id, result.value); await load(page.value) })
}
</script>

<template>
  <div class="page"><div class="page-card" v-loading="loading">
    <template v-if="record">
      <div class="toolbar record-controls">
        <el-button icon="Back" :disabled="busy" @click="back">{{ t('common.back') }}</el-button>
        <template v-if="!issued && writable">
          <el-button @click="transfer">{{ t('transcript.transfer') }}</el-button>
          <el-button type="primary" @click="issue()">{{ t('transcript.issue') }}</el-button>
        </template>
      </div>
      <Transcript :data="record" :issue="issued" />
    </template>
    <template v-else-if="options">
      <el-tabs v-model="tab">
        <el-tab-pane v-for="key in ['students', 'programs', 'issues']" :key="key" :name="key" :label="t(`transcript.${key}`)" />
      </el-tabs>
      <Programs v-if="tab === 'programs'" :options="options" :writable="writable" @saved="loadOptions" />
      <template v-else-if="tab === 'students'">
        <div class="toolbar">
          <el-select v-model="campusId" clearable :placeholder="t('common.allCampuses')" style="width:165px" @change="load()">
            <el-option v-for="c in options.campuses" :key="c.id" :value="c.id" :label="c.name" />
          </el-select>
          <el-select v-model="programId" clearable filterable :placeholder="t('academic.reg.program')" style="width:185px" @change="load()">
            <el-option v-for="p in options.programs" :key="p.id" :value="p.id" :label="p.name" />
          </el-select>
          <el-input v-model="q" clearable :placeholder="t('application.search')" style="width:210px" @keyup.enter="load()" @clear="load()" />
          <el-button @click="load()">{{ t('common.search') }}</el-button>
          <el-button v-if="writable" type="primary" :disabled="!selected.length" @click="assign">{{ t('transcript.assign') }}</el-button>
        </div>
        <el-table :empty-text="failed ? t('academic.loadFailed') : t('common.noData')" :data="students" @selection-change="(rows: Student[]) => selected = rows">
          <el-table-column v-if="writable" type="selection" width="45" />
          <el-table-column prop="studentNo" :label="t('report.preview.studentNo')" min-width="120" />
          <el-table-column prop="name" :label="t('search.student')" min-width="125" />
          <el-table-column :label="t('common.campus')" min-width="125"><template #default="{ row }: any">{{ options.campuses.find(c => c.id === row.campusId)?.name }}</template></el-table-column>
          <el-table-column :label="t('academic.reg.program')" min-width="135"><template #default="{ row }: any">{{ options.programs.find(p => p.id === row.programId)?.name ?? '—' }}</template></el-table-column>
          <el-table-column prop="academicYear" :label="t('academic.reg.year')" width="100"><template #default="{ row }: any">{{ row.academicYear ?? '—' }}</template></el-table-column>
          <el-table-column :label="t('common.operation')" fixed="right" width="165"><template #default="{ row }: any"><el-button link type="primary" style="white-space:normal;line-height:1.4;height:auto" @click="view(row.id)">{{ t(writable ? 'transcript.viewIssue' : 'transcript.record') }}</el-button></template></el-table-column>
        </el-table>
      </template>
      <template v-else>
        <div class="toolbar"><el-input v-model="serial" :placeholder="`${t('transcript.serial')} / ${t('application.search')}`" clearable style="width:300px" @keyup.enter="load()" @clear="load()" />
          <el-button @click="load()">{{ t('common.search') }}</el-button></div>
        <el-table :empty-text="failed ? t('academic.loadFailed') : t('common.noData')" :data="issues">
          <el-table-column :label="t('transcript.serial')" width="170"><template #default="{ row }: any"><el-button type="primary" link @click="view(row.id, true)">{{ row.serial }}</el-button></template></el-table-column>
          <el-table-column :label="t('search.student')" min-width="155"><template #default="{ row }: any">{{ row.student.name }} · {{ row.student.studentNo }}</template></el-table-column>
          <el-table-column :label="t('transcript.language')" min-width="105"><template #default="{ row }: any">{{ language(row.lang) }}</template></el-table-column>
          <el-table-column :label="t('transcript.issued')" min-width="160"><template #default="{ row }: any">{{ fmtDateTime(row.issuedAt) }}</template></el-table-column>
          <el-table-column :label="t('common.status')" min-width="135"><template #default="{ row }: any">
            <el-tag :type="row.voidedAt ? 'danger' : 'success'">{{ t(row.voidedAt ? 'transcript.voided' : 'transcript.valid') }}</el-tag>
            <div v-if="row.voidReason">{{ row.voidReason }}</div>
            <div v-for="key in (['previous', 'replacement'] as const)" :key="key">
              <el-button v-if="row[key]" link type="primary" @click="view(row[key].id, true)">{{ t(`transcript.${key}`) }}: {{ row[key].serial }}</el-button>
            </div>
          </template></el-table-column>
          <el-table-column v-if="writable" fixed="right" width="110"><template #default="{ row }: any">
            <el-button v-if="!row.voidedAt" :disabled="busy" link type="danger" @click="invalidate(row as Issue)">{{ t('transcript.void') }}</el-button>
            <el-button v-else-if="!row.replacement" :disabled="busy" link type="primary" @click="issue(row as Issue)">{{ t('transcript.reissue') }}</el-button>
          </template></el-table-column>
        </el-table>
      </template>
      <el-pagination v-if="tab !== 'programs' && total > pageSize" layout="prev, pager, next" :pager-count="5" :page-size="pageSize" :current-page="page" :total="total" @current-change="load" />
    </template>
    <el-dialog :model-value="!!dialog" :title="dialog && t(`transcript.${dialog}`)" :width="width" :before-close="() => { if (!busy) dialog = '' }">
      <el-form label-position="top" :disabled="busy" @submit.prevent>
        <template v-if="dialog === 'assign'">
          <el-alert type="warning" :title="t('transcript.assignHint', { n: selected.length })" :closable="false" />
          <el-form-item :label="t('academic.reg.program')"><el-select v-model="program" filterable>
            <el-option :label="t('transcript.keep')" value="keep" />
            <el-option v-for="p in applicable" :key="p.id" :label="p.name" :value="p.id" /></el-select></el-form-item>
          <el-form-item :label="t('reg.yearCorrection')"><el-select v-model="year">
            <el-option :label="t('transcript.keep')" value="keep" />
            <el-option v-for="n in 6" :key="n" :value="n" /></el-select></el-form-item>
        </template>
        <template v-else-if="dialog === 'transfer'">
          <el-alert type="info" :title="t('transcript.transferHint')" :closable="false" />
          <el-form-item required :label="t('academic.course')"><el-select v-model="course" filterable @change="credits = courses?.find(c => c.id === course)?.credits ?? 1">
            <el-option v-for="c in courses" :key="c.id" :label="`${c.code} · ${c.name}`" :value="c.id" />
          </el-select></el-form-item>
          <el-form-item required :label="t('academic.credits')"><el-input-number v-model="credits" :min="0.5" :max="1000" :step="0.5" /></el-form-item>
          <el-form-item :label="t('common.remark')"><el-input v-model="note" type="textarea" maxlength="1000" /></el-form-item>
        </template>
        <template v-else-if="dialog">
          <el-alert :title="t('transcript.issueHint', { name })" type="warning" :closable="false" />
          <el-form-item :label="t('transcript.language')"><el-radio-group v-model="lang"><el-radio v-for="code in languages" :key="code" :value="code">{{ language(code) }}</el-radio></el-radio-group></el-form-item>
        </template>
      </el-form>
      <template #footer><el-button :disabled="busy" @click="dialog = ''">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="busy" :disabled="dialog === 'transfer' && (!course || !credits) || dialog === 'assign' && program === 'keep' && year === 'keep'" @click="save">{{ t('common.confirm') }}</el-button></template>
    </el-dialog>
  </div></div>
</template>
<style scoped>
.el-pagination { margin-top: 16px; }
.el-alert { margin-bottom: 15px; }
</style>
