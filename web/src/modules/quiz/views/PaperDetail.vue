<script setup lang="ts">
/**
 * 测验详情：题目（从题库挑选、调整顺序与分值）、设置、指派、公开链接、成绩。
 * 已有人作答后仍可调整题目，已开始的作答按开始时的题目快照判分，不受影响。
 */
import { computed, defineAsyncComponent, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@/api/http'
import CampusSelect from '@/components/CampusSelect.vue'
import DictSelect from '@/components/DictSelect.vue'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import StudentSelect from '@/components/StudentSelect.vue'
import PaperOverrides from '../components/PaperOverrides.vue'
import { downloadFile, useDialogWidth, useIsMobile } from '@/utils/format'
import { fmtDateTime, fmtDay, today, toApi, tz } from '@/utils/time'
import {
  QUESTION_TYPES, plainText, quizApi, richText, type AttemptRow, type DrawRule, type PaperDetail, type PaperSettings, type PaperStats, type Question, type StaffAttempt,
} from '../api'

const PaperAnalysis = defineAsyncComponent(() => import('../components/PaperAnalysis.vue'))

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const isMobile = useIsMobile()
const wide = useDialogWidth('960px')
const mid = useDialogWidth('720px')
const id = Number(route.params.id)
const tab = ref((route.query.tab as string) || 'items')
const paper = ref<PaperDetail | null>(null)
const auth = useAuth()
const loading = ref(false)
const versions: Partial<PaperDetail['versions']> = {}

async function load() {
  loading.value = true
  try {
    paper.value = await quizApi.paper(id)
    if (!itemsDirty.value) resetItems()
    if (!settingsDirty.value) resetSettings()
    if (!targetsDirty.value) resetTargets()
  } finally {
    loading.value = false
  }
}
const statusType = (s: string) => (s === 'PUBLISHED' ? 'success' : s === 'CLOSED' ? 'info' : 'warning')
const hasAttempts = computed(() => Object.values(paper.value?.attemptCounts ?? {}).some((n) => n > 0))

// ---------------- 状态 ----------------
async function setStatus(status: 'DRAFT' | 'PUBLISHED' | 'CLOSED') {
  const key = status === 'PUBLISHED' ? 'publishConfirm' : status === 'CLOSED' ? 'closeConfirm' : 'draftConfirm'
  const dirty = itemsDirty.value || settingsDirty.value || targetsDirty.value
  await ElMessageBox.confirm([dirty ? t('quiz.detail.saveFirst') : '', t(`quiz.detail.${key}`)].filter(Boolean).join(' '), t('common.confirmTitle'), { type: status === 'CLOSED' ? 'warning' : 'info' })
  if (settingsDirty.value && !await persistSettings()) return
  if (itemsDirty.value) await persistItems()
  if (targetsDirty.value) await persistTargets()
  const r = await quizApi.setStatus(id, status)
  ElMessage.success(r.notified ? t('quiz.detail.notified', { n: r.notified }) : t('common.saved'))
  await load()
  if (tab.value === 'results') await loadResults()
}
async function removePaper() {
  await ElMessageBox.confirm(t('quiz.detail.deleteConfirm'), t('common.confirmTitle'), { type: 'warning' })
  await quizApi.deletePaper(id)
  ElMessage.success(t('common.deleted'))
  router.replace('/service/quiz/papers')
}

// ---------------- 题目 ----------------
interface ItemRow { questionId: number; points: number; question: Question }
const items = ref<ItemRow[]>([])
const itemsDirty = ref(false)
const rules = ref<DrawRule[]>([])
function resetItems() {
  versions.items = paper.value?.versions?.items
  items.value = (paper.value?.items ?? []).map((i) => ({ questionId: i.questionId, points: i.points, question: i.question }))
  rules.value = (paper.value?.drawRules ?? []).map((r) => ({ ...r }))
  itemsDirty.value = false
}
const drawCount = computed(() => rules.value.reduce((s, r) => s + (r.count || 0), 0))
const totalPoints = computed(() => items.value.reduce((s, i) => s + (i.points || 0), 0) + rules.value.reduce((s, r) => s + (r.count || 0) * (r.points || 0), 0))
const totalCount = computed(() => items.value.length + drawCount.value)
function addRule() {
  rules.value.push({ subject: null, level: null, tag: null, type: null, count: 5, points: 1 })
  itemsDirty.value = true
}
function removeRule(i: number) {
  rules.value.splice(i, 1)
  itemsDirty.value = true
}
function moveItem(i: number, step: number) {
  const j = i + step
  if (j < 0 || j >= items.value.length) return
  ;[items.value[i], items.value[j]] = [items.value[j], items.value[i]]
  itemsDirty.value = true
}
function removeItem(i: number) {
  items.value.splice(i, 1)
  itemsDirty.value = true
}
async function persistItems() {
  const saved = await quizApi.setItems(id, items.value.map((i) => ({ questionId: i.questionId, points: i.points })), rules.value.map(({ available: _a, ...r }) => ({ ...r, subject: r.subject || null, level: r.level || null, tag: r.tag || null, type: r.type || null })), versions.items)
  versions.items = saved.updatedAt
  itemsDirty.value = false
}
async function saveItems() {
  await persistItems()
  ElMessage.success(t('common.saved'))
  load()
}

// 从题库挑选
const pickOpen = ref(false)
const pickFilters = reactive({ q: '', type: '', subject: '', level: '', tag: '' })
const pickRows = ref<Question[]>([])
const pickTotal = ref(0)
const pickPage = ref(1)
const pickSel = ref<Question[]>([])
const pickWithGroup = ref(true)
const pickLoading = ref(false)
const meta = ref<{ subjects: string[]; levels: string[]; tags: string[] }>({ subjects: [], levels: [], tags: [] })
async function loadPick() {
  pickLoading.value = true
  try {
    const r = await quizApi.questions({ ...pickFilters, page: pickPage.value, pageSize: 20 })
    pickRows.value = r.items
    pickTotal.value = r.total
  } finally {
    pickLoading.value = false
  }
}
async function openPick() {
  pickSel.value = []
  pickOpen.value = true
  meta.value = await quizApi.meta()
  loadPick()
}
const inPaper = (qid: number) => items.value.some((i) => i.questionId === qid)
async function addPicked() {
  let list = pickSel.value
  if (pickWithGroup.value) {
    const gids = [...new Set(list.map((q) => q.groupId).filter((g): g is number => !!g))]
    for (const g of gids) list = [...list, ...(await quizApi.questions({ groupId: g, pageSize: 200 })).items]
  }
  const seen = new Set(items.value.map((i) => i.questionId))
  for (const q of list) {
    if (seen.has(q.id)) continue
    seen.add(q.id)
    items.value.push({ questionId: q.id, points: 1, question: q })
  }
  // 同一材料的题目排在一起
  const order = new Map<number, number>()
  items.value.forEach((it, i) => {
    const g = it.question.groupId
    if (g && !order.has(g)) order.set(g, i)
  })
  items.value = items.value.map((it, i) => ({ it, key: it.question.groupId ? order.get(it.question.groupId)! + i / 10000 : i })).sort((a, b) => a.key - b.key).map((x) => x.it)
  itemsDirty.value = true
  pickOpen.value = false
}

// ---------------- 设置 ----------------
const settings = reactive({} as PaperSettings & { window: [string, string] | null })
let originalWindow = ''
const settingsBase = ref('')
const settingsDirty = computed(() => !!settingsBase.value && JSON.stringify(settings) !== settingsBase.value)
function resetSettings() {
  const p = paper.value!
  versions.settings = p.versions?.settings
  Object.assign(settings, {
    title: p.title, description: p.description ?? '', campusId: p.campusId, timeLimitMin: p.timeLimitMin, maxAttempts: p.maxAttempts,
    openAt: p.openAt, closeAt: p.closeAt, shuffleQuestions: p.shuffleQuestions, shuffleOptions: p.shuffleOptions, showAnswers: p.showAnswers,
    passScore: p.passScore, publicContact: p.publicContact, publicConsent: p.publicConsent ?? '', publicToLead: p.publicToLead, audioPlays: p.audioPlays,
    practiceMode: !!p.practiceMode,
    window: p.openAt || p.closeAt ? [tz(p.openAt).format('YYYY-MM-DD HH:mm:ss'), tz(p.closeAt ?? Date.now() + 7 * 86400e3).format('YYYY-MM-DD HH:mm:ss')] : null,
  })
  originalWindow = JSON.stringify(settings.window)
  settingsBase.value = JSON.stringify(settings)
}
watch(() => settings.practiceMode, (v) => {
  if (v) settings.showAnswers = 'submit'
})
async function persistSettings() {
  if (!settings.title.trim()) {
    ElMessage.warning(t('quiz.papers.needTitle'))
    return false
  }
  const { window: w, ...rest } = settings
  const iso = (v?: string) => v ? toApi(v.slice(0, 10), v.slice(11)) : null
  if (JSON.stringify(w) !== originalWindow) Object.assign(rest, { openAt: iso(w?.[0]), closeAt: iso(w?.[1]) })
  versions.settings = (await quizApi.updatePaper(id, rest, versions.settings)).updatedAt
  Object.assign(settings, { openAt: rest.openAt, closeAt: rest.closeAt })
  originalWindow = JSON.stringify(w)
  settingsBase.value = JSON.stringify(settings)
  return true
}
async function saveSettings() {
  if (!await persistSettings()) return
  ElMessage.success(t('common.saved'))
  load()
}

// ---------------- 指派 ----------------
const targets = reactive({ assignAll: false, classGroupIds: [] as number[], studentIds: [] as number[] })
const classes = ref<{ id: number; name: string; status?: string }[]>([])
const targetsBase = ref('')
const targetsDirty = computed(() => !!targetsBase.value && JSON.stringify(targets) !== targetsBase.value)
function resetTargets() {
  const p = paper.value!
  versions.targets = p.versions?.targets
  Object.assign(targets, { assignAll: p.assignAll, classGroupIds: p.targets.classes.map((c) => c.id), studentIds: p.targets.students.map((s) => s.id) })
  targetsBase.value = JSON.stringify(targets)
}
async function persistTargets() {
  versions.targets = (await quizApi.setTargets(id, targets, versions.targets)).updatedAt
  targetsBase.value = JSON.stringify(targets)
}
async function saveTargets() {
  await persistTargets()
  ElMessage.success(t('common.saved'))
  load()
}

// ---------------- 公开链接 ----------------
const publicUrl = computed(() => (paper.value?.publicToken ? `${location.origin}/q/${paper.value.publicToken}` : ''))
async function togglePublic(enabled: boolean) {
  await quizApi.setPublic(id, enabled)
  load()
}
async function regenerate() {
  await ElMessageBox.confirm(t('quiz.detail.regenerateConfirm'), t('common.confirmTitle'), { type: 'warning' })
  await quizApi.setPublic(id, true, true)
  ElMessage.success(t('quiz.detail.regenerated'))
  load()
}
const openLink = () => window.open(publicUrl.value, '_blank', 'noopener')
async function copyLink() {
  try {
    await navigator.clipboard.writeText(publicUrl.value)
    ElMessage.success(t('quiz.detail.copied'))
  } catch {
    ElMessage.info(publicUrl.value)
  }
}

// ---------------- 成绩 ----------------
const attempts = ref<AttemptRow[]>([])
const stats = ref<PaperStats | null>(null)
const attemptKind = ref<'' | 'student' | 'guest' | 'grading'>('')
const resultsLoading = ref(false)
const resultPage = ref(1)
const resultTotal = ref(0)
let resultRevision = 0
async function loadResults() {
  const revision = ++resultRevision
  resultsLoading.value = true
  try {
    const [rows, summary] = await Promise.all([quizApi.attempts(id, resultPage.value, attemptKind.value), quizApi.stats(id)])
    if (revision !== resultRevision) return
    attempts.value = rows.items
    resultTotal.value = rows.total
    stats.value = summary
    if (!rows.items.length && resultPage.value > 1) resultPage.value = Math.max(1, Math.ceil(rows.total / 50))
  } finally {
    if (revision === resultRevision) resultsLoading.value = false
  }
}
watch(attemptKind, () => { resultPage.value = 1 }, { flush: 'sync' })
watch([attemptKind, resultPage], loadResults)
const detailOpen = ref(false)
const detail = ref<StaffAttempt | null>(null)
const marks = reactive<Record<number, { score: number | null; feedback: string }>>({})
async function openAttempt(a: AttemptRow) {
  detail.value = await quizApi.attempt(a.id)
  for (const it of detail.value.items) if (it.type === 'essay') marks[it.id] = { score: it.graded ? it.score ?? 0 : null, feedback: it.feedback ?? '' }
  detailOpen.value = true
}
const essayItems = computed(() => detail.value?.items.filter((i) => i.type === 'essay' && i.answer?.length) ?? [])
const changes = computed(() => essayItems.value.flatMap(i => {
  const { score, feedback } = marks[i.id]
  if (score == null || (i.graded && score === i.score && feedback === (i.feedback ?? ''))) return []
  return [{ itemId: i.id, updatedAt: i.updatedAt, score, feedback: feedback || null }]
}))
const missingScore = computed(() => essayItems.value.some(i => marks[i.id].score == null && (i.graded || marks[i.id].feedback.trim())))
const grading = ref(false)
async function saveGrades() {
  if (!detail.value || !changes.value.length || missingScore.value) return
  grading.value = true
  try {
    const attempt = detail.value
    const r = await quizApi.grade(attempt.id, changes.value)
    for (const it of attempt.items) if (r.versions[it.id]) it.updatedAt = r.versions[it.id]
    ElMessage.success(r.needsGrading ? t('common.saved') : t('quiz.results.graded', { s: r.score, m: r.maxScore }))
    detailOpen.value = false
    loadResults()
  } finally {
    grading.value = false
  }
}

// 转入成绩管理
const canGrade = computed(() => !auth.me?.readOnly && auth.can('grade.manage'))
const toGradesOpen = ref(false)
const dict = useDict()
const transferPlan = ref<Awaited<ReturnType<typeof quizApi.transferPlan>>>()
async function openTransfer() {
  transferPlan.value = await quizApi.transferPlan(id)
  toGradesOpen.value = true
}
const toGrades = reactive({ kind: '', examDate: today(), pick: 'best' as 'best' | 'latest', publish: false })
async function runToGrades() {
  const create = transferPlan.value?.needsNew
  if (create && !toGrades.kind) return ElMessage.warning(t('quiz.results.needKind'))
  if (create && !toGrades.examDate) return ElMessage.warning(t('grades.dialog.dateRequired'))
  const r = await quizApi.toGrades(id, { pick: toGrades.pick, publish: toGrades.publish,
    ...(create ? { kind: toGrades.kind, examDate: toApi(toGrades.examDate) } : {}) })
  toGradesOpen.value = false
  ElMessage.success(t('quiz.results.toGradesDone', { n: r.students }))
  if (r.assessmentIds[0]) router.push(`/students/grades/${r.assessmentIds[0]}`)
}
async function removeAttempt(a: AttemptRow) {
  await ElMessageBox.confirm(t('quiz.results.deleteConfirm', { name: a.student?.name ?? a.guestName ?? '' }), t('common.confirmTitle'), { type: 'warning' })
  await quizApi.deleteAttempt(a.id)
  ElMessage.success(t('common.deleted'))
  loadResults()
}
const exportXlsx = () => downloadFile(`/api/quiz/papers/${id}/export${attemptKind.value ? `?kind=${attemptKind.value}` : ''}`, `${paper.value?.title ?? 'quiz'}.xlsx`).catch((e) => ElMessage.error(String(e)))
const letter = (i: number) => String.fromCharCode(65 + i)
function ansText(it: { type: string; options: { id: string; text: string }[] }, ids: string[] | null | undefined) {
  if (!ids?.length) return t('quiz.player.noAnswer')
  if (it.type === 'essay') return ids[0]
  if (it.type === 'fill') return ids.join(' / ')
  if (it.type === 'judge') return ids.map((x) => (x === 'T' ? t('quiz.player.true') : t('quiz.player.false'))).join('')
  return ids.map((x) => {
    const i = it.options.findIndex((o) => o.id === x)
    return `${letter(i)}. ${plainText(it.options[i]?.text, 40)}`
  }).join(it.type === 'order' ? ' → ' : '，')
}

watch(tab, (v) => {
  router.replace({ query: { ...route.query, tab: v } })
  if (v === 'results') loadResults()
})
onMounted(async () => {
  await load()
  classes.value = await api.get<{ id: number; name: string }[]>('/common/class-groups').catch(() => [])
  if (tab.value === 'results') loadResults()
})
</script>

<template>
  <div v-loading="loading" class="page">
    <template v-if="paper">
      <div class="page-card head">
        <div class="head-main">
          <h2>{{ paper.title }}
            <el-tag :type="statusType(paper.status)" effect="plain" disable-transitions>{{ t(`quiz.status.${paper.status}`) }}</el-tag>
            <el-tag v-if="paper.practiceMode" type="success" effect="plain" disable-transitions>{{ t('quiz.detail.practiceTag') }}</el-tag>
          </h2>
          <div class="muted">
            {{ t('quiz.detail.summary', { n: totalCount, p: totalPoints }) }}
            <template v-if="paper.timeLimitMin"> · {{ t('quiz.detail.limit', { n: paper.timeLimitMin }) }}</template>
            <template v-if="paper.attemptCounts.SUBMITTED"> · {{ t('quiz.detail.submittedN', { n: paper.attemptCounts.SUBMITTED }) }}</template>
          </div>
        </div>
        <div v-if="paper.canEdit" class="head-actions">
          <el-button v-if="paper.status === 'DRAFT'" type="primary" icon="Promotion" @click="setStatus('PUBLISHED')">{{ t('quiz.detail.publish') }}</el-button>
          <el-button v-if="paper.status === 'PUBLISHED'" @click="setStatus('CLOSED')">{{ t('quiz.detail.close') }}</el-button>
          <el-button v-if="paper.status === 'CLOSED'" @click="setStatus('PUBLISHED')">{{ t('quiz.detail.reopen') }}</el-button>
          <el-button v-if="paper.status !== 'DRAFT' && !hasAttempts" @click="setStatus('DRAFT')">{{ t('quiz.detail.toDraft') }}</el-button>
          <el-button type="danger" plain icon="Delete" @click="removePaper">{{ t('common.delete') }}</el-button>
        </div>
      </div>

      <div class="page-card">
        <el-tabs v-model="tab">
          <!-- 题目 -->
          <el-tab-pane :label="t('quiz.detail.tabItems')" name="items">
            <el-alert v-if="hasAttempts" type="info" :closable="false" show-icon :title="t('quiz.detail.itemsAfterAttempts')" class="mb" />
            <div class="toolbar">
              <el-button v-if="paper.canEdit" type="primary" icon="Plus" @click="openPick">{{ t('quiz.detail.addFromBank') }}</el-button>
              <span class="muted">{{ t('quiz.detail.summary', { n: totalCount, p: totalPoints }) }}</span>
              <span class="spacer" />
              <template v-if="itemsDirty">
                <el-button @click="resetItems">{{ t('common.cancel') }}</el-button>
                <el-button type="primary" @click="saveItems">{{ t('quiz.detail.saveItems') }}</el-button>
              </template>
            </div>
            <el-table :data="items" row-key="questionId">
              <el-table-column type="index" width="50" />
              <el-table-column :label="t('quiz.editor.stem')" min-width="300">
                <template #default="{ row }: any">
                  <div class="q-line">
                    <el-tag size="small" effect="plain" disable-transitions>{{ t(`quiz.types.${row.question.type}`) }}</el-tag>
                    <el-tag v-if="row.question.deleted" size="small" type="danger" disable-transitions>{{ t('quiz.detail.deletedQ') }}</el-tag>
                    <!-- eslint-disable-next-line vue/no-v-html -->
                    <span class="stem-cell" v-html="richText(row.question.stem)" />
                  </div>
                  <div v-if="row.question.group" class="muted small"><el-icon><Reading /></el-icon> {{ row.question.group.title }}</div>
                </template>
              </el-table-column>
              <el-table-column :label="t('quiz.detail.points')" width="130">
                <template #default="{ row }: any">
                  <el-input-number v-model="row.points" :min="0" :max="1000" size="small" :disabled="!paper.canEdit" style="width: 100px" @change="itemsDirty = true" />
                </template>
              </el-table-column>
              <el-table-column v-if="paper.canEdit" width="120" align="right">
                <template #default="{ $index }: any">
                  <el-button link icon="ArrowUp" :disabled="$index === 0" @click="moveItem($index, -1)" />
                  <el-button link icon="ArrowDown" :disabled="$index === items.length - 1" @click="moveItem($index, 1)" />
                  <el-button link type="danger" icon="Delete" @click="removeItem($index)" />
                </template>
              </el-table-column>
            </el-table>
            <el-empty v-if="!items.length && !rules.length" :description="t('quiz.detail.noItems')" />

            <h3 class="page-title sec">{{ t('quiz.draw.title') }}</h3>
            <p class="muted intro">{{ t('quiz.draw.intro') }}</p>
            <div v-for="(r, i) in rules" :key="i" class="draw-row">
              <el-select v-model="r.subject" clearable filterable allow-create :placeholder="t('quiz.fields.subject')" :disabled="!paper.canEdit" @change="itemsDirty = true">
                <el-option v-for="x in meta.subjects" :key="x" :value="x" :label="x" />
              </el-select>
              <el-select v-model="r.level" clearable filterable allow-create :placeholder="t('quiz.fields.level')" :disabled="!paper.canEdit" @change="itemsDirty = true">
                <el-option v-for="x in meta.levels" :key="x" :value="x" :label="x" />
              </el-select>
              <el-select v-model="r.tag" clearable filterable allow-create :placeholder="t('quiz.fields.tags')" :disabled="!paper.canEdit" @change="itemsDirty = true">
                <el-option v-for="x in meta.tags" :key="x" :value="x" :label="x" />
              </el-select>
              <el-select v-model="r.type" clearable :placeholder="t('quiz.editor.type')" :disabled="!paper.canEdit" @change="itemsDirty = true">
                <el-option v-for="ty in QUESTION_TYPES" :key="ty" :value="ty" :label="t(`quiz.types.${ty}`)" />
              </el-select>
              <span class="draw-num">{{ t('quiz.draw.count') }}<el-input-number v-model="r.count" :min="1" :max="200" size="small" :disabled="!paper.canEdit" @change="itemsDirty = true" /></span>
              <span class="draw-num">{{ t('quiz.draw.points') }}<el-input-number v-model="r.points" :min="0" :max="1000" size="small" :disabled="!paper.canEdit" @change="itemsDirty = true" /></span>
              <span v-if="r.available != null" class="muted small" :class="{ warn: r.available < r.count }">{{ t('quiz.draw.available', { n: r.available }) }}</span>
              <el-button v-if="paper.canEdit" link type="danger" icon="Delete" @click="removeRule(i)" />
            </div>
            <el-button v-if="paper.canEdit" icon="Plus" @click="addRule">{{ t('quiz.draw.add') }}</el-button>
          </el-tab-pane>

          <!-- 设置 -->
          <el-tab-pane :label="t('quiz.detail.tabSettings')" name="settings">
            <el-form label-position="top" class="settings" :disabled="!paper.canEdit">
              <el-row :gutter="16">
                <el-col :xs="24" :sm="12"><el-form-item :label="t('quiz.papers.name')" required><el-input v-model="settings.title" maxlength="100" /></el-form-item></el-col>
                <el-col :xs="24" :sm="12">
                  <el-form-item :label="t('quiz.detail.campus')">
                    <CampusSelect v-model="settings.campusId" clearable :placeholder="t('common.allCampuses')" style="width: 100%" />
                  </el-form-item>
                </el-col>
                <el-col :xs="24"><el-form-item :label="t('quiz.detail.description')"><el-input v-model="settings.description" type="textarea" :rows="3" maxlength="3000" /></el-form-item></el-col>
                <el-col :xs="24" :sm="12">
                  <el-form-item :label="t('quiz.detail.window')">
                    <el-date-picker v-model="settings.window" type="datetimerange" value-format="YYYY-MM-DD HH:mm:ss" :start-placeholder="t('quiz.detail.openAt')" :end-placeholder="t('quiz.detail.closeAt')" style="width: 100%" />
                    <div class="hint">{{ t('quiz.detail.windowHint') }}</div>
                  </el-form-item>
                </el-col>
                <el-col :xs="12" :sm="6">
                  <el-form-item :label="t('quiz.detail.timeLimit')">
                    <el-input-number v-model="settings.timeLimitMin" :min="1" :max="600" :placeholder="t('quiz.detail.noLimit')" style="width: 100%" />
                  </el-form-item>
                </el-col>
                <el-col :xs="12" :sm="6">
                  <el-form-item :label="t('quiz.detail.maxAttempts')">
                    <el-input-number v-model="settings.maxAttempts" :min="0" :max="100" style="width: 100%" />
                    <div class="hint">{{ t('quiz.detail.maxAttemptsHint') }}</div>
                  </el-form-item>
                </el-col>
                <el-col :xs="24">
                  <el-form-item :label="t('quiz.detail.practiceMode')">
                    <div>
                      <el-switch v-model="settings.practiceMode" :disabled="!paper.canEdit || hasAttempts || paper.publicEnabled" />
                      <div class="hint">
                        {{ hasAttempts ? t('quiz.detail.practiceModeLocked') : paper.publicEnabled ? t('quiz.detail.practiceModePublicConflict') : t('quiz.detail.practiceModeHint') }}
                      </div>
                    </div>
                  </el-form-item>
                </el-col>
                <el-col :xs="12" :sm="6">
                  <el-form-item :label="t('quiz.detail.passScore')"><el-input-number v-model="settings.passScore" :min="0" style="width: 100%" /></el-form-item>
                </el-col>
                <el-col :xs="24" :sm="18">
                  <el-form-item :label="t('quiz.detail.showAnswers')">
                    <el-radio-group v-model="settings.showAnswers" :disabled="settings.practiceMode">
                      <el-radio-button value="submit">{{ t('quiz.detail.showSubmit') }}</el-radio-button>
                      <el-radio-button value="close">{{ t('quiz.detail.showClose') }}</el-radio-button>
                      <el-radio-button value="never">{{ t('quiz.detail.showNever') }}</el-radio-button>
                    </el-radio-group>
                  </el-form-item>
                </el-col>
                <el-col :xs="24">
                  <el-checkbox v-model="settings.shuffleQuestions">{{ t('quiz.detail.shuffleQuestions') }}</el-checkbox>
                  <el-checkbox v-model="settings.shuffleOptions">{{ t('quiz.detail.shuffleOptions') }}</el-checkbox>
                </el-col>
              </el-row>
              <el-row :gutter="16" class="mt">
                <el-col :xs="12" :sm="6">
                  <el-form-item :label="t('quiz.detail.audioPlays')">
                    <el-input-number v-model="settings.audioPlays" :min="1" :max="20" :placeholder="t('quiz.detail.unlimited')" style="width: 100%" />
                  </el-form-item>
                </el-col>
                <el-col :xs="24" :sm="18"><div class="hint audio-hint">{{ t('quiz.detail.audioPlaysHint') }}</div></el-col>
              </el-row>
              <el-button type="primary" class="save-btn" @click="saveSettings">{{ t('common.save') }}</el-button>
            </el-form>
          </el-tab-pane>

          <!-- 指派 -->
          <el-tab-pane :label="t('quiz.detail.tabTargets')" name="targets">
            <p class="muted intro">{{ t('quiz.detail.targetsIntro') }}</p>
            <el-form label-position="top" class="settings" :disabled="!paper.canEdit">
              <el-form-item>
                <el-checkbox v-model="targets.assignAll">{{ paper.campusId ? t('quiz.detail.assignCampus') : t('quiz.detail.assignAll') }}</el-checkbox>
              </el-form-item>
              <el-form-item :label="t('quiz.detail.classes')">
                <el-select v-model="targets.classGroupIds" multiple filterable style="width: 100%">
                  <el-option v-for="c in classes" :key="c.id" :value="c.id" :label="c.name" />
                </el-select>
              </el-form-item>
              <el-form-item :label="t('quiz.detail.students')">
                <StudentSelect v-model="targets.studentIds" multiple style="width: 100%" />
              </el-form-item>
              <el-button type="primary" @click="saveTargets">{{ t('common.save') }}</el-button>
            </el-form>
            <PaperOverrides v-if="paper.canEdit && tab === 'targets'" :paper="paper" />
          </el-tab-pane>

          <!-- 公开链接 -->
          <el-tab-pane :label="t('quiz.detail.tabPublic')" name="public">
            <el-alert v-if="paper.practiceMode" type="info" :closable="false" show-icon :title="t('quiz.detail.practiceNoPublic')" class="mb" />
            <p class="muted intro">{{ t('quiz.detail.publicIntro') }}</p>
            <el-switch :model-value="paper.publicEnabled" :disabled="!paper.canEdit || paper.practiceMode" :active-text="t('quiz.detail.publicOn')" @update:model-value="(v) => togglePublic(!!v)" />
            <div v-if="paper.publicEnabled && publicUrl" class="link-box">
              <el-input :model-value="publicUrl" readonly>
                <template #append><el-button icon="CopyDocument" @click="copyLink">{{ t('quiz.detail.copy') }}</el-button></template>
              </el-input>
              <div class="link-actions">
                <el-button link type="primary" icon="View" @click="openLink">{{ t('quiz.detail.openLink') }}</el-button>
                <el-button v-if="paper.canEdit" link type="warning" icon="Refresh" @click="regenerate">{{ t('quiz.detail.regenerate') }}</el-button>
              </div>
              <el-alert v-if="paper.status !== 'PUBLISHED'" type="warning" :closable="false" show-icon :title="t('quiz.detail.publicNeedsPublish')" />
            </div>
            <el-form label-position="top" class="settings public-form" :disabled="!paper.canEdit">
              <el-form-item :label="t('quiz.detail.contact')">
                <el-radio-group v-model="settings.publicContact">
                  <el-radio-button value="none">{{ t('quiz.detail.contactNone') }}</el-radio-button>
                  <el-radio-button value="optional">{{ t('quiz.detail.contactOptional') }}</el-radio-button>
                  <el-radio-button value="required">{{ t('quiz.detail.contactRequired') }}</el-radio-button>
                </el-radio-group>
              </el-form-item>
              <el-form-item v-if="settings.publicContact !== 'none'">
                <el-checkbox v-model="settings.publicToLead">{{ t('quiz.detail.toLead') }}</el-checkbox>
                <div class="hint">{{ t('quiz.detail.toLeadHint') }}</div>
              </el-form-item>
              <el-form-item v-if="settings.publicContact !== 'none'" :label="t('quiz.detail.consent')">
                <el-input v-model="settings.publicConsent" type="textarea" :rows="3" maxlength="1000" :placeholder="t('quiz.public.consentDefault')" />
              </el-form-item>
              <el-button type="primary" @click="saveSettings">{{ t('common.save') }}</el-button>
            </el-form>
          </el-tab-pane>

          <!-- 成绩 -->
          <el-tab-pane :label="t('quiz.detail.tabResults')" name="results">
            <div v-loading="resultsLoading">
              <el-alert v-if="paper.practiceMode" type="info" :closable="false" show-icon :title="t('quiz.results.practiceBanner')" class="mb" />
              <div v-if="stats" class="stat-grid">
                <div class="stat"><div class="stat-label">{{ t('quiz.results.count') }}</div><div class="stat-value">{{ stats.summary.count }}</div><small>{{ t('quiz.results.grading') }} {{ stats.summary.pending }} · {{ t('quiz.results.gradedTag') }} {{ stats.summary.graded }}</small></div>
                <div class="stat"><div class="stat-label">{{ t('quiz.results.avg') }}</div><div class="stat-value">{{ stats.summary.avg ?? '—' }}<small v-if="stats.summary.maxScore"> / {{ stats.summary.maxScore }}</small></div></div>
                <div class="stat"><div class="stat-label">{{ t('quiz.results.range') }}</div><div class="stat-value">{{ stats.summary.max != null ? `${stats.summary.min} – ${stats.summary.max}` : '—' }}</div></div>
                <div class="stat"><div class="stat-label">{{ t('quiz.results.passRate') }}</div><div class="stat-value">{{ stats.summary.passRate != null ? `${stats.summary.passRate}%` : '—' }}</div></div>
              </div>
              <div class="toolbar">
                <el-radio-group v-model="attemptKind" size="small">
                  <el-radio-button value="">{{ t('quiz.results.all') }}</el-radio-button>
                  <el-radio-button value="student">{{ t('quiz.results.students') }}</el-radio-button>
                  <el-radio-button value="guest">{{ t('quiz.results.guests') }}</el-radio-button>
                  <el-radio-button value="grading">{{ t('quiz.results.grading') }}</el-radio-button>
                </el-radio-group>
                <span class="spacer" />
                <el-button v-if="canGrade && !paper.practiceMode" icon="Medal" @click="openTransfer">{{ t('quiz.results.toGrades') }}</el-button>
                <el-button icon="Refresh" @click="loadResults">{{ t('quiz.results.refresh') }}</el-button>
                <el-button icon="Download" @click="exportXlsx">{{ t('quiz.results.export') }}</el-button>
              </div>
              <el-table :data="attempts" class="click-rows" @row-click="openAttempt">
                <el-table-column :label="t('quiz.results.name')" min-width="150">
                  <template #default="{ row }: any">
                    <b>{{ row.student?.name ?? row.guestName }}</b>
                    <el-tag v-if="!row.studentId" size="small" type="info" disable-transitions class="ml">{{ t('quiz.results.guest') }}</el-tag>
                    <el-tag v-if="row.customerId" size="small" type="success" effect="plain" disable-transitions class="ml">{{ t('quiz.results.lead') }}</el-tag>
                    <div class="muted small">{{ row.student?.studentNo ?? row.guestContact ?? '' }}</div>
                  </template>
                </el-table-column>
                <el-table-column :label="t('quiz.results.score')" width="120">
                  <template #default="{ row }: any">
                    <template v-if="row.status === 'SUBMITTED'"><template v-if="!row.needsGrading"><b>{{ row.score }}</b> / {{ row.maxScore }}</template>
                      <el-tag v-if="row.needsGrading" size="small" type="warning" disable-transitions>{{ t('quiz.results.grading') }}</el-tag>
                    </template>
                    <el-tag v-else size="small" type="warning" disable-transitions>{{ t('quiz.results.inProgress') }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column v-if="!isMobile" :label="t('quiz.results.correct')" width="100">
                  <template #default="{ row }: any">{{ row.status === 'SUBMITTED' && !row.needsGrading ? `${row.correctCount} / ${row.total}` : '' }}</template>
                </el-table-column>
                <el-table-column v-if="!isMobile" :label="t('quiz.results.submittedAt')" width="170">
                  <template #default="{ row }: any">{{ row.submittedAt ? fmtDateTime(row.submittedAt) : fmtDateTime(row.startedAt) }}</template>
                </el-table-column>
                <el-table-column v-if="paper.canEdit" width="80" align="right">
                  <template #default="{ row }: any"><el-button link type="danger" :title="t('quiz.results.retake')" icon="RefreshLeft" @click.stop="removeAttempt(row)" /></template>
                </el-table-column>
              </el-table>
              <el-pagination v-if="resultTotal > 50" v-model:current-page="resultPage" class="pager" layout="prev, pager, next, total" :total="resultTotal" :page-size="50" />
              <el-empty v-if="!attempts.length" :description="t('quiz.results.empty')" />

              <div v-if="stats?.summary.count" class="sec">
                <el-button link type="primary" icon="DataAnalysis" @click="tab = 'analysis'">{{ t('quiz.analysis.viewAction') }}</el-button>
              </div>
            </div>
          </el-tab-pane>

          <!-- 题目分析 -->
          <el-tab-pane :label="t('quiz.analysis.tab')" name="analysis">
            <PaperAnalysis
              v-if="tab === 'analysis'"
              :paper-id="paper.id"
              :targets="paper.targets.classes"
              :public-enabled="paper.publicEnabled"
              :practice-mode="paper.practiceMode"
            />
          </el-tab-pane>
        </el-tabs>
      </div>
    </template>

    <!-- 从题库挑选 -->
    <el-dialog v-model="pickOpen" :title="t('quiz.detail.addFromBank')" :width="wide" top="5vh">
      <div class="toolbar">
        <el-input v-model="pickFilters.q" :placeholder="t('quiz.bank.searchPh')" clearable style="width: 180px" @keyup.enter="pickPage = 1; loadPick()" />
        <el-select v-model="pickFilters.type" clearable :placeholder="t('quiz.editor.type')" style="width: 100px">
          <el-option v-for="ty in QUESTION_TYPES" :key="ty" :value="ty" :label="t(`quiz.types.${ty}`)" />
        </el-select>
        <el-select v-model="pickFilters.subject" clearable filterable :placeholder="t('quiz.fields.subject')" style="width: 120px">
          <el-option v-for="s in meta.subjects" :key="s" :value="s" :label="s" />
        </el-select>
        <el-select v-model="pickFilters.level" clearable filterable :placeholder="t('quiz.fields.level')" style="width: 100px">
          <el-option v-for="s in meta.levels" :key="s" :value="s" :label="s" />
        </el-select>
        <el-select v-model="pickFilters.tag" clearable filterable :placeholder="t('quiz.fields.tags')" style="width: 120px">
          <el-option v-for="s in meta.tags" :key="s" :value="s" :label="s" />
        </el-select>
        <el-button type="primary" icon="Search" @click="pickPage = 1; loadPick()">{{ t('common.search') }}</el-button>
      </div>
      <el-table v-loading="pickLoading" :data="pickRows" max-height="55vh" @selection-change="(s: Question[]) => (pickSel = s)">
        <el-table-column type="selection" width="44" :selectable="(r: Question) => !inPaper(r.id)" />
        <el-table-column :label="t('quiz.editor.type')" width="80"><template #default="{ row }: any">{{ t(`quiz.types.${row.type}`) }}</template></el-table-column>
        <el-table-column :label="t('quiz.editor.stem')" min-width="300">
          <template #default="{ row }: any">
            <span>{{ plainText(row.stem, 90) }}</span>
            <el-tag v-if="inPaper(row.id)" size="small" type="success" disable-transitions class="ml">{{ t('quiz.detail.added') }}</el-tag>
            <div v-if="row.group" class="muted small"><el-icon><Reading /></el-icon> {{ row.group.title }}</div>
          </template>
        </el-table-column>
        <el-table-column :label="t('quiz.fields.subject')" width="140"><template #default="{ row }: any">{{ [row.subject, row.level].filter(Boolean).join(' · ') }}</template></el-table-column>
      </el-table>
      <el-pagination v-if="pickTotal > 20" v-model:current-page="pickPage" :page-size="20" :total="pickTotal" layout="total, prev, pager, next" class="pager" @current-change="loadPick" />
      <template #footer>
        <el-checkbox v-model="pickWithGroup" class="pick-group">{{ t('quiz.detail.withGroup') }}</el-checkbox>
        <el-button @click="pickOpen = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :disabled="!pickSel.length" @click="addPicked">{{ t('quiz.detail.addSelected', { n: pickSel.length }) }}</el-button>
      </template>
    </el-dialog>

    <!-- 作答详情 -->
    <el-dialog v-model="detailOpen" :title="detail ? `${detail.student?.name ?? detail.guestName} · ${detail.needsGrading ? t('quiz.results.grading') : detail.status === 'SUBMITTED' ? `${detail.score} / ${detail.maxScore}` : t('quiz.results.inProgress')}` : ''" :width="mid" top="5vh">
      <div v-if="detail" class="att">
        <div v-for="(it, i) in detail.items" :key="it.id" class="att-item" :class="it.type === 'essay' ? 'essay' : it.correct ? 'ok' : it.correct === false ? 'ng' : ''">
          <div class="q-line"><b>{{ i + 1 }}.</b>
            <el-tag v-if="it.type === 'essay' && it.answer?.length" :type="it.graded ? 'success' : 'warning'" size="small" disable-transitions>{{ it.graded ? t('quiz.results.gradedTag') : t('quiz.results.grading') }}</el-tag>
            <el-tag v-else-if="it.correct != null && it.type !== 'essay'" :type="it.correct ? 'success' : 'danger'" size="small" disable-transitions>{{ it.correct ? t('quiz.player.right') : t('quiz.player.wrong') }}</el-tag>
            <span class="muted">{{ it.type === 'essay' && !it.graded ? '—' : it.score }} / {{ it.points }}</span>
          </div>
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div class="att-stem" v-html="richText(it.stem)" />
          <div><span class="muted">{{ t('quiz.results.studentAnswer') }}</span> <span class="preserve">{{ ansText(it, it.answer) }}</span></div>
          <div v-if="it.type !== 'essay' || it.correctAnswer?.length" class="ok-text">
            <span class="muted">{{ it.type === 'essay' ? t('quiz.player.reference') : t('quiz.player.correctAnswer') }}</span> <span class="preserve">{{ ansText(it, it.correctAnswer) }}</span>
          </div>
          <div v-if="detail.status === 'SUBMITTED' && it.type === 'essay' && it.answer?.length && marks[it.id]" class="grade-box">
            <span>{{ t('quiz.results.give') }}</span>
            <el-input-number v-model="marks[it.id].score" :min="0" :max="it.points" size="small" :disabled="!paper?.canEdit || grading" />
            <span class="muted">/ {{ it.points }}</span>
            <el-input v-model="marks[it.id].feedback" type="textarea" :rows="2" maxlength="2000" :placeholder="t('quiz.results.feedbackPh')" :disabled="!paper?.canEdit || grading" />
          </div>
        </div>
      </div>
      <template v-if="detail?.status === 'SUBMITTED' && essayItems.length && paper?.canEdit" #footer>
        <el-button @click="detailOpen = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :disabled="!changes.length || missingScore" :loading="grading" @click="saveGrades">{{ t('quiz.results.saveGrades') }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="toGradesOpen" :title="t('quiz.results.toGrades')" :width="mid">
      <p class="muted intro">{{ t('quiz.results.toGradesIntro') }}</p>
      <p>{{ t('quiz.results.newExamOnly') }}</p>
      <p v-for="a in transferPlan?.existing" :key="a.campusId">{{ a.campus.name }} · {{ dict.label('assessmentKinds', a.kind) }} · {{ fmtDay(a.examDate) }}</p>
      <el-form label-position="top">
        <el-form-item v-if="transferPlan?.needsNew" :label="t('quiz.results.kind')" required><DictSelect v-model="toGrades.kind" dict="assessmentKinds" style="width: 220px" /></el-form-item>
        <el-form-item v-if="transferPlan?.needsNew" :label="t('quiz.results.examDate')" required><el-date-picker v-model="toGrades.examDate" type="date" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item :label="t('quiz.results.pick')">
          <el-radio-group v-model="toGrades.pick">
            <el-radio-button value="best">{{ t('quiz.results.pickBest') }}</el-radio-button>
            <el-radio-button value="latest">{{ t('quiz.results.pickLatest') }}</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-checkbox v-model="toGrades.publish">{{ t('quiz.results.publish') }}</el-checkbox>
      </el-form>
      <template #footer>
        <el-button @click="toGradesOpen = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" @click="runToGrades">{{ t('quiz.results.toGradesGo') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.head h2 { margin: 0 0 4px; font-size: 20px; display: flex; align-items: center; gap: 8px; }
.head-main { flex: 1; min-width: 0; }
.head-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.mb { margin-bottom: 12px; }
.q-line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.stem-cell { line-height: 1.6; }
.small { font-size: 12px; }
.ml { margin-left: 6px; }
.settings { max-width: 880px; }
.hint { font-size: 12px; color: var(--xh-text-2); line-height: 1.5; }
.save-btn { margin-top: 16px; }
.intro { margin: 0 0 12px; font-size: 13px; line-height: 1.7; }
.link-box { margin: 14px 0; max-width: 720px; display: grid; gap: 8px; }
.link-actions { display: flex; gap: 12px; }
.public-form { margin-top: 18px; }
.pager { margin-top: 12px; justify-content: flex-end; }
.pick-group { margin-right: auto; float: left; }
.sec { margin-top: 24px; }
.att { display: grid; gap: 12px; max-height: 70vh; overflow: auto; }
.att-item { padding: 10px 12px; border-radius: 8px; border-left: 4px solid var(--xh-border); background: #f8fafc; display: grid; gap: 4px; }
.att-item.ok { border-left-color: var(--el-color-success); }
.att-item.ng { border-left-color: var(--el-color-danger); }
.att-item.essay { border-left-color: var(--el-color-warning); }
.att-stem { line-height: 1.7; }
.ok-text { color: var(--el-color-success); }
.preserve { white-space: pre-wrap; overflow-wrap: anywhere; }
.grade-box { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 6px; padding-top: 8px; border-top: 1px dashed var(--xh-border); }
.draw-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
.draw-row .el-select { width: 130px; }
.draw-num { display: inline-flex; align-items: center; gap: 4px; }
.warn { color: var(--el-color-danger); }
.mt { margin-top: 8px; }
.audio-hint { padding-top: 34px; }
</style>
