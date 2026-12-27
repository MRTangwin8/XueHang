<script setup lang="ts">
/**
 * 添加 / 编辑课程内容。
 *   文件：可一次选多个，每个文件一条；链接：视频等只放外链；文字：直接写在页面上；
 *   测验：引用已有测验（单元公开时才指派给本班）；作业：选本班已有的作业，或直接布置新作业。
 *   <ItemDialog v-model="show" :class-id="id" :unit="unit" kind="FILE" section="PRE" :editing="item" @saved="reload" />
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type UploadRequestOptions } from 'element-plus'
import { http } from '@/api/http'
import { fmtDateTime, toApi, tz } from '@/utils/time'
import { fmtSize } from '@/modules/homework/api'
import AssignmentDialog from '@/modules/homework/components/AssignmentDialog.vue'
import { COURSE_ACCEPT, courseApi, SECTIONS, UPLOAD_URL, type CourseFile, type Item, type ItemKind, type Section, type Unit } from '../api'
import ItemIcon from './ItemIcon.vue'

const { t } = useI18n()
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ classId: number; unit: Unit | null; kind: ItemKind; section: Section; editing?: Item | null; canQuiz: boolean; canHomework: boolean }>()
const emit = defineEmits<{ saved: [] }>()

const form = ref({
  section: 'CLASS' as Section,
  title: '',
  body: '',
  url: '',
  files: [] as CourseFile[],
  paperId: null as number | null,
  assignmentId: null as number | null,
})
const busy = ref(0)
let generation = 0
const saving = ref(false)
const papers = ref<{ id: number; title: string; status: string; openAt: string | null; closeAt: string | null }[]>([])
const assignments = ref<{ id: number; title: string; status: string; dueAt: string; maxScore: number | null; session: { startAt: string } | null }[]>([])
const papersLoading = ref(false)
const hwDialog = ref(false)

const kind = computed(() => props.editing?.kind ?? props.kind)
const title = computed(() => t(props.editing ? 'course.itemDialog.editTitle' : 'course.itemDialog.addTitle', { kind: t(`course.kind.${kind.value}`) }))
const inUnit = computed(() => new Set((props.unit?.items ?? []).map((i) => (kind.value === 'QUIZ' ? i.paper?.id : i.assignment?.id)).filter(Boolean)))

watch(visible, async (v) => {
  generation++
  busy.value = 0
  if (!v) return
  const e = props.editing
  Object.assign(form.value, {
    section: e?.section ?? props.section,
    title: e?.title ?? '',
    body: e?.body ?? '',
    url: e?.url ?? '',
    files: e?.file ? [e.file] : [],
    paperId: e?.paper?.id ?? null,
    assignmentId: e?.assignment?.id ?? null,
  })
  if (e) return
  if (kind.value === 'QUIZ' && props.canQuiz) searchPapers('')
  if (kind.value === 'HOMEWORK') assignments.value = await courseApi.assignments(props.classId)
})

async function searchPapers(q: string) {
  papersLoading.value = true
  try {
    papers.value = await courseApi.papers(q || undefined)
  } finally {
    papersLoading.value = false
  }
}

async function upload(opt: UploadRequestOptions) {
  const current = generation
  busy.value++
  try {
    const fd = new FormData()
    fd.append('file', opt.file)
    const r = await http.post<CourseFile>(UPLOAD_URL, fd, { timeout: 300000 })
    if (current !== generation) return
    // 编辑时是「更换文件」：只保留新文件
    form.value.files = props.editing ? [r.data] : [...form.value.files, r.data]
  } finally {
    if (current === generation) busy.value--
  }
}
const removeFile = (i: number) => (form.value.files = form.value.files.filter((_, k) => k !== i))

async function save() {
  const k = kind.value
  const body = form.value.body.trim() || null
  if (k === 'FILE' && !form.value.files.length) return ElMessage.warning(t('course.itemDialog.fileRequired'))
  if (k === 'LINK' && !/^https?:\/\/\S+$/i.test(form.value.url.trim())) return ElMessage.warning(t('course.itemDialog.urlInvalid'))
  if (k === 'TEXT' && !body) return ElMessage.warning(t('course.itemDialog.bodyRequired'))
  if (k === 'QUIZ' && !form.value.paperId && !props.editing) return ElMessage.warning(t('course.itemDialog.paperRequired'))
  if (k === 'HOMEWORK' && !form.value.assignmentId && !props.editing) return ElMessage.warning(t('course.itemDialog.hwRequired'))
  saving.value = true
  try {
    if (props.editing) {
      const patch: Record<string, unknown> = { section: form.value.section, body }
      if (k === 'FILE' || k === 'LINK' || k === 'TEXT') patch.title = form.value.title.trim()
      if (k === 'LINK') patch.url = form.value.url.trim()
      if (k === 'FILE') patch.fileId = form.value.files[0]!.id
      await courseApi.updateItem(props.editing.id, patch)
    } else if (k === 'FILE') {
      const single = form.value.files.length === 1
      for (const f of form.value.files) {
        await courseApi.createItem(props.unit!.id, { section: form.value.section, kind: 'FILE', fileId: f.id, title: single ? form.value.title.trim() || undefined : undefined, body: single ? body : null })
      }
    } else {
      await courseApi.createItem(props.unit!.id, {
        section: form.value.section, kind: k, title: form.value.title.trim() || undefined, body,
        url: k === 'LINK' ? form.value.url.trim() : null, paperId: form.value.paperId, assignmentId: form.value.assignmentId,
      })
    }
    ElMessage.success(t('common.saved'))
    visible.value = false
    emit('saved')
  } finally {
    saving.value = false
  }
}

/** 直接布置新作业，布置好后加到单元里 */
async function hwCreated(id: number) {
  await courseApi.createItem(props.unit!.id, { section: form.value.section, kind: 'HOMEWORK', assignmentId: id })
  ElMessage.success(t('course.itemDialog.hwAdded'))
  visible.value = false
  emit('saved')
}
const hwDefaultDue = computed(() => {
  const s = props.unit?.session
  if (!s) return null
  const next = tz(s.startAt).add(7, 'day')
  const d = new Date(toApi(next.format('YYYY-MM-DD'), next.format('HH:mm')))
  return d > new Date() ? d : null
})
</script>

