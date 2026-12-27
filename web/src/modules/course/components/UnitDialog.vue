<script setup lang="ts">
/**
 * 新建 / 编辑单元：标题、说明、关联课次、公开方式（草稿 / 立即公开 / 定时公开）、公开后通知学员。
 *   <UnitDialog v-model="show" :class-id="id" :editing="unit" @saved="reload" />
 */
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { fmtDateTime, fmtMonthDay, fmtTime, toApi } from '@/utils/time'
import { courseApi, type SessionRow, type Unit } from '../api'

const { t } = useI18n()
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ classId: number; editing?: Unit | null }>()
const emit = defineEmits<{ saved: [id: number] }>()

const form = reactive({
  title: '',
  summary: '',
  sessionId: null as number | null,
  mode: 'draft' as 'draft' | 'now' | 'schedule',
  publishAt: null as string | null,
  notify: true,
})
const sessions = ref<SessionRow[]>([])
const saving = ref(false)
let version: string | undefined
let opened: typeof form

watch(visible, async (v) => {
  if (!v) return
  const e = props.editing
  version = e?.updatedAt
  const future = e?.publishAt && new Date(e.publishAt) > new Date()
  Object.assign(form, {
    title: e?.title ?? '',
    summary: e?.summary ?? '',
    sessionId: e?.session?.id ?? null,
    mode: !e || e.hidden ? 'draft' : future ? 'schedule' : 'now',
    publishAt: e?.publishAt ? fmtDateTime(e.publishAt) : null,
    notify: e?.notify ?? true,
  })
  opened = { ...form }
  sessions.value = await courseApi.sessions(props.classId)
})

const sessionLabel = (s: SessionRow) => `${t('course.gen.no', { n: s.no })} · ${fmtMonthDay(s.startAt)} ${fmtTime(s.startAt)}`
const usedBy = (s: SessionRow) => (s.unit && s.unit.id !== props.editing?.id ? s.unit.title : null)
const published = computed(() => !!props.editing?.publishedAt)

function pickSession(id: number | null) {
  // 新建时选了课次、还没写标题：用「第 N 课」做默认标题
  const s = sessions.value.find((x) => x.id === id)
  if (s && !form.title.trim()) form.title = t('course.gen.titleTpl', { n: s.no })
}

async function save() {
  if (!form.title.trim()) return ElMessage.warning(t('course.unit.titleRequired'))
  if (form.mode === 'schedule' && !form.publishAt) return ElMessage.warning(t('course.unit.publishAtRequired'))
  const body = {
    title: form.title.trim(),
    summary: form.summary.trim() || null,
    sessionId: form.sessionId ?? null,
    hidden: form.mode === 'draft',
    publishAt: form.mode === 'schedule' ? toApi(form.publishAt!.slice(0, 10), form.publishAt!.slice(11)) : null,
    notify: form.notify,
  }
  saving.value = true
  try {
    let id: number
    if (props.editing) {
      const patch: Partial<typeof body> = { ...body }
      for (const key of ['title', 'summary', 'sessionId', 'notify'] as const) if (form[key] === opened[key]) delete patch[key]
      if (form.mode === opened.mode && form.publishAt === opened.publishAt) {
        delete patch.hidden
        delete patch.publishAt
      }
      version = (await courseApi.updateUnit(props.editing.id, { ...patch, updatedAt: version })).updatedAt
      id = props.editing.id
    } else {
      id = (await courseApi.createUnit(props.classId, body)).id
    }
    ElMessage.success(t('common.saved'))
    visible.value = false
    emit('saved', id)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" :title="editing ? t('course.unit.editTitle') : t('course.unit.newTitle')" width="560px" append-to-body>
    <el-form label-position="top" @submit.prevent>
      <el-form-item :label="t('course.unit.session')">
        <el-select v-model="form.sessionId" clearable filterable :placeholder="t('course.unit.sessionPh')" style="width: 100%" @change="pickSession">
          <el-option v-for="s in sessions" :key="s.id" :value="s.id" :label="sessionLabel(s)" :disabled="!!usedBy(s)">
            <span>{{ sessionLabel(s) }}</span>
            <span v-if="usedBy(s)" class="muted opt-note">{{ t('course.unit.sessionUsed', { title: usedBy(s) }) }}</span>
          </el-option>
        </el-select>
        <div class="muted tip">{{ t('course.unit.sessionTip') }}</div>
      </el-form-item>
      <el-form-item :label="t('course.unit.title')" required>
        <el-input v-model="form.title" maxlength="100" :placeholder="t('course.unit.titlePh')" />
      </el-form-item>
      <el-form-item :label="t('course.unit.summary')">
        <el-input v-model="form.summary" type="textarea" :rows="2" maxlength="3000" :placeholder="t('course.unit.summaryPh')" />
      </el-form-item>
      <el-form-item :label="t('course.unit.publish')">
        <el-radio-group v-model="form.mode">
          <el-radio value="draft">{{ t('course.state.DRAFT') }}</el-radio>
          <el-radio value="now">{{ t('course.unit.publishNow') }}</el-radio>
          <el-radio value="schedule">{{ t('course.unit.publishAt') }}</el-radio>
        </el-radio-group>
        <el-date-picker v-if="form.mode === 'schedule'" v-model="form.publishAt" type="datetime" value-format="YYYY-MM-DD HH:mm" format="YYYY-MM-DD HH:mm" :placeholder="t('course.unit.publishAtPh')" class="when" />
        <div class="muted tip">{{ form.mode === 'draft' ? t('course.unit.draftTip') : t('course.unit.publishTip') }}</div>
      </el-form-item>
      <el-form-item>
        <el-checkbox v-model="form.notify" :disabled="published && !!editing?.notifiedAt">{{ t('course.unit.notify') }}</el-checkbox>
        <div v-if="editing?.notifiedAt" class="muted tip">{{ t('course.unit.notified', { time: fmtDateTime(editing.notifiedAt) }) }}</div>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" @click="save">{{ t('common.save') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.tip { font-size: 12px; line-height: 1.5; margin-top: 4px; width: 100%; }
.when { margin-top: 8px; }
.opt-note { float: right; font-size: 12px; margin-left: 12px; }
</style>
