<script setup lang="ts">
/**
 * 班课课程公告抽屉：主讲老师（无需 notice.manage）和数据范围内有 notice.manage 的教务共用。
 * 任课老师只能编辑 / 删除自己发布的本班公告（由后端校验并在 canEdit 字段下发）。
 */
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox, type FormInstance } from 'element-plus'
import { dayjs, fmtDateTime, tz, TZ } from '@/utils/time'
import { useDialogWidth } from '@/utils/format'
import { noticeApi, type Notice } from '../api'
import NoticeContent from './NoticeContent.vue'

const props = defineProps<{
  modelValue: boolean
  classGroupId: number
  className: string
}>()
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()

const { t: tr } = useI18n()
const dlgWidth = useDialogWidth('640px')
const items = ref<Notice[]>([])
const loading = ref(false)
const canManageAll = ref(false)

const showForm = ref(false)
const preview = ref(false)
const saving = ref(false)
const formRef = ref<FormInstance>()
const empty = () => ({ id: 0, title: '', content: '', pinned: false, updatedAt: undefined as string | undefined, publishedAt: null as string | null, initialTime: '' })
const form = reactive(empty())
const previewText = computed(() => form.content)
const rules = computed(() => ({
  title: [{ required: true, message: tr('service.text.enterATitle') }],
  content: [{ required: true, message: tr('service.text.enterContent') }],
}))

const isFuture = (iso: string) => new Date(iso).getTime() > Date.now()

async function load() {
  if (!props.classGroupId) return
  loading.value = true
  try {
    const r = await noticeApi.byClass(props.classGroupId, { page: 1, pageSize: 100 })
    items.value = r.items
    canManageAll.value = r.canManageAll
  } finally {
    loading.value = false
  }
}

watch(() => [props.modelValue, props.classGroupId], ([open]) => {
  if (open) load()
})

function openCreate() {
  Object.assign(form, empty())
  preview.value = false
  showForm.value = true
}
function openEdit(n: Notice) {
  Object.assign(form, {
    id: n.id,
    title: n.title,
    content: n.content,
    pinned: n.pinned,
    updatedAt: n.updatedAt,
    publishedAt: n.publishedAt ? tz(n.publishedAt).format('YYYY-MM-DD HH:mm:ss') : null,
    initialTime: n.publishedAt ? tz(n.publishedAt).format('YYYY-MM-DD HH:mm:ss') : '',
  })
  preview.value = false
  showForm.value = true
}
async function save() {
  await formRef.value?.validate()
  saving.value = true
  try {
    const body = {
      title: form.title,
      content: form.content,
      audience: 'STUDENT',
      pinned: form.pinned,
      classGroupId: props.classGroupId,
      updatedAt: form.updatedAt,
      publishedAt: form.publishedAt === form.initialTime ? undefined : form.publishedAt ? dayjs.tz(form.publishedAt, TZ).toISOString() : null,
    }
    if (form.id) {
      const saved = await noticeApi.update(form.id, body)
      const row = items.value.find(n => n.id === saved.id)
      if (row) Object.assign(row, saved)
    } else await noticeApi.create(body)
    ElMessage.success(tr('service.text.publishedToClass'))
    showForm.value = false
    load()
  } finally {
    saving.value = false
  }
}
async function remove(n: Notice) {
  await ElMessageBox.confirm(tr('service.text.deleteNotice', { v0: n.title }), tr('service.text.confirmDeletion'), { type: 'warning' })
  await noticeApi.remove(n.id, n.updatedAt)
  ElMessage.success(tr('common.deleted'))
  load()
}
</script>

<template>
  <el-drawer :model-value="modelValue" :title="`${tr('service.text.classNotice')} · ${className}`" size="640px" @close="emit('update:modelValue', false)">
    <div class="drawer-head">
      <div class="muted">{{ tr('service.text.classNoticeScopeHint') }}<template v-if="!canManageAll"> {{ tr('service.text.classNoticeAuthorOnlyHint') }}</template></div>
      <el-button type="primary" icon="Plus" @click="openCreate">{{ tr('service.text.publishNotice') }}</el-button>
    </div>

    <div v-loading="loading" class="list">
      <div v-for="n in items" :key="n.id" class="n-card">
        <div class="n-top">
          <div class="n-title">
            <el-tag v-if="n.pinned" type="danger" size="small" effect="plain">{{ tr('service.text.pinned') }}</el-tag>
            <el-tag v-if="isFuture(n.publishedAt)" type="warning" size="small" effect="plain">{{ tr('service.text.scheduledBadge') }}</el-tag>
            <span>{{ n.title }}</span>
          </div>
          <div v-if="n.canEdit" class="n-ops">
            <el-button link type="primary" @click="openEdit(n)">{{ tr('common.edit') }}</el-button>
            <el-button link type="danger" @click="remove(n)">{{ tr('common.delete') }}</el-button>
          </div>
        </div>
        <div class="muted n-meta">{{ fmtDateTime(n.publishedAt) }}<template v-if="n.author"> · {{ n.author.name }}</template></div>
        <div class="n-body"><NoticeContent :content="n.content" /></div>
      </div>
      <el-empty v-if="!loading && !items.length" :description="tr('service.text.noClassNotices')" />
    </div>

    <el-dialog v-model="showForm" :title="form.id ? tr('service.text.editNotice') : tr('service.text.publishNotice')" :width="dlgWidth" append-to-body :close-on-click-modal="false">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="90px">
        <el-form-item :label="tr('service.text.title')" prop="title"><el-input v-model="form.title" maxlength="200" show-word-limit /></el-form-item>
        <el-form-item :label="tr('service.text.scheduledPublish')">
          <el-date-picker
            v-model="form.publishedAt"
            type="datetime" value-format="YYYY-MM-DD HH:mm:ss"
            clearable
            :placeholder="tr('service.text.scheduledPublishPh')"
            style="width: 100%"
          />
          <div class="muted">{{ tr('service.text.scheduledHint') }}</div>
        </el-form-item>
        <el-form-item :label="tr('service.text.pinned')"><el-switch v-model="form.pinned" /></el-form-item>
        <el-form-item :label="tr('service.text.content')" prop="content">
          <div style="width: 100%">
            <el-radio-group v-model="preview" size="small" style="margin-bottom: 8px">
              <el-radio-button :value="false">{{ tr('common.edit') }}</el-radio-button>
              <el-radio-button :value="true">{{ tr('service.text.preview') }}</el-radio-button>
            </el-radio-group>
            <el-input
              v-if="!preview"
              v-model="form.content"
              type="textarea"
              :rows="8"
              :placeholder="tr('service.text.enterPlainTextLineBreaksArePreservedUrlsStarting')"
            />
            <div v-else class="preview-box"><NoticeContent :content="previewText" /></div>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showForm = false">{{ tr('common.cancel') }}</el-button>
        <el-button type="primary" :loading="saving" @click="save">{{ tr('service.text.publish') }}</el-button>
      </template>
    </el-dialog>
  </el-drawer>
</template>

<style scoped>
.drawer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
.list { display: grid; gap: 12px; min-height: 80px; }
.n-card { border: 1px solid var(--xh-border); border-radius: 10px; padding: 12px 14px; }
.n-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
.n-title { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-weight: 600; font-size: 15px; }
.n-ops { display: flex; gap: 6px; flex-shrink: 0; }
.n-meta { margin: 4px 0 8px; }
.n-body { border-top: 1px dashed var(--xh-border); padding-top: 8px; }
.preview-box { border: 1px solid var(--xh-border); border-radius: 8px; padding: 12px 16px; min-height: 160px; background: #fafbfe; }
</style>
