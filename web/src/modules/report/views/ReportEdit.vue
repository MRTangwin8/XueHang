<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { LOCALES, type LocaleCode } from '@/i18n'
import { fmtDate } from '@/utils/time'
import { useIsMobile } from '@/utils/format'
import { COMMENT_SECTIONS, reportApi, type CommentSection, type ReportComments, type ReportDetail, type ReportSnapshot } from '../api'
import ReportPreview from '../components/ReportPreview.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const isMobile = useIsMobile()

const id = computed(() => Number(route.params.id))
const loading = ref(false)
const saving = ref(false)
const refreshing = ref(false)
const publishing = ref(false)
const report = ref<ReportDetail | null>(null)
const mobileTab = ref<'edit' | 'preview'>('edit')

const form = reactive({
  title: '',
  range: null as [string, string] | null,
  primaryLang: 'zh-CN' as LocaleCode,
  secondaryLang: '' as LocaleCode | '',
  comments: {} as ReportComments,
  interviewIds: [] as number[],
})

const isFrozen = computed(() => report.value?.status === 'PUBLISHED')
const selectedLangs = computed<LocaleCode[]>(() =>
  form.secondaryLang && form.secondaryLang !== form.primaryLang ? [form.primaryLang, form.secondaryLang] : [form.primaryLang],
)
const secondaryOptions = computed(() => LOCALES.filter((l) => l.code !== form.primaryLang))
const langName = (code: LocaleCode) => LOCALES.find((l) => l.code === code)?.name ?? code

watch(() => form.primaryLang, (p) => {
  if (form.secondaryLang === p) form.secondaryLang = ''
})

function ensureCommentSlot(sec: CommentSection, loc: LocaleCode) {
  if (!form.comments[sec]) form.comments[sec] = {}
  if (form.comments[sec]![loc] === undefined) form.comments[sec]![loc] = ''
}

function hydrate(d: ReportDetail) {
  report.value = d
  form.title = d.title ?? ''
  form.range = [d.data?.from ?? fmtDate(d.fromDate), d.data?.to ?? fmtDate(d.toDate)]
  form.primaryLang = d.langs[0] ?? 'zh-CN'
  form.secondaryLang = d.langs[1] ?? ''
  form.interviewIds = [...(d.include?.interviewIds ?? [])]
  const nextComments: ReportComments = {}
  for (const sec of COMMENT_SECTIONS) {
    nextComments[sec] = {}
    const existing = d.comments?.[sec] ?? {}
    for (const loc of Object.keys(existing) as LocaleCode[]) {
      nextComments[sec]![loc] = existing[loc] ?? ''
    }
  }
  form.comments = nextComments
}

async function load() {
  if (!id.value) return
  loading.value = true
  try {
    hydrate(await reportApi.get(id.value))
  } finally {
    loading.value = false
  }
}
watch(id, load, { immediate: true })

/** 实时预览快照：草稿态下勾选面谈下一步行动实时反映在右侧预览里 */
const previewSnapshot = computed<ReportSnapshot | null>(() => {
  if (!report.value?.data) return null
  if (isFrozen.value) return report.value.data
  const picked = new Set(form.interviewIds)
  return {
    ...report.value.data,
    interviews: (report.value.interviewCandidates ?? []).filter((c) => picked.has(c.id)),
  }
})

function getComment(sec: CommentSection, loc: LocaleCode): string {
  return form.comments[sec]?.[loc] ?? ''
}
function setComment(sec: CommentSection, loc: LocaleCode, val: string) {
  ensureCommentSlot(sec, loc)
  form.comments[sec]![loc] = val
}

const validPeriod = computed(() => !!form.range?.[0] && !!form.range[1] && form.range[0] <= form.range[1])
async function saveDraft(silent = false): Promise<boolean> {
  if (!report.value || isFrozen.value || saving.value) return false
  if (!form.range || !validPeriod.value) { ElMessage.warning(t('report.period')); return false }
  saving.value = true
  try {
    const updated = await reportApi.update(report.value.id, {
      updatedAt: report.value.updatedAt,
      title: form.title.trim() || null,
      fromDate: form.range[0],
      toDate: form.range[1],
      langs: selectedLangs.value,
      comments: form.comments,
      include: { interviewIds: form.interviewIds },
    })
    hydrate(updated)
    if (!silent) ElMessage.success(t('report.saved'))
    return true
  } finally {
    saving.value = false
  }
}

