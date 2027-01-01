<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, h, onMounted, reactive, ref, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import WageCard from './WageCard.vue'
import MonthCheck from '@/modules/wage/MonthCheck.vue'
import UserSelect from '@/components/UserSelect.vue'
import CampusSelect from '@/components/CampusSelect.vue'
import DictTag from '@/components/DictTag.vue'
import { wageMoney, useIsMobile, downloadFile } from '@/utils/format'
import { fmtDate, fmtTime, tz } from '@/utils/time'
import { claimDetail } from '@/modules/wage/claim'
import { wageApi, wageScopeApi, type WageClaim, type WageSummaryRow } from '../api'

const { t: tr } = useI18n()
const route = useRoute()
const router = useRouter()
const mobile = useIsMobile()
const q = reactive<any>({
  status: (route.query.status as string) || '',
  userId: route.query.userId ? Number(route.query.userId) : null,
  // 默认审核本月；清空后显示全部月份
  month: route.query.month === 'all' ? '' : (route.query.month as string) || tz().format('YYYY-MM'),
  campusId: route.query.campusId ? Number(route.query.campusId) : null,
  source: (route.query.source as string) || '',
  page: Number(route.query.page) || 1,
  pageSize: 20
})
const tab = ref(route.query.tab === 'check' ? 'check' : 'detail')
const toCheck = ref(0)
const checkMonth = computed(() => q.month || tz().format('YYYY-MM'))
/** 标签上的数字：切筛选或审核后跟着变 */
let countRequest = 0
async function countCheck() {
  const id = ++countRequest
  const r = await wageApi.check({ month: checkMonth.value, campusId: q.campusId || undefined, userId: q.userId || undefined, pageSize: 1 }).catch(() => null)
  if (id === countRequest) toCheck.value = r ? r.counts.failed + r.counts.unsettled + r.counts.claim : 0
}
/** 从核对页跳到某位老师当月的申报明细 */
function showClaims(userId: number) {
  Object.assign(q, { userId, month: checkMonth.value, status: '', source: '' })
  tab.value = 'detail'
  sync()
}
const items = ref<WageClaim[]>([])
const summary = ref<WageSummaryRow[]>([])
const total = ref(0)
const sum = ref<any>({})
const selected = ref<WageClaim[]>([])
const table = ref<{ toggleRowSelection: (row: WageClaim, selected: boolean) => void }>()
watch(mobile, async isMobile => {
  if (isMobile || !selected.value.length) return
  const rows = selected.value.slice()
  await nextTick()
  for (const row of rows) if (items.value.includes(row)) table.value?.toggleRowSelection(row, true)
})
const loading = ref(false)
const failed = ref(false)
const busy = ref(false)
const hasReviewed = ref(false)
const pendingCount = ref(0)
const count = computed(() => selected.value.length || pendingCount.value)
const decided = computed(() => selected.value.filter(row => row.status !== 'PENDING').length)
const rangeText = computed(() => selected.value.length
  ? tr('wage.selection', { n: selected.value.length, done: decided.value })
  : tr('service.text.pendingInFilter', { n: pendingCount.value }))
const statusLabels: Record<string, string> = { APPROVED: 'approved', REJECTED: 'rejected', PENDING: 'pendingReview' }
const exportLabel = computed(() => [tr('common.export'), q.month || tr('wage.allMonths'),
  q.status ? String(q.status).split(',').map((s: string) => statusLabels[s] ? tr('service.text.' + statusLabels[s]) : s).join(', ') : tr('service.text.allStatuses')].join(' · '))
