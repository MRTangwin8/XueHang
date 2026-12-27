<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
import StudentSelect from '@/components/StudentSelect.vue'
import { fmtDateTime, toApi } from '@/utils/time'
import { useAuth } from '@/stores/auth'
import { surveys, type Definition, type Detail, type Question } from './api'

const { t } = useI18n()
const props = defineProps<{ existing?: Detail }>()
const emit = defineEmits<{ saved: []; cancel: [] }>()
const auth = useAuth()
const question = (): Question => ({ type: 'RATING', scale: 5, title: '', help: '', options: [], required: true })
const f = reactive<Definition>(props.existing ? {
  ...props.existing, openAt: fmtDateTime(props.existing.openAt), closeAt: fmtDateTime(props.existing.closeAt),
  questions: props.existing.questions.map(q => ({ ...q, options: [...q.options] })),
} : {
  title: '', kind: 'GENERAL', description: '', thanksText: '', anonymous: true, assignAll: false, campusId: auth.me?.campusId ?? null,
  openAt: null, closeAt: null, publicToLead: false, channelId: null, classGroupIds: [], studentIds: [],
  shareWithTeacher: true, minShow: 3, questions: [question()],
})
const saving = ref(false)
const campuses = ref<Awaited<ReturnType<typeof surveys.campuses>>>()
const classes = ref<{ id: number; name: string; campusId: number }[]>([])
const channels = ref<{ id: number; name: string }[]>([])
const available = computed(() => classes.value.filter(c => f.campusId ? c.campusId === f.campusId : campuses.value?.all))
onMounted(async () => {
  const [sites, groups, sources] = await Promise.all([
    surveys.campuses(), api.get<typeof classes.value>('/common/class-groups'), api.get<typeof channels.value>('/common/channels'),
  ])
  campuses.value = sites
  classes.value = groups
  channels.value = sources
  if (!props.existing && !sites.all && !f.campusId) f.campusId = sites.items[0]?.id ?? null
})
function changeKind() {
  f.assignAll = false
  f.publicToLead = false
  f.anonymous = f.kind !== 'PUBLIC'
  f.studentIds = []
  f.classGroupIds = []
}
function changeType(q: Question) {
  if (q.type === 'SINGLE' || q.type === 'MULTI') {
    if (!q.options.length) q.options = ['', '']
  } else q.options = []
}
function move(i: number, offset: number) {
  const [q] = f.questions.splice(i, 1)
  f.questions.splice(i + offset, 0, q)
}
const iso = (d: string | null) => d ? toApi(d.slice(0, 10), d.slice(11)) : null
async function save() {
  if (!f.title.trim() || f.questions.some(q => !q.title.trim() || q.options.some(v => !v.trim()))) return ElMessage.warning(t('students.messages.completeTheRequiredFields'))
  if ((!campuses.value?.all || f.publicToLead) && !f.campusId) return ElMessage.warning(t('students.messages.selectACampus'))
  const data = { ...f, campusId: f.campusId || null, channelId: f.channelId || null, openAt: iso(f.openAt), closeAt: iso(f.closeAt) }
  saving.value = true
  try {
    if (props.existing) f.updatedAt = (await surveys.edit(props.existing.id, data)).updatedAt
    else await surveys.create(data)
    ElMessage.success(t('common.saved'))
    emit('saved')
  } finally { saving.value = false }
}
</script>

