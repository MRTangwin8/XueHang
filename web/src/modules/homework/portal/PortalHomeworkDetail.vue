<script setup lang="ts">
/** 学生端 · 作业详情：要求与附件、提交 / 重交、老师的评语与批改文件、提交记录 */
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { fmtDateTime } from '@/utils/time'
import PortalSurface from '@/modules/service/portal/components/PortalSurface.vue'
import { homeworkApi, type FileRef, type PortalDetail } from '../api'
import HwFiles from '../components/HwFiles.vue'
import HwUpload from '../components/HwUpload.vue'
import StateTag from '../components/StateTag.vue'
import DueText from '../components/DueText.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const id = computed(() => Number(route.params.id))
const d = ref<PortalDetail | null>(null)
const loading = ref(false)
const editing = ref(false)
const text = ref('')
const files = ref<FileRef[]>([])
const sending = ref(false)
const uploading = ref(false)
const submission = ref<HTMLElement | null>(null)
const failed = ref(false)

let request = 0
async function load() {
  const seq = ++request
  loading.value = true
  failed.value = false
  try {
    const detail = await homeworkApi.portalDetail(id.value)
    if (seq !== request) return
    d.value = detail
    editing.value = false
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}
watch(id, () => {
  d.value = null
  text.value = ''
  files.value = []
  sending.value = false
  load()
}, { immediate: true })

const latest = computed(() => d.value?.submissions[0] ?? null)
const canSubmit = computed(() => !!d.value && !d.value.block)
/** 没交过时直接显示表单；交过的点「修改 / 重新提交」再显示 */
const showForm = computed(() => canSubmit.value && (!latest.value || editing.value))

function startEdit() {
  // 退回重交、修改提交时，带上上一次的内容
  text.value = latest.value?.text ?? ''
  files.value = latest.value ? [...latest.value.files] : []
  editing.value = true
}

async function submit() {
  if (!d.value || uploading.value || sending.value) return
  const detail = d.value
  const body = { updatedAt: detail.updatedAt ?? latest.value?.updatedAt, text: text.value.trim() || null, files: files.value.map((f) => f.url) }
  if (d.value.submitType === 'text' && !body.text) return ElMessage.warning(t('homework.portal.needText'))
  if (d.value.submitType === 'file' && !body.files.length) return ElMessage.warning(t('homework.portal.needFile'))
  if (!body.text && !body.files.length) return ElMessage.warning(t('homework.portal.needSomething'))
  const late = new Date(d.value.dueAt).getTime() < Date.now() && d.value.state !== 'RETURNED'
  if (late) await ElMessageBox.confirm(t('homework.portal.lateConfirm'), t('common.confirmTitle'), { type: 'warning' })
  if (detail !== d.value) return
  sending.value = true
  try {
    await homeworkApi.submit(detail.id, body)
    if (detail !== d.value) return
    ElMessage.success(t('homework.portal.submitted'))
    text.value = ''
    files.value = []
    await load()
    await nextTick()
    if (id.value === detail.id && !failed.value) submission.value?.scrollIntoView({ block: 'start' })
  } finally {
    if (id.value === detail.id) sending.value = false
  }
}
</script>

<template>
  <div class="page">
    <PortalSurface>
      <el-button link icon="ArrowLeft" class="back" @click="router.back()">{{ t('common.back') }}</el-button>
      <div v-loading="loading" class="stack">
        <el-empty v-if="failed" :description="t('homework.loadFailed')"><el-button @click="load">{{ t('common.refresh') }}</el-button></el-empty>
        <template v-else-if="d">
          <section class="page-card">
            <div class="row">
              <h2 class="title">{{ d.title }}</h2>
              <StateTag :state="d.state" :blocked="!!d.block" :closed="d.status === 'CLOSED'" portal />
            </div>
            <div class="meta">
              <DueText :due="d.dueAt" :done="!!d.block || (d.state !== 'TODO' && d.state !== 'RETURNED')" :returned="d.state === 'RETURNED'" />
              <span v-if="d.classGroupName"> · {{ d.classGroupName }}</span>
              <span v-if="d.teacherName"> · {{ d.teacherName }}</span>
            </div>
            <div class="meta">
              {{ t(`homework.portal.submitType.${d.submitType}`) }}
              <template v-if="d.maxScore != null"> · {{ t('homework.fullScore', { n: d.maxScore }) }}</template>
              <template v-if="!d.allowLate"> · {{ t('homework.noLate') }}</template>
            </div>
            <p v-if="d.body" class="preserve body">{{ d.body }}</p>
            <HwFiles :files="d.attachments" />
          </section>

          <!-- 老师的批改（最新一次） -->
          <section v-if="latest && (latest.status === 'GRADED' || latest.status === 'RETURNED')" :class="['page-card', 'feedback', latest.status === 'RETURNED' ? 'returned' : 'graded']">
            <div class="row">
              <h3 class="page-title">{{ latest.status === 'RETURNED' ? t(d.block ? 'homework.state.RETURNED' : 'homework.portal.returnedTitle') : t('homework.portal.gradedTitle') }}</h3>
              <b v-if="latest.score != null" class="score">{{ latest.score }} <small>/ {{ d.maxScore }}</small></b>
            </div>
            <p v-if="latest.feedback" class="preserve">{{ latest.feedback }}</p>
            <HwFiles :files="latest.feedbackFiles" />
          </section>

          <el-alert v-if="d.block && d.state !== 'GRADED'" type="info" :closable="false" :title="d.block" />

          <!-- 提交表单 -->
          <section v-if="showForm" class="page-card">
            <h3 class="page-title">{{ latest ? t('homework.portal.resubmitTitle') : t('homework.portal.submitTitle') }}</h3>
            <el-input v-if="d.submitType !== 'file'" v-model="text" type="textarea" :autosize="{ minRows: 5, maxRows: 16 }" maxlength="20000" show-word-limit :placeholder="t('homework.portal.textPh')" />
            <div v-if="d.submitType !== 'text'" class="files"><HwUpload v-model="files" :disabled="sending" @update:uploading="uploading = $event" portal /></div>
            <div class="btns">
              <el-button v-if="latest" :disabled="uploading || sending" @click="editing = false">{{ t('common.cancel') }}</el-button>
              <el-button type="primary" size="large" class="submit-button" :loading="sending" :disabled="uploading" @click="submit">{{ t(latest ? 'homework.portal.resubmitTitle' : 'homework.portal.submitTitle') }}</el-button>
            </div>
          </section>

          <!-- 已提交的内容 -->
          <section v-if="latest" ref="submission" class="page-card submission">
            <div class="row">
              <h3 class="page-title">{{ t('homework.portal.mySubmission') }}</h3>
              <el-button v-if="canSubmit && !editing" type="primary" plain @click="startEdit">{{ d.state === 'RETURNED' ? t('homework.portal.resubmit') : t('homework.portal.edit') }}</el-button>
            </div>
            <div class="meta">
              {{ t('homework.portal.submittedAt', { time: fmtDateTime(latest.submittedAt) }) }}
              <el-tag v-if="latest.late" size="small" type="danger">{{ t('homework.late') }}</el-tag>
            </div>
            <p v-if="latest.text" class="preserve">{{ latest.text }}</p>
            <HwFiles :files="latest.files" />
            <el-collapse v-if="d.submissions.length > 1" class="history">
              <el-collapse-item :title="t('homework.grade.history', { n: d.submissions.length - 1 })">
                <div v-for="o in d.submissions.slice(1)" :key="o.id" class="old">
                  <div class="meta">{{ t('homework.grade.version', { n: o.version }) }} · {{ fmtDateTime(o.submittedAt) }}</div>
                  <p v-if="o.text" class="preserve">{{ o.text }}</p>
                  <HwFiles :files="o.files" />
                  <div v-if="o.feedback" class="old-fb preserve">{{ t('homework.feedback') }}：{{ o.feedback }}</div>
                </div>
              </el-collapse-item>
            </el-collapse>
          </section>
        </template>
      </div>
    </PortalSurface>
  </div>
</template>

<style scoped>
.stack > .page-card, .stack > .el-alert { margin: 0; }
.back { margin-bottom: 8px; }
.row { flex-wrap: wrap; }
.submission { scroll-margin-top: 72px; }
.title { margin: 0; font-size: 20px; overflow-wrap: anywhere; }
.body { margin: 12px 0; line-height: 1.8; }
.files { margin-top: 12px; }
.btns { display: flex; gap: 8px; justify-content: flex-end; margin-top: 14px; }
.feedback.returned { border-left: 4px solid var(--el-color-danger); }
.feedback.graded { border-left: 4px solid var(--el-color-success); }
.score { font-size: 26px; color: var(--el-color-success); }
.score small { font-size: 14px; color: var(--xh-text-2); }
.history { margin-top: 12px; }
.old { padding: 8px 0; border-bottom: 1px dashed var(--xh-border); }
.old-fb { font-size: 13px; color: var(--xh-text-2); margin-top: 4px; }
</style>