<template>
  <el-dialog v-model="visible" :title="title" width="600px" append-to-body>
    <el-form label-position="top" @submit.prevent>
      <el-form-item :label="t('course.itemDialog.section')">
        <el-radio-group v-model="form.section">
          <el-radio-button v-for="s in SECTIONS" :key="s" :value="s">{{ t(`course.section.${s}`) }}</el-radio-button>
        </el-radio-group>
      </el-form-item>

      <!-- 文件 -->
      <template v-if="kind === 'FILE'">
        <el-form-item :label="editing ? t('course.itemDialog.file') : t('course.itemDialog.files')" required>
          <div class="files">
            <div v-for="(f, i) in form.files" :key="f.id" class="file-row">
              <ItemIcon kind="FILE" :name="f.name" />
              <span class="fname">{{ f.name }}</span>
              <span class="muted small">{{ fmtSize(f.size) }}</span>
              <el-button v-if="!editing" link type="danger" icon="Delete" @click="removeFile(i)" />
            </div>
            <el-upload :show-file-list="false" :http-request="upload" :accept="COURSE_ACCEPT" :multiple="!editing">
              <el-button :loading="busy > 0" icon="Upload">{{ editing ? t('course.itemDialog.replaceFile') : t('course.itemDialog.chooseFiles') }}</el-button>
            </el-upload>
            <div class="muted tip">{{ t('course.itemDialog.fileTip') }}</div>
          </div>
        </el-form-item>
        <el-form-item v-if="editing || form.files.length <= 1" :label="t('course.itemDialog.title')">
          <el-input v-model="form.title" maxlength="200" :placeholder="t('course.itemDialog.fileTitlePh')" />
        </el-form-item>
      </template>

      <!-- 链接 -->
      <template v-else-if="kind === 'LINK'">
        <el-form-item :label="t('course.itemDialog.url')" required>
          <el-input v-model="form.url" maxlength="2000" placeholder="https://" />
          <div class="muted tip">{{ t('course.itemDialog.urlTip') }}</div>
        </el-form-item>
        <el-form-item :label="t('course.itemDialog.title')">
          <el-input v-model="form.title" maxlength="200" :placeholder="t('course.itemDialog.linkTitlePh')" />
        </el-form-item>
      </template>

      <!-- 文字 -->
      <template v-else-if="kind === 'TEXT'">
        <el-form-item :label="t('course.itemDialog.title')">
          <el-input v-model="form.title" maxlength="200" :placeholder="t('course.itemDialog.textTitlePh')" />
        </el-form-item>
        <el-form-item :label="t('course.itemDialog.body')" required>
          <el-input v-model="form.body" type="textarea" :rows="8" maxlength="20000" show-word-limit />
        </el-form-item>
      </template>

      <!-- 测验 -->
      <template v-else-if="kind === 'QUIZ'">
        <el-alert v-if="!canQuiz && !editing" type="warning" :closable="false" :title="t('course.itemDialog.noQuizPerm')" class="mb" />
        <el-form-item v-if="!editing" :label="t('course.kind.QUIZ')" required>
          <el-select v-model="form.paperId" filterable remote :remote-method="searchPapers" :loading="papersLoading" :disabled="!canQuiz" :placeholder="t('course.itemDialog.paperPh')" style="width: 100%">
            <el-option v-for="p in papers" :key="p.id" :value="p.id" :label="p.title" :disabled="inUnit.has(p.id)">
              <span>{{ p.title }}</span>
              <span class="muted opt-note">{{ t(`course.paperStatus.${p.status}`) }}<template v-if="p.closeAt"> · {{ t('course.item.closeAt', { time: fmtDateTime(p.closeAt) }) }}</template></span>
            </el-option>
          </el-select>
        </el-form-item>
        <div v-else class="ref-title"><ItemIcon kind="QUIZ" /> {{ editing.title }}</div>
        <div class="muted tip mb">{{ t('course.itemDialog.quizTip') }}</div>
      </template>

      <!-- 作业 -->
      <template v-else>
        <template v-if="!editing">
          <el-form-item :label="t('course.itemDialog.pickHomework')">
            <el-select v-model="form.assignmentId" filterable clearable :placeholder="t('course.itemDialog.hwPh')" style="width: 100%" :no-data-text="t('course.itemDialog.noHomework')">
              <el-option v-for="a in assignments" :key="a.id" :value="a.id" :label="a.title" :disabled="inUnit.has(a.id)">
                <span>{{ a.title }}</span>
                <span class="muted opt-note">{{ t(`homework.status.${a.status}`) }} · {{ t('course.item.due', { time: fmtDateTime(a.dueAt) }) }}</span>
              </el-option>
            </el-select>
          </el-form-item>
          <div v-if="canHomework" class="new-hw">
            <span class="muted">{{ t('course.itemDialog.orNewHomework') }}</span>
            <el-button icon="Plus" @click="hwDialog = true">{{ t('course.itemDialog.newHomework') }}</el-button>
          </div>
        </template>
        <div v-else class="ref-title"><ItemIcon kind="HOMEWORK" /> {{ editing.title }}</div>
      </template>

      <el-form-item v-if="kind !== 'TEXT'" :label="t('course.itemDialog.note')">
        <el-input v-model="form.body" type="textarea" :rows="2" maxlength="2000" :placeholder="t('course.itemDialog.notePh')" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" :disabled="busy > 0" @click="save">{{ t('common.save') }}</el-button>
    </template>
    <AssignmentDialog v-if="kind === 'HOMEWORK' && !editing" v-model="hwDialog" :session-id="unit?.session?.id ?? null" :class-group-id="unit?.session ? null : classId" :default-due="hwDefaultDue" @saved="hwCreated" />
  </el-dialog>
</template>

<style scoped>
.files { width: 100%; display: flex; flex-direction: column; gap: 6px; }
.file-row { display: flex; align-items: center; gap: 8px; }
.fname { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.small { font-size: 12px; }
.tip { font-size: 12px; line-height: 1.5; margin-top: 4px; width: 100%; }
.mb { margin-bottom: 12px; }
.opt-note { float: right; font-size: 12px; margin-left: 12px; }
.ref-title { display: flex; align-items: center; gap: 8px; font-weight: 500; margin-bottom: 8px; }
.new-hw { display: flex; align-items: center; gap: 10px; margin: -4px 0 14px; }
</style>
