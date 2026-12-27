<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import DocumentActions from '../components/DocumentActions.vue'
import { useDict } from '@/stores/dict'
import { ElMessage, ElMessageBox } from 'element-plus'
import UserSelect from '@/components/UserSelect.vue'
import DictTag from '@/components/DictTag.vue'
import FileUpload, { type UploadedFile } from '@/components/FileUpload.vue'
import { fmtDateTime, fmtTime, tz } from '@/utils/time'
import { useDialogWidth, useIsMobile } from '@/utils/format'
import { documentApi, type DocRequest } from '../api'

const { t: tr } = useI18n()
const route = useRoute()
const router = useRouter()
const dict = useDict()
const mobile = useIsMobile()
const width = useDialogWidth()
const auth = useAuth()
const manage = auth.can('document.manage')
const direct = ref(route.query.id ? String(route.query.id) : undefined)
const unassigned = ref<number>()
const failed = ref(false)
const uploading = ref(false)
const tab = ref(manage && route.query.trash === '1' ? 'trash' : route.query.mine === '1' ? 'mine' : manage && route.query.status === 'SUBMITTED' ? 'unassigned' : 'all')
const q = reactive<any>({ page: direct.value ? 1 : Number(route.query.page) || 1, pageSize: 20, status: tab.value === 'all' && !direct.value ? route.query.status : undefined })
const items = ref<DocRequest[]>([])
const total = ref(0)
const loading = ref(false)
const assign = ref<DocRequest | null>(null)
const teacher = ref<number | null>(null)
const ret = ref<DocRequest | null>(null)
const returnFile = ref<UploadedFile | null>(null)
const returnNote = ref('')
const returnKey = ref(0)
function deadline(row: DocRequest) {
  const days = tz(row.dueAt).startOf('day').diff(tz().startOf('day'), 'day')
  if (row.overdue && days < 0) return tr('service.svc.overdue', { n: -days })
  if (days === 0 || days === 1) return `${tr(days ? 'service.text.tomorrow' : 'common.today')} ${fmtTime(row.dueAt)}`
  return fmtDateTime(row.dueAt)
}
function statusFilter() {
  if (direct.value) return undefined
  return tab.value === 'mine' ? 'ASSIGNED' : tab.value === 'unassigned' ? 'SUBMITTED' : q.status
}
const onUpload = ref<(file: UploadedFile) => void>()
function openReturn(row: DocRequest | null) {
  const key = ++returnKey.value
  ret.value = row
  returnFile.value = null
  returnNote.value = ''
  onUpload.value = file => {
    if (key === returnKey.value && ret.value) returnFile.value = file
  }
}
let request = 0
async function load() {
  const id = ++request
  loading.value = true
  failed.value = false
  try {
    const r = await documentApi.list({
      page: q.page,
      pageSize: q.pageSize,
      id: direct.value,
      status: statusFilter(),
      mine: direct.value || tab.value === 'mine' ? 1 : undefined,
      trash: tab.value === 'trash' ? 1 : undefined
    })
    if (id !== request) return
    if (!r.items.length && q.page > 1) {
      q.page = Math.max(1, Math.ceil(r.total / q.pageSize))
      return change()
    }
    items.value = r.items
    total.value = r.total
    unassigned.value = r.counts.unassigned
  } catch {
    if (id === request) failed.value = true
  } finally {
    if (id === request) loading.value = false
  }
}
function backToGrading() {
  if (/^\/teacher\/grading(?:[?#]|$)/.test(router.options.history.state.back as string)) router.back()
  else router.replace('/teacher/grading')
}
function clearStatus() {
  direct.value = undefined
  q.page = 1
  q.status = undefined
  change()
}
function change() {
  router.replace({
    query: {
      status: statusFilter(),
      mine: tab.value === 'mine' ? 1 : undefined,
      trash: tab.value === 'trash' ? 1 : undefined,
      page: q.page > 1 ? q.page : undefined
    }
  })
  load()
}
async function doAssign() {
  if (assign.value && teacher.value) {
    await documentApi.assign(assign.value.id, teacher.value, assign.value.updatedAt)
    ElMessage.success(tr('service.text.assigned'))
    assign.value = null
    load()
  }
}
async function giveBack() {
  if (uploading.value) return
  if (!ret.value || (!returnFile.value && !returnNote.value.trim()))
    return ElMessage.warning(tr('service.text.uploadTheRevisedFile'))
  const key = returnKey.value
  await documentApi.giveBack(ret.value.id, {
    updatedAt: ret.value.updatedAt,
    returnFileUrl: returnFile.value?.url,
    returnFileName: returnFile.value?.name,
    returnNote: returnNote.value.trim()
  })
  ElMessage.success(tr('service.text.returned'))
  if (key !== returnKey.value) return
  openReturn(null)
  if (direct.value && auth.can(['homework.own', 'homework.manage'])) return backToGrading()
  load()
}
async function remove(d: DocRequest) {
  await ElMessageBox.confirm(tr('service.text.deleteThisDocument'), tr('service.text.confirmDeletion'), { type: 'warning' })
  await documentApi.remove(d.id)
  load()
}
async function restore(d: DocRequest) {
  await documentApi.restore(d.id)
  load()
}
onMounted(load)
function openAssign(row: DocRequest) {
  assign.value = row
  teacher.value = row.assignedTeacherId
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <h2>{{ tr('service.text.documentRevision') }}</h2>
    </div>
    <div class="page-card">
      <div v-if="direct" class="toolbar">
        <el-button v-if="auth.can(['homework.own', 'homework.manage'])" link type="primary" @click="backToGrading">{{ tr('service.svc.back') }}</el-button>
        <el-button link @click="tab = 'all'; clearStatus()">{{ tr('service.svc.allDocs') }}</el-button>
      </div>
      <el-tabs v-else v-model="tab" @tab-change="clearStatus">
        <el-tab-pane :label="tr('common.all')" name="all" />
        <el-tab-pane v-if="manage" :label="dict.label('docStatuses', 'SUBMITTED') + (unassigned == null ? '' : ' (' + unassigned + ')')" name="unassigned" />
        <el-tab-pane :label="tr('service.text.assignedToMe')" name="mine" />
        <el-tab-pane v-if="manage" :label="tr('common.recycleBin')" name="trash" />
      </el-tabs>
      <el-tag v-if="q.status" closable @close="clearStatus">
        {{ dict.label('docStatuses', q.status) }}
      </el-tag>
      <el-alert v-if="failed" :title="tr('service.text.couldNotLoadTheListPleaseTryAgain')" type="error" :closable="false">
        <el-button link @click="load">{{ tr('service.text.retry') }}</el-button>
      </el-alert>
      <el-empty v-else-if="!loading && !items.length" :description="tr(direct ? 'service.svc.unavailable' : tab === 'unassigned' ? 'service.svc.noUnassigned' : 'service.text.noDocumentRequests')">
        <el-button v-if="!direct && (tab !== 'all' || q.status)" @click="tab = 'all'; clearStatus()">{{ tr('service.svc.allDocs') }}</el-button>
      </el-empty>
      <div v-else-if="mobile" v-loading="loading">
        <article v-for="row in items" :key="row.id" class="doc">
          <div class="doc-head"><b>{{ row.student?.name }}</b><DictTag dict="docStatuses" :value="row.status" /></div>
          <div>{{ row.title }}</div>
          <div :class="{ overdue: row.overdue }">{{ tr('service.text.deadline') }} {{ fmtDateTime(row.dueAt) }}</div>
          <div class="muted">{{ tr('service.svc.reviewer') }}：{{ row.assignedTeacher?.name || '—' }}</div>
          <DocumentActions :row="row" :trash="tab === 'trash'" @assign="openAssign(row)" @return="openReturn(row)" @remove="remove(row)" @restore="restore(row)" />
        </article>
      </div>
      <el-table v-else v-loading="loading" :data="items">
        <template #empty><span /></template>
        <el-table-column :label="tr('service.text.student')">
          <template #default="{ row }: any">{{row.student?.name}}</template>
        </el-table-column>
        <el-table-column :label="tr('service.text.title')" min-width="180">
          <template #default="{ row }: any">{{ row.title }}<div class="muted">{{ tr('service.text.submittedAt2') }} {{ fmtDateTime(row.submittedAt) }}</div></template>
        </el-table-column>
        <el-table-column :label="tr('service.svc.reviewer')">
          <template #default="{ row }: any">{{ row.assignedTeacher?.name || (row.status === 'SUBMITTED' ? dict.label('docStatuses', 'SUBMITTED') : '—') }}</template>
        </el-table-column>
        <el-table-column :label="tr('service.text.deadline')" min-width="150">
          <template #default="{ row }: any">
            <span :class="{ overdue: row.overdue }" :title="fmtDateTime(row.dueAt)">{{ deadline(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="tr('common.status')">
          <template #default="{ row }: any">
            <DictTag dict="docStatuses" :value="row.status" />
          </template>
        </el-table-column>
        <el-table-column :label="tr('common.operation')" width="300">
          <template #default="{ row }: any">
            <DocumentActions :row="row" :trash="tab === 'trash'" @assign="openAssign(row)" @return="openReturn(row)" @remove="remove(row)" @restore="restore(row)" />
          </template>
        </el-table-column>
      </el-table>
      <div v-if="!failed && total > q.pageSize" class="pager">
        <el-pagination
          v-model:current-page="q.page"
          :page-size="q.pageSize"
          :total="total"
          :layout="mobile ? 'prev,pager,next' : 'total,prev,pager,next'" :pager-count="5"
          @current-change="change"
        />
      </div>
    </div>
    <el-dialog :model-value="!!assign" :title="tr('service.text.assignReviewer')" :width="width" @close="assign = null">
      <div class="muted" style="margin-bottom: 8px">{{ assign?.title }}（{{ assign?.student?.name }}）</div>
      <UserSelect v-model="teacher" identity="TEACHER" style="width: 100%" />
      <template #footer>
        <el-button @click="assign=null">{{ tr('common.cancel') }}</el-button>
        <el-button type="primary" :disabled="!teacher" @click="doAssign">{{ tr('service.text.assignReviewer') }}</el-button>
      </template>
    </el-dialog>
    <el-dialog :model-value="!!ret" :title="tr('service.text.revisedDocument')" :width="width" @close="openReturn(null)">
      <div class="muted" style="margin-bottom: 8px">{{ ret?.title }}（{{ ret?.student?.name }}）</div>
      <FileUpload v-if="ret" :key="returnKey" kind="file" :tip="tr('service.text.uploadTheRevisedFile')" v-model:uploading="uploading" @uploaded="onUpload" />
      <el-input v-model="returnNote" type="textarea" :rows="4" :placeholder="tr('service.text.returnNotes2')" style="margin-top: 12px" />
      <template #footer>
        <el-button @click="openReturn(null)">{{ tr('common.cancel') }}</el-button>
        <el-button type="primary" :disabled="uploading" @click="giveBack">{{ tr('service.svc.giveBack') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.doc { border: 1px solid var(--xh-border); border-radius: 10px; padding: 12px; margin-bottom: 10px; line-height: 1.7; overflow-wrap: anywhere; }
.doc-head { display: flex; flex-wrap: wrap; gap: 6px; justify-content: space-between; }
.overdue {
  color: #f56c6c;
  font-weight: 600;
}
</style>
