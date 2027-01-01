<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import CampusSelect from '@/components/CampusSelect.vue'
import DictTag from '@/components/DictTag.vue'
import { useAuth } from '@/stores/auth'
import { fmtDateTime } from '@/utils/time'
import { printMoney, useIsMobile } from '@/utils/format'
import { printApi, type PrintReq } from '../api'

const { t: tr } = useI18n()
const route = useRoute()
const router = useRouter()
const mobile = useIsMobile()
const auth = useAuth()
function canOpenFile(url?: string) {
  return auth.can('print.manage') && !!url && /^\/uploads\/[\w./-]+$/.test(url) && !url.includes('..')
}
const q = reactive<any>({
  campusId: Number(route.query.campusId) || undefined,
  status: (route.query.status as string) || '',
  from: (route.query.from as string) || '',
  to: (route.query.to as string) || '',
  q: (route.query.q as string) || '',
  page: Number(route.query.page) || 1,
  pageSize: 20
})
const items = ref<PrintReq[]>([])
const total = ref(0)
const sum = ref(0)
const loading = ref(false)
let revision = 0
async function load() {
  const id = ++revision
  loading.value = true
  try {
    const r = await printApi.list(q)
    if (id !== revision) return
    items.value = r.items
    total.value = r.total
    sum.value = r.totalFee
  } finally {
    if (id === revision) loading.value = false
  }
}
function sync() {
  router.replace({
    query: {
      ...q,
      status: q.status || undefined,
      from: q.from || undefined,
      to: q.to || undefined,
      q: q.q || undefined,
      page: q.page > 1 ? q.page : undefined
    }
  })
  load()
}
const saving = reactive(new Set<number>())
async function status(r: PrintReq, s: string) {
  if (saving.has(r.id)) return
  saving.add(r.id)
  try {
    const updated = await printApi.setStatus(r.id, s)
    r.status = updated.status
    ElMessage.success(tr('service.text.statusUpdated'))
    await load()
  } finally { saving.delete(r.id) }
}
onMounted(load)
</script>

