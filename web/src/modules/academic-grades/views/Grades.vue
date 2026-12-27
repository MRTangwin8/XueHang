<script setup lang="ts">
import Attempt from '@/modules/registrar/Attempt.vue'
import { computed, ref, onMounted, watch, onBeforeUnmount } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import BatchImport from '@/components/BatchImport.vue'
import { useDialogWidth, useIsMobile } from '@/utils/format'
import { grades, sectionLabel, type Section, type Row, type Roster, type Action } from '../api'

const { t } = useI18n(), auth = useAuth(), route = useRoute(), router = useRouter(), width = useDialogWidth('460px')
const mobile = useIsMobile(), pagePath = route.path
const sections = ref<Section[]>([]), sectionId = ref<number>(), roster = ref<Roster>()
const skipped = ref<{ name: string; reason: string }[]>([])
watch(sectionId, () => { skipped.value = [] })
const loading = ref(true), busy = ref(false), selected = ref<number[]>([])
const canTeach = computed(() => roster.value?.section.canTeach && !auth.me?.readOnly)
const canReview = computed(() => roster.value?.section.canReview && !auth.me?.readOnly)
const drafts = computed(() => roster.value?.rows.filter(r => r.grade?.status === 'DRAFT') ?? [])
const submitted = (r: Row) => r.grade?.status === 'SUBMITTED'
const editable = (r: Row) => (canTeach.value && r.grade?.status === 'DRAFT') || (canReview.value && r.grade?.status === 'CONFIRMED')
const canAttempt = (r: Row) => canReview.value && r.grade?.status === 'CONFIRMED' && !['NE','W'].includes(r.grade.mark ?? '')
const editing = ref<Row>(), visible = ref(false), by = ref<'score' | 'letter' | 'W' | 'INC'>('score')
const score = ref<number>(), letter = ref(''), reason = ref('')
const pending = ref(route.query.pending === '1' && auth.can('academic.grade'))
const failed = ref(false), unavailable = ref(false)
const awaiting = computed(() => roster.value?.rows.filter(submitted).length ?? 0)
const confirmed = computed(() => roster.value?.rows.filter(r => r.grade?.status === 'CONFIRMED') ?? [])
watch(mobile, () => { selected.value = [] })
let version = 0
onBeforeUnmount(() => { version++ })
async function refreshSections(initial = false) {
  const v = ++version, requested = initial ? Number(route.query.section) : sectionId.value
  const auto = initial && !route.query.section && route.query.pending == null && auth.can('academic.grade')
  loading.value = true; failed.value = false; roster.value = undefined; selected.value = []
  try {
    let list = await grades.sections(auto || pending.value)
    if (v !== version) return
    if (auto) {
      pending.value = !!list.length
      if (!list.length) list = await grades.sections(false)
    }
    if (v !== version) return
    if (initial && requested && pending.value && !list.some(s => s.id === requested)) {
      list = await grades.sections(false)
      if (v !== version) return
      pending.value = false
    }
    sections.value = list
    const match = list.find(s => s.id === requested)
    unavailable.value = initial && !!route.query.section && !match
    sectionId.value = unavailable.value ? undefined : (match ?? list[0])?.id
    if (!unavailable.value) await load()
  } catch { if (v === version) failed.value = true }
  finally { if (v === version) loading.value = false }
}
onMounted(() => refreshSections(true))
async function load() {
  const id = sectionId.value, v = ++version
  selected.value = []; roster.value = undefined; failed.value = false; unavailable.value = false
  loading.value = true
  try {
    if (route.path !== pagePath) return
    await router.replace({ query: { section: id, pending: pending.value ? '1' : '0' } })
    if (!id || v !== version) return
    const data = await grades.roster(id)
    if (version === v) roster.value = data
  } catch { if (v === version) failed.value = true }
  finally { if (version === v) loading.value = false }
}
function toggle(row: Row) {
  if (!row.grade || !submitted(row)) return
  const id = row.grade.id
  selected.value = selected.value.includes(id) ? selected.value.filter(n => n !== id) : [...selected.value, id]
}
function select(rows: Row[]) { selected.value = rows.filter(submitted).map(r => r.grade!.id) }
async function act(action: Action) {
  const id = sectionId.value, ids = [...selected.value]
  if (busy.value || !id) return
  const review = action === 'confirm' || action === 'return'
  if (review && !ids.length) return
  const message = t(`transcript.${action}Hint`, { n: ids.length }), title = t(`transcript.${action}`)
  const body: { gradeIds?: number[]; reason?: string } = review ? { gradeIds: ids } : {}
  const versions = (review ? roster.value!.rows.filter(r => r.grade && ids.includes(r.grade.id)) : drafts.value)
    .map(({ grade }) => ({ id: grade!.id, updatedAt: grade!.updatedAt }))
  if (action === 'return') {
    const result = await ElMessageBox.prompt(message, title, { inputPattern: /\S/, inputErrorMessage: t('application.reason') }).catch(() => null)
    if (!result) return
    body.reason = result.value
  } else if (!await ElMessageBox.confirm(message, title, { type: 'warning' }).catch(() => false)) return
  busy.value = true
  try {
    const result = await grades.action(id, action, { ...body, versions })
    ElMessage.success(t('transcript.changed', { n: result.count }))
    if (action === 'generate' && sectionId.value === id) skipped.value = result.skippedRows ?? []
    if (route.path !== pagePath) return
    if (pending.value) await refreshSections()
    else await load()
  } finally { busy.value = false }
}
function edit(row: Row) {
  editing.value = row; score.value = row.attempt?.rawScore ?? row.grade?.score ?? undefined; letter.value = row.grade?.letter ?? ''
  const mark = row.grade?.mark
  by.value = mark === 'W' || mark === 'INC' ? mark : !row.attempt && score.value == null && letter.value ? 'letter' : 'score'
  reason.value = ''; visible.value = true
}
async function save() {
  const grade = editing.value?.grade
  if (!grade || busy.value) return
  busy.value = true
  try {
    await grades.edit(grade.id, { updatedAt: grade.updatedAt, ...(by.value === 'score' ? { score: score.value } : by.value==='letter' ? { letter: letter.value } : {mark:by.value}), reason: reason.value.trim() || undefined })
    visible.value = false; ElMessage.success(t('common.saved')); await load()
  } finally { busy.value = false }
}
</script>

