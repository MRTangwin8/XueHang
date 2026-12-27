<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 缴费明细：order.view 看本人经手；order.all 看全部（按数据范围）。合计 + 导出 Excel */
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import DictSelect from '@/components/DictSelect.vue'
import CampusSelect from '@/components/CampusSelect.vue'
import UserSelect from '@/components/UserSelect.vue'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { financeMoney as money } from '../financeMoney'
import { useIsMobile, downloadFile } from '@/utils/format'
import { fmtDate, tz } from '@/utils/time'
import OrderDrawer from '../components/OrderDrawer.vue'
import { itemNames, ordersApi, type Payment, type Sums } from '../api'
import { useUrlFilters } from '../useUrlFilters'

const { t } = useI18n()

const auth = useAuth()
const dict = useDict()
const isMobile = useIsMobile()
const canAll = computed(() => auth.can('order.all'))

const rows = ref<Payment[]>([])
const total = ref(0)
const sums = ref<Sums>({})
const loading = ref(false), failed = ref(false)
let revision = 0
const applied = ref<Record<string,unknown>>()
const previous = ref<Sums>()
const fmt = 'YYYY-MM-DD'
function month(): [string,string] { const d=tz(); return [d.startOf('month').format(fmt), d.format(fmt)] }
const comparison = ref('')
function pick(key:string) {
  const d=tz(), last=d.subtract(1,'month')
  uf.range.value = key==='lastMonth' ? [last.startOf('month').format(fmt),last.endOf('month').format(fmt)] :
    [ (key==='thisWeek'?d.startOf('isoWeek'):key==='last30Days'?d.subtract(29,'day'):key==='thisYear'?d.startOf('year'):d.startOf('month')).format(fmt),d.format(fmt) ]
  uf.search()
}
async function load(params: Record<string, unknown>) {
  previous.value = undefined
  applied.value = undefined
  const id = ++revision
  loading.value = true
  failed.value = false
  try {
    const r = await ordersApi.payments(params)
    if (id !== revision) return
    rows.value = r.items
    total.value = r.total
    sums.value = r.sums
    applied.value = params
    const [start,end] = month()
    if (params.from === start && params.to === end) {
      const last=tz().subtract(1,'month'), from=last.startOf('month').format(fmt), to=last.format(fmt)
      comparison.value=from+' – '+to
      ordersApi.payments({...params,from,to,page:1,pageSize:1}).then(r=>{
        if(id===revision) previous.value=r.sums
      }).catch(()=>{})
    }
  } catch {
    if (id === revision) { failed.value = true; rows.value = []; sums.value = {}; total.value = 0 }
  } finally {
    if (id === revision) loading.value = false
  }
}
const uf = useUrlFilters(['q', 'from', 'to', 'method', 'kind'], ['campusId', 'payeeId'], load, month)
const f = uf.filters
const sumList = computed(() => [...new Set([...Object.keys(sums.value), ...Object.keys(previous.value??{})])])
const canExport = computed(()=>!!applied.value && !loading.value && JSON.stringify(applied.value)===JSON.stringify(uf.params()))

const exporting = ref(false)
async function exportXlsx() {
  if (!canExport.value) return
  exporting.value = true
  try {
    const p = applied.value as Record<string, string>
    const qs = new URLSearchParams(p).toString()
    await downloadFile(`/api/orders/payments/export${qs ? `?${qs}` : ''}`, t('orders.messages.paymentDetailsXlsx'))
  } catch {
    ElMessage.error(t('orders.messages.exportFailed'))
  } finally {
    exporting.value = false
  }
}

const drawer = ref(false)
const currentId = ref<number | null>(null)
function open(p: Payment) {
  currentId.value = p.orderId
  drawer.value = true
}
</script>