<template>
  <div class="page">
    <div class="page-head">
      <h2>{{ tr('service.text.processPrintRequests') }}</h2>
    </div>
    <div class="page-card">
      <div class="toolbar">
        <CampusSelect v-model="q.campusId" @change="q.page=1;sync()" />
        <el-select v-model="q.status" clearable :placeholder="tr('common.status')">
          <el-option :label="tr('service.text.pendingPrinting')" value="PENDING" />
          <el-option :label="tr('service.text.printed')" value="PRINTED" />
          <el-option :label="tr('service.text.collected')" value="PICKED_UP" />
          <el-option :label="tr('service.text.cancelled')" value="CANCELLED" />
        </el-select>
        <el-date-picker v-model="q.from" type="date" value-format="YYYY-MM-DD" />
        <el-date-picker v-model="q.to" type="date" value-format="YYYY-MM-DD" />
        <el-input v-model="q.q" style="width:260px" :placeholder="tr('service.text.studentFileKeyword')" clearable @clear="q.page=1;sync()" @keyup.enter="q.page=1;sync()" />
        <el-button type="primary" @click="q.page=1;sync()">{{ tr('service.text.filter') }}</el-button>
      </div>
      <div class="stat-grid">
        <div class="stat">
          <div class="stat-label">{{ tr('service.text.totalAmount') }}</div>
          <div class="stat-value">{{printMoney(sum)}}</div>
        </div>
      </div>
      <div v-if="mobile" v-loading="loading">
        <el-empty v-if="!loading && !items.length" :description="tr('common.noData')" />
        <article v-for="row in items" :key="row.id">
          <strong>{{ row.student?.name }} · {{ row.student?.studentNo }}</strong>
          <DictTag dict="printStatuses" :value="row.status" />
          <div><a v-if="canOpenFile(row.fileUrl)" :href="row.fileUrl" target="_blank" rel="noopener">{{ row.fileName }}</a><span v-else>{{ row.fileName }}</span></div>
          <div class="note" v-if="row.note">{{ tr('common.remark') }}: {{ row.note }}</div>
          <div>{{ tr(row.colorMode === 'BW' ? 'service.text.blackAndWhite' : 'service.text.color') }} · {{ tr('service.text.pagesCopies') }}: {{ row.pages }} × {{ row.copies }} · {{ printMoney(row.fee) }}</div>
          <div>{{ tr('service.text.submittedAt2') }}: {{ fmtDateTime(row.submittedAt) }}</div>
          <div>{{ tr('service.text.readyForCollection') }}: {{ fmtDateTime(row.readyAt) }}</div>
          <div class="actions">
            <el-button v-if="row.status==='PENDING'" :disabled="saving.has(row.id)" link type="primary" @click="status(row,'PRINTED')">{{ tr('service.text.printed') }}</el-button>
            <el-button v-if="row.status==='PRINTED'" :disabled="saving.has(row.id)" link type="success" @click="status(row,'PICKED_UP')">{{ tr('service.text.collected') }}</el-button>
            <el-button v-if="row.status==='PENDING'" :disabled="saving.has(row.id)" link type="danger" @click="status(row,'CANCELLED')">{{ tr('common.cancel') }}</el-button>
          </div>
        </article>
      </div>
      <el-table v-else v-loading="loading" :data="items">
        <el-table-column :label="tr('service.text.student')">
          <template #default="{ row }: any">{{row.student?.name}}<br />{{row.student?.studentNo}}</template>
        </el-table-column>
        <el-table-column :label="tr('service.text.file')" min-width="180">
          <template #default="{ row }: any">
            <el-link v-if="canOpenFile(row.fileUrl)" :href="row.fileUrl" target="_blank" rel="noopener" type="primary">{{ row.fileName }}</el-link>
            <span v-else>{{ row.fileName }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="tr('common.remark')" min-width="150">
          <template #default="{ row }: any"><span class="note">{{ row.note || '—' }}</span></template>
        </el-table-column>
        <el-table-column :label="tr('service.text.mode')" width="90">
          <template #default="{ row }: any">{{row.colorMode==='BW'?tr('service.text.blackAndWhite'):tr('service.text.color')}}</template>
        </el-table-column>
        <el-table-column :label="tr('service.text.pagesCopies')" width="90">
          <template #default="{ row }: any">{{row.pages}}
            ×
            {{row.copies}}</template>
        </el-table-column>
        <el-table-column :label="tr('service.text.fee2')" width="100">
          <template #default="{ row }: any">{{printMoney(row.fee)}}</template>
        </el-table-column>
        <el-table-column :label="tr('service.text.submittedAt2')">
          <template #default="{ row }: any">{{fmtDateTime(row.submittedAt)}}</template>
        </el-table-column>
        <el-table-column :label="tr('service.text.readyForCollection')">
          <template #default="{ row }: any">{{fmtDateTime(row.readyAt)}}</template>
        </el-table-column>
        <el-table-column :label="tr('common.operation')" width="220">
          <template #default="{ row }: any">
            <el-button v-if="row.status==='PENDING'" :disabled="saving.has(row.id)" link type="primary" @click="status(row,'PRINTED')">{{ tr('service.text.printed') }}</el-button>
            <el-button v-if="row.status==='PRINTED'" :disabled="saving.has(row.id)" link type="success" @click="status(row,'PICKED_UP')">{{ tr('service.text.collected') }}</el-button>
            <el-button v-if="row.status==='PENDING'" :disabled="saving.has(row.id)" link type="danger" @click="status(row,'CANCELLED')">{{ tr('common.cancel') }}</el-button>
            <DictTag v-if="row.status!=='PENDING'&&row.status!=='PRINTED'" dict="printStatuses" :value="row.status" />
          </template>
        </el-table-column>
      </el-table>
      <div class="pager">
        <el-pagination
          v-model:current-page="q.page"
          :page-size="q.pageSize"
          :total="total"
          :layout="mobile ? 'prev,pager,next' : 'total,prev,pager,next'"
          :pager-count="mobile ? 5 : 7"
          @current-change="sync"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.note { white-space: pre-wrap; overflow-wrap: anywhere; }
article { border-top: 1px solid var(--xh-border); padding: 14px 0; line-height: 1.8; overflow-wrap: anywhere; }
article strong { margin-right: 8px; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; }
.actions .el-button { margin: 0; min-height: 44px; white-space: normal; height: auto; }
@media (max-width: 767px) {
  .stat-grid { grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
  .toolbar > * { max-width: 100%; }
  .pager :deep(.el-pagination) { --el-pagination-button-width: 28px; flex-wrap: wrap; }
}
</style>
