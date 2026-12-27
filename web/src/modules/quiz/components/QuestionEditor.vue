<script setup lang="ts">
/**
 * 新建 / 编辑题目。
 * <QuestionEditor v-model="visible" :question="row" @saved="reload" />
 * 「保存并继续」会保留题型、科目、等级、标签和共用材料，方便连续录入同一组题。
 */
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import FileUpload from '@/components/FileUpload.vue'
import { useDialogWidth } from '@/utils/format'
import { QUESTION_TYPES, quizApi, richText, type Question, type QuestionForm, type QuestionGroup } from '../api'

const props = defineProps<{ question?: Question | null; groupId?: number | null }>()
const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [q: Question] }>()
const { t } = useI18n()
const width = useDialogWidth('760px')

const empty = (): QuestionForm => ({
  updatedAt: undefined,
  type: 'single', stem: '', options: [{ id: 'a', text: '' }, { id: 'b', text: '' }, { id: 'c', text: '' }, { id: 'd', text: '' }],
  answer: [], explanation: '', subject: '', level: '', tags: [], difficulty: 3, groupId: null, imageUrl: null, audioUrl: null, source: '', practiceOpen: false,
})
const form = reactive<QuestionForm>(empty())
const saving = ref(false)
const meta = ref<{ subjects: string[]; levels: string[]; tags: string[] }>({ subjects: [], levels: [], tags: [] })
const groups = ref<QuestionGroup[]>([])
const uploadKey = ref(0)
const uploading = reactive({ audio: false, image: false })
const busyUpload = computed(() => uploading.audio || uploading.image)

watch(visible, async (v) => {
  if (!v) return
  const q = props.question
  Object.assign(form, empty(), q ? {
    updatedAt: q.updatedAt, type: q.type, stem: q.stem, options: q.options.length ? q.options.map((o) => ({ ...o })) : empty().options, answer: [...q.answer],
    explanation: q.explanation ?? '', subject: q.subject ?? '', level: q.level ?? '', tags: [...q.tags], difficulty: q.difficulty,
    groupId: q.groupId, imageUrl: q.imageUrl, audioUrl: q.audioUrl, source: q.source ?? '', practiceOpen: q.type !== 'essay' && !!q.practiceOpen,
  } : { groupId: props.groupId ?? null })
  if (q?.type === 'order' && q.answer.length) form.options.sort((a, b) => q.answer.indexOf(a.id) - q.answer.indexOf(b.id))
  uploadKey.value++
  const [m, g] = await Promise.all([quizApi.meta().catch(() => meta.value), quizApi.groups().catch(() => [])])
  meta.value = m
  groups.value = g
})

const hasOptions = computed(() => ['single', 'multi', 'order'].includes(form.type))
const letter = (i: number) => String.fromCharCode(65 + i)
function nextId() {
  const used = new Set(form.options.map((o) => o.id))
  for (let n = 0; ; n++) {
    const id = n < 26 ? String.fromCharCode(97 + n) : `o${n}`
    if (!used.has(id)) return id
  }
}
function addOption() {
  if (form.options.length < 10) form.options.push({ id: nextId(), text: '' })
}
function removeOption(i: number) {
  const [o] = form.options.splice(i, 1)
  form.answer = form.answer.filter((a) => a !== o.id)
}
function moveOption(i: number, step: number) {
  const j = i + step
  if (j < 0 || j >= form.options.length) return
  ;[form.options[i], form.options[j]] = [form.options[j], form.options[i]]
}
const isAnswer = (id: string) => form.answer.includes(id)
function markAnswer(id: string) {
  if (form.type === 'multi') form.answer = isAnswer(id) ? form.answer.filter((a) => a !== id) : [...form.answer, id]
  else form.answer = [id]
}
function changeType() {
  const ty = form.type
  if (ty === 'essay') form.practiceOpen = false
  if (ty === 'judge') form.answer = form.answer.filter((a) => a === 'T' || a === 'F').slice(0, 1)
  else if (ty === 'fill' || ty === 'essay') form.answer = []
  else if (ty === 'single') form.answer = form.answer.filter((a) => form.options.some((o) => o.id === a)).slice(0, 1)
  else if (ty === 'order') form.answer = []
  if (['single', 'multi', 'order'].includes(ty) && form.options.length < 2) form.options = empty().options
}

