<script setup lang="ts">
import { ref, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, getToken } from '@/api/http'
import { downloadFile, useDialogWidth } from '@/utils/format'
import { fmtDateTime } from '@/utils/time'

const props = defineProps<{
  applicant: any; admin: boolean; rank: number; url: string
  post: (path: string, body: any) => Promise<any>
}>()
const emit = defineEmits<{ open: [kind: string]; link: [email: boolean]; uploading: [busy: boolean] }>()
const { t } = useI18n(), width = useDialogWidth('850px')
const tr = (key: string) => t('intake.' + key)
const selected = ref<number[]>([]), busy = ref(false)
const preview = ref(''), pdf = ref(false)
watch(() => props.applicant, () => { selected.value = [] })
function closePreview() {
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = ''
}
onBeforeUnmount(closePreview)
async function show(url: string) {
  const result = await fetch(url, { headers: { Authorization: `Bearer ${getToken()}` } })
  if (!result.ok) return ElMessage.error(tr('fileError'))
  const blob = await result.blob()
  closePreview()
  pdf.value = url.endsWith('.pdf')
  preview.value = URL.createObjectURL(blob)
}
async function doc(action: string, d?: any, file?: any) {
  const body: any = { action, docId: d?.id, url: file?.url }
  if (action === 'NEEDS_FIX') {
    const result = await ElMessageBox.prompt(tr('feedback'), tr('sendBack'), { inputPattern: /\S/ }).catch(() => null)
    if (!result) return
    body.feedback = result.value
  }
  if (['PURGE', 'REMOVE', 'DELETE_FILE'].includes(action)) {
    const message = t('common.confirmDelete', { name: file?.name || d?.name || tr('docs') })
    if (!await ElMessageBox.confirm(message).catch(() => false)) return
  }
  if (action === 'BATCH_CONFIRM') body.docIds = selected.value
  await props.post('docs', body)
}
// 每个文件绑定后版本都会变化，依次提交，避免同一批文件互相冲突。
let queue = Promise.resolve(), pending = 0
function upload(id: number, file: File) {
  pending++
  busy.value = true
  emit('uploading', true)
  const path = props.url
  queue = queue.then(async () => {
    const d = props.applicant.docs.find((item: any) => item.id === id)
    if (!d || props.url !== path) return
    if (d.count >= 5) { ElMessage.warning(tr('fileLimit')); return }
    const fd = new FormData()
    fd.append('file', file)
    const { ticket } = await api.post<any>(`${path}/upload?docId=${id}`, fd)
    if (props.url === path) await props.post('docs', { action: 'UPLOAD', docId: id, ticket })
  }).catch(() => {}).finally(() => {
    if (--pending === 0) {
      busy.value = false
      emit('uploading', false)
    }
  })
  return queue
}
</script>
<template>
  <section v-loading="busy">
    <div v-if="admin && rank >= 0 && rank < 4" class="links">
      <div><strong>{{ tr('linkEntry') }}</strong><small>{{ tr('linkHint') }}</small></div>
      <el-button type="primary" plain @click="emit('link', false)">{{ tr('COPY') }}</el-button>
      <el-button v-if="applicant.email" @click="emit('link', true)">{{ tr('EMAIL') }}</el-button>
    </div>
    <div v-if="admin" class="tools">
      <el-button type="primary" :disabled="!selected.length" @click="doc('BATCH_CONFIRM')">
        {{ tr('BATCH_CONFIRM') }} ({{ selected.length }})
      </el-button>
      <el-button @click="emit('open', 'docs')">＋ {{ t('common.add') }}</el-button>
      <el-button @click="emit('open', 'APPLY_TEMPLATE')">{{ tr('APPLY_TEMPLATE') }}</el-button>
      <el-button v-if="applicant.canPurge" type="danger" @click="doc('PURGE')">{{ tr('PURGE') }}</el-button>
      <small>{{ tr('fileLimit') }}</small>
    </div>
    <div class="grid header">
      <span v-for="k in ['itemName','status','files','translation']" :key="k">{{ tr(k) }}</span>
      <span v-if="admin">{{ t('common.operation') }}</span>
    </div>
    <article v-for="d in applicant.docs" :id="'intake-doc-' + d.id" :key="d.id" class="grid" tabindex="-1">
      <div>
        <el-checkbox v-if="admin" :model-value="selected.includes(d.id)"
          @change="(checked: any) => selected = checked ? [...selected, d.id] : selected.filter(id => id !== d.id)" :aria-label="d.name"
          :disabled="['CONFIRMED','NOT_NEEDED'].includes(d.status)" />
        <strong>{{ d.name }}</strong>
        <small>{{ tr(d.category) }} <b v-if="d.required">{{ tr('required') }}</b></small>
      </div>
      <div>
        <el-tag :type="d.status === 'CONFIRMED' ? 'success' : d.status === 'NEEDS_FIX' ? 'danger' : d.status === 'SUBMITTED' ? 'primary' : 'info'">
          {{ tr(d.status) }}
        </el-tag>
        <small v-if="d.feedback">{{ d.feedback }}</small>
      </div>
      <div>
        <div v-for="f in d.files" :key="f.url" class="file">
          <strong>{{ f.name }}</strong><small>{{ fmtDateTime(f.at) }} {{ f.ip }}</small>
          <el-button link type="primary" @click="show(f.url)">{{ tr('preview') }}</el-button>
          <el-button link @click="downloadFile(f.url, f.name)">{{ tr('download') }}</el-button>
          <el-button v-if="admin" link type="danger" @click="doc('DELETE_FILE', d, f)">{{ t('common.delete') }}</el-button>
        </div>
        <el-upload v-if="admin && d.count < 5" drag multiple :show-file-list="false" accept=".pdf,.jpg,.jpeg,.png"
          :http-request="({ file }: any) => upload(d.id, file)">
          <el-icon><UploadFilled /></el-icon> {{ tr('drop') }}
        </el-upload>
        <span v-if="!admin && !d.files?.length">{{ d.count ? t('intake.fileCount', { n: d.count }) : '—' }}</span>
      </div>
      <span>{{ d.translation ? tr('translation') : '—' }}</span>
      <div v-if="admin" class="tools">
        <el-button v-if="d.status !== 'CONFIRMED'" size="small" type="success" plain @click="doc('CONFIRMED', d)">{{ t('system.action.confirm') }}</el-button>
        <el-button size="small" @click="doc('NEEDS_FIX', d)">{{ tr('sendBack') }}</el-button>
        <el-dropdown trigger="click">
          <el-button size="small" text>{{ tr('more') }}</el-button>
          <template #dropdown><el-dropdown-menu>
            <el-dropdown-item @click="doc('NOT_NEEDED', d)">{{ tr('NOT_NEEDED') }}</el-dropdown-item>
            <el-dropdown-item v-if="!d.count" @click="doc('REMOVE', d)">{{ t('common.delete') }}</el-dropdown-item>
          </el-dropdown-menu></template>
        </el-dropdown>
      </div>
    </article>
    <el-dialog :model-value="!!preview" :width="width" :title="tr('preview')" @close="closePreview">
      <iframe v-if="pdf && preview" :src="preview" :title="tr('preview')" />
      <img v-else-if="preview" :src="preview" :alt="tr('preview')" />
    </el-dialog>
  </section>
