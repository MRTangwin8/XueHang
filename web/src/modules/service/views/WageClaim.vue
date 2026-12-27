<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import WageCard from './WageCard.vue'
import DictSelect from '@/components/DictSelect.vue'
import DictTag from '@/components/DictTag.vue'
import { fmtDate, fmtTime, toApi, tz } from '@/utils/time'
import { hours, wageMoney, useDialogWidth, useIsMobile } from '@/utils/format'
import { wageApi, type WageClaim } from '../api'
import { originalSubmission, requestId } from '@/modules/orders/charges'
import { api } from '@/api/http'

const { t: tr } = useI18n()
const route = useRoute()
const router = useRouter()
const mobile = useIsMobile()
const width = useDialogWidth('720px')
const month = ref(String(route.query.month || tz().format('YYYY-MM')))
const items = ref<WageClaim[]>([])
const summary = ref<any>({})
const defaults = ref<any>({})
const loading = ref(false)
const failed = ref(false)
const claiming = ref(false)
const editable = (row: WageClaim) => ['PENDING', 'REJECTED'].includes(row.status) && (row.source ?? 'MANUAL') === 'MANUAL'
const show = ref(false)
const editing = ref<WageClaim | null>(null)
const feeEdited = ref(false)
const suggestedFee = ref<number>()
const feeLoading = ref(false)
const saving = ref(false)
let submissionId = ''
const original = ref<ReturnType<typeof originalSubmission>>()
const previousClaim = ref<WageClaim>()
let feeRequest = 0
const form = reactive<any>({
  workDate: tz().format('YYYY-MM-DD'),
  start: '',
  end: '',
  category: '',
  hours: 0,
  hourlyRate: null,
  transportFee: null,
  fromStation: '',
  toStation: '',
  content: ''
})
let request = 0
async function load() {
  const id = ++request
  loading.value = true
  failed.value = false
  items.value = []
  summary.value = {}
  defaults.value = {}
  try {
    const r = await wageApi.mine(month.value)
    if (id !== request) return
    items.value = r.items
    summary.value = r.summary
    defaults.value = r.defaults
  } catch {
    if (id === request) failed.value = true
  } finally {
    if (id === request) loading.value = false
  }
}
function sync() {
  router.replace({ query: { month: month.value } })
  load()
}
async function refreshFee() {
  const id = ++feeRequest
  suggestedFee.value = undefined
  feeLoading.value = false
  if (!form.workDate || editing.value) return
  feeLoading.value = true
  try {
    const result = await wageApi.transport(toApi(form.workDate))
    if (id !== feeRequest || editing.value) return
    suggestedFee.value = result.transportFee
    if (!feeEdited.value) form.transportFee = result.transportFee
  } finally {
    if (id === feeRequest) feeLoading.value = false
  }
}
watch(() => form.workDate, () => { if (show.value && !editing.value) void refreshFee() }, { flush: 'sync' })
function open(c?: WageClaim) {
  original.value = previousClaim.value = undefined
  submissionId = c ? '' : requestId()
  feeEdited.value = false
  editing.value = c || null
  Object.assign(form, c ? {
    workDate: fmtDate(c.workDate),
    start: fmtTime(c.startAt),
    end: fmtTime(c.endAt),
    category: c.category,
    hours: c.hours,
    hourlyRate: c.hourlyRate,
    transportFee: c.transportFee,
    fromStation: c.fromStation || '',
    toStation: c.toStation || '',
    content: c.content
  } : {
    workDate: tz().format('YYYY-MM-DD'),
    start: '',
    end: '',
    category: '',
    hours: 0,
    hourlyRate: defaults.value.hourlyRate,
    transportFee: null,
    fromStation: '',
    toStation: '',
    content: ''
  })
  show.value = true
  void refreshFee()
}
async function save() {
  if (saving.value || feeLoading.value) return
  saving.value = true
  try {
    if (!editing.value && suggestedFee.value === undefined) return await refreshFee()
    await submit()
  } catch (err: any) {
    const previous = !editing.value && originalSubmission(err)
    if (previous) {
      original.value = previous
      previousClaim.value = undefined
      submissionId = requestId()
      feeEdited.value = true
      await Promise.all([load(), refreshFee()])
      const row = items.value.find(r => r.id === previous.id) ?? await api.get<WageClaim>(`/service/wage/mine/${previous.id}`)
      if (original.value?.id === previous.id) previousClaim.value = row
      return
    }
    if (!editing.value && err.response?.status === 409) await refreshFee()
    throw err
  } finally {
    saving.value = false
  }
}
async function submit() {
  const old = editing.value
  const sameDay = old && form.workDate === fmtDate(old.workDate)
  const body = {
    workDate: sameDay ? old.workDate : toApi(form.workDate),
    startAt: sameDay && form.start === fmtTime(old.startAt) ? old.startAt : form.start ? toApi(form.workDate, form.start) : undefined,
    endAt: sameDay && form.end === fmtTime(old.endAt) ? old.endAt : form.end ? toApi(form.workDate, form.end) : undefined,
    category: form.category,
    hours: Number(form.hours),
    updatedAt: editing.value?.updatedAt,
    hourlyRate: form.hourlyRate ?? null,
    transportFee: Number(form.transportFee || 0),
    suggestedFee: old ? undefined : suggestedFee.value,
    requestId: old ? undefined : submissionId,
    fromStation: form.fromStation,
    toStation: form.toStation,
    content: form.content
  }
  if (editing.value)
    editing.value = await wageApi.update(editing.value.id, body)
  else
    await wageApi.create(body)
  ElMessage.success(tr('common.saved'))
  show.value = false
  await load()
}
async function remove(c: WageClaim) {
  await ElMessageBox.confirm(tr('service.text.deleteThisPayClaim'), tr('service.text.confirmDeletion'), { type: 'warning' })
  await wageApi.remove(c.id, c.updatedAt)
  load()
}
async function oneClick() {
  if (claiming.value) return
  const selectedMonth = month.value
  const id = request
  claiming.value = true
  try {
    const sessions = await wageApi.mySessions(selectedMonth)
    if (id !== request || selectedMonth !== month.value) return
    const n = sessions.length ? (await wageApi.fromSessions({ month: selectedMonth, sessionIds: sessions.map(s => s.id) })).created : 0
    if (!n) ElMessage.info(tr('wage.noSessions'))
    else ElMessage.success(tr('wage.created', { month: selectedMonth, n }))
    if (sessions.length && month.value === selectedMonth) await load()
  } finally {
    claiming.value = false
  }
}
onMounted(load)
</script>

