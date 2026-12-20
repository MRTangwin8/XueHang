<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { applications, type Attachment } from '../api'

const props = defineProps<{ resultId?: number; typeId?: number; requestId?: number; disabled?: boolean }>()
const files = defineModel<Attachment[]>({ required: true })
const uploading = defineModel<boolean>('uploading', { required: true })
const { t } = useI18n()

async function select(event: Event) {
  const control = event.target as HTMLInputElement
  const selected = [...(control.files ?? [])]
  control.value = ''
  if (!selected.length || uploading.value) return
  if (selected.length + files.value.length > 5) return ElMessage.warning(t('application.limit'))
  uploading.value = true
  try {
    for (const file of selected) files.value = [...files.value, await applications.upload(file, props.resultId, props.typeId, props.requestId)]
  } finally { uploading.value = false }
}
</script>

<template>
  <div class="attachments">
    <input ref="input" type="file" hidden multiple accept=".pdf,.jpg,.jpeg,.webp,.png,.doc,.docx,.xls,.xlsx" @change="select" />
    <el-button plain icon="Upload" :loading="uploading" :disabled="disabled || files.length >= 5" @click="($refs.input as HTMLInputElement).click()">{{ t('upload.choose') }}</el-button>
    <p class="muted">{{ t('application.fileHint') }}</p>
    <div v-for="(f, i) in files" :key="f.url" class="entry">
      <span>{{ f.name }}</span>
      <el-button link type="danger" :disabled="uploading || disabled" @click="files.splice(i, 1)">{{ t('common.delete') }}</el-button>
    </div>
  </div>
</template>

<style scoped>
.attachments { width: 100%; }
.muted { font-size: 13px; line-height: 1.6; margin: 6px 0; }
.entry { display: flex; justify-content: space-between; gap: 12px; overflow-wrap: anywhere; }
</style>
