<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 订单记录：order.view 看本人销售的订单；order.all 看全部（按角色数据范围）。点击行打开详情抽屉。 */
import { computed, ref } from 'vue'
import DictTag from '@/components/DictTag.vue'
import DictSelect from '@/components/DictSelect.vue'
import CampusSelect from '@/components/CampusSelect.vue'
import UserSelect from '@/components/UserSelect.vue'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { financeMoney as money } from '../financeMoney'
import { useIsMobile } from '@/utils/format'
import { fmtDate } from '@/utils/time'
import OrderDrawer from '../components/OrderDrawer.vue'
import { itemNames, ordersApi, type OrderRow } from '../api'
import { useUrlFilters } from '../useUrlFilters'

const { t } = useI18n()

const auth = useAuth()
const dict = useDict()
const isMobile = useIsMobile()
const canAll = computed(() => auth.can('order.all'))

const rows = ref<OrderRow[]>([])
const total = ref(0)
const sums = ref<Record<string, { payable: number; paid: number; refunded: number; outstanding: number }>>({})
const loading = ref(false), failed = ref(false)
let revision = 0

async function load(params: Record<string, unknown>) {
  const id = ++revision
  loading.value = true
  failed.value = false
  try {
    const r = await ordersApi.list({ scope: canAll.value ? (params.scope ?? 'all') : 'mine', ...params })
    if (id !== revision) return
    rows.value = r.items
    total.value = r.total
    sums.value = r.sums
  } catch {
    if (id === revision) { failed.value = true; rows.value = []; sums.value = {}; total.value = 0 }
  } finally {
    if (id === revision) loading.value = false
  }
}
const uf = useUrlFilters(['q', 'status', 'from', 'to', 'scope'], ['campusId', 'salesId', 'studentId'], load)
const f = uf.filters

const drawer = ref(false)
const currentId = ref<number | null>(null)
function open(row: OrderRow) {
  currentId.value = row.id
  drawer.value = true
}
const amount = (n:number) => n.toLocaleString('en-US')
const sumList = computed(() => Object.entries(sums.value))
</script>