<template>
  <div class="page">
    <div class="page-card">
      <div class="toolbar">
        <el-date-picker v-model="month" type="month" value-format="YYYY-MM" :clearable="false" :disabled="claiming" @change="sync" />
        <el-button :disabled="claiming" @click="sync">{{ tr('common.refresh') }}</el-button>
      </div>
      <div v-if="loading" v-loading="true" style="min-height: 120px" />
      <el-empty v-else-if="failed" :description="tr('wage.loadFailed')">
        <el-button @click="load">{{ tr('service.text.retry') }}</el-button>
      </el-empty>
      <template v-else>
        <div class="stat-grid">
          <div class="stat">
            <div class="stat-label">{{ tr('service.text.claimsTotal') }}</div>
            <div class="stat-value">{{ wageMoney(summary.total ?? summary.amount) }}</div>
          </div>
          <div class="stat">
            <div class="stat-label">{{ tr('service.text.hoursWorked') }}</div>
            <div class="stat-value">{{ hours(summary.hours||0) }}</div>
          </div>
          <div class="stat">
            <div class="stat-label">{{ tr('service.text.travelExpenses') }}</div>
            <div class="stat-value">{{ wageMoney(summary.transport) }}</div>
          </div>
        </div>
        <div class="actions">
          <el-button type="primary" :loading="claiming" @click="oneClick">{{ tr('wage.fromSessions') }}</el-button>
          <el-button :disabled="claiming" @click="open()">{{ tr('wage.manual') }}</el-button>
        </div>
        <el-empty v-if="!items.length" :description="tr('wage.noClaims')" />
        <template v-else-if="mobile">
          <WageCard v-for="row in items" :key="row.id" :row="row">
            <template v-if="editable(row)">
              <el-button link type="primary" @click="open(row)">{{ tr('common.edit') }}</el-button>
              <el-button link type="danger" @click="remove(row)">{{ tr('common.delete') }}</el-button>
            </template>
          </WageCard>
        </template>
        <el-table v-else :data="items">
          <el-table-column :label="tr('service.text.date')" width="110">
            <template #default="{ row }: any">{{fmtDate(row.workDate)}}</template>
          </el-table-column>
          <el-table-column :label="tr('service.text.category')">
            <template #default="{ row }: any">
              <DictTag dict="wageCategories" :value="row.category" />
              <el-tag v-if="row.source === 'AUTO'" size="small" type="primary" effect="plain" disable-transitions class="src-tag">{{ tr('service.text.wageAuto') }}</el-tag>
              <el-tag v-else-if="row.source === 'ADJUST'" size="small" type="warning" effect="plain" disable-transitions class="src-tag">{{ tr('service.text.wageAdjust') }}</el-tag>
              <el-tooltip v-if="row.calcNote" :content="row.calcNote" placement="top"><el-icon class="calc-icon"><InfoFilled /></el-icon></el-tooltip>
            </template>
          </el-table-column>
          <el-table-column :label="tr('service.text.duration2')" width="90">
            <template #default="{ row }: any">{{ hours(row.hours) }}<div v-if="row.paidMinutes != null" class="muted">{{ tr('wage.paidMinutes', { n: row.paidMinutes }) }}</div></template>
          </el-table-column>
          <el-table-column :label="tr('service.text.amount')" width="110">
            <template #default="{ row }: any">{{wageMoney(row.amount+row.transportFee)}}</template>
          </el-table-column>
          <el-table-column :label="tr('common.status')" width="100">
            <template #default="{ row }: any">
              <DictTag dict="wageStatuses" :value="row.status" />
              <div v-if="row.reviewNote" class="muted">{{ row.reviewNote }}</div>
            </template>
          </el-table-column>
          <el-table-column :label="tr('common.operation')" width="130">
            <template #default="{ row }: any">
              <template v-if="editable(row)">
                <el-button link type="primary" @click="open(row)">{{ tr('common.edit') }}</el-button>
                <el-button link type="danger" @click="remove(row)">{{ tr('common.delete') }}</el-button>
              </template>
            </template>
          </el-table-column>
        </el-table>
      </template>
    </div>
    <el-dialog v-model="show" :width="width" :title="editing?tr('service.text.editPayClaim'):tr('service.text.newPayClaim')">
      <el-alert v-if="original" type="warning" :closable="false" :title="original.message">
        {{ tr('wage.claimId') }} #{{ original.id }}
        <WageCard v-if="previousClaim" :row="previousClaim">{{ previousClaim.content }}</WageCard>
      </el-alert>
      <el-form label-width="90px">
        <el-form-item :label="tr('service.text.workDate')">
          <el-date-picker v-model="form.workDate" value-format="YYYY-MM-DD" />
        </el-form-item>
        <el-form-item :label="tr('service.text.startEndTime')">
          <el-time-picker v-model="form.start" format="HH:mm" value-format="HH:mm" />
          <span>-</span>
          <el-time-picker v-model="form.end" format="HH:mm" value-format="HH:mm" />
        </el-form-item>
        <el-form-item :label="tr('service.text.category')">
          <DictSelect v-model="form.category" dict="wageCategories" />
        </el-form-item>
        <el-form-item :label="tr('service.text.duration2')">
          <el-input-number v-model="form.hours" :min="0" :step="0.5" />
        </el-form-item>
        <el-form-item :label="tr('service.text.hourlyRate')">
          <el-input-number v-model="form.hourlyRate" :min="0" />
        </el-form-item>
        <el-form-item :label="tr('service.text.travelExpenses')">
          <el-input-number v-model="form.transportFee" :min="0" @change="feeEdited=true" />
        </el-form-item>
        <el-form-item :label="tr('service.text.travelStations')">
          <el-input v-model="form.fromStation" :placeholder="tr('service.text.departureStation')" />
          <el-input v-model="form.toStation" :placeholder="tr('service.text.arrivalStation')" />
        </el-form-item>
        <el-form-item :label="tr('service.text.content')">
          <el-input v-model="form.content" type="textarea" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="show=false">{{ tr('common.cancel') }}</el-button>
        <el-button type="primary" :loading="saving || feeLoading" :disabled="!form.workDate" @click="save">{{ tr(!editing && suggestedFee === undefined && !feeLoading ? 'service.text.retry' : 'common.save') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
.actions .el-button { margin: 0; }
@media (max-width: 767px) {
  .toolbar { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
  .toolbar :deep(.el-date-editor) { min-width: 0; }
  .page-card :deep(.el-button) { min-height: 44px; height: auto; white-space: normal; }
  .actions .el-button { max-width: 100%; }
  .stat:first-child { grid-column: 1 / -1; }
  .stat-value { overflow-wrap: anywhere; }
}
.src-tag { margin-left: 4px; }
.calc-icon { margin-left: 4px; color: var(--xh-text-2); cursor: help; vertical-align: middle; }
</style>