</template>
<style scoped>
.grid { display:grid; grid-template-columns:1.2fr .75fr 1.6fr .7fr 1fr; align-items:center; gap:12px;
  padding:14px 10px; border-bottom:1px solid var(--xh-border); overflow-wrap:anywhere; scroll-margin-top:90px }
.grid:focus { outline:2px solid var(--xh-primary); border-radius:8px }
.header,.links { background:var(--el-fill-color-light); color:var(--xh-text-2) }
.links,.tools { display:flex; align-items:center; flex-wrap:wrap; gap:8px }
.links { padding:14px; margin-bottom:12px; border-radius:10px }
.links > div { flex:1 1 280px }
section > .tools { margin-bottom:14px }
.tools .el-button,.links .el-button { margin:0 }
.el-checkbox { margin-right:8px; vertical-align:middle }
small { display:block; color:var(--xh-text-2); margin:4px 0 }
b { color:var(--el-color-warning-dark-2) }
.file { margin-bottom:8px }
:deep(.el-upload-dragger) { padding:10px 4px; font-size:13px; color:var(--xh-primary) }
iframe,img { width:100%; max-height:70vh; object-fit:contain; border:0 }
iframe { height:70vh }
@media(max-width:900px) {
  .grid { grid-template-columns:1fr auto; border:1px solid var(--xh-border); margin-top:12px; border-radius:8px }
  .grid > :nth-child(3),.grid > .tools { grid-column:1/-1 }
  .header { display:none }
}
</style>
