<script setup lang="ts">
/**
 * 作业成绩转入「成绩管理」：新建一场考试，或并入已有考试作为新的一列（一学期多次作业合成一张成绩表）。
 * 每位学员取最新一次已批改的分数；未交、未批改、退回重交的不写。再次转入时更新同一列。
 *   <ToGradesDialog v-model="show" :assignment="a" />
 */
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import DictSelect from '@/components/DictSelect.vue'
import { fmtDate, toApi, today } from '@/utils/time'
import { homeworkApi, type Assignment, type GradeTargets } from '../api'

const { t } = useI18n()
const router = useRouter()
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ assignment: Assignment }>()

const info = ref<GradeTargets | null>(null)
const form = ref({ mode: 'new' as 'new' | 'append', assessmentId: null as number | null, kind: '', examDate: '', publish: false })
const saving = ref(false)

watch(visible, async (v) => {
  if (!v) return
  info.value = null
  form.value = { mode: 'new', assessmentId: null, kind: '', examDate: today(), publish: false }
  info.value = await homeworkApi.gradeTargets(props.assignment.id)
})

async function save() {
  const f = form.value
  if (!info.value?.current) {
    if (f.mode === 'new' && !f.kind) return ElMessage.warning(t('homework.toGrades.needKind'))
    if (f.mode === 'append' && !f.assessmentId) return ElMessage.warning(t('homework.toGrades.needTarget'))
  }
  saving.value = true
  try {
    const r = await homeworkApi.toGrades(props.assignment.id, { ...f, expectedTargetId: info.value?.current?.id ?? null, kind: f.kind || '—', examDate: toApi(f.examDate || today()) })
    ElMessage.success(t('homework.toGrades.done', { n: r.students }))
    visible.value = false
    router.push(`/students/grades/${r.assessmentId}`)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" :title="t('homework.toGrades.title')" width="520px" append-to-body>
    <div v-loading="!info">
      <template v-if="info">
        <p class="lead">{{ t('homework.toGrades.lead', { n: info.graded, max: assignment.maxScore }) }}</p>
        <el-alert v-if="!info.graded" type="warning" :closable="false" :title="t('homework.toGrades.noneGraded')" />
        <template v-else-if="info.current">
          <el-alert type="info" :closable="false" :title="t('homework.toGrades.again', { name: info.current.name })" />
        </template>
        <el-form v-else label-position="top" @submit.prevent>
          <el-form-item>
            <el-radio-group v-model="form.mode">
              <el-radio value="new">{{ t('homework.toGrades.modeNew') }}</el-radio>
              <el-radio value="append" :disabled="!info.candidates.length">{{ t('homework.toGrades.modeAppend') }}</el-radio>
            </el-radio-group>
          </el-form-item>
          <template v-if="form.mode === 'new'">
            <el-form-item :label="t('homework.toGrades.kind')" required><DictSelect v-model="form.kind" dict="assessmentKinds" style="width: 220px" /></el-form-item>
            <el-form-item :label="t('homework.toGrades.date')"><el-date-picker v-model="form.examDate" type="date" value-format="YYYY-MM-DD" /></el-form-item>
          </template>
          <el-form-item v-else :label="t('homework.toGrades.target')" required>
            <el-select v-model="form.assessmentId" filterable style="width: 100%">
              <el-option v-for="c in info.candidates" :key="c.id" :value="c.id" :label="c.name">
                <span>{{ c.name }}</span>
                <span class="muted opt-note">{{ c.kind }} · {{ fmtDate(c.examDate) }}</span>
              </el-option>
            </el-select>
            <div class="muted tip">{{ t('homework.toGrades.appendTip') }}</div>
          </el-form-item>
        </el-form>
        <el-checkbox v-if="info.graded" v-model="form.publish" class="pub">{{ t('homework.toGrades.publish') }}</el-checkbox>
        <div class="muted tip">{{ t('homework.toGrades.rule') }}</div>
      </template>
    </div>
    <template #footer>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" :disabled="!info?.graded" @click="save">{{ t('homework.toGrades.submit') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.lead { margin: 0 0 12px; }
.tip { font-size: 12px; line-height: 1.6; margin-top: 6px; width: 100%; }
.opt-note { float: right; font-size: 12px; margin-left: 12px; }
.pub { margin-top: 8px; }
</style>