<template>
  <div class="page">
    <div v-if="!loading && !failed && sumList.length" class="stat-grid">
      <div v-for="cur in sumList" :key="cur" class="stat">
        <div class="stat-label">{{ t('orders.messages.totalPayments', { p1: dict.label('currencies', cur) }) }}</div>
        <div class="stat-value" style="color: var(--xh-primary)">{{ money(sums[cur]??0, cur) }}</div>
        <div v-if="previous" class="muted">{{ comparison }} · <span>{{ money(previous[cur]??0,cur) }}</span><br>{{ t('orders.ux.delta') }} {{ money((sums[cur]??0)-(previous[cur]??0),cur) }}</div>
      </div>
      <div class="stat"><div class="stat-label">{{ t('orders.messages.transactions') }}</div><div class="stat-value">{{ total }}</div></div>
    </div>
    <div class="page-card">
      <div class="toolbar">
        <el-input
          v-model="f.q as string"
          :placeholder="t('orders.messages.orderNumberStudentNameStudentId')"
          clearable
          prefix-icon="Search"
          style="width: 220px"
          @keyup.enter="uf.search"
          @clear="uf.search"
        />
        <div class="periods">
          <el-button v-for="key in ['thisWeek','thisMonth','lastMonth','last30Days','thisYear']" :key="key" text @click="pick(key)">{{ t('crm.messages.'+key) }}</el-button>
        </div>
        <el-date-picker
          v-model="uf.range.value"
          type="daterange" @change="uf.search"
          value-format="YYYY-MM-DD"
          :start-placeholder="t('orders.messages.paymentsFrom')"
          :end-placeholder="t('orders.messages.paymentsTo')"
          style="width: 240px"
        />
        <DictSelect v-model="f.method as string" dict="paymentMethods" :placeholder="t('orders.messages.paymentMethod')" />
        <DictSelect v-model="f.kind as string" dict="paymentKinds" :placeholder="t('orders.messages.paymentCategory')" />
        <template v-if="canAll">
          <CampusSelect v-model="f.campusId as number" @change="uf.search" />
          <UserSelect v-model="f.payeeId as number" :placeholder="t('orders.messages.paymentHandler')" />
        </template>
        <el-button type="primary" icon="Search" @click="uf.search">{{ t('common.search') }}</el-button>
        <el-button @click="uf.reset">{{ t('common.reset') }}</el-button>
        <span class="spacer" />
        <el-button icon="Download" :disabled="!canExport" :loading="exporting" @click="exportXlsx">{{ t('orders.messages.exportExcel') }}</el-button>
      </div>
      <el-alert v-if="failed" type="error" :title="t('orders.ux.failed')" :closable="false" />
      <div v-else-if="isMobile" v-loading="loading" class="cards">
        <el-empty v-if="!rows.length && !loading" :description="t('orders.ux.empty')" />
        <div v-for="p in rows" :key="p.id" class="c-card" @click="open(p)">
          <div class="c-top">
            <b>
              {{ p.order?.student.name }}
            </b>
            <span class="muted">
              {{ p.order?.orderNo }}
            </span>
            <span class="spacer" />
            <b class="amt">
              {{ money(p.amount, p.currency) }}
            </b>
          </div>
          <div class="c-line">{{ dict.label('paymentKinds', p.kind) }} · {{ dict.label('paymentMethods', p.method) }} · {{ fmtDate(p.paidAt) }}</div>
          <div class="c-line muted">{{ p.order?.campus?.name }} · {{ t('orders.messages.handledBy2', { p1: p.payee?.name ?? '—', p2: itemNames(p.order) }) }}</div>
        </div>
      </div>
      <el-table v-else v-loading="loading" :data="rows" class="click-rows" @row-click="open">
        <el-table-column :label="t('orders.messages.paymentDate')" width="100">
          <template #default="{ row }: any">
            {{ fmtDate(row.paidAt) }}
          </template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.orderNumber')" width="140">
          <template #default="{ row }: any">
            {{ row.order?.orderNo }}
          </template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.student')" min-width="120">
          <template #default="{ row }: any">{{ row.order?.student.name }}<div class="muted">{{ row.order?.student.studentNo }}</div></template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.orderItems')" min-width="160" show-overflow-tooltip>
          <template #default="{ row }: any">
            {{ itemNames(row.order) }}
          </template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.category')" min-width="120">
          <template #default="{ row }: any">{{ dict.label('paymentKinds', row.kind) }}</template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.method')" width="90">
          <template #default="{ row }: any">{{ dict.label('paymentMethods', row.method) }}</template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.amount')" width="145" align="right">
          <template #default="{ row }: any">
            <b>
              {{ money(row.amount, row.currency) }}
            </b>
          </template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.paymentHandler')" width="90"><template #default="{ row }: any">{{ row.payee?.name }}</template></el-table-column>
        <el-table-column :label="t('common.campus')" width="100"><template #default="{ row }: any">{{ row.order?.campus?.name }}</template></el-table-column>
        <el-table-column :label="t('orders.messages.receipt')" width="70">
          <template #default="{ row }: any">
            <el-link v-if="row.receiptUrl" :href="row.receiptUrl" target="_blank" type="primary" :underline="false" @click.stop>{{ t('common.view') }}</el-link>
          </template>
        </el-table-column>
        <el-table-column prop="note" :label="t('common.remark')" min-width="120" show-overflow-tooltip />
        <template #empty><el-empty :description="t('orders.ux.empty')" /></template>
      </el-table>
      <div v-if="!failed && (total > 0 || uf.page.value > 1)" class="pager">
        <el-pagination
          :current-page="uf.page.value"
          :page-size="uf.pageSize.value"
          :total="total"
          :page-sizes="[20, 50, 100]"
          :layout="isMobile ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
          :pager-count="5" background
          @current-change="uf.setPage"
          @size-change="uf.setSize"
        />
      </div>
    </div>
    <OrderDrawer v-model="drawer" :order-id="currentId" @changed="uf.reload" />
  </div>
</template>

<style scoped>
.stat-grid { grid-template-columns:repeat(auto-fit,minmax(min(100%,285px),1fr)); font-variant-numeric:tabular-nums }
.stat-grid .muted { line-height:1.6 }
.stat-grid .muted span { white-space:nowrap }
.periods { display:flex;flex-wrap:wrap;gap:4px }
.toolbar .el-button { margin-left:0 }
.periods .el-button { padding:8px 10px }
@media(max-width:767px){
  .stat-grid .stat { padding:10px 12px }
  .stat-grid .stat:last-child { display:flex;align-items:center;gap:12px }
  .stat-grid .stat-value { font-size:20px;margin:0 }
  .periods .el-button { flex:1 1 auto;min-height:44px;padding:8px }
  .toolbar .spacer { display:none }
}
.click-rows,.cards { font-variant-numeric:tabular-nums }
.cards :is(.c-top,.o-top) { flex-wrap:wrap; overflow-wrap:anywhere }
.cards :is(.amt,.text-danger) { white-space:nowrap }

.click-rows :deep(.el-table__row) { cursor: pointer; }
.cards { display: grid; gap: 10px; min-height: 100px; }
.c-card { border: 1px solid var(--xh-border); border-radius: 10px; padding: 12px; display: grid; gap: 5px; }
.c-top { display: flex; gap: 8px; align-items: center; }
.c-top .spacer { flex: 1; }
.c-top .amt { color: var(--xh-primary); }
.c-line { font-size: 13px; }
</style>