function showStatus(status: string) {
  q.status = status
  sync()
}
function toggle(row: WageClaim) {
  selected.value = selected.value.includes(row) ? selected.value.filter(item => item !== row) : [...selected.value, row]
}
const sync = () => changePage(1)
/** 核对按月进行，没选月份时用本月 */
function switchTab() {
  if (tab.value === 'check') q.month = checkMonth.value
  sync()
}
function changePage(page: number) {
  q.page = page
  router.replace({
    query: {
      ...q,
      status: q.status || undefined,
      userId: q.userId || undefined,
      month: q.month || 'all',
      campusId: q.campusId || undefined,
      source: q.source || undefined,
      tab: tab.value === 'check' ? 'check' : undefined,
      page: q.page > 1 ? q.page : undefined
    }
  })
  load()
}
/** 只提交有值的筛选条件（空字符串会被后端当作非法月份） */
const filters = () => ({
  status: q.status || undefined,
  userId: q.userId || undefined,
  month: q.month || undefined,
  campusId: q.campusId || undefined,
  source: q.source || undefined,
})
let request = 0
const snapshot = ref<{ filter: ReturnType<typeof filters>; asOf: string; digest: string }>()
async function load() {
  const id = ++request
  if (tab.value === 'check') return void (loading.value = false)
  void countCheck()
  const filter = filters()
  snapshot.value = undefined
  selected.value = []
  loading.value = true
  failed.value = false
  hasReviewed.value = false
  items.value = []
  summary.value = []
  try {
    if (tab.value === 'detail') {
      const r = await wageApi.list({ ...filter, page: q.page, pageSize: q.pageSize })
      if (id !== request) return
      if (!r.items.length && q.page > 1) return changePage(Math.max(1, Math.ceil(r.total / q.pageSize)))
      snapshot.value = { filter, asOf: r.asOf, digest: r.snapshot }
      items.value = r.items
      total.value = r.total
      sum.value = r.summary
      pendingCount.value = r.pendingCount
      hasReviewed.value = !!(r.counts.APPROVED || r.counts.REJECTED)
    }
    else {
      filter.month ||= 'all'
      const r = await wageApi.summary(filter)
      if (id === request) summary.value = r.items
    }
  } catch {
    if (id === request) failed.value = true
  } finally {
    if (id === request) loading.value = false
  }
}
async function reviewed({ updated, skipped }: { updated: number; skipped: number }) {
  if (skipped) ElMessage.warning(tr('service.text.reviewSkipped', { n: skipped }))
  else ElMessage.success(tr('service.text.processedN', { n: updated }))
  await load()
}
async function review(s: 'APPROVED' | 'REJECTED') {
  const current = snapshot.value
  if (!current || !count.value || busy.value) return
  const rows = selected.value.map(({ id, updatedAt }) => ({ id, updatedAt }))
  const approve = s === 'APPROVED'
  const reason = tr('service.text.rejectReasonRequired')
  const message = rows.length
    ? rangeText.value + (decided.value ? ' ' + tr('wage.rejudge', { n: decided.value }) : '')
    : tr(approve ? 'service.text.approveAllConfirm' : 'service.text.rejectAllConfirm', { n: count.value })
  const confirmation = !approve && rows.length ? h('div', [message, h('div', { style: 'max-height:30vh;overflow:auto;overflow-wrap:anywhere' },
    selected.value.map(row => h('p', `#${row.id} · ${row.user?.name ?? ''} · ${fmtDate(row.workDate)} · ${claimDetail(row, fmtTime, tr('wage.sessionId'))}`)))]) : message
  const note = await ElMessageBox.prompt(confirmation, tr('service.text.bulkReview'), {
    inputType: 'textarea', inputPlaceholder: approve ? tr('service.text.reviewNotesOptional') : reason,
    inputValidator: value => approve || !!value?.trim() || reason,
    confirmButtonText: tr(approve ? 'wage.confirmApprove' : 'wage.confirmReject', { n: count.value }),
  }).catch(() => null)
  if (!note || current !== snapshot.value) return
  busy.value = true
  try {
    const result = rows.length ? await wageApi.review(rows, s, note.value?.trim())
      : await wageApi.reviewFilter(current.filter, current.asOf, current.digest, s, note.value?.trim())
    await reviewed(result)
  } finally {
    busy.value = false
  }
}
function exportX() {
  const month = q.month || undefined
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters())) {
    if (value != null) query.set(key, String(value))
  }
  if (month) query.set('month', month)
  downloadFile(`/api/service/wage/export?${query}`, tr('service.text.payClaimsXlsx', { v0: month || tr('common.all') }))
}
/** 当前审核人的审核范围说明 */
const reviewScope = ref<Awaited<ReturnType<typeof wageScopeApi.mine>> | null>(null)
const scopeText = computed(() => {
  const s = reviewScope.value
  if (!s) return ''
  let text = ''
  if (s.effective === 'ALL') text = tr('service.text.allStaff')
  else if (s.effective === 'CAMPUS') text = tr('service.text.staffAtThisCampus')
  else text = [
    s.campuses.length ? tr('service.text.campuses', { v0: s.campuses.map((c) => c.name).join('、') }) : '',
    s.users.length ? tr('service.text.selectedStaff', { v0: s.users.map((u) => u.name).join('、') }) : '',
  ].filter(Boolean).join('；')
  return text + (!s.canReviewOwn ? tr('service.text.excludingYourOwnClaims') : '')
})
onMounted(async () => {
  if (tab.value === 'check') q.month = checkMonth.value
  load()
  reviewScope.value = await wageScopeApi.mine().catch(() => null)
})
</script>