<template>
  <div class="page"><div v-loading="loading" class="page-card">
    <div class="toolbar">
      <el-select v-model="sectionId" filterable @change="load" :disabled="busy || loading" :placeholder="t('academic.sections')" style="width:min(100%,420px)">
        <el-option v-for="s in sections" :key="s.id" :value="s.id" :label="sectionLabel(s)" />
      </el-select>
      <el-button icon="Refresh" :disabled="busy || loading" :aria-label="t('common.refresh')" @click="refreshSections(failed && !sectionId)" />
      <el-button v-if="sectionId && !loading && !failed" @click="$router.push({path:'/academic/eligibility',query:{section:sectionId}})">{{t('reg.exams')}}</el-button>
      <el-checkbox v-if="auth.can('academic.grade')" v-model="pending" :disabled="busy || loading" @change="refreshSections()">{{ t('home.todos.gradeReview') }}</el-checkbox>
      <template v-if="canTeach">
        <el-button :type="!drafts.length && !awaiting ? 'primary' : 'default'" :disabled="busy || !roster?.rows.length" @click="act('generate')">{{ t('transcript.generate') }}</el-button>
        <BatchImport v-if="drafts.length && sectionId" :key="sectionId" kind="grades" :section="sectionId" @done="load" />
        <el-button :type="drafts.length && !(awaiting && canReview) ? 'primary' : 'default'" :disabled="busy || !drafts.length" @click="act('submit')">{{ t('transcript.submit') }}</el-button>
      </template>
    </div>
    <el-alert v-if="skipped.length" type="warning" :title="t('transcript.skipped', { n: skipped.length })" @close="skipped = []">
      <div v-for="(r, i) in skipped" :key="i">{{ r.name }} · {{ r.reason }}</div>
    </el-alert>
    <el-alert v-if="failed || unavailable" type="warning" :closable="false" :title="t(failed ? 'academic.loadFailed' : 'transcript.unavailable')" />
    <el-empty v-else-if="!loading && !sections.length" :description="t(pending ? 'transcript.allDone' : 'transcript.noSections')">
      <el-button v-if="pending" @click="pending = false; refreshSections()">{{ t('transcript.allSections') }}</el-button>
    </el-empty>
    <template v-if="roster">
      <p v-if="roster.rows.length && !awaiting && confirmed.length === roster.rows.length">{{ t('transcript.visible') }}</p>
      <p v-else-if="roster.rows.length && !awaiting && !canTeach">{{ t(drafts.length ? 'transcript.inDraft' : 'transcript.waitTeacher') }}</p>
      <div v-if="canReview && awaiting" class="toolbar">
        <el-checkbox v-if="mobile" :model-value="selected.length === awaiting" :indeterminate="!!selected.length && selected.length < awaiting" @change="select($event ? roster!.rows : [])">{{ t('course.batch.selectAll') }}</el-checkbox>
        <span>{{ t('transcript.reviewCount', { n: awaiting }) }} · {{ t('common.selected', { n: selected.length }) }}</span>
        <el-button type="primary" :disabled="busy || !selected.length" @click="act('confirm')">{{ t('transcript.confirm') }}</el-button>
        <el-button :disabled="busy || !selected.length" @click="act('return')">{{ t('transcript.return') }}</el-button>
      </div>
      <div v-if="mobile">
        <el-empty v-if="!roster.rows.length" :description="t('common.noData')" />
        <article v-for="row in roster.rows" :key="row.student.id" class="m-card">
          <el-checkbox v-if="canReview && row.grade?.status === 'SUBMITTED'" :model-value="selected.includes(row.grade.id)" @change="toggle(row)">{{ row.student.name }}</el-checkbox>
          <b v-else>{{ row.student.name }}</b> · {{ row.student.studentNo }}
          <div>{{ t('transcript.' + (row.grade?.status ?? 'pending')) }} · {{ t('transcript.score') }} {{ row.grade?.score ?? '—' }} · {{ row.grade?.mark ? t('reg.'+row.grade.mark) : row.grade?.letter ?? '—' }} · GP {{ row.grade?.gp ?? '—' }}</div>
          <div v-if="row.grade?.note">{{ row.grade.note }}</div>
          <Attempt v-if="canAttempt(row)" :grade="row.grade" @saved="load" />
          <el-button v-if="editable(row)" link type="primary" :disabled="busy" @click="edit(row)">{{ t('common.edit') }}</el-button>
        </article>
      </div>
      <el-table v-else :data="roster.rows" @selection-change="select">
        <el-table-column v-if="canReview && awaiting" type="selection" :selectable="submitted" width="44" />
        <el-table-column prop="student.name" :label="t('search.student')" min-width="135" fixed />
        <el-table-column prop="student.studentNo" :label="t('report.preview.studentNo')" min-width="110" />
        <el-table-column :label="t('transcript.score')" min-width="85"><template #default="{ row }: any">{{ row.grade?.score ?? '—' }}</template></el-table-column>
        <el-table-column :label="t('transcript.letter')" min-width="90"><template #default="{ row }: any">{{ row.grade?.mark ? t('reg.'+row.grade.mark) : row.grade?.letter ?? '—' }}</template></el-table-column>
        <el-table-column label="GP" width="72"><template #default="{ row }: any">{{ row.grade?.gp ?? '—' }}</template></el-table-column>
        <el-table-column :label="t('common.status')" min-width="130"><template #default="{ row }: any">
          <el-tag :type="row.grade?.status === 'CONFIRMED' ? 'success' : row.grade?.status === 'SUBMITTED' ? 'warning' : 'info'">{{ t(`transcript.${row.grade?.status ?? 'pending'}`) }}</el-tag>
        </template></el-table-column>
        <el-table-column prop="grade.note" :label="t('common.remark')" min-width="125" />
        <el-table-column v-if="confirmed.some(canAttempt)" min-width="145"><template #default="{ row }: any"><Attempt v-if="canAttempt(row)" :grade="row.grade" @saved="load" /></template></el-table-column>
        <el-table-column v-if="(canTeach && drafts.length) || (canReview && confirmed.length)" fixed="right" width="92"><template #default="{ row }: any">
          <el-button v-if="editable(row)" link type="primary" :disabled="busy" @click="edit(row as Row)">{{ t('common.edit') }}</el-button>
        </template></el-table-column>
      </el-table>
    </template>
    <el-dialog v-model="visible" :width="width" :title="editing?.student.name">
      <el-form label-position="top" @submit.prevent>
        <el-radio-group v-model="by"><el-radio value="score">{{ t('transcript.score') }}</el-radio><el-radio value="letter" :disabled="!!editing?.attempt">{{ t('transcript.letter') }}</el-radio><el-radio value="W">{{t('reg.W')}}</el-radio><el-radio value="INC">{{t('reg.INC')}}</el-radio></el-radio-group>
        <el-alert v-if="editing?.attempt" :title="t('transcript.rawHint', { score: editing.grade?.score ?? '—' })" type="info" :closable="false" />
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

<style scoped>
.m-card { padding:12px 0; border-top:1px solid var(--xh-border); overflow-wrap:anywhere; line-height:1.7 }
.m-card :deep(.el-checkbox), .m-card :deep(.el-button) { min-height:44px; height:auto; white-space:normal }
</style>
