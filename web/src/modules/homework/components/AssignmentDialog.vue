<script setup lang="ts">
/**
 * 布置 / 编辑作业。
 *   从课次布置：<AssignmentDialog v-model="show" :session-id="id" @saved="reload" />
 *   从列表布置（选班课）：<AssignmentDialog v-model="show" @saved="go" />
 *   给指定班课布置（课程内容页）：<AssignmentDialog v-model="show" :class-group-id="id" @saved="add" />
 *   编辑：<AssignmentDialog v-model="show" :editing="asg" @saved="reload" />
 */
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { fmtDateTime, toApi, tz } from '@/utils/time'
import { homeworkApi, type Assignment, type FileRef, type SubmitType } from '../api'
import HwUpload from './HwUpload.vue'

const { t } = useI18n()
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ sessionId?: number | null; classGroupId?: number | null; editing?: Assignment | null; defaultDue?: Date | null }>()
const emit = defineEmits<{ saved: [id: number] }>()

const form = reactive({
  classGroupId: null as number | null,
  title: '',
  body: '',
  attachments: [] as FileRef[],
  dueAt: null as string | null,
  scored: false,
  maxScore: 100,
  submitType: 'any' as SubmitType,
  allowLate: true,
  allowResubmit: true,
})
const groups = ref<{ id: number; name: string }[]>([])
const saving = ref(false)
let version: { updatedAt?: string; editDigest?: string } = {}
const uploading = ref(false)
const needGroup = computed(() => !props.sessionId && !props.classGroupId && !props.editing)

/** 默认截止：一周后的 23:59 */
const defaultDue = () => props.defaultDue ? fmtDateTime(props.defaultDue) : tz().add(7, 'day').format('YYYY-MM-DD 23:59')

watch(visible, async (v) => {
  if (!v) return
  const e = props.editing
  version = { updatedAt: e?.updatedAt, editDigest: e?.editDigest }
  Object.assign(form, {
    classGroupId: null,
    title: e?.title ?? '',
    body: e?.body ?? '',
    attachments: e ? [...e.attachments] : [],
    dueAt: e ? fmtDateTime(e.dueAt) : defaultDue(),
    scored: e ? e.maxScore != null : false,
    maxScore: e?.maxScore ?? 100,
    submitType: e?.submitType ?? 'any',
    allowLate: e?.allowLate ?? true,
    allowResubmit: e?.allowResubmit ?? true,
  })
  if (needGroup.value && !groups.value.length) groups.value = (await homeworkApi.meta()).classGroups
})

async function save(publish: boolean) {
  if (uploading.value || saving.value) return
  if (!form.title.trim()) return ElMessage.warning(t('homework.form.titleRequired'))
  if (!form.dueAt) return ElMessage.warning(t('homework.form.dueRequired'))
  if (needGroup.value && !form.classGroupId) return ElMessage.warning(t('homework.form.groupRequired'))
  const body = {
    title: form.title.trim(),
    body: form.body.trim() || null,
    attachments: form.attachments.map((f) => f.url),
    dueAt: props.editing && form.dueAt === fmtDateTime(props.editing.dueAt) ? props.editing.dueAt : toApi(form.dueAt.slice(0, 10), form.dueAt.slice(11)),
    allowLate: form.allowLate,
    allowResubmit: form.allowResubmit,
    submitType: form.submitType,
    maxScore: form.scored ? form.maxScore : null,
  }
  saving.value = true
  try {
    let id: number
    if (props.editing) {
      version = await homeworkApi.update(props.editing.id, { ...body, ...version })
      id = props.editing.id
    } else {
      id = (await homeworkApi.create({ ...body, publish, ...(props.sessionId ? { sessionId: props.sessionId } : { classGroupId: props.classGroupId ?? form.classGroupId! }) })).id
    }
    ElMessage.success(props.editing ? t('homework.form.saved') : publish ? t('homework.form.published') : t('homework.form.draftSaved'))
    visible.value = false
    emit('saved', id)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" :title="editing ? t('homework.form.editTitle') : t('homework.form.newTitle')" width="640px" append-to-body destroy-on-close class="hw-dialog">
    <el-form label-position="top">
      <el-form-item v-if="needGroup" :label="t('homework.form.classGroup')" required>
        <el-select v-model="form.classGroupId" filterable style="width: 100%" :placeholder="t('homework.form.classGroupPh')">
          <el-option v-for="g in groups" :key="g.id" :label="g.name" :value="g.id" />
        </el-select>
      </el-form-item>
      <el-form-item :label="t('homework.form.title')" required>
        <el-input v-model="form.title" maxlength="100" :placeholder="t('homework.form.titlePh')" />
      </el-form-item>
      <el-form-item :label="t('homework.form.body')">
        <el-input v-model="form.body" type="textarea" :rows="4" maxlength="5000" show-word-limit :placeholder="t('homework.form.bodyPh')" />
      </el-form-item>
      <el-form-item :label="t('homework.form.attachments')">
        <HwUpload v-if="visible" v-model="form.attachments" :disabled="saving" @update:uploading="uploading = $event" />
      </el-form-item>
      <div class="row2">
        <el-form-item :label="t('homework.form.dueAt')" required>
          <el-date-picker v-model="form.dueAt" type="datetime" value-format="YYYY-MM-DD HH:mm" format="YYYY-MM-DD HH:mm" style="width: 100%" />
        </el-form-item>
        <el-form-item :label="t('homework.form.submitType')">
          <el-radio-group v-model="form.submitType">
            <el-radio-button value="any">{{ t('homework.submitType.any') }}</el-radio-button>
            <el-radio-button value="text">{{ t('homework.submitType.text') }}</el-radio-button>
            <el-radio-button value="file">{{ t('homework.submitType.file') }}</el-radio-button>
          </el-radio-group>
        </el-form-item>
      </div>
      <el-form-item :label="t('homework.form.scoring')">
        <el-checkbox v-model="form.scored">{{ t('homework.form.scored') }}</el-checkbox>
        <el-input-number v-if="form.scored" v-model="form.maxScore" :min="1" :max="1000" style="margin-left: 12px" />
        <span v-if="!form.scored" class="muted" style="margin-left: 12px">{{ t('homework.form.commentOnly') }}</span>
      </el-form-item>
      <el-form-item>
        <el-checkbox v-model="form.allowLate">{{ t('homework.form.allowLate') }}</el-checkbox>
        <el-checkbox v-model="form.allowResubmit">{{ t('homework.form.allowResubmit') }}</el-checkbox>
      </el-form-item>
      <div v-if="!editing" class="muted hint">{{ t('homework.form.rosterHint') }}</div>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <template v-if="editing">
        <el-button type="primary" :loading="saving" :disabled="uploading" @click="save(false)">{{ t('common.save') }}</el-button>
      </template>
      <template v-else>
        <el-button :loading="saving" :disabled="uploading" @click="save(false)">{{ t('homework.form.saveDraft') }}</el-button>
        <el-button type="primary" :loading="saving" :disabled="uploading" @click="save(true)">{{ t('homework.form.publish') }}</el-button>
      </template>
    </template>
  </el-dialog>
</template>

<style scoped>
.row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 16px; }
.hint { font-size: 12px; }
@media (max-width: 640px) { .row2 { grid-template-columns: 1fr; } }
</style>
