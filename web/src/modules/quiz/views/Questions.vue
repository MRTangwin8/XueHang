<script setup lang="ts">
/** 题库：题目列表（筛选 / 新建 / 编辑 / 删除）、共用材料、JSON 导入 */
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import FileUpload from '@/components/FileUpload.vue'
import { downloadFile, useDialogWidth, useIsMobile } from '@/utils/format'
import QuestionEditor from '../components/QuestionEditor.vue'
import { QUESTION_TYPES, plainText, quizApi, richText, type ImportSummary, type Question, type QuestionGroup } from '../api'

const { t } = useI18n()
const router = useRouter()
const isMobile = useIsMobile()
const dlgWidth = useDialogWidth('640px')
const tab = ref<'questions' | 'groups'>('questions')

// ---------------- 题目 ----------------
const filters = reactive({ q: '', type: '', subject: '', level: '', tag: '', practice: '', groupId: null as number | null })
const page = ref(1)
const pageSize = ref(20)
const rows = ref<Question[]>([])
const total = ref(0)
const loading = ref(false)
const meta = ref<{ subjects: string[]; levels: string[]; tags: string[] }>({ subjects: [], levels: [], tags: [] })

async function load() {
  loading.value = true
  try {
    const r = await quizApi.questions({ ...filters, groupId: filters.groupId || undefined, page: page.value, pageSize: pageSize.value })
    rows.value = r.items
    total.value = r.total
  } finally {
    loading.value = false
  }
}
const loadMeta = async () => (meta.value = await quizApi.meta())
function search() {
  page.value = 1
  load()
}
function reset() {
  Object.assign(filters, { q: '', type: '', subject: '', level: '', tag: '', practice: '', groupId: null })
  search()
}

const editorOpen = ref(false)
const editing = ref<Question | null>(null)
const editorGroup = ref<number | null>(null)
function openNew(groupId: number | null = null) {
  editing.value = null
  editorGroup.value = groupId
  editorOpen.value = true
}
async function openEdit(q: Question) {
  editing.value = await quizApi.question(q.id)
  editorOpen.value = true
}
async function remove(q: Question) {
  await ElMessageBox.confirm(q.usedIn ? t('quiz.bank.deleteUsed', { n: q.usedIn }) : t('quiz.bank.deleteConfirm'), t('common.confirmTitle'), { type: 'warning' })
  await quizApi.deleteQuestion(q.id)
  ElMessage.success(t('common.deleted'))
  load()
}
// ---- 批量 ----
const selected = ref<Question[]>([])
async function batch(b: { practiceOpen?: boolean; delete?: boolean }) {
  const ids = selected.value.map((q) => q.id)
  if (!ids.length) return
  if (b.delete) await ElMessageBox.confirm(t('quiz.bank.batchDeleteConfirm', { n: ids.length }), t('common.confirmTitle'), { type: 'warning' })
  const r = await quizApi.batchQuestions(ids, b)
  ElMessage.success(t('quiz.bank.batchDone', { n: r.updated }))
  load()
}

function onSaved() {
  load()
  loadMeta()
  loadGroups()
}

