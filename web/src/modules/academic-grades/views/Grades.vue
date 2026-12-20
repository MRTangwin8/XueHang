<script setup lang="ts">
import Attempt from '@/modules/registrar/Attempt.vue'
import { computed, ref, onMounted, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useAuth } from '@/stores/auth'
import BatchImport from '@/components/BatchImport.vue'
import { useDialogWidth } from '@/utils/format'
import { grades, type Section, type Row, type Roster, type Action } from '../api'

const { t } = useI18n(), auth = useAuth(), route = useRoute(), width = useDialogWidth('460px')
const sections = ref<Section[]>([]), sectionId = ref<number>(), roster = ref<Roster>()
const loading = ref(true), busy = ref(false), selected = ref<number[]>([])
const canTeach = computed(() => roster.value?.section.canTeach && !auth.me?.readOnly)
const canReview = computed(() => roster.value?.section.canReview && !auth.me?.readOnly)
const drafts = computed(() => roster.value?.rows.filter(r => r.grade?.status === 'DRAFT') ?? [])
const submitted = (r: Row) => r.grade?.status === 'SUBMITTED'
const editing = ref<Row>(), visible = ref(false), by = ref<'score' | 'letter' | 'W' | 'INC'>('score')
const score = ref<number>(), letter = ref(''), reason = ref('')
const pending = ref(route.query.pending === '1' && auth.can('academic.grade'))
async function refreshSections() {
  loading.value = true
  try {
    sections.value = await grades.sections(pending.value)
    const next = (sections.value.find(s => s.id === (sectionId.value ?? Number(route.query.section))) ?? sections.value[0])?.id
    if (next === sectionId.value) await load()
    else sectionId.value = next
  } finally { loading.value = false }
}
onMounted(refreshSections)
let version = 0
async function load() {
  const id = sectionId.value, v = ++version
  selected.value = []; roster.value = undefined
  if (!id) return
  loading.value = true
  try {
    const data = await grades.roster(id)
    if (version === v) roster.value = data
  } finally { if (version === v) loading.value = false }
}
watch(sectionId, load)
function select(rows: Row[]) { selected.value = rows.filter(submitted).map(r => r.grade!.id) }
async function act(action: Action) {
  const id = sectionId.value, ids = [...selected.value]
  if (busy.value || !id) return
  const review = action === 'confirm' || action === 'return'
  if (review && !ids.length) return
  const message = t(`transcript.${action}Hint`, { n: ids.length }), title = t(`transcript.${action}`)
  const body: { gradeIds?: number[]; reason?: string } = review ? { gradeIds: ids } : {}
  if (action === 'return') {
    const result = await ElMessageBox.prompt(message, title, { inputPattern: /\S/, inputErrorMessage: t('application.reason') }).catch(() => null)
    if (!result) return
    body.reason = result.value
  } else if (!await ElMessageBox.confirm(message, title, { type: 'warning' }).catch(() => false)) return
  busy.value = true
  try {
    const result = await grades.action(id, action, body)
    ElMessage.success(t('transcript.changed', { n: result.count }))
    if (pending.value) await refreshSections()
    else await load()
  } finally { busy.value = false }
}
function edit(row: Row) {
  editing.value = row; score.value = row.grade?.score ?? undefined; letter.value = row.grade?.letter ?? ''
  by.value = score.value == null && letter.value ? 'letter' : 'score'
  reason.value = ''; visible.value = true
}
async function save() {
  const grade = editing.value?.grade
  if (!grade || busy.value) return
  busy.value = true
  try {
    await grades.edit(grade.id, { ...(by.value === 'score' ? { score: score.value } : by.value==='letter' ? { letter: letter.value } : {mark:by.value}), reason: reason.value.trim() || undefined })
    visible.value = false; ElMessage.success(t('common.saved')); await load()
  } finally { busy.value = false }
}
</script>