<template>
  <el-form label-position="top" class="editor" @submit.prevent>
    <el-form-item :label="t('survey.title')" required><el-input v-model="f.title" maxlength="120" show-word-limit /></el-form-item>
    <div class="pair">
      <el-form-item :label="t('survey.kindLabel')">
        <el-select v-model="f.kind" @change="changeKind">
          <el-option v-for="k in ['GENERAL', 'EVAL', 'PUBLIC']" :key="k" :value="k" :label="t('survey.kind.' + k)" />
        </el-select>
      </el-form-item>
      <el-form-item :label="t('common.campus')" :required="!campuses?.all || f.publicToLead">
        <el-select v-model="f.campusId" :clearable="campuses?.all && !f.publicToLead" :placeholder="t(campuses?.all ? 'common.allCampuses' : 'common.pleaseSelect')" @change="f.classGroupIds = []; f.studentIds = []">
          <el-option v-for="c in campuses?.items" :key="c.id" :value="c.id" :label="c.name" />
        </el-select>
      </el-form-item>
    </div>
    <el-form-item :label="t('survey.description')"><el-input v-model="f.description" type="textarea" :rows="2" maxlength="3000" /></el-form-item>
    <div class="pair">
      <el-form-item :label="t('quiz.detail.openAt')"><el-date-picker v-model="f.openAt" type="datetime" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DD HH:mm" /></el-form-item>
      <el-form-item :label="t('quiz.detail.closeAt')"><el-date-picker v-model="f.closeAt" type="datetime" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DD HH:mm" /></el-form-item>
    </div>
    <el-checkbox v-model="f.anonymous" @change="f.publicToLead = false">{{ t('survey.anonymous') }}</el-checkbox>
    <el-checkbox v-if="f.kind === 'GENERAL'" v-model="f.assignAll">{{ t(f.campusId ? 'quiz.detail.assignCampus' : 'quiz.detail.assignAll') }}</el-checkbox>
    <template v-if="f.kind !== 'PUBLIC' && !f.assignAll">
      <el-form-item :label="t('quiz.detail.classes')">
        <el-select v-model="f.classGroupIds" multiple filterable>
          <el-option v-for="g in available" :key="g.id" :value="g.id" :label="g.name" />
        </el-select>
      </el-form-item>
      <el-form-item v-if="f.kind === 'GENERAL'" :label="t('quiz.detail.students')">
        <StudentSelect :key="f.campusId ?? 0" v-model="f.studentIds" :campus-id="f.campusId" status="ENROLLED" multiple />
      </el-form-item>
    </template>
    <template v-if="f.kind === 'EVAL'">
      <el-checkbox v-model="f.shareWithTeacher">{{ t('survey.share') }}</el-checkbox>
      <el-form-item v-if="f.shareWithTeacher" :label="t('survey.minShow')"><el-input-number v-model="f.minShow" :min="3" :max="500" :precision="0" /></el-form-item>
    </template>
    <template v-if="f.kind === 'PUBLIC'">
      <el-checkbox v-model="f.publicToLead" :disabled="f.anonymous">{{ t('survey.toLead') }}</el-checkbox>
      <el-form-item v-if="f.publicToLead" :label="t('crm.messages.channel')">
        <el-select v-model="f.channelId" clearable><el-option v-for="c in channels" :key="c.id" :value="c.id" :label="c.name" /></el-select>
      </el-form-item>
    </template>
    <el-form-item :label="t('survey.thanksText')"><el-input v-model="f.thanksText" maxlength="500" /></el-form-item>
    <section v-for="(q, i) in f.questions" :key="i">
      <div class="tools">
        <strong>{{ i + 1 }}.</strong>
        <el-select v-model="q.type" :aria-label="t('quiz.editor.type')" style="width: 160px" @change="changeType(q)">
          <el-option v-for="k in ['SINGLE', 'MULTI', 'RATING', 'TEXT']" :key="k" :value="k" :label="t('survey.types.' + k)" />
        </el-select>
        <el-checkbox v-model="q.required">{{ t('quiz.detail.contactRequired') }}</el-checkbox>
        <div class="actions">
          <el-button icon="ArrowUp" :aria-label="t('survey.up')" :disabled="i === 0" @click="move(i, -1)" />
          <el-button icon="ArrowDown" :aria-label="t('survey.down')" :disabled="i === f.questions.length - 1" @click="move(i, 1)" />
          <el-button type="danger" plain icon="Delete" :aria-label="t('common.delete')" :disabled="f.questions.length === 1" @click="f.questions.splice(i, 1)" />
        </div>
      </div>
      <el-input v-model="q.title" :placeholder="t('quiz.editor.stem')" maxlength="500" />
      <el-input v-model="q.help" :placeholder="t('survey.help')" maxlength="1000" />
      <el-radio-group v-if="q.type === 'RATING'" v-model="q.scale" :aria-label="t('survey.types.RATING')">
        <el-radio-button :value="5">1–5</el-radio-button><el-radio-button :value="10">1–10</el-radio-button>
      </el-radio-group>
      <template v-else-if="q.type !== 'TEXT'">
        <el-input v-for="(_, j) in q.options" :key="j" v-model="q.options[j]" :placeholder="t('quiz.editor.optionPh', { p: j + 1 })" maxlength="200">
          <template #append><el-button icon="Minus" :disabled="q.options.length <= 2" :aria-label="t('common.delete')" @click="q.options.splice(j, 1)" /></template>
        </el-input>
        <el-button link type="primary" :disabled="q.options.length >= 30" @click="q.options.push('')">{{ t('quiz.editor.addOption') }}</el-button>
      </template>
    </section>
    <el-button icon="Plus" :disabled="f.questions.length >= 60" @click="f.questions.push(question())">{{ t('quiz.bank.newQuestion') }}</el-button>
    <footer>
      <el-button @click="emit('cancel')">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" @click="save">{{ t('survey.saveDraft') }}</el-button>
    </footer>
  </el-form>
</template>

<style scoped>
.pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 0 16px; }
.pair :deep(.el-date-editor) { width: 100%; }
section { border-radius: 10px; background: var(--xh-bg); padding: 14px; margin-bottom: 14px; display: grid; gap: 10px; grid-template-columns: minmax(0, 1fr); }
.tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.actions { margin-left: auto; }
.actions .el-button { padding: 6px; margin-left: 5px; }
footer { position: sticky; bottom: 0; padding: 14px 0; text-align: right; border-top: 1px solid var(--xh-border); background: var(--xh-card); z-index: 3; margin-top: 14px; }
.editor :deep(.el-checkbox) { white-space: normal; height: auto; min-height: 34px; }
</style>
