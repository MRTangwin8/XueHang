<script setup lang="ts">
/**
 * 批改抽屉：显示某个学员的全部提交（最新在上），对最新一次打分 / 写评语 / 返还批改文件 / 退回重交；
 * 「保存并下一位」按传入的学员顺序跳到下一位。
 */
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { useIsMobile } from '@/utils/format'
import { fmtDateTime } from '@/utils/time'
import { homeworkApi, type Assignment, type FileRef, type StudentWork } from '../api'
import HwFiles from './HwFiles.vue'
import HwUpload from './HwUpload.vue'
import StateTag from './StateTag.vue'

const { t } = useI18n()
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ assignment: Assignment; studentId: number | null; order: number[]; readonly?: boolean; queue: boolean; afterGrade: (advance: boolean) => Promise<void> }>()
const emit = defineEmits<{ go: [studentId: number] }>()
const isMobile = useIsMobile()

const work = ref<StudentWork | null>(null)
const loading = ref(false)
const failed = ref(false)
const saving = ref(false)
const uploading = ref(false)
let request = 0
const form = reactive({ score: null as number | null, feedback: '', files: [] as FileRef[] })

const latest = computed(() => work.value?.submissions[0] ?? null)
const older = computed(() => work.value?.submissions.slice(1) ?? [])
const idx = computed(() => (props.studentId ? props.order.indexOf(props.studentId) : -1))
const nextId = computed(() => {
  if (idx.value < 0) return props.queue ? props.order[0] : null
  return props.order[idx.value + 1] ?? null
})
const prevId = computed(() => (idx.value > 0 ? props.order[idx.value - 1] : null))
const canGrade = computed(() => !props.readonly && !!latest.value && latest.value.status !== 'REPLACED')
const finish = computed(() => props.queue && props.order.length === 1 && idx.value === 0)
const canAdvance = computed(() => !!nextId.value || (props.queue && idx.value >= 0))

