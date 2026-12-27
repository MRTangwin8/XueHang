<script setup lang="ts">
/** 学员预警：担当老师 / 教务范围内未解除的预警；可筛选、查看联系方式、标记已知悉（7 天不再提醒） */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { useDict } from '@/stores/dict'
import { useIsMobile } from '@/utils/format'
import { fmtDate, fmtDateTime, tz } from '@/utils/time'
import { ALERT_KINDS, learningApi, type AlertKind, type AlertRow } from '../api'
import AlertText from '../components/AlertText.vue'

const { t } = useI18n()
const dict = useDict()
const isMobile = useIsMobile()

const { query } = useRoute()
const router = useRouter()
const q = reactive({
  status: (query.status === 'acked' || query.status === 'all' ? query.status : 'open') as 'open' | 'acked' | 'all',
  kind: (ALERT_KINDS.find(k => k === query.kind) ?? '') as AlertKind | '', mine: query.mine === '1', q: String(query.q ?? ''),
})
const filtered = computed(() => !!(q.q.trim() || q.kind || q.mine || q.status !== 'open'))
const failed = ref(false)
const rows = ref<AlertRow[]>([])
const counts = ref({ open: 0, acked: 0 })
const enabled = ref(true)
const loading = ref(false)
const page = ref(Math.max(1, Number(query.page) || 1))
const pageSize = 50
const total = computed(() => q.status === 'all' ? counts.value.open + counts.value.acked : counts.value[q.status])
let request = 0
async function load() {
  const seq = ++request
  router.replace({ query: { status: q.status === 'open' ? undefined : q.status, kind: q.kind || undefined, mine: q.mine ? '1' : undefined, q: q.q.trim() || undefined, page: page.value > 1 ? page.value : undefined } })
  loading.value = true
  try {
    const r = await learningApi.alerts({ page: page.value, pageSize, status: q.status, kind: q.kind || undefined, mine: q.mine || undefined, q: q.q.trim() || undefined })
    if (seq !== request) return
    failed.value = false
    rows.value = r.rows
    counts.value = r.counts
    enabled.value = r.enabled
    if (page.value > 1 && !r.rows.length) {
      page.value = Math.max(1, Math.ceil(total.value / pageSize))
      await load()
    }
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}
onMounted(load)
function filterChanged() {
  page.value = 1
  load()
}
let timer: ReturnType<typeof setTimeout> | undefined
watch(() => [q.status, q.kind, q.mine, q.q], (values, old) => {
  request++
  clearTimeout(timer)
  if (values[3] !== old[3] && q.q) timer = setTimeout(filterChanged, 300)
  else filterChanged()
})
onBeforeUnmount(() => { clearTimeout(timer); request++ })

const KIND_TYPE: Record<AlertKind, 'danger' | 'warning' | 'info'> = { ABSENCE: 'danger', HOMEWORK: 'warning', LOW_RATE: 'info' }
const rules = computed(() => dict.rules)

// ---------------- 已知悉 ----------------
const ackRow = ref<AlertRow | null>(null)
const ackNote = ref('')
const acking = ref(false)
function openAck(r: AlertRow) {
  ackRow.value = r
  ackNote.value = ''
}
async function doAck() {
  if (!ackRow.value) return
  acking.value = true
  try {
    await learningApi.ack(ackRow.value.id, ackNote.value.trim())
    ElMessage.success(t('learning.alerts.ackDone'))
    ackRow.value = null
    await load()
  } finally {
    acking.value = false
  }
}
const ackText = (r: AlertRow) => (r.ackAt ? t('learning.alerts.ackedBy', { name: r.ackBy ?? '—', time: fmtDateTime(r.ackAt) }) : '')
</script>

<template>
  <div class="page">
    <div class="page-card head">
      <div>
        <h2>{{ t('learning.alerts.title') }}</h2>
        <div class="muted">{{ t('learning.alerts.summary') }}</div>
      </div>
      <el-button icon="Refresh" @click="load">{{ t('common.refresh') }}</el-button>
    </div>

    <el-alert v-if="!enabled" type="info" :closable="false" show-icon :title="t('learning.alerts.disabled')" />

    <div class="page-card">
      <div class="filters">
        <el-radio-group v-model="q.status">
          <el-radio-button value="open">{{ t('learning.alerts.open') }} {{ counts.open }}</el-radio-button>
          <el-radio-button value="acked">{{ t('learning.alerts.acked') }} {{ counts.acked }}</el-radio-button>
          <el-radio-button value="all">{{ t('learning.alerts.all') }}</el-radio-button>
        </el-radio-group>
        <el-select v-model="q.kind" clearable :placeholder="t('learning.alerts.allKinds')" style="width: 150px">
          <el-option v-for="k in ALERT_KINDS" :key="k" :label="t(`learning.kind.${k}`)" :value="k" />
        </el-select>
        <el-input v-model="q.q" clearable prefix-icon="Search" :placeholder="t('learning.alerts.search')" style="width: 180px" />
        <el-checkbox v-model="q.mine">{{ t('learning.alerts.mine') }}</el-checkbox>
      </div>

      <div v-loading="loading">
        <el-alert v-if="failed" type="error" :closable="false" :title="t('learning.alerts.loadFailed')" />
        <el-empty v-else-if="!rows.length && !loading" :description="t(filtered ? 'learning.alerts.noMatch' : 'learning.alerts.empty')">
          <el-button v-if="filtered" @click="Object.assign(q, { status: 'open', kind: '', mine: false, q: '' })">{{ t('learning.alerts.clear') }}</el-button>
        </el-empty>
        <!-- 手机：卡片 -->
        <template v-else-if="isMobile">
          <div v-for="r in rows" :key="r.id" class="card">
            <div class="card-head">
              <router-link :to="`/students/${r.student.id}?tab=learning`" class="name">{{ r.student.name }}</router-link>
              <span class="muted small">{{ r.student.studentNo }}</span>
              <span class="spacer" />
              <el-tag :type="KIND_TYPE[r.kind]" size="small">{{ t(`learning.kind.${r.kind}`) }}</el-tag>
            </div>
            <AlertText :alert="r" class="detail" />
            <div class="muted small">
              {{ t('learning.alerts.teacher') }}：{{ r.student.mainTeacher?.name ?? '—' }} · {{ t('learning.alerts.firstAt') }} {{ fmtDate(r.firstAt) }}
            </div>
            <div v-if="r.ackAt" class="muted small">{{ ackText(r) }}<span v-if="r.ackNote">：{{ r.ackNote }}</span></div>
            <div v-if="r.snoozed && r.snoozeUntil" class="small">{{ t('learning.alerts.snoozeUntil', { time: fmtDateTime(r.snoozeUntil) }) }}</div>
            <div class="card-actions">
              <router-link :to="`/students/${r.student.id}?tab=learning`">{{ t('learning.alerts.view') }}</router-link>
              <el-popover trigger="click" width="260">
                <template #reference><el-button size="small" icon="Phone">{{ t('learning.alerts.contact') }}</el-button></template>
                <div class="contact">
                  <div v-if="r.student.phone" class="ci"><el-icon><Phone /></el-icon><a :href="`tel:${r.student.phone}`">{{ r.student.phone }}</a></div>
                  <div v-if="r.student.email" class="ci"><el-icon><Message /></el-icon>{{ r.student.email }}</div>
                  <div v-if="r.student.wechat" class="ci"><el-icon><ChatDotRound /></el-icon>{{ r.student.wechat }}</div>
                  <div v-if="r.student.emergencyName || r.student.emergencyPhone" class="muted">
                    {{ t('learning.alerts.emergency') }}：{{ r.student.emergencyName }} {{ r.student.emergencyRelation }} {{ r.student.emergencyPhone }}
                  </div>
                </div>
              </el-popover>
              <el-button v-if="!r.snoozed" size="small" type="primary" plain @click="openAck(r)">{{ t('learning.alerts.pause') }}</el-button>
            </div>
          </div>
        </template>
        <!-- 电脑：表格 -->
        <el-table v-else-if="rows.length" :data="rows" size="small">
          <el-table-column :label="t('learning.alerts.student')" width="150">
            <template #default="{ row }: any">
              <router-link :to="`/students/${row.student.id}?tab=learning`" class="name">{{ row.student.name }}</router-link>
              <div class="muted small">{{ row.student.studentNo }}</div>
            </template>
          </el-table-column>
          <el-table-column :label="t('learning.alerts.kind')" width="100">
            <template #default="{ row }: any"><el-tag :type="KIND_TYPE[row.kind as AlertKind]" size="small">{{ t(`learning.kind.${row.kind}`) }}</el-tag></template>
          </el-table-column>
          <el-table-column :label="t('learning.alerts.detail')" min-width="280">
            <template #default="{ row }: any"><AlertText :alert="row as AlertRow" /></template>
          </el-table-column>
          <el-table-column :label="t('learning.alerts.teacher')" width="100">
            <template #default="{ row }: any">{{ row.student.mainTeacher?.name ?? '—' }}</template>
          </el-table-column>
          <el-table-column :label="t('learning.alerts.firstAt')" width="110">
            <template #default="{ row }: any">{{ fmtDate(row.firstAt) }}</template>
          </el-table-column>
          <el-table-column :label="t('learning.alerts.state')" min-width="150">
            <template #default="{ row }: any">
              <template v-if="row.ackAt">
                <div class="small">{{ ackText(row as AlertRow) }}</div>
                <div v-if="row.ackNote" class="small note">{{ row.ackNote }}</div>
                <div v-if="row.snoozed" class="muted small">{{ t('learning.alerts.snoozeUntil', { time: tz(row.snoozeUntil).format('MM-DD HH:mm') }) }}</div>
              </template>
              <span v-else class="muted">—</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('common.operation')" width="280" fixed="right" class-name="alert-actions">
            <template #default="{ row }: any">
              <el-popover trigger="click" width="260">
                <template #reference><el-button link type="primary">{{ t('learning.alerts.contact') }}</el-button></template>
                <div class="contact">
                  <div v-if="row.student.phone" class="ci"><el-icon><Phone /></el-icon><a :href="`tel:${row.student.phone}`">{{ row.student.phone }}</a></div>
                  <div v-if="row.student.email" class="ci"><el-icon><Message /></el-icon>{{ row.student.email }}</div>
                  <div v-if="row.student.wechat" class="ci"><el-icon><ChatDotRound /></el-icon>{{ row.student.wechat }}</div>
                  <div v-if="row.student.emergencyName || row.student.emergencyPhone" class="muted">
                    {{ t('learning.alerts.emergency') }}：{{ row.student.emergencyName }} {{ row.student.emergencyRelation }} {{ row.student.emergencyPhone }}
                  </div>
                  <div v-if="!row.student.phone && !row.student.email && !row.student.wechat && !row.student.emergencyPhone" class="muted">—</div>
                </div>
              </el-popover>
              <el-button v-if="!row.snoozed" link type="primary" @click="openAck(row as AlertRow)">{{ t('learning.alerts.pause') }}</el-button>
              <router-link :to="`/students/${row.student.id}?tab=learning`" class="el-button el-button--primary is-link link">{{ t('learning.alerts.view') }}</router-link>
            </template>
          </el-table-column>
        </el-table>
        <div v-if="!failed && total > pageSize" class="pager">
          <el-pagination v-model:current-page="page" :page-size="pageSize" :total="total" layout="prev, pager, next" :pager-count="5" @current-change="load" />
        </div>
      </div>

      <div v-if="rules" class="rules muted small">
        <b>{{ t('learning.alerts.rules') }}</b>：{{ t('learning.alerts.rulesText', { absence: rules.alertAbsenceStreak, overdue: rules.alertOverdueCount, days: rules.alertWindowDays,
          rate: rules.alertLowRate, min: rules.alertLowRateMin }) }}
        <template v-if="!rules.alertLowRate">（{{ t('learning.alerts.lowRateOff') }}）</template>
      </div>
    </div>

    <el-dialog :model-value="!!ackRow" :title="t('learning.alerts.ackTitle')" width="min(460px, 94vw)" @close="ackRow = null">
      <template v-if="ackRow">
        <p><b>{{ ackRow.student.name }}</b> · {{ t(`learning.kind.${ackRow.kind}`) }}</p>
        <AlertText :alert="ackRow" />
        <p class="muted small">{{ t('learning.alerts.ackHint') }}</p>
        <el-input v-model="ackNote" type="textarea" :rows="2" maxlength="200" show-word-limit :placeholder="t('learning.alerts.ackNote')" />
      </template>
      <template #footer>
        <el-button @click="ackRow = null">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="acking" @click="doAck">{{ t('learning.alerts.ack') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 12px; }
.head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.head h2 { margin: 0 0 4px; font-size: 20px; }
.filters { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 12px; }
.name { font-weight: 600; color: var(--xh-primary); text-decoration: none; }
.small { font-size: 12px; }
.note { color: var(--xh-text-2); }
.link { text-decoration: none; margin-left: 12px; }
:deep(.alert-actions .el-button) { white-space: normal; height: auto; }
.contact { display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
.ci { display: flex; align-items: center; gap: 6px; }
.rules { margin-top: 14px; line-height: 1.7; }
.card { border: 1px solid var(--xh-border); border-radius: 10px; padding: 12px; margin-bottom: 10px; display: flex; flex-direction: column; gap: 6px; }
.card-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; overflow-wrap: anywhere; }
.card-head .spacer { flex: 1; }
.card-actions { display: flex; gap: 8px; margin-top: 4px; flex-wrap: wrap; align-items: center; }
.card-actions > * { display: inline-flex; align-items: center; min-height: 44px; height: auto; margin: 0; white-space: normal; }
.detail { font-size: 13px; }
</style>