// ---------------- 共用材料 ----------------
const groups = ref<QuestionGroup[]>([])
const groupQ = ref('')
async function loadGroups() {
  groups.value = await quizApi.groups(groupQ.value || undefined)
}
const groupOpen = ref(false)
const groupForm = reactive({ id: 0, updatedAt: undefined as string | undefined, title: '', content: '', imageUrl: null as string | null, audioUrl: null as string | null, subject: '', level: '' })
const groupKey = ref(0)
const uploading = reactive({ audio: false, image: false })
const busyUpload = computed(() => uploading.audio || uploading.image)
function openGroup(g?: QuestionGroup) {
  Object.assign(groupForm, { updatedAt: g?.updatedAt }, g ? { ...g, content: g.content ?? '', subject: g.subject ?? '', level: g.level ?? '' } : { id: 0, title: '', content: '', imageUrl: null, audioUrl: null, subject: '', level: '' })
  groupKey.value++
  groupOpen.value = true
}
async function saveGroup() {
  if (busyUpload.value) return
  if (!groupForm.title.trim()) return ElMessage.warning(t('quiz.groups.needTitle'))
  const { id, ...b } = groupForm
  if (id) groupForm.updatedAt = (await quizApi.updateGroup(id, b)).updatedAt
  else await quizApi.createGroup(b)
  ElMessage.success(t('common.saved'))
  groupOpen.value = false
  loadGroups()
}
async function removeGroup(g: QuestionGroup) {
  await ElMessageBox.confirm(t('quiz.groups.deleteConfirm', { n: g.questionCount ?? 0 }), t('common.confirmTitle'), { type: 'warning' })
  await quizApi.deleteGroup(g.id)
  ElMessage.success(t('common.deleted'))
  loadGroups()
  load()
}
function showGroupQuestions(g: QuestionGroup) {
  filters.groupId = g.id
  tab.value = 'questions'
  search()
}

// ---------------- 导入 ----------------
const importMode = ref<'json' | 'excel'>('json')
const excelFile = ref<File | null>(null)
const downloadTemplate = () => downloadFile('/api/quiz/import/template', t('quiz.import.templateName')).catch((e) => ElMessage.error(String(e)))
function pickExcel(e: Event) {
  excelFile.value = (e.target as HTMLInputElement).files?.[0] ?? null
  importResult.value = null
}
const importOpen = ref(false)
const importText = ref('')
const importPapers = ref(true)
const importing = ref(false)
const importResult = ref<ImportSummary | null>(null)
function openImport() {
  importText.value = ''
  importResult.value = null
  importOpen.value = true
}
function pickFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (!f) return
  const reader = new FileReader()
  reader.onload = () => {
    importText.value = String(reader.result ?? '')
    importResult.value = null
  }
  reader.readAsText(f, 'utf-8')
}
async function runImport(dryRun: boolean) {
  if (importMode.value === 'excel') {
    if (!excelFile.value) return
    importing.value = true
    try {
      importResult.value = await quizApi.importExcel(excelFile.value, dryRun, importPapers.value)
      if (!dryRun) {
        ElMessage.success(t('quiz.import.done', { n: importResult.value.questions }))
        onSaved()
      }
    } finally {
      importing.value = false
    }
    return
  }
  let data: unknown
  try {
    data = JSON.parse(importText.value)
  } catch {
    return ElMessage.error(t('quiz.import.badJson'))
  }
  importing.value = true
  try {
    importResult.value = await quizApi.importJson(data, dryRun, importPapers.value)
    if (!dryRun) {
      ElMessage.success(t('quiz.import.done', { n: importResult.value.questions }))
      onSaved()
    }
  } finally {
    importing.value = false
  }
}

onMounted(() => {
  load()
  loadMeta()
  loadGroups()
})
</script>

