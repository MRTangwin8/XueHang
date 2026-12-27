<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { dayjs, today } from '@/utils/time'
import { useDialogWidth } from '@/utils/format'

interface Customer { timezone: string; id: number; name: string; stage: string }
interface Session { id: number; title: string; startAt: string; endAt: string; status: string; room?: { name: string } }
interface Trial { id: number; session: Session; status: string; note?: string; updatedAt: string }
const { t } = useI18n(), auth = useAuth(), width = useDialogWidth('680px')
const emit = defineEmits<{ changed: []; follow: [id: number] }>()
const failed = ref(false), recorded = ref(false)
let revision = 0
const current = ref<Customer>(), open = ref(false), busy = ref(false), trialDay = ref(today()), session = ref<number>(), note = ref('')
const trials = ref<{sessions: Session[]; history: Trial[]}>()
const feedback = ref<Record<number, string>>({})
const url = computed(() => `/operations/customers/${current.value?.id}/trials`)
const available = computed(() => trials.value?.sessions.filter(s => !trials.value?.history.some(h => h.session.id === s.id && h.status !== 'CANCELLED')))
async function read() {
  const seq = ++revision
  failed.value = false
  busy.value = true; session.value = undefined; trials.value = undefined
  try {
    const data = await api.get<{sessions: Session[]; history: Trial[]}>(url.value, {day: trialDay.value})
    if (seq === revision) trials.value = data
  } catch {
    if (seq === revision) failed.value = true
  } finally { if (seq === revision) busy.value = false }
}
const localToday = (zone: string) => dayjs().tz(zone).format('YYYY-MM-DD')
const localTime = (date: string, zone = current.value?.timezone) => dayjs(date).tz(zone).format('YYYY-MM-DD HH:mm')
function show(c: Customer) {
  recorded.value = false
  current.value = c; open.value = true; trialDay.value = localToday(c.timezone); note.value = ''; feedback.value = {}; read()
}
async function save(status: string, row?: Trial) {
  if (busy.value) return
  const prior = row ?? trials.value?.history.find(h => h.session.id === session.value)
  busy.value = true
  try {
    await api.post(url.value, { sessionId: row?.session.id ?? session.value, status, updatedAt: prior?.updatedAt, note: row ? feedback.value[row.id] : note.value })
    if (row) delete feedback.value[row.id]
    else note.value = ''
    recorded.value = !!row
    emit('changed')
    ElMessage.success(t('common.saved'))
    await read()
  } finally { busy.value = false }
}
defineExpose({ show })
</script>

<template>
    <el-dialog append-to-body v-model="open" :title="`${current?.name} · ${t('ops.trial')}`" :width="width" :before-close="done => !busy && done()">
      <div v-loading="busy" class="body">
        <el-button v-if="failed" @click="read">{{ t('crm.messages.retryLoad') }}</el-button>
        <el-button v-if="recorded && current" type="primary" @click="open = false; emit('follow', current.id)">{{ t('crm.messages.addFollowUp') }}</el-button>
        <template v-if="!auth.me?.readOnly">
          <div v-if="current && !['SIGNED','LOST'].includes(current.stage)" class="toolbar booking">
            <el-date-picker v-model="trialDay" value-format="YYYY-MM-DD" :clearable="false" @change="read" />
            <el-text v-if="trials && !available?.length">{{ t('crm.messages.noSlots') }}</el-text>
            <el-select v-else v-model="session" filterable :placeholder="t('ops.slot')" style="width:100%"><el-option v-for="s in available" :key="s.id" :value="s.id" :label="`${localTime(s.startAt)} · ${s.title} · ${s.room?.name ?? ''}`" /></el-select>
            <el-input v-model="note" maxlength="1000" :placeholder="t('ops.bookingNote')" />
            <el-button type="primary" :disabled="!session || busy" @click="save('BOOKED')">{{ t('ops.book') }}</el-button>
          </div>
        </template>
        <div v-for="h in trials?.history" :key="h.id" :class="['history', { pending: h.status === 'BOOKED' && h.session.status !== 'CANCELLED' }]">
          <strong>{{ localTime(h.session.startAt) }} · {{ h.session.title }} {{ h.session.room?.name }}</strong>
          <p style="white-space:pre-wrap">{{ t(`ops.${h.session.status === 'CANCELLED' ? 'CANCELLED' : h.status}`) }} · {{ h.note }}</p>
          <template v-if="!auth.me?.readOnly && h.status === 'BOOKED' && h.session.status !== 'CANCELLED'">
            <el-input v-model="feedback[h.id]" maxlength="1000" :placeholder="t('ops.feedback')" style="margin-bottom:8px" />
            <el-button v-for="s in ['ATTENDED','ABSENT','CANCELLED']" :key="s" :disabled="busy || (s !== 'CANCELLED' && Date.parse(h.session.startAt) > Date.now())" @click="save(s,h)">{{ t(`ops.${s}`) }}</el-button>
          </template>
        </div>
      </div>
    </el-dialog>
</template>
<style scoped>
.body { display: flex; flex-direction: column; gap: 12px; min-height: 80px; }
.history { order: 2; border-top: 1px solid var(--xh-border); padding-top: 10px; overflow-wrap: anywhere; }
.pending { order: 0; }
.booking { order: 1; }
@media (max-width: 767px) { .body .el-button { min-height: 44px; margin: 3px; white-space: normal; height: auto; } }
</style>
