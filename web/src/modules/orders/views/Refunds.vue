<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 退费记录（order.refund / order.all），分页 + 合计 */
import { computed, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import DictSelect from '@/components/DictSelect.vue'
import CampusSelect from '@/components/CampusSelect.vue'
import { useDict } from '@/stores/dict'
import { financeMoney as money } from '../financeMoney'
import { useIsMobile } from '@/utils/format'
import { fmtDate } from '@/utils/time'
import OrderDrawer from '../components/OrderDrawer.vue'
import { itemNames, ordersApi, type Refund, type Sums } from '../api'
import { useUrlFilters } from '../useUrlFilters'

const { t } = useI18n()

const auth = useAuth()
const canRefund = computed(()=>!auth.me?.readOnly && auth.can('order.refund') && auth.can(['order.view','order.all']))
const dict = useDict()
const isMobile = useIsMobile()
const rows = ref<Refund[]>([])
const total = ref(0)
const sums = ref<Sums>({})
const loading = ref(false), failed = ref(false)
let revision = 0
async function load(params: Record<string, unknown>) {
  const id = ++revision
  loading.value = true
  failed.value = false
  try {
    const r = await ordersApi.refunds(params)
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
const uf = useUrlFilters(['q', 'from', 'to', 'method'], ['campusId'], load)
const f = uf.filters
const sumList = computed(() => Object.entries(sums.value))

const drawer = ref(false)
const currentId = ref<number | null>(null)
function open(r: Refund) {
  currentId.value = r.orderId
  drawer.value = true
}
</script>

<template>
  <div class="page">
    <div v-if="!loading && !failed && total" class="stat-grid">
      <div v-for="[cur, v] in sumList" :key="cur" class="stat">
        <div class="stat-label">{{ t('orders.messages.totalRefunds', { p1: dict.label('currencies', cur) }) }}</div>
        <div class="stat-value" style="color: var(--el-color-danger)">{{ money(v, cur) }}</div>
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
        <el-date-picker
          v-model="uf.range.value"
          type="daterange"
          value-format="YYYY-MM-DD"
          :start-placeholder="t('orders.messages.refundsFrom')"
          :end-placeholder="t('orders.messages.refundsTo')"
          style="width: 240px"
        />
        <DictSelect v-model="f.method as string" dict="paymentMethods" :placeholder="t('orders.messages.refundMethod')" />
        <CampusSelect v-model="f.campusId as number" />
        <el-button type="primary" icon="Search" @click="uf.search">{{ t('common.search') }}</el-button>
        <el-button @click="uf.reset">{{ t('common.reset') }}</el-button>
        <el-button v-if="canRefund" @click="$router.push({path:'/orders/list',query:{q:f.q||undefined,campusId:auth.can('order.all') ? f.campusId||undefined : undefined}})">{{t('orders.ux.goRefund')}}</el-button>
      </div>
      <el-alert v-if="failed" type="error" :title="t('orders.ux.failed')" :closable="false" />
      <div v-else-if="isMobile" v-loading="loading" class="cards">
        <el-empty v-if="!rows.length && !loading" :description="t('orders.ux.empty')" />
        <div v-for="r in rows" :key="r.id" class="c-card" @click="open(r)">
          <div class="c-top">
            <b>
              {{ r.order?.student.name }}
            </b>
            <span class="muted">
              {{ r.order?.orderNo }}
            </span>
            <span class="spacer" />
            <b class="text-danger">
              {{ money(r.amount, r.currency) }}
            </b>
          </div>
          <div class="c-line">{{ fmtDate(r.refundedAt) }} · {{ r.method ?? '—' }} · {{ r.operator?.name ?? '—' }}</div>
          <div v-if="r.reason" class="c-line muted">{{ r.reason }}</div>
        </div>
      </div>
      <el-table v-else v-loading="loading" :data="rows" class="click-rows" @row-click="open">
        <el-table-column :label="t('orders.messages.refundDate')" width="100">
          <template #default="{ row }: any">
            {{ fmtDate(row.refundedAt) }}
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
        <el-table-column :label="t('orders.messages.amount')" width="145" align="right">
          <template #default="{ row }: any">
            <b class="text-danger">
              {{ money(row.amount, row.currency) }}
            </b>
          </template>
        </el-table-column>
        <el-table-column :label="t('orders.messages.method')" width="90">
          <template #default="{ row }: any">{{ dict.label('paymentMethods', row.method) }}</template>
        </el-table-column>
        <el-table-column prop="reason" :label="t('orders.messages.reason')" min-width="160" show-overflow-tooltip />
        <el-table-column :label="t('orders.messages.operator')" width="90"><template #default="{ row }: any">{{ row.operator?.name }}</template></el-table-column>
        <el-table-column :label="t('common.campus')" width="100"><template #default="{ row }: any">{{ row.order?.campus?.name }}</template></el-table-column>
        <template #empty><el-empty :description="t('orders.ux.empty')" /></template>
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
.click-rows,.cards { font-variant-numeric:tabular-nums }
.cards :is(.c-top,.o-top) { flex-wrap:wrap; overflow-wrap:anywhere }
.cards :is(.amt,.text-danger) { white-space:nowrap }

.click-rows :deep(.el-table__row) { cursor: pointer; }
.cards { display: grid; gap: 10px; min-height: 100px; }
.c-card { border: 1px solid var(--xh-border); border-radius: 10px; padding: 12px; display: grid; gap: 5px; }
.c-top { display: flex; gap: 8px; align-items: center; }
.c-top .spacer { flex: 1; }
.c-line { font-size: 13px; }
</style>