async function load() {
  const seq = ++request
  failed.value = false
  if (!props.studentId || !visible.value) { loading.value = false; return }
  work.value = null
  loading.value = true
  try {
    const data = await homeworkApi.studentWork(props.assignment.id, props.studentId)
    if (seq !== request) return
    work.value = data
    const l = work.value.submissions[0]
    Object.assign(form, { score: l?.score ?? null, feedback: l?.feedback ?? '', files: l ? [...l.feedbackFiles] : [] })
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}
watch(() => [visible.value, props.studentId], load, { immediate: true })

async function save(action: 'grade' | 'return', thenNext: boolean) {
  if (!latest.value || uploading.value || saving.value) return
  if (action === 'grade' && props.assignment.maxScore != null && form.score == null) return ElMessage.warning(t('homework.grade.scoreRequired'))
  if (action === 'return' && !form.feedback.trim()) return ElMessage.warning(t('homework.grade.returnNeedsFeedback'))
  const seq = request
  saving.value = true
  try {
    await homeworkApi.grade(latest.value.id, {
      action, updatedAt: latest.value.updatedAt,
      score: action === 'grade' ? form.score : null,
      feedback: form.feedback.trim() || null,
      feedbackFiles: form.files.map((f) => f.url),
    })
    ElMessage.success(action === 'grade' ? t('homework.grade.graded') : t('homework.grade.returned'))
    if (seq !== request || !visible.value) return
    await props.afterGrade(thenNext)
    if (seq === request && visible.value) await load()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-drawer v-model="visible" :size="isMobile ? '100%' : '640px'" :close-on-click-modal="!saving" :close-on-press-escape="!saving" append-to-body :with-header="false" class="grade-drawer">
    <div v-loading="loading" class="wrap">
      <div class="head">
        <div>
          <div class="name">{{ work?.student.name }} <span class="muted">{{ work?.student.studentNo }}</span></div>
          <div class="muted small">
            {{ t('homework.dueAt') }} {{ fmtDateTime(work?.dueAt) }}
            <el-tag v-if="work?.personalDue" size="small" type="warning">{{ t('homework.roster.extended') }}</el-tag>
          </div>
        </div>
        <div class="nav">
          <StateTag v-if="work" :state="work.state" />
          <el-button-group>
            <el-button :disabled="uploading || saving || loading || !prevId" icon="ArrowLeft" @click="prevId && emit('go', prevId)" />
            <el-button :disabled="uploading || saving || loading || !nextId" icon="ArrowRight" @click="nextId && emit('go', nextId)" />
          </el-button-group>
          <el-button icon="Close" circle :disabled="saving" @click="visible = false" />
        </div>
      </div>

      <el-empty v-if="failed && !loading" :description="t('homework.loadFailed')"><el-button @click="load">{{ t('common.refresh') }}</el-button></el-empty>
      <el-empty v-if="work && !latest" :description="work.exempt ? t('homework.state.EXEMPT') : t('homework.grade.notSubmitted')" />

      <template v-if="latest">
        <section class="sub current">
          <div class="sub-head">
            <b>{{ t('homework.grade.version', { n: latest.version }) }}</b>
            <span class="muted">{{ fmtDateTime(latest.submittedAt) }}</span>
            <el-tag v-if="latest.late" size="small" type="danger">{{ t('homework.late') }}</el-tag>
          </div>
          <p v-if="latest.text" class="pre text">{{ latest.text }}</p>
          <HwFiles :files="latest.files" />
        </section>

        <section v-if="canGrade" class="grade-form">
          <h4>{{ t('homework.grade.title') }}</h4>
          <div v-if="assignment.maxScore != null" class="score-row">
            <el-input-number v-model="form.score" :min="0" :max="assignment.maxScore" />
            <span class="muted">/ {{ assignment.maxScore }}</span>
          </div>
          <el-input v-model="form.feedback" type="textarea" :rows="4" maxlength="5000" :placeholder="t('homework.grade.feedbackPh')" />
          <HwUpload :key="latest.id" v-model="form.files" :disabled="saving" @update:uploading="uploading = $event" />
          <div class="actions">
            <el-button type="warning" plain :disabled="uploading || assignment.status === 'CLOSED'" :loading="saving" @click="save('return', false)">{{ t('homework.grade.return') }}</el-button>
            <span class="spacer" />
            <el-button v-if="!finish" :disabled="uploading" :loading="saving" @click="save('grade', false)">{{ t('homework.grade.save') }}</el-button>
            <el-button v-if="queue && idx < 0 && nextId" type="primary" :disabled="uploading || saving || loading" @click="emit('go', nextId)">{{ t('homework.roster.grade') }} · {{ t('homework.counts.toGrade') }} {{ order.length }}</el-button>
            <el-button v-else type="primary" :loading="saving" :disabled="uploading || saving || loading || !canAdvance" @click="save('grade', true)">{{ t(finish ? 'homework.grade.finish' : 'homework.grade.saveNext') }}</el-button>
          </div>
          <div class="muted small">{{ t(assignment.status === 'CLOSED' ? 'homework.grade.reopenFirst' : 'homework.grade.hint') }}</div>
        </section>

        <el-collapse v-if="older.length" class="older">
          <el-collapse-item :title="t('homework.grade.history', { n: older.length })">
            <section v-for="o in older" :key="o.id" class="sub">
              <div class="sub-head">
                <b>{{ t('homework.grade.version', { n: o.version }) }}</b>
                <span class="muted">{{ fmtDateTime(o.submittedAt) }}</span>
                <el-tag size="small" type="info">{{ t(`homework.subStatus.${o.status}`) }}</el-tag>
              </div>
              <p v-if="o.text" class="pre text">{{ o.text }}</p>
              <HwFiles :files="o.files" />
              <div v-if="o.feedback || o.feedbackFiles.length" class="fb">
                <label>{{ t('homework.feedback') }}</label>
                <p v-if="o.feedback" class="pre">{{ o.feedback }}</p>
                <HwFiles :files="o.feedbackFiles" />
              </div>
            </section>
          </el-collapse-item>
        </el-collapse>
      </template>
    </div>
  </el-drawer>
</template>

<style scoped>
.wrap { display: flex; flex-direction: column; gap: 14px; min-height: 200px; }
.head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.name { font-size: 18px; font-weight: 600; }
.nav { display: flex; align-items: center; gap: 8px; }
.small { font-size: 12px; }
.sub { border: 1px solid var(--el-border-color-lighter); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.sub.current { border-color: var(--el-color-primary-light-5); }
.sub-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.text { margin: 0; line-height: 1.7; }
.pre { white-space: pre-wrap; word-break: break-word; }
.grade-form { display: flex; flex-direction: column; gap: 10px; }
.grade-form h4 { margin: 0; }
.score-row { display: flex; align-items: center; gap: 8px; }
.actions { display: flex; gap: 8px; flex-wrap: wrap; }
@media (max-width: 768px) {
  .actions .el-button { margin: 0; min-height: 44px; height: auto; white-space: normal; }
  .actions .el-button--primary { width: 100%; }
}
.spacer { flex: 1; }
.fb { background: var(--el-fill-color-light); border-radius: 6px; padding: 8px; }
.fb label { font-size: 12px; color: var(--el-text-color-secondary); }
.fb p { margin: 4px 0; }
.older { border: none; }
</style>