<template>
  <div class="page">
    <div v-if="!failed&&!loading&&total" class="summary page-card">
      <div v-for="[cur,v] in sumList" :key="cur">
        <b>{{ cur }}</b><span>{{ t('orders.messages.amountDue') }} {{ amount(v.payable) }}</span>
        <span class="text-success">{{ t('orders.messages.paid') }} {{ amount(v.paid) }}</span>
        <span class="text-danger">{{ t('orders.messages.outstanding') }} {{ amount(v.outstanding) }}</span>
      </div>
      <b>{{ t('orders.messages.orders') }} {{ total }}</b>
    </div>
    <div class="page-card">
      <div class="toolbar">
        <el-radio-group v-if="canAll && auth.can('order.view')" v-model="f.scope" @change="uf.search">
          <el-radio-button :value="undefined">{{ t('common.all') }}</el-radio-button>
          <el-radio-button value="mine">{{ t('orders.messages.mySales') }}</el-radio-button>
        </el-radio-group>
        <el-input
          v-model="f.q as string"
          :placeholder="t('orders.messages.orderNumberStudentNameStudentId')"
          clearable
          prefix-icon="Search"
          style="width: 220px"
          @keyup.enter="uf.search"
          @clear="uf.search"
        />
        <DictSelect v-model="f.status as string" dict="orderStatuses" :placeholder="t('orders.messages.orderStatus')" />
        <el-date-picker
          v-model="uf.range.value"
          type="daterange"
          value-format="YYYY-MM-DD"
          :start-placeholder="t('orders.messages.contractFrom')"
          :end-placeholder="t('orders.messages.contractTo')"
          style="width: 240px"
        />
        <template v-if="canAll">
          <CampusSelect v-model="f.campusId as number" />
          <UserSelect v-model="f.salesId as number" :placeholder="t('orders.messages.sales')" />
        </template>
        <el-button type="primary" icon="Search" @click="uf.search">{{ t('common.search') }}</el-button>
        <el-button @click="uf.reset">{{ t('common.reset') }}</el-button>
      </div>
      <el-alert v-if="failed" type="error" :title="t('orders.ux.failed')" :closable="false" />
      <div v-else-if="isMobile" v-loading="loading" class="cards">
        <el-empty v-if="!rows.length && !loading" :description="t('orders.messages.noOrders')" />
        <div v-for="o in rows" :key="o.id" class="o-card" @click="open(o)">
          <div class="o-top">
            <b>
              {{ o.student.name }}
            </b>
            <span class="muted">
              {{ o.orderNo }}
            </span>
            <span class="spacer" />
            <DictTag dict="orderStatuses" :value="o.status" />
          </div>
          <div class="o-line">{{ itemNames(o) }} · {{ dict.label('classModes', o.classMode) }}</div>
          <div class="o-line">{{ t('orders.messages.paidDue', { p1: money(o.paidAmount, o.currency), p2: money(o.payableAmount, o.currency) }) }}</div>
          <div class="o-line muted">{{ fmtDate(o.signedAt) }} · {{ o.sales?.name ?? '—' }}</div>
        </div>
      </div>
      <el-table v-else v-loading="loading" :data="rows" class="click-rows" @row-click="open">
        <el-table-column :label="t('orders.messages.orderNumber')" width="135"><template #default="{ row }: any"><el-button link type="primary" @click.stop="open(row)">{{ row.orderNo }}</el-button><div class="muted">{{ row.currency }}</div></template></el-table-column>
        <el-table-column :label="t('orders.messages.student')" min-width="110">
          <template #default="{ row }: any">{{ row.student.name }}<div class="muted">{{ row.student.studentNo }}</div></template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.orderItems')" min-width="170">
          <template #default="{ row }: any">
            {{ itemNames(row) }}
            <el-tag size="small" effect="plain" :type="row.classMode === 'CLASS' ? 'primary' : 'warning'" disable-transitions>
              {{ dict.label('classModes', row.classMode) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.amountDue')" width="100" align="right">
          <template #default="{ row }: any">
            {{ amount(row.payableAmount) }}
          </template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.paid')" width="100" align="right">
          <template #default="{ row }: any">
            {{ amount(row.paidAmount) }}
          </template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.refunded')" width="95" align="right">
          <template #default="{ row }: any">
            {{ row.refundedAmount ? amount(row.refundedAmount) : '—' }}
          </template>
        </el-table-column>
        <el-table-column :label="t('common.status')" width="90">
          <template #default="{ row }: any">
            <DictTag dict="orderStatuses" :value="row.status" />
          </template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.contractDate')" width="100">
          <template #default="{ row }: any">
            {{ fmtDate(row.signedAt) }}
          </template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.sales')+' / '+t('common.campus')" min-width="110"><template #default="{ row }: any">{{ row.sales?.name }}<div class="muted">{{ row.campus?.name }}</div></template></el-table-column>
        <template #empty><el-empty :description="t('orders.messages.noOrders')" /></template>
      </el-table>
      <div class="pager">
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
.summary { display:flex;align-items:center;gap:8px 24px;flex-wrap:wrap;padding:12px 16px;font-variant-numeric:tabular-nums }
.summary div {display:flex;gap:6px 14px;flex-wrap:wrap}
.summary span {white-space:nowrap}
.click-rows,.cards { font-variant-numeric:tabular-nums }
.cards :is(.c-top,.o-top) { flex-wrap:wrap; overflow-wrap:anywhere }
.cards :is(.amt,.text-danger) { white-space:nowrap }

.click-rows :deep(.el-table__row) { cursor: pointer; }
.cards { display: grid; gap: 10px; min-height: 100px; }
.o-card { border: 1px solid var(--xh-border); border-radius: 10px; padding: 12px; display: grid; gap: 5px; }
.o-top { display: flex; gap: 8px; align-items: center; }
.o-top .spacer { flex: 1; }
.o-line { font-size: 13px; }
</style>
