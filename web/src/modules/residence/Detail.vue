<script setup lang="ts">
import { pct } from './rate'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { fmtDateTime } from '@/utils/time'
import { useIsMobile } from '@/utils/format'
import RollCallDialog from '@/modules/service/components/RollCallDialog.vue'
import DictSelect from '@/components/DictSelect.vue'
const props = defineProps<{ studentId?: number; focusMonth?: string; openMonth?: string }>(), emit = defineEmits(['saved', 'attendance'])
const { t } = useI18n(), auth = useAuth(), dict = useDict()
const url = props.studentId ? '/residence/students/' + props.studentId : '/residence/portal/me'
const mobile = useIsMobile()
const months = computed(() => !props.focusMonth ? data.value.months : [...data.value.months].sort((a,b) => Number(b.month === props.focusMonth) - Number(a.month === props.focusMonth)))
const dates = ['expiresAt', 'workPermitAt', 'passportExpiresAt'] as const
const columns = ['expected', 'attended', 'leave']
const edit = computed(() => !!props.studentId && auth.can('residence.manage') && !auth.me?.readOnly)
const form = ref<Record<string, any>>({}), data = ref<any>()
async function load() {
  const res = await api.get<any>(url)
  data.value = props.studentId ? res : { info: res, limited: true, ...await api.get<object>('/residence/portal/months') }
  if (!props.focusMonth && res.confirmed) data.value.months = res.confirmed
  form.value = { workPermit: false, updatedAt: null, ...data.value.info }
  for (const d of dates) form.value[d] = form.value[d]?.slice(0, 10) ?? null
}
async function save() {
  const saved = await api.put<{ updatedAt: string }>(url, { ...form.value, cardLast4: form.value.cardLast4 || null })
  form.value.updatedAt = saved.updatedAt
  ElMessage.success(t('common.saved')); await load(); emit('saved')
}
function changes(row: any) {
  const before = JSON.parse(row.before ?? '{}'), after = JSON.parse(row.after)
  const show = (k: string, v: any) => v == null ? '—' : typeof v === 'boolean' ? t(v ? 'common.yes' : 'common.no') : k.endsWith('At') ? v.slice(0, 10) : k === 'status' ? dict.label('residenceStatuses', v) : v
  return ['status', ...dates, 'workPermit', 'cardLast4', 'note'].filter(k => (before[k] ?? null) !== (after[k] ?? null)).map(k => `${t(k === 'note' ? 'common.remark' : 'res.' + k)}: ${show(k, before[k])} → ${show(k, after[k])}`)
}
const missingMonth = ref(''), session = ref<number | null>(null)
const lessons = ref<{ id: number; name: string; time: string; filled?: boolean; other?: boolean; canMark?: boolean }[]>([])
let request = 0
async function missing(month: string) {
  const seq = ++request
  const monthId = !props.focusMonth && months.value.find((r:any) => r.month === month)?.monthId
  const rows = monthId ? await api.get<typeof lessons.value>(url + '/missing', { monthId })
    : await api.get<typeof lessons.value>('/rollcall/students/' + props.studentId, { month })
  if (seq !== request) return
  lessons.value = rows
  missingMonth.value = month
}
async function refreshAttendance() {
  const { months, confirmed, cumulative } = await api.get<any>(url)
  Object.assign(data.value, { months: !props.focusMonth && confirmed ? confirmed : months, cumulative })
  emit('attendance', months.find((r: any) => r.month === props.focusMonth))
  if (missingMonth.value) await missing(missingMonth.value)
}
defineExpose({ missing, refreshAttendance })
onMounted(async () => {
  await load()
  if (props.openMonth) await missing(props.openMonth)
})
</script>
<template>
  <section v-if="data" :class="{'page-card':!studentId}">
    <h3 v-if="!studentId" class="page-title">{{t('res.title')}}</h3>
    <el-empty v-if="!edit && !Object.keys(data.info??{}).length" :description="t('common.noData')" />
    <el-descriptions v-else-if="data.limited" :column="1" border>
      <el-descriptions-item v-if="!studentId" :label="t('res.status')">{{dict.label('residenceStatuses',form.status)}}</el-descriptions-item>
      <el-descriptions-item :label="t('res.expiresAt')">{{form.expiresAt??'—'}}</el-descriptions-item>
      <el-descriptions-item :label="t('res.workPermit')">{{t(form.workPermit?'common.yes':'common.no')}}</el-descriptions-item>
    </el-descriptions>
    <component v-else :is="focusMonth ? 'details' : 'div'" :class="{ papers: focusMonth }">
    <summary v-if="focusMonth">{{ t('res.title') }}</summary>
    <el-form label-position="top" :disabled="!edit" class="fields" @submit.prevent="save">
      <el-form-item :label="t('res.status')" required><DictSelect dict="residenceStatuses" v-model="form.status" /></el-form-item>
      <el-form-item :label="t('res.cardLast4')"><el-input v-model="form.cardLast4" maxlength="4" autocomplete="off" @input="v=>form.cardLast4=v.replace(/[^a-z0-9]/gi,'')" /></el-form-item>
      <el-form-item :label="t('res.workPermit')"><el-switch v-model="form.workPermit" /></el-form-item>
      <el-form-item v-for="d in dates" :key="d" :label="t('res.'+d)"><el-date-picker v-model="form[d]" style="width:100%" :disabled="d==='workPermitAt'&&!form.workPermit" value-format="YYYY-MM-DD" /></el-form-item>
      <el-form-item :label="t('common.remark')"><el-input v-model="form.note" type="textarea" maxlength="2000" /></el-form-item>
      <el-form-item v-if="edit"><el-button native-type="submit" type="primary" :disabled="!form.status || (!!form.cardLast4 && form.cardLast4.length!==4)">{{t('common.save')}}</el-button></el-form-item>
    </el-form>
    </component>
    <template v-if="!data.limited || !studentId">
      <h4>{{t('res.cumulative')}} · {{pct(data.cumulative)}} · {{t('res.trial')}}</h4>

      <div v-if="!studentId" class="monthly">
        <p v-for="r in months" :key="r.month"><strong>{{r.month}} · {{pct(r.rate)}} · {{r.version?t('res.confirmed',{v:r.version}):t('res.trial')}}</strong><br>
          {{t('res.attended')}} / {{t('res.expected')}}: {{r.attended}} / {{r.expected}} · {{t('learning.profile.breakdown',{...r,leave:r.excused})}} · {{t('report.preview.unrecordedSessions')}} {{r.missing}}</p>
      </div>
      <div v-else-if="mobile" class="monthly">
        <p v-for="r in months" :key="r.month"><strong>{{r.month}} · {{pct(r.rate)}}</strong> · <el-button v-if="r.missing" link type="danger" @click="missing(r.month)">{{t('learning.profile.unrecorded',{n:r.missing})}}</el-button><span v-else>{{t('report.preview.unrecordedSessions')}} 0</span><br>
          <span v-if="r.version">{{t('res.confirmed',{v:r.version})}} · </span><span v-for="c in columns" :key="c">{{t('res.'+c)}} {{r[c]}} </span></p>
      </div>
      <el-table v-else :data="months" max-height="340">
        <el-table-column prop="month" :label="t('report.preview.period')" min-width="102"><template #default="{ row }: any">{{row.month}} <small v-if="row.version">{{t('res.confirmed',{v:row.version})}}</small></template></el-table-column>
        <el-table-column v-for="c in columns" :key="c" :prop="c" :label="t('res.'+c)" min-width="95" />
        <el-table-column :label="t('learning.profile.rate')"><template #default="{ row }: any">{{pct(row.rate)}}</template></el-table-column>
        <el-table-column :label="t('report.preview.unrecordedSessions')" min-width="120"><template #default="{ row }: any"><el-button v-if="row.missing" link type="danger" @click="missing(row.month)">{{t('learning.profile.unrecorded',{n:row.missing})}}</el-button><span v-else>0</span></template></el-table-column>
      </el-table>
      <el-dialog :model-value="!!missingMonth" :title="missingMonth + ' · ' + t('report.preview.unrecordedSessions')" width="min(520px,94vw)" append-to-body @close="missingMonth = ''">
        <el-empty v-if="!lessons.length" :description="t('common.noData')" />
        <p v-for="(l,i) in lessons" :key="i">{{l.time}} · {{l.other ? t('res.other') : l.name}}
          <span v-if="l.other"> · {{t('res.contact')}}</span>
          <b v-else-if="l.filled!=null"> · {{t(l.filled?'res.filled':'res.unfilled')}}</b>
          <el-button v-if="!l.other && l.canMark!==false && auth.can('attendance.manage') && !auth.me?.readOnly" link type="primary" @click="session = l.id">{{t('service.text.takeAttendance')}}</el-button>
        </p>
      </el-dialog>
      <RollCallDialog v-if="session" :session-id="session" :focus-student="studentId" @saved="refreshAttendance" @close="session = null" />
      <h4 v-if="data.logs?.length">{{t('res.history')}}</h4>
      <el-timeline v-if="data.logs?.length"><el-timeline-item v-for="l in data.logs" :key="l.id" :timestamp="fmtDateTime(l.createdAt)+' · '+(l.actor??l.actorId)" placement="top"><div v-for="line in changes(l)" :key="line">{{line}}</div></el-timeline-item></el-timeline>
      <small style="color:var(--xh-text-2)">{{t('res.internal')}}</small>
    </template>
  </section>
</template>
<style scoped>
section.page-card { margin: 20px 24px; }
@media (max-width: 767px) { section.page-card { margin: 12px; } }
</style>
<style scoped>section:has(.papers){display:flex;flex-direction:column}.papers{order:1}.papers summary{cursor:pointer;padding:14px 0;color:var(--xh-primary)}.monthly{max-height:260px;overflow:auto}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(225px,1fr));gap:0 18px;align-items:end}.el-timeline{overflow-wrap:anywhere}</style>
