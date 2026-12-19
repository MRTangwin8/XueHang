<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { dayjs, today, tz } from '@/utils/time'
import { useDialogWidth } from '@/utils/format'
import { useList } from './list'

interface Customer { timezone: string; id: number; name: string; stage: string; nextFollowAt: string | null; owner: { name: string } }
interface Session { id: number; title: string; startAt: string; endAt: string; status: string; room?: { name: string } }
interface Trial { id: number; session: Session; status: string; note?: string; updatedAt: string }
const { t } = useI18n(), auth = useAuth(), width = useDialogWidth('680px')
const stage = ref(''), calendar = ref(false), month = ref(today().slice(0,7)), day = ref('')
const stages = ['NEW','FOLLOWING','VISITED','BOOKED','ATTENDED','SIGNED','LOST']
const { q, page, loading, result, load } = useList<Customer, {counts: Record<string,number>; days: Record<string,number>; truncated: boolean}>('pipeline', () => ({
  calendar: calendar.value ? '1' : '0',
  stage: !calendar.value && stage.value || undefined, month: calendar.value && month.value || undefined, day: calendar.value && day.value || undefined,
}))
onMounted(() => load())
const dates = computed(() => {
  const first = tz(month.value + '-01')
  return Array.from({length:first.daysInMonth()}, (_, i) => first.add(i,'day').format('YYYY-MM-DD'))
})
const current = ref<Customer>(), open = ref(false), busy = ref(false), trialDay = ref(today()), session = ref<number>(), note = ref('')
const trials = ref<{sessions: Session[]; history: Trial[]}>()
const url = computed(() => `/operations/customers/${current.value?.id}/trials`)
const available = computed(() => trials.value?.sessions.filter(s => !trials.value?.history.some(h => h.session.id === s.id && h.status !== 'CANCELLED')))
async function read() {
  busy.value = true; session.value = undefined; trials.value = undefined
  try { trials.value = await api.get(url.value, {day: trialDay.value}) } finally { busy.value = false }
}
const localToday = (zone: string) => dayjs().tz(zone).format('YYYY-MM-DD')
const localTime = (date: string, zone = current.value?.timezone) => dayjs(date).tz(zone).format('YYYY-MM-DD HH:mm')
function show(c: Customer) {
  current.value = c; open.value = true; trialDay.value = localToday(c.timezone); note.value = ''; read()
}
async function save(status: string, row?: Trial) {
  if (busy.value) return
  const prior = row ?? trials.value?.history.find(h => h.session.id === session.value)
  busy.value = true
  try {
    await api.post(url.value, { sessionId: row?.session.id ?? session.value, status, updatedAt: prior?.updatedAt, note: note.value || row?.note })
    note.value = ''; ElMessage.success(t('common.saved')); await Promise.all([read(), load(page.value)])
  } finally { busy.value = false }
}
</script>

