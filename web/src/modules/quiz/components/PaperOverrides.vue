<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import StudentSelect from '@/components/StudentSelect.vue'
import { useAuth } from '@/stores/auth'
import { fmtDateTime, toApi } from '@/utils/time'
import { useDialogWidth } from '@/utils/format'
import { quizApi, type PaperDetail, type StudentOverride } from '../api'

const props = defineProps<{ paper: PaperDetail }>()
const { t } = useI18n()
const auth = useAuth()
const width = useDialogWidth('480px')
const rows = ref<StudentOverride[]>([])
const open = ref(false)
const saving = ref(false)
const studentId = ref<number | null>(null)
const edited = computed(() => rows.value.find((r) => r.studentId === studentId.value))
const date = ref('')
const minutes = ref(0)
const attempts = ref(0)
const note = ref('')
async function load() { rows.value = await quizApi.overrides(props.paper.id) }
onMounted(load)
function select(id: number | null) {
  studentId.value = id
  const r = edited.value
  date.value = fmtDateTime(r?.closeAt)
  minutes.value = props.paper.timeLimitMin ? r?.extraMinutes ?? 0 : 0
  attempts.value = props.paper.maxAttempts ? r?.extraAttempts ?? 0 : 0
  note.value = r?.note ?? ''
  open.value = true
}
async function save() {
  if (!studentId.value || saving.value) return
  saving.value = true
  try {
    await quizApi.setOverride(props.paper.id, studentId.value, {
      closeAt: date.value ? toApi(date.value.slice(0, 10), date.value.slice(11)) : null,
      extraAttempts: attempts.value || 0, extraMinutes: minutes.value || 0, note: note.value,
    })
    open.value = false
    ElMessage.success(t('common.saved'))
    await load()
  } finally { saving.value = false }
}
async function remove(r: StudentOverride) {
  const message = t('common.confirmDelete', { name: r.student.name + ' · ' + t('quiz.override.title') })
  if (!await ElMessageBox.confirm(message, t('common.confirmTitle')).catch(() => false)) return
  await quizApi.removeOverride(props.paper.id, r.studentId)
  await load()
}
</script>

<template>
  <el-divider />
  <div class="toolbar">
    <strong>{{ t('quiz.override.title') }}</strong>
    <el-button v-if="!auth.me?.readOnly" icon="Plus" @click="select(null)">{{ t('common.add') }}</el-button>
  </div>
  <p class="hint">{{ t('quiz.override.hint') }}</p>
  <div v-for="r in rows" :key="r.studentId" class="entry">
    <b>{{ r.student.name }} · {{ r.student.studentNo }}</b>
    <span v-if="r.closeAt">{{ t('quiz.portal.closeAt', { time: fmtDateTime(r.closeAt) }) }}</span>
    <span v-if="r.extraAttempts">{{ t('quiz.override.attempts') }}: {{ r.extraAttempts }}</span>
    <span v-if="r.extraMinutes">{{ t('quiz.override.minutes') }}: {{ r.extraMinutes }}</span>
    <span v-if="r.note" class="hint">{{ r.note }}</span>
    <div v-if="!auth.me?.readOnly">
      <el-button link type="primary" @click="select(r.studentId)">{{ t('common.edit') }}</el-button>
      <el-button link type="danger" @click="remove(r)">{{ t('common.delete') }}</el-button>
    </div>
  </div>
  <el-dialog v-model="open" :title="t('quiz.override.title')" :width="width" destroy-on-close>
    <el-form label-position="top">
      <el-form-item :label="t('quiz.detail.students')" required>
        <StudentSelect :model-value="studentId" @update:model-value="select(Number($event) || null)" />
      </el-form-item>
      <el-form-item :label="t('quiz.override.close')">
        <el-date-picker v-model="date" type="datetime" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DD HH:mm" :placeholder="fmtDateTime(paper.closeAt)" />
      </el-form-item>
      <el-form-item v-if="paper.maxAttempts" :label="t('quiz.override.attempts')"><el-input-number v-model="attempts" :min="0" :max="100" :precision="0" /></el-form-item>
      <el-form-item v-if="paper.timeLimitMin" :label="t('quiz.override.minutes')"><el-input-number v-model="minutes" :min="0" :max="600" :precision="0" /></el-form-item>
      <el-form-item :label="t('common.remark')"><el-input v-model="note" maxlength="500" /></el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="open = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" :disabled="!studentId || !(date || minutes || attempts)" @click="save">{{ t('common.save') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.hint { color: var(--xh-text-2); line-height: 1.6; overflow-wrap: anywhere; }
.entry { display: flex; align-items: center; gap: 8px 16px; flex-wrap: wrap; padding: 12px 0; border-top: 1px solid var(--xh-border); }
</style>