<template>
  <div class="page">
    <div class="page-card">
      <el-tabs v-model="tab">
        <!-- 题目 -->
        <el-tab-pane :label="t('quiz.bank.questions')" name="questions">
          <div class="toolbar">
            <el-input v-model="filters.q" :placeholder="t('quiz.bank.searchPh')" clearable style="width: 200px" @keyup.enter="search" />
            <el-select v-model="filters.type" clearable :placeholder="t('quiz.editor.type')" style="width: 110px">
              <el-option v-for="ty in QUESTION_TYPES" :key="ty" :value="ty" :label="t(`quiz.types.${ty}`)" />
            </el-select>
            <el-select v-model="filters.subject" clearable filterable :placeholder="t('quiz.fields.subject')" style="width: 130px">
              <el-option v-for="s in meta.subjects" :key="s" :value="s" :label="s" />
            </el-select>
            <el-select v-model="filters.level" clearable filterable :placeholder="t('quiz.fields.level')" style="width: 110px">
              <el-option v-for="s in meta.levels" :key="s" :value="s" :label="s" />
            </el-select>
            <el-select v-model="filters.tag" clearable filterable :placeholder="t('quiz.fields.tags')" style="width: 130px">
              <el-option v-for="s in meta.tags" :key="s" :value="s" :label="s" />
            </el-select>
            <el-select v-model="filters.practice" clearable :placeholder="t('quiz.bank.practice')" style="width: 130px">
              <el-option value="1" :label="t('quiz.bank.practiceOn')" />
              <el-option value="0" :label="t('quiz.bank.practiceOff')" />
            </el-select>
            <el-tag v-if="filters.groupId" closable disable-transitions @close="filters.groupId = null; search()">
              {{ t('quiz.fields.group') }}：{{ groups.find((g) => g.id === filters.groupId)?.title ?? filters.groupId }}
            </el-tag>
            <el-button type="primary" icon="Search" @click="search">{{ t('common.search') }}</el-button>
            <el-button @click="reset">{{ t('common.reset') }}</el-button>
            <span class="spacer" />
            <el-button icon="Upload" @click="openImport">{{ t('quiz.import.title') }}</el-button>
            <el-button type="primary" icon="Plus" @click="openNew(filters.groupId)">{{ t('quiz.bank.newQuestion') }}</el-button>
          </div>

          <div v-if="selected.length" class="batch">
            <span>{{ t('quiz.bank.selected', { n: selected.length }) }}</span>
            <el-button size="small" @click="batch({ practiceOpen: true })">{{ t('quiz.bank.openPractice') }}</el-button>
            <el-button size="small" @click="batch({ practiceOpen: false })">{{ t('quiz.bank.closePractice') }}</el-button>
            <el-button size="small" type="danger" plain @click="batch({ delete: true })">{{ t('common.delete') }}</el-button>
          </div>
          <el-table v-loading="loading" :data="rows" class="click-rows" @row-click="openEdit" @selection-change="(v: Question[]) => (selected = v)">
            <el-table-column type="selection" width="40" />
            <el-table-column prop="id" label="ID" width="70" />
            <el-table-column :label="t('quiz.editor.type')" width="90">
              <template #default="{ row }: any"><el-tag size="small" effect="plain" disable-transitions>{{ t(`quiz.types.${row.type}`) }}</el-tag></template>
            </el-table-column>
            <el-table-column :label="t('quiz.editor.stem')" min-width="280">
              <template #default="{ row }: any">
                <!-- eslint-disable-next-line vue/no-v-html -->
                <div class="stem-cell" v-html="richText(row.stem)" />
                <div v-if="row.group" class="muted small"><el-icon><Reading /></el-icon> {{ row.group.title }}</div>
              </template>
            </el-table-column>
            <el-table-column v-if="!isMobile" :label="t('quiz.bank.practice')" width="90" align="center">
              <template #default="{ row }: any"><el-icon v-if="row.practiceOpen" class="ok-icon"><CircleCheckFilled /></el-icon></template>
            </el-table-column>
            <el-table-column v-if="!isMobile" :label="t('quiz.fields.subject')" width="150">
              <template #default="{ row }: any">{{ [row.subject, row.level].filter(Boolean).join(' · ') }}</template>
            </el-table-column>
            <el-table-column v-if="!isMobile" :label="t('quiz.fields.tags')" min-width="140">
              <template #default="{ row }: any">
                <el-tag v-for="tag in row.tags.slice(0, 3)" :key="tag" size="small" type="info" disable-transitions class="tag">{{ tag }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column v-if="!isMobile" :label="t('quiz.bank.usedIn')" width="90" align="center"><template #default="{ row }: any">{{ row.usedIn || '—' }}</template></el-table-column>
            <el-table-column width="70" align="right">
              <template #default="{ row }: any"><el-button link type="danger" icon="Delete" @click.stop="remove(row)" /></template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!rows.length && !loading" :description="t('quiz.bank.empty')" />
          <el-pagination v-if="total > pageSize" v-model:current-page="page" :page-size="pageSize" :total="total" layout="total, prev, pager, next" class="pager" @current-change="load" />
        </el-tab-pane>

        <!-- 共用材料 -->
        <el-tab-pane :label="t('quiz.groups.title')" name="groups">
          <div class="toolbar">
            <el-input v-model="groupQ" :placeholder="t('quiz.groups.searchPh')" clearable style="width: 220px" @keyup.enter="loadGroups" />
            <el-button type="primary" icon="Search" @click="loadGroups">{{ t('common.search') }}</el-button>
            <span class="spacer" />
            <el-button type="primary" icon="Plus" @click="openGroup()">{{ t('quiz.groups.add') }}</el-button>
          </div>
          <p class="muted intro">{{ t('quiz.groups.intro') }}</p>
          <el-table :data="groups">
            <el-table-column :label="t('quiz.groups.name')" min-width="220">
              <template #default="{ row }: any">
                <b>{{ row.title }}</b>
                <div class="muted small">{{ plainText(row.content, 80) }}</div>
              </template>
            </el-table-column>
            <el-table-column :label="t('quiz.groups.media')" width="110">
              <template #default="{ row }: any">
                <el-icon v-if="row.audioUrl" :title="t('quiz.fields.audio')"><Headset /></el-icon>
                <el-icon v-if="row.imageUrl" :title="t('quiz.fields.image')"><Picture /></el-icon>
              </template>
            </el-table-column>
            <el-table-column :label="t('quiz.groups.count')" width="90" align="center">
              <template #default="{ row }: any"><el-button link type="primary" @click="showGroupQuestions(row)">{{ row.questionCount }}</el-button></template>
            </el-table-column>
            <el-table-column width="200" align="right">
              <template #default="{ row }: any">
                <el-button link type="primary" @click="openNew(row.id)">{{ t('quiz.groups.addQuestion') }}</el-button>
                <el-button link type="primary" @click="openGroup(row)">{{ t('common.edit') }}</el-button>
                <el-button link type="danger" @click="removeGroup(row)">{{ t('common.delete') }}</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>
    </div>

    <QuestionEditor v-model="editorOpen" :question="editing" :group-id="editorGroup" @saved="onSaved" />

    <el-dialog v-model="groupOpen" :before-close="(done: () => void) => { if (!busyUpload) done() }" :title="groupForm.id ? t('quiz.groups.edit') : t('quiz.groups.add')" :width="dlgWidth" top="6vh">
      <el-form label-position="top">
        <el-form-item :label="t('quiz.groups.name')" required><el-input v-model="groupForm.title" maxlength="200" /></el-form-item>
        <el-form-item :label="t('quiz.groups.content')">
          <el-input v-model="groupForm.content" type="textarea" :autosize="{ minRows: 6, maxRows: 16 }" maxlength="20000" />
          <div class="muted small">{{ t('quiz.editor.stemHint') }}</div>
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12"><el-form-item :label="t('quiz.fields.subject')"><el-input v-model="groupForm.subject" maxlength="50" /></el-form-item></el-col>
          <el-col :span="12"><el-form-item :label="t('quiz.fields.level')"><el-input v-model="groupForm.level" maxlength="30" /></el-form-item></el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item :label="t('quiz.fields.audio')">
              <FileUpload :key="`ga${groupKey}`" kind="audio" @update:uploading="uploading.audio = $event" @uploaded="(f) => (groupForm.audioUrl = f.url)" />
              <audio v-if="groupForm.audioUrl" :src="groupForm.audioUrl" controls preload="metadata" class="audio" />
              <el-button v-if="groupForm.audioUrl" link type="danger" @click="groupForm.audioUrl = null">{{ t('quiz.editor.removeFile') }}</el-button>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item :label="t('quiz.fields.image')">
              <FileUpload :key="`gi${groupKey}`" kind="image" @update:uploading="uploading.image = $event" @uploaded="(f) => (groupForm.imageUrl = f.url)" />
              <img v-if="groupForm.imageUrl" :src="groupForm.imageUrl" class="thumb" alt="">
              <el-button v-if="groupForm.imageUrl" link type="danger" @click="groupForm.imageUrl = null">{{ t('quiz.editor.removeFile') }}</el-button>
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button :disabled="busyUpload" @click="groupOpen = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :disabled="busyUpload" @click="saveGroup">{{ t('common.save') }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="importOpen" :title="t('quiz.import.title')" :width="dlgWidth" top="6vh">
      <el-radio-group v-model="importMode" class="mode" @change="importResult = null">
        <el-radio-button value="json">JSON</el-radio-button>
        <el-radio-button value="excel">Excel</el-radio-button>
      </el-radio-group>
      <template v-if="importMode === 'json'">
        <p class="muted intro">{{ t('quiz.import.intro') }}</p>
        <input type="file" accept=".json,application/json" class="file" @change="pickFile">
        <el-input v-model="importText" type="textarea" :rows="10" :placeholder="t('quiz.import.pastePh')" class="json" @input="importResult = null" />
      </template>
      <template v-else>
        <p class="muted intro">{{ t('quiz.import.excelIntro') }}</p>
        <el-button icon="Download" @click="downloadTemplate">{{ t('quiz.import.template') }}</el-button>
        <div class="file-row"><input type="file" accept=".xlsx" class="file" @change="pickExcel"></div>
      </template>
      <el-checkbox v-model="importPapers" class="chk">{{ t('quiz.import.createPapers') }}</el-checkbox>
      <el-alert v-if="importResult" :type="importResult.errorCount ? 'warning' : 'success'" :closable="false" show-icon
        :title="t(importResult.dryRun ? 'quiz.import.checkResult' : 'quiz.import.doneResult', { q: importResult.questions, g: importResult.groups, p: importResult.papers, e: importResult.errorCount })">
        <ul v-if="importResult.errors.length" class="errs"><li v-for="e in importResult.errors.slice(0, 20)" :key="e">{{ e }}</li></ul>
        <div v-if="importResult.paperIds?.length">
          <el-button v-for="pid in importResult.paperIds" :key="pid" link type="primary" @click="router.push(`/service/quiz/papers/${pid}`)">{{ t('quiz.import.openPaper', { id: pid }) }}</el-button>
        </div>
      </el-alert>
      <template #footer>
        <el-button @click="importOpen = false">{{ t('common.close') }}</el-button>
        <el-button :loading="importing" :disabled="importMode === 'json' ? !importText.trim() : !excelFile" @click="runImport(true)">{{ t('quiz.import.check') }}</el-button>
        <el-button type="primary" :loading="importing" :disabled="!importResult?.dryRun || !importResult.questions" @click="runImport(false)">{{ t('quiz.import.run') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.stem-cell { line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.small { font-size: 12px; }
.tag { margin: 0 4px 2px 0; }
.pager { margin-top: 14px; justify-content: flex-end; }
.intro { margin: 0 0 12px; font-size: 13px; line-height: 1.7; }
.thumb { display: block; max-height: 100px; margin-top: 6px; border-radius: 6px; }
.audio { display: block; width: 100%; margin-top: 6px; }
.file { margin-bottom: 8px; }
.json { font-family: ui-monospace, Consolas, monospace; }
.chk { margin: 10px 0; }
.errs { margin: 6px 0 0; padding-left: 18px; font-size: 12px; }
.batch { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; padding: 8px 12px; border-radius: 8px; background: var(--xh-primary-soft); }
.ok-icon { color: var(--el-color-success); }
.mode { margin-bottom: 12px; }
.file-row { margin-top: 12px; }
</style>
