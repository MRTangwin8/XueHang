<script setup lang="ts">
/**
 * 作业多文件上传（图片 / PDF / Office / 录音）。手机拍的照片在上传前压缩到长边 2000px 的 JPEG。
 *   <HwUpload v-model="files" :portal="true" />
 */
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type UploadRequestOptions } from 'element-plus'
import { http } from '@/api/http'
import { uploadUrl, type FileRef } from '../api'
import HwFiles from './HwFiles.vue'

const { t } = useI18n()
const files = defineModel<FileRef[]>({ default: () => [] })
const props = withDefaults(defineProps<{ portal?: boolean; max?: number; disabled?: boolean }>(), { portal: false, max: 20, disabled: false })
const busy = ref(0)
const emit = defineEmits<{ 'update:uploading': [value: boolean] }>()
let active = true
onBeforeUnmount(() => {
  active = false
  if (busy.value) emit('update:uploading', false)
})

const ACCEPT = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.mp3,.m4a,.wav'

/** 大图片压缩成 JPEG；HEIC 等浏览器能解码的格式顺便转成 JPEG。失败时原样上传 */
async function compress(file: File): Promise<File> {
  const heic = /heic|heif/i.test(file.type + file.name)
  if (!file.type.startsWith('image/') && !heic) return file
  if (/gif/i.test(file.type)) return file
  if (file.size < 900 * 1024 && !heic) return file
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
    if (!blob || (blob.size >= file.size && !heic)) return file
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' })
  } catch {
    return file
  }
}

async function upload(opt: UploadRequestOptions) {
  if (files.value.length + busy.value >= props.max) {
    ElMessage.warning(t('homework.upload.tooMany', { n: props.max }))
    return
  }
  if (++busy.value === 1) emit('update:uploading', true)
  try {
    const fd = new FormData()
    fd.append('file', await compress(opt.file))
    const r = await http.post<FileRef>(uploadUrl(props.portal), fd, { timeout: 120000 })
    if (active) files.value = [...files.value, r.data]
  } finally {
    if (--busy.value === 0 && active) emit('update:uploading', false)
  }
}
const remove = (i: number) => (files.value = files.value.filter((_, k) => k !== i))
</script>

<template>
  <div class="hw-upload">
    <HwFiles :files="files" :removable="!disabled" @remove="remove" />
    <el-upload v-if="!disabled" :show-file-list="false" :http-request="upload" :accept="ACCEPT" multiple>
      <el-button icon="Upload" :loading="busy > 0">{{ busy ? t('homework.upload.uploading', { n: busy }) : t('homework.upload.add') }}</el-button>
    </el-upload>
    <div v-if="!disabled" class="muted tip">{{ t('homework.upload.tip') }}</div>
  </div>
</template>

<style scoped>
.hw-upload { display: flex; flex-direction: column; gap: 8px; align-items: flex-start; width: 100%; }
.tip { font-size: 12px; }
</style>