<template>
  <div class="page"><div class="page-card" v-loading="loading">
    <div class="toolbar">
      <el-radio-group v-model="calendar" @change="load()"><el-radio-button :value="false">{{ t('ops.pipeline') }}</el-radio-button><el-radio-button :value="true">{{ t('ops.calendar') }}</el-radio-button></el-radio-group>
      <el-input v-model="q" maxlength="100" :placeholder="t('crm.messages.customer')" clearable style="width:210px" @keyup.enter="load()" @clear="load()" />
      <el-button @click="load()">{{ t('common.search') }}</el-button>
    </div>
    <div v-if="!calendar" class="stages">
      <button v-for="s in stages" :key="s" :class="{active:stage === s}" @click="stage = stage === s ? '' : s; load()">
        {{ t(`ops.${s}`) }}<strong>{{ result?.counts[s] || 0 }}</strong>
      </button>
    </div>
    <template v-else>
      <div class="toolbar"><el-date-picker v-model="month" type="month" value-format="YYYY-MM" :clearable="false" @change="day = ''; load()" />
        <el-button @click="day = ''; load()">{{ t('common.all') }}</el-button></div>
      <el-alert v-if="result?.truncated" type="warning" :closable="false" :title="t('ops.calendarLimit')" />
      <div class="calendar">
        <span v-for="n in 7" :key="n">{{ tz().isoWeekday(n).format('ddd') }}</span>
        <button v-for="(d,i) in dates" :key="d" :class="{active:day === d, today:d === today()}" :style="i ? {} : {gridColumnStart:tz(d).isoWeekday()}" @click="day = day === d ? '' : d; load()">
          {{ i+1 }} <b v-if="result?.days[d]">{{ result.days[d] }}</b>
        </button>
      </div>
    </template>
    <el-table :data="result?.items ?? []">
      <el-table-column :label="t('crm.messages.customer')" min-width="140"><template #default="{row}"><router-link :to="{path:auth.can('crm.customer.all') ? '/crm/all' : '/crm/customers', query:{id:row.id}}">{{ row.name }}</router-link></template></el-table-column>
      <el-table-column :label="t('common.status')" min-width="130"><template #default="{row}">{{ t(`ops.${row.stage}`) }}</template></el-table-column>
      <el-table-column prop="owner.name" :label="t('orders.messages.sales')" min-width="110" />
      <el-table-column :label="t('crm.messages.nextFollowUp')" min-width="170"><template #default="{row}"><el-text :type="row.day && row.day < localToday(row.timezone) ? 'danger' : undefined">{{ row.day ? localTime(row.nextFollowAt,row.timezone) : '—' }}</el-text></template></el-table-column>
      <el-table-column fixed="right" width="120"><template #default="{row}"><el-button link type="primary" @click="show(row as Customer)">{{ t('ops.trial') }}</el-button></template></el-table-column>
    </el-table>
    <el-pagination v-if="result" layout="total, prev, pager, next" :pager-count="5" :page-size="20" :total="result.total" :current-page="page" @current-change="load" />
    <el-dialog v-model="open" :title="`${current?.name} · ${t('ops.trial')}`" :width="width" :before-close="done => !busy && done()">
      <div v-loading="busy">
        <template v-if="!auth.me?.readOnly">
          <div v-if="current && !['SIGNED','LOST'].includes(current.stage)" class="toolbar">
            <el-date-picker v-model="trialDay" value-format="YYYY-MM-DD" :clearable="false" @change="read" />
            <el-select v-model="session" filterable :placeholder="t('ops.slot')" style="width:100%"><el-option v-for="s in available" :key="s.id" :value="s.id" :label="`${localTime(s.startAt)} · ${s.title} · ${s.room?.name ?? ''}`" /></el-select>
            <el-button type="primary" :disabled="!session || busy" @click="save('BOOKED')">{{ t('ops.book') }}</el-button>
          </div>
          <el-input v-model="note" maxlength="1000" :placeholder="t('ops.feedback')" />
        </template>
        <div v-for="h in trials?.history" :key="h.id" class="history">
          <strong>{{ localTime(h.session.startAt) }} · {{ h.session.title }}</strong>
          <p>{{ t(`ops.${h.session.status === 'CANCELLED' ? 'CANCELLED' : h.status}`) }} · {{ h.note }}</p>
          <template v-if="!auth.me?.readOnly && h.status === 'BOOKED' && h.session.status !== 'CANCELLED'">
            <el-button v-for="s in ['ATTENDED','ABSENT','CANCELLED']" :key="s" :disabled="busy || (s !== 'CANCELLED' && Date.parse(h.session.startAt) > Date.now())" @click="save(s,h)">{{ t(`ops.${s}`) }}</el-button>
          </template>
        </div>
      </div>
    </el-dialog>
  </div></div>
</template>
<style scoped>
.stages,.calendar{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin:16px 0;text-align:center}
button{font:inherit;color:inherit;cursor:pointer;background:var(--el-fill-color-light);border:1px solid transparent;border-radius:8px;padding:12px 4px;overflow-wrap:anywhere}
button:hover,.today{border-color:var(--el-color-primary)}.active{background:var(--el-color-primary-light-9);color:var(--el-color-primary);border-color:currentColor}
strong{display:block;font-size:19px;margin-top:6px}b{color:var(--el-color-primary);padding:3px}.history{margin-top:16px;border-top:1px solid var(--el-border-color);overflow-wrap:anywhere}.history strong{font-size:14px}
@media(max-width:780px){.stages{grid-template-columns:repeat(3,minmax(0,1fr))}.calendar{gap:2px;font-size:12px}.calendar button{padding:7px 0}.calendar b{display:block}}
</style>