function payload(): QuestionForm {
  const options = hasOptions.value ? form.options.filter((o) => o.text.trim()) : []
  return {
    ...form,
    options,
    // 排序题：按录入顺序即为正确顺序
    answer: form.type === 'order' ? options.map((o) => o.id) : form.type === 'essay' ? form.answer.filter((a) => a.trim()).slice(0, 1) : form.answer.filter((a) => form.type === 'fill' || form.type === 'judge' || options.some((o) => o.id === a)),
  }
}
function validate(p: QuestionForm): string | null {
  if (!p.stem.trim()) return t('quiz.editor.needStem')
  if (hasOptions.value && p.options.length < 2) return t('quiz.editor.needOptions')
  if ((p.type === 'single' || p.type === 'judge') && p.answer.length !== 1) return t('quiz.editor.needAnswer')
  if (p.type === 'multi' && !p.answer.length) return t('quiz.editor.needAnswer')
  if (p.type === 'fill' && !p.answer.length) return t('quiz.editor.needFill')
  return null
}

async function save(next = false) {
  if (busyUpload.value) return
  const p = payload()
  const err = validate(p)
  if (err) return ElMessage.warning(err)
  saving.value = true
  try {
    const q = props.question ? await quizApi.updateQuestion(props.question.id, p) : await quizApi.createQuestion(p)
    if (props.question) form.updatedAt = q.updatedAt
    ElMessage.success(t('quiz.editor.saved'))
    emit('saved', q)
    if (next) {
      const keep = { type: form.type, subject: form.subject, level: form.level, tags: [...form.tags], groupId: form.groupId, difficulty: form.difficulty, practiceOpen: form.practiceOpen }
      Object.assign(form, empty(), keep)
      if (keep.type === 'judge' || keep.type === 'fill') form.options = empty().options
      uploadKey.value++
    } else visible.value = false
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" :before-close="(done: () => void) => { if (!busyUpload) done() }" :title="question ? t('quiz.editor.editTitle') : t('quiz.editor.newTitle')" :width="width" top="5vh" :close-on-click-modal="false">
    <el-form label-position="top" class="q-form">
      <el-form-item :label="t('quiz.editor.type')">
        <el-radio-group v-model="form.type" @change="changeType">
          <el-radio-button v-for="ty in QUESTION_TYPES" :key="ty" :value="ty">{{ t(`quiz.types.${ty}`) }}</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <el-form-item :label="t('quiz.editor.stem')" required>
        <el-input v-model="form.stem" type="textarea" :autosize="{ minRows: 3, maxRows: 10 }" maxlength="5000" show-word-limit />
        <div class="hint">{{ t('quiz.editor.stemHint') }}</div>
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div v-if="/<(u|b)>/i.test(form.stem)" class="preview" v-html="richText(form.stem)" />
      </el-form-item>

      <!-- 选项 -->
      <el-form-item v-if="hasOptions" :label="form.type === 'order' ? t('quiz.editor.orderOptions') : t('quiz.editor.options')" required>
        <div class="opts">
          <div v-for="(o, i) in form.options" :key="o.id" class="opt-row">
            <el-button v-if="form.type !== 'order'" :type="isAnswer(o.id) ? 'success' : 'default'" :plain="!isAnswer(o.id)" class="mark" @click="markAnswer(o.id)">
              <el-icon v-if="isAnswer(o.id)"><Check /></el-icon><span v-else>{{ letter(i) }}</span>
            </el-button>
            <span v-else class="order-no">{{ i + 1 }}</span>
            <el-input v-model="o.text" maxlength="500" :placeholder="t('quiz.editor.optionPh', { p: letter(i) })" />
            <el-button link icon="ArrowUp" :disabled="i === 0" @click="moveOption(i, -1)" />
            <el-button link icon="ArrowDown" :disabled="i === form.options.length - 1" @click="moveOption(i, 1)" />
            <el-button link type="danger" icon="Delete" :disabled="form.options.length <= 2" @click="removeOption(i)" />
          </div>
          <el-button icon="Plus" :disabled="form.options.length >= 10" @click="addOption">{{ t('quiz.editor.addOption') }}</el-button>
          <div class="hint">{{ form.type === 'order' ? t('quiz.editor.orderHint') : form.type === 'multi' ? t('quiz.editor.multiHint') : t('quiz.editor.singleHint') }}</div>
        </div>
      </el-form-item>
      <el-form-item v-else-if="form.type === 'judge'" :label="t('quiz.editor.answer')" required>
        <el-radio-group :model-value="form.answer[0]" @update:model-value="(v) => (form.answer = [v as string])">
          <el-radio-button value="T">{{ t('quiz.player.true') }}</el-radio-button>
          <el-radio-button value="F">{{ t('quiz.player.false') }}</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <el-form-item v-else-if="form.type === 'essay'" :label="t('quiz.editor.reference')">
        <el-input :model-value="form.answer[0] ?? ''" type="textarea" :autosize="{ minRows: 3, maxRows: 10 }" maxlength="5000"
          @update:model-value="(v: string) => (form.answer = v ? [v] : [])" />
        <div class="hint">{{ t('quiz.editor.essayHint') }}</div>
      </el-form-item>
      <el-form-item v-else :label="t('quiz.editor.fillAnswers')" required>
        <el-select v-model="form.answer" multiple filterable allow-create default-first-option :reserve-keyword="false" :placeholder="t('quiz.editor.fillPh')" style="width: 100%" />
        <div class="hint">{{ t('quiz.editor.fillHint') }}</div>
      </el-form-item>

      <el-form-item :label="t('quiz.editor.explanation')">
        <el-input v-model="form.explanation" type="textarea" :autosize="{ minRows: 2, maxRows: 8 }" maxlength="5000" />
      </el-form-item>

      <el-row :gutter="12">
        <el-col :xs="24" :sm="8">
          <el-form-item :label="t('quiz.fields.subject')">
            <el-select v-model="form.subject" filterable allow-create clearable default-first-option style="width: 100%">
              <el-option v-for="s in meta.subjects" :key="s" :value="s" :label="s" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="8">
          <el-form-item :label="t('quiz.fields.level')">
            <el-select v-model="form.level" filterable allow-create clearable default-first-option style="width: 100%">
              <el-option v-for="s in meta.levels" :key="s" :value="s" :label="s" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="8">
          <el-form-item :label="t('quiz.fields.difficulty')"><el-rate v-model="form.difficulty" :max="5" /></el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('quiz.fields.tags')">
            <el-select v-model="form.tags" multiple filterable allow-create default-first-option :reserve-keyword="false" style="width: 100%">
              <el-option v-for="s in meta.tags" :key="s" :value="s" :label="s" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('quiz.fields.group')">
            <el-select v-model="form.groupId" filterable clearable :placeholder="t('quiz.editor.noGroup')" style="width: 100%">
              <el-option v-for="g in groups" :key="g.id" :value="g.id" :label="g.title" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('quiz.fields.image')">
            <div class="media">
              <FileUpload :key="`i${uploadKey}`" kind="image" @update:uploading="uploading.image = $event" @uploaded="(f) => (form.imageUrl = f.url)" />
              <el-button v-if="form.imageUrl" link type="danger" @click="form.imageUrl = null">{{ t('quiz.editor.removeFile') }}</el-button>
            </div>
            <img v-if="form.imageUrl" :src="form.imageUrl" class="thumb" alt="">
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('quiz.fields.audio')">
            <div class="media">
              <FileUpload :key="`a${uploadKey}`" kind="audio" @update:uploading="uploading.audio = $event" @uploaded="(f) => (form.audioUrl = f.url)" />
              <el-button v-if="form.audioUrl" link type="danger" @click="form.audioUrl = null">{{ t('quiz.editor.removeFile') }}</el-button>
            </div>
            <audio v-if="form.audioUrl" :src="form.audioUrl" controls preload="metadata" class="audio" />
          </el-form-item>
        </el-col>
        <el-col :xs="24">
          <el-form-item>
            <el-checkbox :disabled="form.type === 'essay'" v-model="form.practiceOpen">{{ t('quiz.editor.practiceOpen') }}</el-checkbox>
            <div class="hint">{{ t('quiz.editor.practiceHint') }}</div>
          </el-form-item>
        </el-col>
        <el-col :xs="24">
          <el-form-item :label="t('quiz.fields.source')"><el-input v-model="form.source" maxlength="200" :placeholder="t('quiz.editor.sourcePh')" /></el-form-item>
        </el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button :disabled="busyUpload" @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button v-if="!question" :disabled="busyUpload" :loading="saving" @click="save(true)">{{ t('quiz.editor.saveNext') }}</el-button>
      <el-button type="primary" :disabled="busyUpload" :loading="saving" @click="save(false)">{{ t('common.save') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.hint { font-size: 12px; color: var(--xh-text-2); line-height: 1.6; margin-top: 4px; width: 100%; }
.preview { margin-top: 6px; padding: 8px 10px; border-radius: 6px; background: #f8fafc; line-height: 1.8; width: 100%; }
.opts { width: 100%; display: grid; gap: 8px; }
.opt-row { display: flex; align-items: center; gap: 6px; }
.mark { width: 40px; flex: none; padding: 0; }
.order-no { width: 28px; flex: none; text-align: center; font-weight: 700; color: var(--xh-primary); }
.media { display: flex; align-items: flex-start; gap: 8px; }
.thumb { display: block; max-width: 100%; max-height: 120px; margin-top: 6px; border-radius: 6px; }
.audio { display: block; width: 100%; margin-top: 6px; }
</style>