<template>
  <div class="page">
    <div v-if="scopeText" class="muted scope-hint">{{ tr('service.text.myReviewScope') }}{{ scopeText }}</div>
    <div class="page-card">
      <el-tabs v-model="tab" @tab-change="switchTab">
        <el-tab-pane :label="tr('service.text.details')" name="detail" />
        <el-tab-pane :label="tr('service.text.byStaffMember')" name="summary" />
        <el-tab-pane :label="tr('wage.check.title') + (toCheck ? ` (${toCheck})` : '')" name="check" />
      </el-tabs>
      <div class="toolbar">
        <el-date-picker v-model="q.month" type="month" value-format="YYYY-MM" :placeholder="tr('wage.allMonths')" :clearable="tab !== 'check'" @change="sync" />
        <el-select v-if="tab !== 'check'" v-model="q.status" clearable :placeholder="tr('common.status')" @change="sync">
          <el-option :label="tr('service.text.pendingReview')" value="PENDING" />
          <el-option :label="tr('service.text.approved')" value="APPROVED" />
          <el-option :label="tr('service.text.rejected')" value="REJECTED" />
        </el-select>
        <UserSelect v-model="q.userId" @update:model-value="sync" />
        <CampusSelect v-model="q.campusId" @update:model-value="sync" />
        <el-select v-if="tab !== 'check'" v-model="q.source" clearable :placeholder="tr('service.text.wageSource')" style="width: 140px" @change="sync">
          <el-option :label="tr('service.text.wageSourceManual')" value="MANUAL" />
          <el-option :label="tr('service.text.wageAuto')" value="AUTO" />
          <el-option :label="tr('service.text.wageAdjust')" value="ADJUST" />
        </el-select>
        <el-button v-if="tab !== 'check'" class="export" :disabled="loading || failed || busy" @click="exportX">{{ exportLabel }}</el-button>
      </div>
      <MonthCheck v-if="tab === 'check'" :month="checkMonth" :campus-id="q.campusId" :user-id="q.userId" @claim="showClaims" @counted="toCheck = $event" />
      <div v-else-if="loading" v-loading="true" style="min-height: 120px" />
      <el-empty v-else-if="failed" :description="tr('wage.loadFailed')">
        <el-button @click="load">{{ tr('service.text.retry') }}</el-button>
      </el-empty>
      <el-empty v-else-if="tab === 'detail' ? !items.length : !summary.length"
        :description="tr(q.status === 'PENDING' && hasReviewed ? 'wage.complete' : 'wage.noMatch')">
        <template v-if="q.status === 'PENDING'">
          <el-button type="primary" @click="showStatus('APPROVED')">{{ tr('wage.viewApproved') }}</el-button>
          <el-button @click="showStatus('')">{{ tr('wage.viewAll') }}</el-button>
        </template>
      </el-empty>
      <div v-else-if="tab === 'detail'" class="details" :class="{ mobile }">
        <div v-if="snapshot && count" class="all-bar">
          <span>{{ rangeText }}</span>
          <el-button type="primary" :disabled="busy" @click="review('APPROVED')">{{ tr(selected.length ? 'wage.approveSelected' : 'wage.approveAll', { n: count }) }}</el-button>
          <el-button type="danger" plain :disabled="busy" @click="review('REJECTED')">{{ tr(selected.length ? 'wage.rejectSelected' : 'wage.rejectAll', { n: count }) }}</el-button>
        </div>
        <div v-if="mobile">
          <WageCard v-for="row in items" :key="row.id" :row="row" review :selected="selected.includes(row)" @toggle="toggle(row)" />
        </div>
        <el-table v-else ref="table" :data="items" @selection-change="selected=$event">
          <el-table-column type="selection" width="45" />
          <el-table-column :label="tr('wage.claimId')" min-width="200">
            <template #default="{ row }: any">#{{ row.id }}<div class="muted">{{ claimDetail(row, fmtTime, tr('wage.sessionId')) }}</div></template>
          </el-table-column>
          <el-table-column :label="tr('service.text.staffMember')">
            <template #default="{ row }: any">{{row.user?.name}}</template>
          </el-table-column>
          <el-table-column :label="tr('service.text.date')" min-width="105">
            <template #default="{ row }: any">{{ fmtDate(row.workDate) }}</template>
          </el-table-column>
          <el-table-column :label="tr('service.text.category')" min-width="130">
            <template #default="{ row }: any">
              <DictTag dict="wageCategories" :value="row.category" />
              <el-tag v-if="row.source === 'AUTO'" size="small" type="primary" effect="plain" disable-transitions class="src-tag">{{ tr('service.text.wageAuto') }}</el-tag>
              <el-tag v-else-if="row.source === 'ADJUST'" size="small" type="warning" effect="plain" disable-transitions class="src-tag">{{ tr('service.text.wageAdjust') }}</el-tag>
              <el-tooltip v-if="row.calcNote" :content="row.calcNote" placement="top"><el-icon class="calc-icon"><InfoFilled /></el-icon></el-tooltip>
            </template>
          </el-table-column>
          <el-table-column :label="tr('service.text.hoursWorked')" prop="hours" align="right">
            <template #default="{ row }: any">{{ row.hours }}<div v-if="row.paidMinutes != null" class="muted">{{ tr('wage.paidMinutes', { n: row.paidMinutes }) }}</div></template>
          </el-table-column>
          <el-table-column :label="tr('service.text.total2')" align="right">
            <template #default="{ row }: any">{{wageMoney(row.amount+row.transportFee)}}</template>
          </el-table-column>
          <el-table-column :label="tr('common.status')">
            <template #default="{ row }: any">
              <DictTag dict="wageStatuses" :value="row.status" />
            </template>
          </el-table-column>
        </el-table>
        <div class="table-total">{{ tr('wage.filteredTotal') }} {{ wageMoney(sum.total ?? sum.amount) }}</div>
        <div v-if="total > q.pageSize" class="pager">
          <el-pagination :current-page="q.page" :page-size="q.pageSize" :total="total" :pager-count="5" :layout="mobile ? 'prev, pager, next' : 'total, prev, pager, next'" @current-change="changePage" />
        </div>
      </div>
      <div v-else-if="mobile">
        <div v-for="row in summary" :key="row.userId" class="staff">
          <strong>{{ row.name }} · {{ wageMoney(row.total) }}</strong>
          <div>{{ tr('wage.approvedTotal') }} {{ wageMoney(row.approved.total) }}</div>
          <div class="muted">{{ tr('service.text.claimCount') }} {{ row.count }} · {{ tr('service.text.hoursWorked') }} {{ row.hours }}</div>
        </div>
      </div>
      <el-table v-else :data="summary">
        <el-table-column :label="tr('service.text.staffMember')" prop="name" />
        <el-table-column :label="tr('service.text.claimCount')" prop="count" />
        <el-table-column :label="tr('service.text.hoursWorked')" prop="hours" />
        <el-table-column :label="tr('service.text.total2')">
          <template #default="{ row }: any">{{wageMoney(row.total)}}</template>
        </el-table-column>
        <el-table-column :label="tr('wage.approvedTotal')">
          <template #default="{ row }: any">{{ wageMoney(row.approved.total) }}</template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<style scoped>