async function refreshStats() {
  if (!report.value || isFrozen.value) return
  refreshing.value = true
  try {
    // 先保存当前草稿内容与期间修改，再重新统计
    if (!await saveDraft(true)) return
    const updated = await reportApi.refresh(report.value.id, report.value.updatedAt)
    hydrate(updated)
    ElMessage.success(t('report.refreshDone'))
  } finally {
    refreshing.value = false
  }
}

async function publish() {
  if (!report.value || isFrozen.value) return
  await ElMessageBox.confirm(t('report.publishConfirm'), t('common.confirmTitle'), { type: 'info' })
  const preview = JSON.stringify(previewSnapshot.value)
  if (!await saveDraft(true)) return
  if (preview !== JSON.stringify(report.value.data) || preview !== JSON.stringify(previewSnapshot.value)) {
    mobileTab.value = 'preview'
    ElMessage.warning(t('report.reviewChanges'))
    return
  }
  publishing.value = true
  try {
    const updated = await reportApi.publish(report.value.id, report.value.updatedAt)
    hydrate(updated)
    ElMessage.success(t('report.published'))
  } finally { publishing.value = false }
}

async function unpublish() {
  if (!report.value || !isFrozen.value) return
  await ElMessageBox.confirm(t('report.unpublishConfirm'), t('common.confirmTitle'), { type: 'warning' })
  const updated = await reportApi.unpublish(report.value.id, report.value.updatedAt)
  hydrate(updated)
  ElMessage.success(t('report.unpublished'))
}

function printPage() {
  window.print()
}
</script>

<template>
  <div v-loading="loading || saving || refreshing || publishing" class="page report-edit-page">
    <div v-if="report" class="page-head no-print">
      <el-button icon="ArrowLeft" @click="router.push(`/students/${report.studentId}?tab=reports`)">{{ t('report.backToList') }}</el-button>
      <h2>{{ report.student?.name }} · {{ t('report.title') }}</h2>
      <el-tag :type="isFrozen ? 'success' : 'info'">{{ t(`report.status.${report.status}`) }}</el-tag>
      <span class="spacer" />
      <template v-if="!isFrozen">
        <el-button icon="Refresh" :loading="refreshing" :disabled="!validPeriod || saving" @click="refreshStats">{{ t('report.refreshStats') }}</el-button>
        <el-button :loading="saving" @click="saveDraft(false)">{{ t('report.saveDraft') }}</el-button>
        <el-button type="primary" icon="Check" :disabled="!validPeriod || saving || refreshing" @click="publish">{{ t('report.publish') }}</el-button>
      </template>
      <el-button v-else type="warning" plain @click="unpublish">{{ t('report.unpublish') }}</el-button>
      <el-button icon="Printer" @click="printPage">{{ t('report.print') }}</el-button>
    </div>

    <template v-if="report">
      <el-alert v-if="isFrozen" class="no-print mb" type="success" :closable="false" show-icon :title="t('report.frozenTip')" />
      <el-alert v-else class="no-print mb" type="info" :closable="false" show-icon :title="t('report.draftTip')" />

      <el-radio-group v-if="isMobile" v-model="mobileTab" class="no-print mb">
        <el-radio-button value="edit">{{ t('report.editPane') }}</el-radio-button>
        <el-radio-button value="preview">{{ t('report.previewPane') }}</el-radio-button>
      </el-radio-group>

      <div class="split-wrap">
        <!-- 左侧编辑面板 -->
        <aside v-show="!isMobile || mobileTab === 'edit'" class="edit-pane no-print">
          <div class="page-card">
            <h3 class="page-title">{{ t('report.editPane') }}</h3>
            <el-form label-position="top" :disabled="isFrozen">
              <el-form-item :label="t('report.reportTitle')">
                <el-input v-model="form.title" maxlength="120" show-word-limit :placeholder="t('report.reportTitlePh')" />
              </el-form-item>
              <el-form-item :label="t('report.period')">
                <el-date-picker
                  v-model="form.range"
                  type="daterange"
                  value-format="YYYY-MM-DD"
                  :range-separator="t('common.to')"
                  :start-placeholder="t('report.fromDate')"
                  :end-placeholder="t('report.toDate')"
                  style="width: 100%"
                />
                <div class="muted">{{ t('report.periodHint') }}</div>
              </el-form-item>
              <div class="lang-grid">
                <el-form-item :label="t('report.primaryLang')">
                  <el-select v-model="form.primaryLang" style="width: 100%">
                    <el-option v-for="l in LOCALES" :key="l.code" :value="l.code" :label="l.name" />
                  </el-select>
                </el-form-item>
                <el-form-item :label="t('report.secondaryLang')">
                  <el-select v-model="form.secondaryLang" clearable style="width: 100%" :placeholder="t('report.noSecondLang')">
                    <el-option v-for="l in secondaryOptions" :key="l.code" :value="l.code" :label="l.name" />
                  </el-select>
                </el-form-item>
              </div>
            </el-form>
          </div>

          <div class="page-card">
            <h3 class="page-title">{{ t('report.interviewCandidates') }}</h3>
            <div class="muted mb">{{ t('report.interviewCandidatesHint') }}</div>
            <el-checkbox-group v-if="report.interviewCandidates.length" v-model="form.interviewIds" :disabled="isFrozen" class="cand-list">
              <div v-for="c in report.interviewCandidates" :key="c.id" class="cand-item">
                <el-checkbox :value="c.id">
                  <div class="cand-meta">{{ fmtDate(c.heldAt) }}<template v-if="c.teacherName"> · {{ c.teacherName }}</template></div>
                  <div class="cand-action">{{ c.nextAction }}</div>
                  <div v-if="c.nextActionDue" class="muted">{{ t('report.preview.interviewDue') }}: {{ fmtDate(c.nextActionDue) }}</div>
                </el-checkbox>
              </div>
            </el-checkbox-group>
            <el-empty v-else :description="t('report.noInterviewCandidates')" :image-size="48" />
          </div>

          <div class="page-card">
            <h3 class="page-title">{{ t('report.commentsTitle') }}</h3>
            <div class="muted mb">{{ t('report.commentHint') }}</div>
            <div v-for="sec in COMMENT_SECTIONS" :key="sec" class="sec-editor">
              <div class="sec-label">{{ t(`report.sections.${sec}`) }}</div>
              <div v-for="loc in selectedLangs" :key="loc" class="lang-input">
                <div class="loc-caption">{{ langName(loc) }}</div>
                <el-input
                  :model-value="getComment(sec, loc)"
                  :disabled="isFrozen"
                  type="textarea"
                  :autosize="{ minRows: 2, maxRows: 8 }"
                  maxlength="3000"
                  show-word-limit
                  @update:model-value="(v: string) => setComment(sec, loc, v)"
                />
              </div>
            </div>
          </div>
        </aside>

        <!-- 右侧实时预览 / 打印区域 -->
        <main v-show="!isMobile || mobileTab === 'preview'" class="preview-pane">
          <ReportPreview
            :title="form.title"
            :langs="selectedLangs"
            :snapshot="previewSnapshot"
            :comments="form.comments"
            :status="report.status"
          />
        </main>
      </div>
    </template>
  </div>
