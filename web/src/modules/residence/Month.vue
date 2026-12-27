<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { downloadFile, useDialogWidth, useIsMobile } from '@/utils/format'
import SessionDrawer from '@/modules/schedule/components/SessionDrawer.vue'
import RollCallDialog from '@/modules/service/components/RollCallDialog.vue'
import { pct } from './rate'

const { t } = useI18n(), auth = useAuth(), dict = useDict(), route = useRoute(), router = useRouter()
const mobile = useIsMobile(), width = useDialogWidth('560px')
const campuses = ref<{id:number; name:string; previous:string; deletedAt?:string}[]>([])
const campusId = ref(Number(route.query.campusId)), month = ref(String(route.query.month || ''))
const data = shallowRef<any>(), busy = ref(false), saving = ref(false), live = ref(false), correcting = ref(false)
const dialog = ref(false), reason = ref(''), changesOnly = ref(false), page = ref(1), size = 25
const search = ref(String(route.query.q || '')), group = ref(Number(route.query.classId) || undefined)
const expanded = ref(0), detail = shallowRef<any>(), issues = ref<HTMLDetailsElement>(), issuePage = ref(1)
const marking = ref<number|null>(null), session = ref<number|null>(null), drawer = ref(false)
const snap = computed(() => live.value ? data.value?.live : data.value?.saved)
const canWrite = computed(() => auth.can('residence.manage') && !auth.me?.readOnly && data.value?.ended)
const needsReason = computed(() => !!data.value?.base || !!data.value?.live?.summary.missing)
const keys = ['residenceUnitMinutes','residenceLeaveCounts','residenceLateRule','residenceIncludeVip','residenceThreshold']
const totals = ['total','low','missing','unmarked','pending']
const ruleValue = (v:any) => typeof v === 'boolean' ? t(v ? 'common.yes' : 'common.no') : v
const columns = computed(() => [ ['expected',t('res.expected')], ['attended',t('res.attended')], ['rate',t('learning.profile.rate')],
  ['late',dict.label('attendanceStatuses','LATE')], ['early',dict.label('attendanceStatuses','EARLY_LEAVE')],
  ['excused',dict.label('attendanceStatuses','LEAVE')], ['absent',dict.label('attendanceStatuses','ABSENT')], ['missing',t('res.markCount')] ] as const)
const groupNames = (r:any) => r.classes.map((g:any) => g.name).join(' · ') || '—'
const label = (l:any) => !l ? '—' : l.other ? `${l.time} · ${t('res.other')}` : [l.time,l.group,l.title,`${l.minutes} min`,
  l.mark ? dict.label('attendanceStatuses',l.mark) : t('res.markCount'), l.pending == null ? '' : t(l.pending?'res.pendingLesson':'res.doneLesson')].filter(Boolean).join(' · ')
