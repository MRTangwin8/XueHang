<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 业绩排行：按销售统计新增客户、跟进、签约、订单、应收、实收；前三名在列表高亮 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { money, useIsMobile } from '@/utils/format'
import { tz } from '@/utils/time'
import { crmApi, moneyText, qNum, qStr, type Ranking, type RankingRow } from '../api'
import RangeBar from '../components/RangeBar.vue'

const { t } = useI18n()

const auth = useAuth()
const route = useRoute()
const router = useRouter()
const isMobile = useIsMobile()

const defRange = (): [string, string] => [tz().startOf('month').format('YYYY-MM-DD'), tz().format('YYYY-MM-DD')]
const range = ref<[string, string]>(defRange())
const campusId = ref<number | null | undefined>()
const data = ref<Ranking | null>(null)
const loading = ref(false)
const showCampus = computed(() => auth.can('*') || auth.me?.dataScope === 'ALL')

let request = 0
const failed = ref(false)
async function load() {
  const seq = ++request
  data.value = null
  failed.value = false
  loading.value = true
  try {
    const result = await crmApi.ranking({ from: range.value[0], to: range.value[1], campusId: campusId.value })
    if (seq === request) data.value = result
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}
watch(
  () => route.query,
  (q) => {
    if (route.name !== 'crm-ranking') return
    range.value = q.from && q.to ? [qStr(q.from), qStr(q.to)] : defRange()
    campusId.value = qNum(q.campusId)
    load()
  },
  { immediate: true },
)
function onChange() {
  ++request
  data.value = null
  const query: Record<string, string> = { from: range.value[0], to: range.value[1] }
  if (campusId.value) query.campusId = String(campusId.value)
  if (query.from === qStr(route.query.from) && query.to === qStr(route.query.to) && qStr(query.campusId) === qStr(route.query.campusId)) load()
  else router.replace({ query })
}

const m = (r: Record<string, number>) => moneyText(r, money)
const rate = (value: number | null) => value == null ? '—' : `${value}%`
const rowClass = ({ row }: { row: RankingRow }) => (row.rank <= 3 ? `top top-${row.rank}` : '')
</script>

<template>
  <div class="page">
    <RangeBar v-model:range="range" v-model:campus-id="campusId" :show-campus="showCampus" class="page-card" @change="onChange" />
    <p class="muted">{{ t('crm.messages.rankingFormula') }}</p>

    <el-button v-if="failed" @click="load">{{ t('crm.messages.retryLoad') }}</el-button>
    <div v-loading="loading" style="min-height:80px">
      <template v-if="data">
        <div class="page-card">
          <h3 class="page-title">{{ t('crm.messages.leaderboard') }} <span class="muted" style="font-weight: 400">{{ data.from }} ~ {{ data.to }}</span></h3>
          <div class="kv"><b>{{ t('crm.messages.total') }}</b>
            <span>{{ t('crm.messages.newCustomers') }} {{ data.total.newCustomers }}</span>
            <span>{{ t('crm.messages.followUps') }} {{ data.total.followUps }}</span>
            <span>{{ t('crm.messages.signed') }} {{ data.total.signed }}</span>
            <span>{{ t('crm.messages.conversionRate') }} {{ rate(data.total.conversionRate) }}</span>
            <span>{{ t('crm.messages.orders') }} {{ data.total.orders }}</span>
            <span>{{ t('crm.messages.totalReceivable') }} {{ m(data.total.payable) }}</span>
            <span>{{ t('crm.messages.totalReceived') }} {{ m(data.total.paid) }}</span>
          </div>
          <p class="muted">{{ t('crm.messages.rankingExplanation') }} {{ t('crm.messages.attributedOnly') }}</p>

          <div v-if="isMobile" class="cards">
            <el-empty v-if="!data.items.length" :description="t('common.noData')" />
            <div v-for="r in data.items" :key="r.userId" class="card" :class="{ top: r.rank <= 3 }">
              <div class="card-head">
                <span class="rank" :class="`r${r.rank}`">{{ r.rank }}</span>
                <b>{{ r.name }}</b>
                <span class="muted">{{ r.campusName }}</span>
              </div>
              <div class="kv">
                <span>{{ t('common.add') }} <b>{{ r.newCustomers }}</b></span>
                <span>{{ t('crm.messages.followUps') }} <b>{{ r.followUps }}</b></span>
                <span>{{ t('crm.messages.signed') }} <b>{{ r.signed }}</b></span>
                <span>{{ t('crm.messages.conversionRate') }} <b>{{ rate(r.conversionRate) }}</b></span>
                <span>{{ t('crm.messages.orders') }} <b>{{ r.orders }}</b></span>
              </div>
              <div class="kv"><span>{{ t('crm.messages.receivableText', { v1: m(r.payable) }) }}</span><span>{{ t('crm.messages.received') }} <b class="paid">{{
                  m(r.paid)
              }}</b></span></div>
            </div>
          </div>

          <el-table
            v-else
            :data="data.items"
            :row-class-name="rowClass"
          >
            <el-table-column :label="t('crm.messages.rank')" width="70" align="center">
              <template #default="{ row }: any">
                <span class="rank" :class="`r${row.rank}`">{{ row.rank }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="t('crm.messages.salesRepresentative')" min-width="130">
              <template #default="{ row }: any">
                <b>{{ row.name }}</b>
                <div class="muted">{{ row.staffNo }}{{ row.campusName ? ` · ${row.campusName}` : '' }}</div>
              </template>
            </el-table-column>
            <el-table-column :label="t('crm.messages.newCustomers')" prop="newCustomers" width="90" align="center" />
            <el-table-column :label="t('crm.messages.followUpCount')" prop="followUps" width="80" align="center" />
            <el-table-column :label="t('crm.messages.signedCount')" prop="signed" width="80" align="center" />
            <el-table-column :label="t('crm.messages.conversionRate')" width="90" align="center">
              <template #default="{ row }: any">{{ rate(row.conversionRate) }}</template>
            </el-table-column>
            <el-table-column :label="t('crm.messages.orderCount')" prop="orders" width="80" align="center" />
            <el-table-column :label="t('crm.messages.totalReceivable')" min-width="130" align="right">
              <template #default="{ row }: any">{{ m(row.payable) }}</template>
            </el-table-column>
            <el-table-column :label="t('crm.messages.totalReceived')" min-width="130" align="right">
              <template #default="{ row }: any"><b class="paid">{{ m(row.paid) }}</b></template>
            </el-table-column>
            <template #empty><el-empty :description="t('common.noData')" :image-size="64" /></template>
          </el-table>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.rank {
  display: inline-flex; width: 26px; height: 26px; border-radius: 50%; align-items: center; justify-content: center;
  font-weight: 700; font-size: 13px; background: #f1f3f9; color: var(--xh-text-2);
}
.rank.r1 { background: #f59e0b; color: #fff; }
.rank.r2 { background: #94a3b8; color: #fff; }
.rank.r3 { background: #c2410c; color: #fff; }
:deep(.top-1) td { background: #fffbeb !important; }
:deep(.top-2) td { background: #f8fafc !important; }
:deep(.top-3) td { background: #fff7ed !important; }
.paid { color: var(--xh-primary); }
.note { margin: 10px 0 0; }
.cards { display: flex; flex-direction: column; gap: 10px; }
.card { border: 1px solid var(--xh-border); border-radius: 12px; padding: 12px 14px; }
.card.top { border-color: #f5d97a; background: #fffdf3; }
.card-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.kv { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13px; color: var(--xh-text-2); margin-top: 2px; }
.kv b { color: var(--xh-text); }
.kv, .card-head { overflow-wrap: anywhere; flex-wrap: wrap; }
</style>
