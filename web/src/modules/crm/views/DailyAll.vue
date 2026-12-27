<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 业务日报：查看全员日报，按人 / 日期筛选，点开即标记已读 */
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import CampusSelect from '@/components/CampusSelect.vue'
import UserSelect from '@/components/UserSelect.vue'
import { useAuth } from '@/stores/auth'
import { useIsMobile } from '@/utils/format'
import { fmtDate, fmtDateTime, today, tz } from '@/utils/time'
import { crmApi, qNum, qStr, type DailyReport } from '../api'
import DailyView from '../components/DailyView.vue'

const { t } = useI18n()

const auth = useAuth()
const route = useRoute()
const router = useRouter()
const isMobile = useIsMobile()

const f = reactive({ userId: undefined as number | undefined | null, range: null as [string, string] | null, mode: 'submitted', campusId: undefined as number | null | undefined })
const page = ref(1)
const pageSize = ref(20)
const items = ref<DailyReport[]>([])
const total = ref(0)
const unread = ref(0)
const loading = ref(false)
const current = ref<DailyReport | null>(null)
const open = ref(false)

const failed = ref(false)
const submitted = ref(0), missing = ref<number | null>(null)
const people = ref<NonNullable<DailyReport['user']>[]>([])
const reading = ref(false)
const nextUnread = computed(() => items.value.find(d => !d.readAt && d.id !== current.value?.id && d.userId !== auth.me?.id))
function pick(day: string) {
  f.range = [day, day]
  search()
}
let request = 0
async function load() {
  const seq = ++request
  loading.value = true
  failed.value = false
  try {
    const r = await crmApi.dailyAll({
      userId: f.userId,
      from: f.range?.[0],
      to: f.range?.[1],
      campusId: f.campusId,
      unread: f.mode === 'unread' ? 1 : undefined,
      missing: f.mode === 'notSubmitted' ? 1 : undefined,
      page: page.value,
      pageSize: pageSize.value,
    })
    if (seq !== request) return
    const last = Math.max(1, Math.ceil(r.total / pageSize.value))
    if (page.value > last) return onPage(last)
    items.value = r.items
    total.value = r.total
    unread.value = r.unread
    submitted.value = r.submitted
    missing.value = r.missing
    people.value = r.people
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}

watch(
  () => route.query,
  (q) => {
    if (route.name !== 'crm-daily-all') return
    f.userId = qNum(q.userId)
    f.range = q.from && q.to ? [qStr(q.from), qStr(q.to)] : q.all === '1' ? null : [today(), today()]
    f.campusId = qNum(q.campusId)
    f.mode = q.unread === '1' ? 'unread' : q.missing === '1' && f.range && f.range[0] === f.range[1] ? 'notSubmitted' : 'submitted'
    page.value = qNum(q.page) ?? 1
    pageSize.value = qNum(q.pageSize) ?? 20
    load()
  },
  { immediate: true },
)

function syncQuery() {
  const query: Record<string, string> = {}
  if (f.userId) query.userId = String(f.userId)
  if (f.range) Object.assign(query, { from: f.range[0], to: f.range[1] })
  else query.all = '1'
  if (f.campusId) query.campusId = String(f.campusId)
  if (f.mode === 'unread') query.unread = '1'
  if (f.mode === 'notSubmitted' && f.range && f.range[0] === f.range[1]) query.missing = '1'
  if (page.value > 1) query.page = String(page.value)
  if (pageSize.value !== 20) query.pageSize = String(pageSize.value)
  const same = JSON.stringify(Object.entries(query).sort()) === JSON.stringify(Object.entries(route.query).map(([k, v]) => [k, qStr(v)]).sort())
  if (same) load()
  else router.replace({ query })
}
function search() {
  page.value = 1
  syncQuery()
}
function onPage(p: number) {
  page.value = p
  syncQuery()
}
function onSize(s: number) {
  pageSize.value = s
  page.value = 1
  syncQuery()
}

async function view(d: DailyReport) {
  if (reading.value) return
  current.value = d
  open.value = true
  if (!auth.me?.readOnly && !d.readAt && d.userId !== auth.me?.id) {
    reading.value = true
    const seq = request
    try {
      await crmApi.readDaily(d.id, d.updatedAt)
    } catch {
      if (current.value === d) open.value = false
      await load()
      return
    } finally {
      reading.value = false
    }
    if (seq !== request) return
    d.readAt = new Date().toISOString()
    d.readByName = auth.me?.name ?? null
    if (f.mode === 'unread') await load()
    else unread.value = Math.max(0, unread.value - 1)
  }
}

const snippet = (s: string, n = 60) => (s.length > n ? s.slice(0, n) + '…' : s)
const weekday = (d: string) => tz(d).format('ddd')
const rowClass = ({ row }: { row: DailyReport }) => (row.readAt ? '' : 'row-unread')
</script>

<template>
  <div class="page">
    <div class="page-card">
      <div class="toolbar">
        <el-button-group>
          <el-button @click="pick(today())">{{ t('common.today') }}</el-button>
          <el-button @click="pick(tz().subtract(1, 'day').format('YYYY-MM-DD'))">{{ t('crm.messages.yesterday') }}</el-button>
        </el-button-group>
        <CampusSelect v-model="f.campusId" @change="search" />
        <UserSelect v-model="f.userId" :placeholder="t('crm.messages.allStaff')" @change="search" />
        <el-date-picker
          v-model="f.range"
          type="daterange"
          value-format="YYYY-MM-DD"
          :range-separator="t('common.to')"
          :start-placeholder="t('common.startDate')"
          :end-placeholder="t('common.endDate')"
          style="width: 260px; flex-grow: 0"
          @change="search"
        />
      </div>
      <el-radio-group v-model="f.mode" class="modes" @change="search">
        <el-radio-button value="submitted">{{ t('crm.messages.submitted') }} {{ loading || failed ? '…' : submitted }}</el-radio-button>
        <el-radio-button v-if="f.range && f.range[0] === f.range[1]" value="notSubmitted">{{ t('crm.messages.notSubmitted') }} {{ loading || failed ? '…' : missing }}</el-radio-button>
        <el-radio-button value="unread">{{ t('crm.messages.unread') }} {{ loading || failed ? '…' : unread }}</el-radio-button>
      </el-radio-group>
      <div v-loading="loading" style="min-height:80px">
      <el-button v-if="failed" @click="load">{{ t('crm.messages.retryLoad') }}</el-button>
      <template v-else-if="!loading">
      <div v-if="f.mode === 'notSubmitted'" class="cards">
        <p class="muted">{{ t('crm.messages.missingScope') }}</p>
        <el-empty v-if="!people.length" :description="t('crm.messages.allSubmitted')" />
        <div v-for="u in people" :key="u.id" class="card-head">
          <b>{{ u.name }}</b> {{ u.staffNo }} · {{ u.campus?.name }} <el-tag type="warning">{{ t('crm.messages.notSubmitted') }}</el-tag>
        </div>
      </div>
      <el-empty v-else-if="!items.length" :description="t(f.mode === 'unread' ? 'crm.messages.noUnreadReports' : 'crm.messages.noDailyReports')" :image-size="80">
        <el-button v-if="f.mode === 'submitted' && missing && f.range && f.range[0] === f.range[1]" class="view-missing" @click="f.mode = 'notSubmitted'; search()">{{ t('crm.messages.viewMissing', { n: missing }) }}</el-button>
      </el-empty>
      <div v-else-if="isMobile" class="cards">
        <div v-for="d in items" :key="d.id" class="card" :class="{ unread: !d.readAt }" @click="view(d)">
          <div class="card-head">
            <span v-if="!d.readAt" class="dot" />
            <b>{{ d.user?.name }}</b> {{ d.user?.campus?.name }}
            <el-tag size="small">{{ t(d.readAt ? 'crm.messages.read' : 'crm.messages.unread') }}</el-tag>
            <span class="muted">{{ fmtDate(d.reportDate) }} {{ weekday(d.reportDate) }}</span>
          </div>
          <div class="card-body">{{ snippet(d.works, 80) }}</div>
          <div class="muted">{{ t('crm.messages.dailyCustomerSummary', { v1: d.newCustomers, v2: d.visits }) }}</div>
        </div>
      </div>

      <el-table v-else v-loading="loading" :data="items" row-key="id" :row-class-name="rowClass" @row-click="view">
        <el-table-column :label="t('crm.messages.date')" width="164">
          <template #default="{ row }: any">
            {{ fmtDate(row.reportDate) }} <span class="muted">{{ weekday(row.reportDate) }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('crm.messages.staffMember')" width="140">
          <template #default="{ row }: any">
            <div><span v-if="!row.readAt" class="dot" />{{ row.user?.name }}</div>
            <div class="muted">{{ row.user?.campus?.name }}</div>
          </template>
        </el-table-column>
        <el-table-column :label="t('crm.messages.todayWork')" min-width="260">
          <template #default="{ row }: any">{{ snippet(row.works) }}
            <div v-if="row.newCustomers || row.visits" class="muted">{{ t('crm.messages.dailyCustomerSummary', { v1: row.newCustomers, v2: row.visits }) }}</div>
          </template>
        </el-table-column>
        <el-table-column :label="t('crm.messages.submittedAt')" width="140">
          <template #default="{ row }: any">{{ fmtDateTime(row.createdAt) }}<div v-if="row.updatedAt !== row.createdAt" class="muted">{{ t('crm.messages.updatedText', { v1: fmtDateTime(row.updatedAt) }) }}</div></template>
        </el-table-column>
        <el-table-column :label="t('common.status')" width="120">
          <template #default="{ row }: any">
            <el-tag v-if="row.readAt" size="small" type="info">{{ t('crm.messages.read') }}</el-tag>
            <el-tag v-else size="small" type="danger" effect="plain">{{ t('crm.messages.unread') }}</el-tag>
          </template>
        </el-table-column>
      </el-table>

      <div v-if="total" class="pager">
        <el-pagination
          :pager-count="5"
          :current-page="page"
          :page-size="pageSize"
          :total="total"
          :page-sizes="[20, 50, 100]"
          :layout="isMobile ? 'total, prev, pager, next' : 'total, sizes, prev, pager, next'"
          background
          @current-change="onPage"
          @size-change="onSize"
        />
      </div>
      </template>
      </div>
    </div>

    <el-drawer
      v-model="open"
      :size="isMobile ? '100%' : '520px'"
      :title="current ? t('crm.messages.staffDailyReportTitle', { v1: current.user?.name, v2: fmtDate(current.reportDate) }) : t('crm.messages.dailyReport')"
      append-to-body
    >
      <template v-if="current">
        <p class="muted" style="margin-top: 0">{{ t('crm.messages.submittedText', { v1: fmtDateTime(current.createdAt) }) }}<template
          v-if="current.updatedAt !== current.createdAt"
        >{{
            t('crm.messages.updatedSuffix', { v1: fmtDateTime(current.updatedAt) })
        }}</template></p>
        <DailyView :key="current.id" :report="current" />
        <p v-if="current.readAt" class="muted">{{ t('crm.messages.readByAt', { v1: current.readByName, v2: fmtDateTime(current.readAt) }) }}</p>
      </template>
      <template #footer>
        <el-button v-if="nextUnread && !auth.me?.readOnly && !failed" type="primary" :disabled="loading || reading" style="min-height:44px" @click="view(nextUnread)">{{ t('crm.messages.nextUnread') }}</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--el-color-danger); margin-right: 6px; vertical-align: middle; }
:deep(.row-unread) td { font-weight: 600; }
:deep(.el-table__row) { cursor: pointer; }
.cards { display: flex; flex-direction: column; gap: 10px; min-height: 80px; }
.card { border: 1px solid var(--xh-border); border-radius: 12px; padding: 12px 14px; background: #fff; box-shadow: var(--xh-shadow); }
.card.unread { border-left: 3px solid var(--el-color-danger); }
.modes { margin-bottom: 14px; flex-wrap: wrap; }
.view-missing { max-width: 100%; white-space: normal; min-height: 44px; height: auto; }
.card-head { flex-wrap: wrap; display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.card-body { white-space: pre-wrap; line-height: 1.6; margin-bottom: 4px; }
@media (max-width: 767px) {
  .toolbar > .el-button-group, .toolbar > :nth-child(2) { flex: 1 1 44%; min-width: 0; }
  .toolbar .el-button, .modes :deep(.el-radio-button__inner) { min-height: 44px; padding: 12px 8px; }
  .cards { overflow-wrap: anywhere; }
}
</style>