const index = (rows:any[] = []) => new Map<number,any>(rows.map(r=>[r.id,r]))
const rows = computed(() => {
  const old = index(data.value?.saved?.rows), now = index(data.value?.live?.rows), changed = new Set(data.value?.changes)
  const ids = changesOnly.value ? [...data.value.changes] : [...(live.value ? now : old).keys()]
  const q = search.value.trim().toLowerCase()
  return ids.map(id => {
    const a = old.get(id), b = now.get(id), r = (live.value ? b : a) ?? a ?? b
    return { ...r, changed: changed.has(id), old:a, now:b, low:r.rate!=null && r.rate < (live.value && b ? data.value.live : data.value.saved).rules.residenceThreshold }
  }).filter(r => (!group.value || r.classes.some((g:any)=>g.id===group.value)) && (!q || [r.name,r.studentNo].some(v=>v.toLowerCase().includes(q))))
    .sort((a,b)=>Number(b.low)-Number(a.low) || a.rate-b.rate || a.studentNo.localeCompare(b.studentNo))
})
const visible = computed(() => rows.value.slice((page.value-1)*size,page.value*size))
const issueRows = computed(() => {
  const current = index(data.value?.live?.summary.lessons)
  return (snap.value?.summary.lessons ?? []).map((s:any) => {
    const now = current.get(s.id)
    return { ...s, canMark: now?.missing && now.canMark, canConfirm: now?.pending && now.canConfirm }
  }).sort((a:any,b:any)=>Number(!!b.missing)-Number(!!a.missing))
})
const lessonRows = computed(() => {
  const a = detail.value?.saved?.lessons ?? [], b = detail.value?.live?.lessons ?? []
  const keyed = (ls:any[]) => new Map<string,any>(ls.map((l:any,i:number)=>[String(l.id ?? 'other'+i),l]))
  const before = keyed(a), after = keyed(b)
  if (!data.value.saved || !data.value.live) return (live.value?b:a).map((l:any)=>label(l))
  return [...new Set([...before.keys(),...after.keys()])].map(k => {
    const x = label(before.get(k)), y = label(after.get(k))
    return x===y ? x : `${x} → ${y}`
  })
})
const query = () => ({campusId:campusId.value,month:month.value})
function sync() {
  void router.replace({query:{...query(),version:data.value?.saved?.version,studentId:expanded.value||undefined,q:search.value||undefined,classId:group.value,live:live.value && data.value?.saved?'1':undefined}})
}
watch([search,group,changesOnly,live],()=>{page.value=1;issuePage.value=1;if(data.value && !busy.value) sync()},{flush:'sync'})
let serial = 0
async function expand(id:number) {
  expanded.value = expanded.value === id ? 0 : id; detail.value = undefined; sync()
  if (!expanded.value) return
  const key = serial
  try {
    const result = await api.get('/residence/months',{...query(),version:data.value.saved?.version,studentId:id,updatedAt:data.value.rowVersions?.[id]})
    if (key===serial && expanded.value===id) detail.value=result
  } catch { if (key===serial && expanded.value===id) expanded.value=0 }
}
async function load(version?:number, reset=false, focus=0, trial=false) {
  const key = ++serial
  if (reset) { reason.value=''; search.value=''; group.value=undefined }
  data.value=undefined; busy.value=true; expanded.value=0; correcting.value=changesOnly.value=false; page.value=issuePage.value=1
  try {
    if (!month.value || !campusId.value) return
    const result = await api.get<any>('/residence/months',{...query(),version,compact:1})
    if (key!==serial) return
    data.value=result; live.value=!!result.live && (!result.saved || trial || !!focus && !index(result.saved.rows).has(focus))
    const i = rows.value.findIndex(r=>r.id===focus)
    if (i>=0) { page.value=Math.floor(i/size)+1; await expand(focus) } else sync()
  } finally { if (key===serial) busy.value=false }
}
function choose(v:number) {
  correcting.value=changesOnly.value=false
  if (!v) live.value=true
  else void load(v)
}
function startCorrection() {
  search.value=''; group.value=undefined; expanded.value=0; correcting.value=live.value=changesOnly.value=true
}
function showIssues() {
  if (!issues.value) return
  issues.value.open=true; issuePage.value=1; issues.value.scrollIntoView({block:'start'})
}
async function save() {
  saving.value=true
  const {base,updatedAt}=data.value
  try {
    const result = await api.post<{version:number}>('/residence/months',{...query(),base,updatedAt,reason:reason.value},{timeout:75000,silent:true})
    dialog.value=false; reason.value=''; ElMessage.success(t('common.saved')); await load(result.version)
  } catch (err:any) {
    if (err.response) ElMessage.error(err.response.data.message)
    else {
      const latest = await api.get<any>('/residence/months',{...query(),compact:1})
      ElMessage.warning(t('res.timeoutCheck'))
      if (latest.base!==base) { dialog.value=false; await load(latest.base) }
    }
  } finally { saving.value=false }
}
function download() {
  const value = live.value ? 'live=1&updatedAt='+data.value.updatedAt : 'version='+data.value.saved.version
  return downloadFile(`/api/residence/months/export?campusId=${campusId.value}&month=${month.value}&${value}`,`attendance-${month.value}-${live.value?'live':'v'+data.value.saved.version}.xlsx`)
    .catch(err => ElMessage.error(t(err.message.endsWith('409') ? 'res.timeoutCheck' : 'service.text.downloadFailedPleaseTryAgain')))
}
onMounted(async()=>{
  campuses.value=await api.get('/residence/months/campuses')
  const c=campuses.value.find(c=>c.id===campusId.value) ?? campuses.value[0]
  if (c) { campusId.value=c.id; month.value ||= c.previous; await load(Number(route.query.version)||undefined,false,Number(route.query.studentId),route.query.live==='1') }
})
</script>
<template>
  <div class="page"><div class="page-card">
    <div class="toolbar">
      <el-select v-model="campusId" :disabled="saving" :placeholder="t('common.campus')" style="width:190px" @change="load(undefined,true)"><el-option v-for="c in campuses" :key="c.id" :value="c.id" :label="c.name+(c.deletedAt?' · '+t('res.archiveOnly'):'')"/></el-select>
      <el-date-picker v-model="month" :disabled="saving" type="month" value-format="YYYY-MM" :clearable="false" @change="load(undefined,true)"/>
      <el-select v-if="data?.base" :model-value="live?0:data.saved.version" :disabled="saving" style="width:190px" @change="choose">
        <el-option v-for="v in data.versions" :key="v" :value="v" :label="t('res.confirmed',{v})"/><el-option v-if="data.live" :value="0" :label="t('res.trial')"/>
      </el-select>
      <el-button v-if="snap && auth.can('residence.manage')" @click="download">{{t('common.export')}}</el-button>
      <el-button :loading="busy" :disabled="saving" @click="load()">{{t('common.refresh')}}</el-button>
    </div>
    <el-empty v-if="!snap && !busy" :description="t('common.noData')"/>
    <template v-if="snap">
      <template v-if="live"><p v-for="(item,i) in data.excluded" :key="i">{{t('res.excluded',{n:item.count,campus:item.campus ?? t('res.other')})}}</p></template>
      <div class="status">
        <strong v-if="data.saved">{{t('res.confirmed',{v:data.saved.version})}} · {{data.saved.summary.actor}} · {{data.saved.summary.time}}</strong>
        <strong v-else>{{t('res.notYet')}}</strong>
        <template v-if="snap.summary.missing"><span class="warn">{{t('res.missingLine',{n:snap.summary.unmarked,m:snap.summary.missing})}}</span>
          <el-button link type="primary" @click="showIssues">{{t(issueRows.some((s:any)=>s.canMark)?'res.goMark':'res.check.unmarked')}}</el-button></template>
        <span class="spacer"/>
        <span v-if="!data.live">{{t('res.archiveOnly')}}</span><span v-else-if="!data.ended">{{t('res.ended')}}</span>
        <template v-if="canWrite">
          <el-button v-if="data.saved?.version===data.base && !correcting" type="primary" @click="startCorrection">{{t('res.correct')}}</el-button>
          <el-button v-if="correcting || (!data.base && snap.summary.total)" type="primary" @click="dialog=true">{{correcting?t('res.nextVersion',{v:data.base+1}):t('res.confirmMonth')}}</el-button>
          <el-button v-if="correcting" @click="choose(data.base)">{{t('common.cancel')}}</el-button>
        </template>
      </div>
      <p v-if="data.saved?.reason && !live">{{t('res.reason')}} · {{data.saved.reason}}</p>
      <div class="stat-grid"><div v-for="k in totals" :key="k" class="stat"><div class="stat-label">{{t('res.check.'+k)}}</div><div class="stat-value"><template v-if="correcting && data.saved.summary[k]!==snap.summary[k]">{{data.saved.summary[k]}} → </template>{{snap.summary[k]}}</div></div></div>
      <details v-if="issueRows.length && (snap.summary.unmarked || snap.summary.pending)" ref="issues"><summary>{{t('res.check.unmarked')}} · {{t('res.check.pending')}} ({{issueRows.length}})</summary>
        <p v-for="(s,i) in issueRows.slice((issuePage-1)*size,issuePage*size)" :key="i">{{s.time}} · {{s.other?t('res.other'):s.title}}
          <template v-if="s.other"><span v-if="s.missing"> · {{t('res.contact')}}</span></template>
          <template v-else>
            <span v-if="s.missing"> · {{t('res.markCount')}} {{s.missing}} <el-button v-if="s.canMark && data.live" link type="primary" @click="marking=s.id">{{t('res.goMark')}}</el-button></span>
            <span v-if="s.pending"> · {{t('res.pendingLesson')}} <el-button v-if="s.canConfirm" link type="primary" @click="session=s.id;drawer=true">{{t('schedule.confirmSession')}}</el-button><small v-else-if="live">{{t('res.pendingHelp')}}</small></span>
          </template>
        </p>
        <el-pagination v-model:current-page="issuePage" hide-on-single-page layout="prev,pager,next" :pager-count="5" :total="issueRows.length" :page-size="size"/>
      </details>
      <details :open="correcting"><summary>{{t('res.how')}}</summary>
        <p v-for="k in keys" :key="k">{{t('system.rules.fields.'+k)}}: <b><template v-if="correcting && data.saved.rules[k]!==snap.rules[k]">{{ruleValue(data.saved.rules[k])}} → </template>{{ruleValue(snap.rules[k])}}</b></p>
      </details>
      <div class="toolbar filters">
        <el-input v-model="search" clearable :placeholder="t('pt.search')" style="width:200px"/>
        <el-select v-model="group" clearable filterable :placeholder="t('res.class')" style="width:200px"><el-option v-for="g in snap.summary.classes" :key="g.id" :value="g.id" :label="g.name+' ('+g.count+')'"/></el-select>
        <el-checkbox v-if="data.base && data.live" v-model="changesOnly">{{t('res.changed',{n:data.changes.length})}}</el-checkbox>
      </div>
      <el-empty v-if="!rows.length" :description="t('common.noData')"/>
      <div v-else :class="mobile?'cards':'grid'">
        <div v-if="!mobile" class="line head"><span>{{t('auth.studentNo')}}</span><span>{{t('profile.name')}}</span><span>{{t('res.class')}}</span><span v-for="[k,title] in columns" :key="k">{{title}}</span></div>
        <template v-for="r in visible" :key="r.id">
          <button class="line person" :aria-expanded="expanded===r.id" @click="expand(r.id)">
            <span>{{r.studentNo}}</span><strong>{{r.name}} {{expanded===r.id?'▴':'▾'}}</strong><span>{{groupNames(r)}}</span>
            <span v-for="[k,title] in columns" :key="k"><small v-if="mobile">{{title}} </small><strong v-if="k==='rate' && r.low" class="warn">{{pct(r.rate)}}</strong><template v-else>{{k==='rate'?pct(r.rate):r[k]}}</template></span>
            <small v-if="r.changed" class="delta">{{!r.old?t('res.added'):!r.now?t('res.removed'):t('res.compare',{a:pct(r.old.rate),b:pct(r.now.rate)})}}</small>
          </button>
          <div v-if="expanded===r.id" class="detail">
            <template v-for="(item,i) in [r.old,r.now]" :key="i"><p v-if="item && (r.changed || live===!!i)"><b>{{i?t('res.trial'):t('res.confirmed',{v:data.saved.version})}}</b> · {{item.studentNo}} {{item.name}} · {{groupNames(item)}} · {{item.attended}} / {{item.expected}} · {{t('learning.profile.breakdown',{...item,leave:item.excused})}} · {{t('res.markCount')}} {{item.missing}}</p></template>
            <span v-if="!detail">{{t('common.loading')}}</span><p v-for="(line,i) in lessonRows" :key="i">{{line}}</p>
          </div>
        </template>
      </div>
      <el-pagination v-model:current-page="page" hide-on-single-page layout="prev,pager,next" :pager-count="5" :total="rows.length" :page-size="size"/>
      <footer>{{t('res.internal')}}</footer>
      <el-dialog v-model="dialog" :width="width" :title="correcting?t('res.correct'):t('res.confirmMonth')" :close-on-click-modal="!saving" :close-on-press-escape="!saving" :show-close="!saving">
        <p>{{snap.summary.campus}} · {{month}} · {{t('res.check.total')}} {{snap.summary.total}}</p>
        <p v-if="snap.summary.missing" class="warn">{{t('res.missingLine',{n:snap.summary.unmarked,m:snap.summary.missing})}}</p>
        <el-form label-position="top"><el-form-item :label="t('res.reason')" :required="needsReason"><el-input v-model="reason" type="textarea" :rows="3" maxlength="2000" :placeholder="needsReason?t('res.monthReason'):''" :disabled="saving"/></el-form-item></el-form>
        <template #footer><el-button :disabled="saving" @click="dialog=false">{{t('common.cancel')}}</el-button><el-button type="primary" :loading="saving" :disabled="needsReason && !reason.trim()" @click="save">{{correcting?t('res.nextVersion',{v:data.base+1}):t('res.confirmMonth')}}</el-button></template>
      </el-dialog>
    </template>
    <RollCallDialog v-if="marking" :session-id="marking" @close="marking=null" @saved="load(undefined,false,0,true)"/>
    <SessionDrawer v-model="drawer" :session-id="session" @changed="load(undefined,false,0,true)"/>
  </div></div>