.scope-hint { margin-bottom: 10px; }
.export { margin-left: auto; height: auto; white-space: normal; min-height: 32px; max-width: 100%; }
.details { font-variant-numeric: tabular-nums; }
.table-total, .staff { padding: 12px 0; overflow-wrap: anywhere; }
.staff { border-bottom: 1px solid var(--xh-border); }
.mobile { display: flex; flex-direction: column; }
.mobile .all-bar { position: sticky; bottom: 0; z-index: 2; order: 1; margin: 8px 0 0; background: var(--el-bg-color); border: 1px solid var(--xh-border); padding-bottom: calc(8px + env(safe-area-inset-bottom)); }
.mobile .all-bar span { width: 100%; }
.all-bar .el-button { margin: 0; }
@media (max-width: 767px) {
  .page-card :deep(.el-button) { min-height: 44px; height: auto; white-space: normal; }
  .page-card :deep(.el-button > span) { overflow-wrap: anywhere; min-width: 0; }
  .all-bar .el-button { flex: 1 1 40%; padding: 8px; }
  .page-card :deep(.el-empty__bottom) { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
  .page-card :deep(.el-empty__bottom .el-button) { margin: 0; }
}
.src-tag { margin-left: 4px; }
.all-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: -4px 0 12px; padding: 8px 12px; border-radius: 8px; background: var(--xh-primary-soft); }
.calc-icon { margin-left: 4px; color: var(--xh-text-2); cursor: help; vertical-align: middle; }
</style>
