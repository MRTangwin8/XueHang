<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@/api/http'
import { useDict } from '@/stores/dict'
import { useAuth } from '@/stores/auth'
import { dayjs, fmtDateTime } from '@/utils/time'
import { hours, useDialogWidth } from '@/utils/format'

type Job = { id?: number; updatedAt?: string; employer: string; startedOn: string; endedOn?: string; workplace?: string; phone?: string; content?: string; note?: string }
type Shift = { monthMinutes: number; id: number; updatedAt: string; jobId: number; date: string; startMin: number; endMin: number; breakMinutes: number; breakNext: number }
type Warning = { date: string; kind: string; minutes: number }
type Detail = { name: string; month: string; today: string; status: string; permit: string; used: number; remaining: number; vacation: boolean; weekly: number; daily: number; limited: boolean; jobs: Job[]; shifts: Shift[]; report?: { worked: boolean }; days: { date: string; minutes: number; total: number; vacation: boolean; flags: Warning[] }[]; alerts: { id: number; fromOn: string; toOn: string; kind: string; record: string; status: string }[]; logs: { createdAt: string; user?: { name: string }; action: string; detail: string }[] }
const props = defineProps<{ studentId?: number; initialMonth?: string; focusDate?: string }>(), emit = defineEmits(['changed', 'alerts'])
const { t } = useI18n(), dict = useDict(), auth = useAuth(), width = useDialogWidth('480px')
const portal = !props.studentId, can = portal || auth.can('residence.manage'), base = portal ? '/parttime/portal' : '/parttime/students/' + props.studentId
const info = ref<Detail>(), month = ref(props.initialMonth), dialog = ref(''), busy = ref(false), worked = ref(false)
const job = ref<Job>({ employer: '', startedOn: '' })
let shiftVersion: string | undefined
const form = ref({ id: 0, jobId: undefined as number | undefined, date: '', start: '09:00', end: '17:00', breakMinutes: 0, breakNext: 0, repeat: false, toOn: '' })
const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3))
const clock = (n: number) => [Math.floor(n / 60) % 24, n % 60].map(x => String(x).padStart(2, '0')).join(':')
const overnight = computed(() => form.value.end <= form.value.start)
const h = (n: number) => +(n / 60).toFixed(2)
const employer = (id: number) => info.value?.jobs.find(j => j.id === id)?.employer
function correction(raw: string) {
  const value = JSON.parse(raw)
  if (value.record) return value.record
  const describe = (r: Job | Shift) => 'employer' in r
    ? [r.employer, r.startedOn, r.endedOn, r.workplace, r.phone, r.content, r.note].filter(Boolean).join(' · ')
    : `${r.date} · ${employer(r.jobId) ?? '#' + r.jobId} · ${clock(r.startMin)}–${clock(r.endMin)}${r.endMin >= 1440 ? ' +1' : ''} · ${t('pt.breaks', { n: r.breakMinutes + r.breakNext })}`
  return ['before', 'after'].filter(k => value[k]).map(k => t('pt.' + k) + '：' + [value[k]].flat().map(describe).join('\n')).join('\n')
}
const groups = computed(() => info.value?.days.map((d, i) => ({ ...d, week: i === 0 || dayjs(d.date).isoWeekday() === 1, shifts: info.value!.shifts.filter(s => s.date === d.date || (i === 0 && s.date < d.date)) })).filter(d => !portal || d.minutes || d.shifts.length || d.flags.length))
const failed = ref(false), loading = ref(true)
function focusDay(el: unknown, date: string) {
  if (!(el instanceof HTMLElement) || date !== props.focusDate || el.dataset.focused) return
  el.dataset.focused = '1'
  el.scrollIntoView({ block: 'center' })
}
let seq = 0
async function load() {
  loading.value = true; failed.value = false
  const key = ++seq, data = await api.get<Detail>(base + (portal ? '/me' : ''), { month: month.value }).catch(() => undefined)
  if (key !== seq) return
  loading.value = false
  if (!data) { failed.value = true; return }
  info.value = data; month.value = data.month
  if (!portal) emit('alerts', data.alerts)
}
defineExpose({ load })
onMounted(load)
function editJob(j?: Job) { job.value = j ? { ...j } : { employer: '', startedOn: info.value!.today }; dialog.value = 'job' }
function edit(s?: Shift) {
  shiftVersion = s?.updatedAt
  const d = info.value!, date = s?.date ?? (d.today.startsWith(d.month) ? d.today : d.month + '-01')
  form.value = { id: s?.id ?? 0, jobId: s?.jobId ?? d.jobs[0]?.id, date, start: clock(s?.startMin ?? 540), end: clock(s?.endMin ?? 1020), breakMinutes: s?.breakMinutes ?? 0, breakNext: s?.breakNext ?? 0, repeat: false, toOn: date }
  dialog.value = 'shift'
}
async function changed() { dialog.value = ''; emit('changed'); await load() }
async function remove(kind: string, id: number, label: string) {
  if (!await ElMessageBox.confirm(t(kind === 'jobs' ? 'pt.removeJob' : 'common.confirmDelete', { name: label })).then(() => true, () => false)) return
  await api.delete(`${base}/${kind}/${id}`); await changed()
}
async function save() {
  if (busy.value) return
  busy.value = true
  try {
    if (dialog.value === 'job') {
      const j = job.value
      await (j.id ? api.put(base + '/jobs/' + j.id, j) : api.post(base + '/jobs', j))
    } else if (dialog.value === 'report') {
      await api.post(base + '/report', { month: month.value, worked: worked.value }); ElMessage.success(t('pt.saved'))
    } else {
      const f = form.value, endMin = mins(f.end) + (overnight.value ? 1440 : 0)
      const data = { updatedAt: shiftVersion, jobId: f.jobId, date: f.date, startMin: mins(f.start), endMin, breakMinutes: f.breakMinutes, breakNext: endMin > 1440 ? f.breakNext : 0, fromOn: f.date, toOn: f.toOn, weekdays: [dayjs(f.date).isoWeekday()] }
      const url = base + '/shifts' + (f.id ? '/' + f.id : f.repeat ? '/batch' : ''), send = f.id ? api.put : api.post
      const { warnings } = await send<{ warnings: Warning[] }>(url, { ...data, preview: true })
      if (warnings.length) {
        const peaks = new Map<string, Warning>()
        for (const w of warnings) if (!peaks.has(w.kind) || peaks.get(w.kind)!.minutes < w.minutes) peaks.set(w.kind, w)
        const msg = [...peaks.values()].map(w => t('pt.warn', { date: w.date, n: h(w.minutes), kind: t('pt.' + w.kind) })).join('；')
        if (!await ElMessageBox.confirm(msg, { confirmButtonText: t('pt.anyway'), type: 'warning' }).then(() => true, () => false)) return
      }
      const res = await send<{ added: number; skipped: number }>(url, data)
      if (f.repeat) ElMessage.success(t('pt.skipped', res))
      month.value = f.date.slice(0, 7)
    }
    await changed()
  } finally { busy.value = false }
}
</script>
<template>
  <el-button v-if="failed" @click="load">{{t('service.text.couldNotLoadTheListPleaseTryAgain')}}</el-button>
  <div v-else-if="info" v-loading="loading" :class="portal?'page':''">
    <section class="page-card">
      <div class="line"><strong v-if="!portal">{{ info.name }}</strong><span>{{ info.status?dict.label('residenceStatuses',info.status):t('pt.unknown') }}</span><el-tag :type="info.permit==='VALID'?'success':'info'">{{ t('pt.permit') }} · {{ t('pt.'+info.permit) }}</el-tag></div>
      <el-alert v-if="info.limited&&info.permit!=='VALID'" type="error" :closable="false" :title="t('pt.stop')" />
      <h2>{{ t('pt.used',{n:h(info.used)}) }}</h2>
      <template v-if="info.limited">
        <strong v-if="info.permit==='VALID'">{{ t(info.vacation?'pt.leftDay':'pt.left',{n:h(info.remaining)}) }}</strong>
        <el-progress :percentage="Math.min(100,Math.round(100*info.used/info.weekly))" :status="info.used>info.weekly?'exception':undefined" :show-text="false" :stroke-width="10" />
        <small>{{ t(info.vacation?'pt.dayLimit':'pt.limit',{n:h(info.vacation?info.daily:info.weekly)}) }}</small>
      </template><small v-else>{{ t('pt.noLimit') }}</small>
      <div v-if="can" class="line actions"><el-button type="primary" size="large" icon="Plus" :disabled="!info.jobs.length" @click="edit()">{{ t('pt.addShift') }}</el-button><el-button link type="primary" @click="editJob()">{{ t('pt.addJob') }}</el-button></div>
      <div v-for="j in info.jobs" :key="j.id" class="line"><span>{{ j.employer }}</span><small>{{ j.startedOn }}<template v-if="j.endedOn || !portal"> – {{ j.endedOn }}</template></small><span class="spacer"/><template v-if="can"><el-button link @click="editJob(j)">{{ t('common.edit') }}</el-button><el-button link type="danger" @click="remove('jobs',j.id!,j.employer)">{{ t('common.delete') }}</el-button></template></div>
    </section>
    <section class="page-card">
      <div class="line"><el-date-picker v-model="month" type="month" value-format="YYYY-MM" :clearable="false" style="width:145px" @change="load"/><el-tag>{{ t(info.report?(info.report.worked?'pt.worked':'pt.nojob'):'pt.unreported') }}</el-tag></div>
      <el-empty v-if="!groups?.length" :image-size="60"/>
      <article v-for="d in groups" :key="d.date" :class="{week:d.week,focus:d.date===focusDate}" :ref="el => focusDay(el,d.date)">
        <div class="line" :class="{danger:d.flags.length}"><strong>{{ dayjs(d.date).format('MM/DD ddd') }}</strong><small v-if="d.date>info.today&&d.shifts.length">{{ t('pt.future') }}</small><span class="spacer"/>{{ t('pt.day') }} {{ hours(d.minutes/60) }} · {{ t('pt.rolling') }} {{ hours(d.total/60) }}</div>
        <small v-for="f in d.flags" :key="f.kind" class="danger">{{ t('pt.'+f.kind) }} </small>
        <div v-for="s in d.shifts" :key="s.id" class="line"><span>{{ s.date < d.date ? s.date : '' }} {{ employer(s.jobId) }} · {{ clock(s.startMin) }}–{{ clock(s.endMin) }}{{ s.endMin>=1440?' +1':'' }}
          <small v-if="s.monthMinutes !== s.endMin-s.startMin-s.breakMinutes-s.breakNext">{{ t('pt.monthShare',{part:h(s.monthMinutes),total:h(s.endMin-s.startMin-s.breakMinutes-s.breakNext)}) }}</small></span><span class="spacer"/><template v-if="can"><el-button link type="primary" @click="edit(s)">{{ t('common.edit') }}</el-button><el-button link @click="remove('shifts',s.id,s.date+' '+clock(s.startMin))">{{ t('common.delete') }}</el-button></template></div>
      </article>
      <el-button v-if="portal&&info.month<=info.today.slice(0,7)" class="report" type="primary" plain @click="worked=!!info.shifts.length||!!info.report?.worked;dialog='report'">{{ t('pt.confirm') }}</el-button>
      <el-collapse v-if="!portal">
        <el-collapse-item :title="t('pt.alerts')"><p v-for="a in info.alerts" :key="a.id">{{ a.fromOn }} – {{ a.toOn }} · {{ t('pt.'+a.kind) }} · {{ t('pt.'+a.status) }} {{ a.record }}</p></el-collapse-item>
        <el-collapse-item :title="t('pt.logs')">
          <details v-for="l in info.logs" :key="l.createdAt">
            <summary>{{ fmtDateTime(l.createdAt) }} · {{ l.user?.name }} · {{ t('pt.'+l.action) }}</summary>
            <pre>{{ correction(l.detail) }}</pre>
          </details>
        </el-collapse-item>
      </el-collapse>
    </section>
    <el-dialog :model-value="!!dialog" :width="width" append-to-body :title="t(dialog==='job'?(job.id?'pt.editJob':'pt.addJob'):dialog==='report'?'pt.report':form.id?'pt.editShift':'pt.addShift')" @close="dialog=''">
      <el-form label-position="top">
        <template v-if="dialog==='job'"><el-form-item v-for="k in (['employer','workplace','phone','content','note'] as const)" :key="k" :label="t('pt.'+k)"><el-input v-model="job[k]" :maxlength="k==='note'?500:191" show-word-limit /></el-form-item>
          <el-form-item :label="t('pt.start')"><el-date-picker v-model="job.startedOn" value-format="YYYY-MM-DD" :clearable="false"/></el-form-item><el-form-item :label="t('pt.end')"><el-date-picker v-model="job.endedOn" value-format="YYYY-MM-DD"/></el-form-item></template>
        <template v-else-if="dialog==='report'"><p>{{ t('pt.confirmReport',{month}) }}</p><el-radio-group v-model="worked"><el-radio :value="true">{{ t('pt.worked') }}</el-radio><el-radio :value="false" :disabled="!!info.shifts.length">{{ t('pt.nojob') }}</el-radio></el-radio-group></template>
        <template v-else-if="dialog==='shift'">
          <el-form-item :label="t('pt.jobs')"><el-select v-model="form.jobId"><el-option v-for="j in info.jobs" :key="j.id" :value="j.id!" :label="j.employer"/></el-select></el-form-item>
          <el-form-item :label="t('pt.date')"><el-date-picker v-model="form.date" value-format="YYYY-MM-DD" :clearable="false"/></el-form-item>
          <div class="pair"><el-form-item v-for="k in (['start','end'] as const)" :key="k" :label="t('pt.'+k)"><el-time-select v-model="form[k]" start="00:00" end="23:55" step="00:05" :clearable="false"/></el-form-item></div>
          <el-tag v-if="overnight">{{ t('pt.overnight') }}</el-tag>
          <el-form-item :label="t('pt.rest')"><el-input-number v-model="form.breakMinutes" :min="0" :step="5" step-strictly/></el-form-item>
          <el-form-item v-if="overnight&&form.end!=='00:00'" :label="t('pt.next')"><el-input-number v-model="form.breakNext" :min="0" :step="5" step-strictly/></el-form-item>
          <template v-if="!form.id"><el-checkbox v-model="form.repeat">{{ t('pt.repeat') }}</el-checkbox><el-date-picker v-if="form.repeat" v-model="form.toOn" value-format="YYYY-MM-DD" :clearable="false"/></template>
        </template>
      </el-form>
      <template #footer><el-button @click="dialog=''">{{ t('common.cancel') }}</el-button><el-button type="primary" :loading="busy" @click="save">{{ t('common.save') }}</el-button></template>
    </el-dialog>
  </div>
</template>
<style scoped>.focus{outline:2px solid var(--xh-primary);border-radius:8px}
@media(max-width:767px){.page .line .el-button{min-height:44px;min-width:44px}.page article:first-of-type{margin-top:14px;border-top-width:1px}}
.line{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0;overflow-wrap:anywhere}.spacer{flex:1}.line .el-button{margin:0}.actions,.report{margin-top:20px}.report{width:100%}.el-progress{margin:12px 0}.page-card+.page-card{margin-top:16px}article{padding:4px 0;border-bottom:1px solid var(--xh-border)}.week{border-top:3px solid var(--xh-border);margin-top:10px}.danger{color:var(--el-color-danger)}small{color:var(--xh-text-2)}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}pre{white-space:pre-wrap;overflow-wrap:anywhere}h2{font-size:clamp(20px,4vw,26px);margin:18px 0 8px}
</style>