</template>
<style scoped>
.page-card{overflow-wrap:anywhere;min-width:0}.status,.line,.cards .person{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.status{background:var(--el-color-primary-light-9);padding:12px 16px;border-radius:10px;margin:16px 0}.spacer{flex:1}.warn{color:var(--el-color-danger)}summary{cursor:pointer;color:var(--xh-primary);line-height:2}.filters{margin-top:16px}.grid{overflow-x:auto}.grid .line{min-width:900px;display:grid;grid-template-columns:1.1fr 1.35fr 1.4fr repeat(3,1fr) repeat(5,.72fr)}.line{padding:12px 8px;line-height:1.5;gap:8px}.head,.detail{background:var(--el-fill-color-light)}.person{font:inherit;width:100%;cursor:pointer;text-align:left;background:none;border:none;border-bottom:1px solid var(--xh-border);color:inherit}.person:hover{background:var(--el-color-primary-light-9)}.cards .person{border:1px solid var(--xh-border);border-radius:10px;padding:14px;margin-top:10px}.cards .person span:nth-child(3),.delta{flex-basis:100%;grid-column:1/-1}.delta{color:var(--xh-primary)}.detail{padding:8px 16px}.el-pagination{margin:14px 0;flex-wrap:wrap}.el-button{white-space:normal;height:auto;min-height:30px;margin:0}footer{font-size:12px;color:var(--xh-text-2);margin-top:18px}
@media (max-width: 768px) {
  .page-card .toolbar { gap: 12px; }
  .toolbar .el-button + .el-button { margin-left: 0; }
}
</style>