<template>
  <div class="page"><div v-loading="loading" class="page-card">
    <div class="toolbar">
      <el-select v-model="sectionId" filterable :disabled="busy" :placeholder="t('academic.sections')" style="width:min(100%,420px)">
        <el-option v-for="s in sections" :key="s.id" :value="s.id" :label="`${s.term.name} · ${s.course.code} · ${s.classGroup.name}`" />
      </el-select>
      <el-button icon="Refresh" :disabled="busy" :aria-label="t('common.refresh')" @click="refreshSections" />
      <el-button v-if="sectionId" @click="$router.push({path:'/academic/eligibility',query:{section:sectionId}})">{{t('reg.exams')}}</el-button>
      <el-checkbox v-if="auth.can('academic.grade')" v-model="pending" :disabled="busy" @change="refreshSections">{{ t('home.todos.gradeReview') }}</el-checkbox>
      <template v-if="canTeach">
        <el-button :disabled="busy || !roster?.rows.length" @click="act('generate')">{{ t('transcript.generate') }}</el-button>
        <BatchImport v-if="drafts.length && sectionId" :key="sectionId" kind="grades" :section="sectionId" @done="load" />
        <el-button type="primary" :disabled="busy || !drafts.length" @click="act('submit')">{{ t('transcript.submit') }}</el-button>
      </template>
    </div>
    <el-empty v-if="!loading && !sections.length" :description="t('transcript.noSections')" />
    <template v-if="roster">
      <div v-if="canReview && roster.rows.some(submitted)" class="toolbar">
        <span>{{ t('transcript.selectSubmitted') }}</span>
        <el-button type="primary" :disabled="busy || !selected.length" @click="act('confirm')">{{ t('transcript.confirm') }}</el-button>
        <el-button :disabled="busy || !selected.length" @click="act('return')">{{ t('transcript.return') }}</el-button>
      </div>
      <el-table :data="roster.rows" @selection-change="select">
        <el-table-column v-if="canReview" type="selection" :selectable="submitted" width="44" />
        <el-table-column prop="student.name" :label="t('search.student')" min-width="135" fixed />
        <el-table-column prop="student.studentNo" :label="t('report.preview.studentNo')" min-width="110" />
        <el-table-column :label="t('transcript.score')" min-width="85"><template #default="{ row }">{{ row.grade?.score ?? '—' }}</template></el-table-column>
        <el-table-column :label="t('transcript.letter')" min-width="90"><template #default="{ row }">{{ row.grade?.mark ? t('reg.'+row.grade.mark) : row.grade?.letter ?? '—' }}</template></el-table-column>
        <el-table-column label="GP" width="72"><template #default="{ row }">{{ row.grade?.gp ?? '—' }}</template></el-table-column>
        <el-table-column :label="t('common.status')" min-width="130"><template #default="{ row }">
          <el-tag :type="row.grade?.status === 'CONFIRMED' ? 'success' : row.grade?.status === 'SUBMITTED' ? 'warning' : 'info'">{{ t(`transcript.${row.grade?.status ?? 'pending'}`) }}</el-tag>
        </template></el-table-column>
        <el-table-column prop="grade.note" :label="t('common.remark')" min-width="125" />
        <el-table-column v-if="canReview" min-width="145"><template #default="{ row }: any"><Attempt v-if="row.grade?.status==='CONFIRMED' && !['NE','W'].includes(row.grade.mark)" :grade="row.grade" @saved="load" /></template></el-table-column>
        <el-table-column fixed="right" width="92"><template #default="{ row }">
          <el-button v-if="(canTeach && row.grade?.status === 'DRAFT') || (canReview && row.grade?.status === 'CONFIRMED')" link type="primary" :disabled="busy" @click="edit(row as Row)">{{ t('common.edit') }}</el-button>
        </template></el-table-column>
      </el-table>
    </template>
    <el-dialog v-model="visible" :width="width" :title="editing?.student.name">
      <el-form label-position="top" @submit.prevent>
        <el-radio-group v-model="by"><el-radio value="score">{{ t('transcript.score') }}</el-radio><el-radio value="letter">{{ t('transcript.letter') }}</el-radio><el-radio value="W">{{t('reg.W')}}</el-radio><el-radio value="INC">{{t('reg.INC')}}</el-radio></el-radio-group>
        <el-form-item v-if="by==='letter' || by==='score'" :label="t(`transcript.${by}`)">
          <el-input-number v-if="by === 'score'" v-model="score" :min="0" :max="100" :precision="2" />
          <el-select v-else v-model="letter"><el-option v-for="s in roster?.scale" :key="s.letter" :value="s.letter" /></el-select>
        </el-form-item>
        <template v-if="editing?.grade?.status === 'CONFIRMED'">
          <el-alert :title="t('transcript.changeHint')" type="warning" :closable="false" />
          <el-form-item required :label="t('transcript.reason')"><el-input v-model="reason" type="textarea" maxlength="1000" /></el-form-item>
        </template>
      </el-form>
      <template #footer><el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="busy" :disabled="(by === 'score' ? score == null : by==='letter' && !letter) || (editing?.grade?.status === 'CONFIRMED' && !reason.trim())" @click="save">{{ t('common.save') }}</el-button>
      </template>
    </el-dialog>
  </div></div>
</template>
