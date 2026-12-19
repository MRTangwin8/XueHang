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
const props = defineProps<{ assignment: Assignment; studentId: number | null; order: number[]; readonly?: boolean }>()
const emit = defineEmits<{ changed: []; go: [studentId: number] }>()
const isMobile = useIsMobile()

const work = ref<StudentWork | null>(null)
const loading = ref(false)
const saving = ref(false)
const form = reactive({ score: null as number | null, feedback: '', files: [] as FileRef[] })

const latest = computed(() => work.value?.submissions[0] ?? null)
const older = computed(() => work.value?.submissions.slice(1) ?? [])
const idx = computed(() => (props.studentId ? props.order.indexOf(props.studentId) : -1))
const nextId = computed(() => (idx.value >= 0 && idx.value < props.order.length - 1 ? props.order[idx.value + 1] : null))
const prevId = computed(() => (idx.value > 0 ? props.order[idx.value - 1] : null))
const canGrade = computed(() => !props.readonly && !!latest.value && latest.value.status !== 'REPLACED')

async function load() {
  if (!props.studentId) return
  loading.value = true
  try {
    work.value = await homeworkApi.studentWork(props.assignment.id, props.studentId)
    const l = work.value.submissions[0]
    Object.assign(form, { score: l?.score ?? null, feedback: l?.feedback ?? '', files: l ? [...l.feedbackFiles] : [] })
  } finally {
    loading.value = false
  }
}
watch(() => [visible.value, props.studentId], () => visible.value && load(), { immediate: true })

async function save(action: 'grade' | 'return', thenNext: boolean) {
  if (!latest.value) return
  if (action === 'grade' && props.assignment.maxScore != null && form.score == null) return ElMessage.warning(t('homework.grade.scoreRequired'))
  if (action === 'return' && !form.feedback.trim()) return ElMessage.warning(t('homework.grade.returnNeedsFeedback'))
  saving.value = true
  try {
    await homeworkApi.grade(latest.value.id, {
      action,
      score: action === 'grade' ? form.score : null,
      feedback: form.feedback.trim() || null,
      feedbackFiles: form.files.map((f) => f.url),
    })
    ElMessage.success(action === 'grade' ? t('homework.grade.graded') : t('homework.grade.returned'))
    emit('changed')
    if (thenNext && nextId.value) emit('go', nextId.value)
    else await load()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-drawer v-model="visible" :size="isMobile ? '100%' : '640px'" append-to-body :with-header="false" class="grade-drawer">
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
            <el-button :disabled="!prevId" icon="ArrowLeft" @click="prevId && emit('go', prevId)" />
            <el-button :disabled="!nextId" icon="ArrowRight" @click="nextId && emit('go', nextId)" />
          </el-button-group>
          <el-button icon="Close" circle @click="visible = false" />
        </div>
      </div>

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
          <HwUpload v-model="form.files" />
          <div class="actions">
            <el-button type="warning" plain :loading="saving" @click="save('return', false)">{{ t('homework.grade.return') }}</el-button>
            <span class="spacer" />
            <el-button :loading="saving" @click="save('grade', false)">{{ t('homework.grade.save') }}</el-button>
            <el-button type="primary" :loading="saving" :disabled="!nextId" @click="save('grade', true)">{{ t('homework.grade.saveNext') }}</el-button>
          </div>
          <div class="muted small">{{ t('homework.grade.hint') }}</div>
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
.spacer { flex: 1; }
.fb { background: var(--el-fill-color-light); border-radius: 6px; padding: 8px; }
.fb label { font-size: 12px; color: var(--el-text-color-secondary); }
.fb p { margin: 4px 0; }
.older { border: none; }
</style>