</template>

<style scoped>
.mb { margin-bottom: 12px; }
.split-wrap { display: grid; grid-template-columns: minmax(340px, 440px) minmax(0, 1fr); gap: 16px; align-items: start; }
.edit-pane { display: grid; gap: 12px; }
.edit-pane > .page-card { margin: 0; }
.lang-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.cand-list { display: grid; gap: 8px; }
.cand-item { border: 1px solid var(--xh-border); border-radius: 8px; padding: 8px 10px; }
.cand-item :deep(.el-checkbox) { height: auto; align-items: flex-start; white-space: normal; width: 100%; }
.cand-item :deep(.el-checkbox__label) { white-space: normal; line-height: 1.5; flex: 1; min-width: 0; overflow-wrap: anywhere; }
.cand-meta { font-size: 12px; color: var(--xh-text-2); }
.cand-action { font-weight: 500; color: var(--xh-text); margin-top: 2px; white-space: pre-wrap; }
.sec-editor { border-top: 1px dashed var(--xh-border); padding-top: 10px; margin-top: 10px; }
.sec-editor:first-of-type { border-top: none; padding-top: 0; margin-top: 0; }
.sec-label { font-weight: 600; margin-bottom: 6px; }
.lang-input { margin-bottom: 8px; }
.loc-caption { font-size: 11px; color: var(--xh-text-2); margin-bottom: 3px; }
.preview-pane { min-width: 0; }
@media (max-width: 1024px) {
  .split-wrap { grid-template-columns: 1fr; }
}
@media print {
  .split-wrap { display: block !important; }
  .preview-pane { display: block !important; width: 100% !important; }
}
</style>
