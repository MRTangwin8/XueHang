<script setup lang="ts">
import { pct } from './rate'
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api, type Paged } from '@/api/http'
import { useDict } from '@/stores/dict'
import { useAuth } from '@/stores/auth'
import { useRoute, useRouter } from 'vue-router'
import { dayjs } from '@/utils/time'
import { downloadFile, useIsMobile } from '@/utils/format'
import DictSelect from '@/components/DictSelect.vue'
import Detail from './Detail.vue'
const { t } = useI18n(), dict = useDict(), auth = useAuth()
const route = useRoute(), router = useRouter(), mobile = useIsMobile(), initial = route.query
const numeric = (k: string) => initial[k] != null ? Number(initial[k]) : undefined
const q = reactive({ page: numeric('page') || 1, pageSize: 20, q: String(initial.q || ''), month: String(initial.month || ''),
  live: initial.live === '1' ? '1' : '0',
  classId: numeric('classId'), status: String(initial.status || ''), days: numeric('days'), low: numeric('low'),
  period: String(initial.period || 'current'), sort: String(initial.sort || 'days'), desc: String(initial.desc || '0') })
type Result = Paged<any> & { updatedAt:string; versions:any[]; previousThresholds:number[]; classes:{ id:number; name:string }[] }
const data = ref<Result>(), currentClasses = ref<Result['classes']>([]), selected = ref<number>(), open = ref(false)
const classes = computed(() => [...new Map([...currentClasses.value,...(data.value?.classes ?? [])].map(g=>[g.id,g])).values()])
const confirmed = computed(() => {
  const versions = [...new Set(data.value?.versions.map(v=>v.current).filter(Boolean))]
  return versions.length > 1 ? t('res.mixed') : versions.length ? t('res.confirmed',{v:versions[0]}) : ''
})
const threshold = computed(() => {
  if (q.low != null) return q.low
  if (q.live==='1' || q.period==='recent') return dict.rules?.residenceThreshold
  if (q.period==='previous' && data.value?.previousThresholds.length) return data.value.previousThresholds.join(' / ')
  return [...new Set(data.value?.versions.map(v=>v[q.period==='current'?'threshold':'previousThreshold'] ?? dict.rules?.residenceThreshold))].join(' / ')
})
const periods = ['current', 'previous', 'recent']
function stamp(r:any,p:string) {
  const s = r.stamps[p], d = r.changes[p]
  if (s.other) return t('res.confirmed',{v:s.version})+' · '+t('res.other')
  return [t('res.confirmed',{v:s.version}), s.actor, s.time, d?.added && t('res.added'), d?.removed && t('res.removed'), d && t('res.compare',{a:pct(d.saved),b:pct(d.live)})].filter(Boolean).join(' · ')
}
function review(r:any,p:string) {
  const month = dayjs(r.stats.month+'-01').subtract(p==='previous'?1:0,'month').format('YYYY-MM')
  void router.push({path:'/students/residence-month',query:{campusId:r.stamps[p].campusId ?? r.campusId,month,version:r.stamps[p].version,studentId:r.id}})
}
const params = computed(() => Object.fromEntries(Object.entries({ ...q, q: q.q.trim() }).filter(([,v]) => v != null && v !== '').map(([k,v]) => [k,String(v)])))
const applied = ref<Record<string,string>>({}), loading = ref(true), failed = ref(false)
const dirty = computed(() => JSON.stringify(params.value) !== JSON.stringify(applied.value))
const periodName = (p: string) => !applied.value.month || p === 'recent' ? t('res.'+p) : dayjs(applied.value.month+'-01').subtract(p === 'previous' ? 1 : 0, 'month').format('YYYY-MM')
const expiry = (days: number) => days < 0 ? t('res.expiredDays',{n:-days}) : t('intake.remaining',{n:days})
let latest = 0
async function load(page = 1) {
  q.page = page
  const key = ++latest, query = params.value
  loading.value = true; failed.value = false
  try {
    const result = await api.get<Result>('/residence/students', query)
    if (key !== latest) return
    data.value = result; applied.value = query
    void router.replace({ query })
  } catch { if (key === latest) failed.value = true }
  finally { if (key === latest) loading.value = false }
}
function sort({ prop, order }: { prop: string | null; order: string | null }) { q.sort = order && prop ? prop : 'days'; q.desc = order === 'descending' ? '1' : '0'; load() }
function download(kind: string) {
  if (dirty.value || loading.value || failed.value) return
  return downloadFile('/api/residence/export/' + kind + '?' + new URLSearchParams({ ...applied.value, updatedAt:data.value!.updatedAt }), `residence-${kind}.xlsx`)
    .catch(err => ElMessage.error(t(err.message.endsWith('409') ? 'res.timeoutCheck' : 'service.text.downloadFailedPleaseTryAgain')))
}
onMounted(async () => { void load(q.page); currentClasses.value = await api.get('/residence/classes') })
</script>
<template>
  <div class="page"><div class="page-card">
    <div class="filters">
      <el-input v-model="q.q" maxlength="100" clearable :placeholder="t('pt.search')" style="width:190px" @keyup.enter="load()" @clear="load()"/>
      <DictSelect v-model="q.status" dict="residenceStatuses" clearable :placeholder="t('res.status')" />
      <el-select v-model="q.classId" clearable filterable :placeholder="t('res.class')"><el-option v-for="c in classes" :key="c.id" :label="c.name" :value="c.id" /></el-select>
      <el-input-number v-model="q.days" :min="0" :max="3650" :placeholder="t('res.days')" :controls="false" />
      <el-button type="primary" @click="load()">{{t('common.search')}}</el-button>
      <div class="break"/>
      <span>{{t('res.statMonth')}}</span><el-date-picker v-model="q.month" @change="q.live='0';load()" type="month" value-format="YYYY-MM" :placeholder="t('res.current')" />
      <el-radio-group v-if="confirmed" v-model="q.live" @change="load()"><el-radio-button value="0">{{confirmed}}</el-radio-button><el-radio-button value="1">{{t('res.trial')}}</el-radio-button></el-radio-group>
      <el-button @click="router.push({path:'/students/residence-month',query:{month:q.month||undefined}})">{{t('res.monthCheck')}}</el-button>
      <span>{{t('res.ratePeriod')}}</span><el-select v-model="q.period"><el-option v-for="p in periods" :key="p" :value="p" :label="t('res.'+p)" /></el-select>
      <el-input-number v-model="q.low" :min="0" :max="100" :controls="false" :placeholder="t('res.below')" />
      <el-dropdown :disabled="dirty || loading || failed" v-if="auth.can('residence.manage')" @command="download"><el-button :disabled="dirty || loading || failed">{{t('common.export')}}</el-button><template #dropdown><el-dropdown-menu>
        <el-dropdown-item command="month">{{t('res.monthlyRate')}} · {{periodName('current')}}</el-dropdown-item><el-dropdown-item command="expiry">{{t('res.expiresAt')}} ≤ {{q.days ?? 90}} {{t('res.day')}}</el-dropdown-item><el-dropdown-item command="low"><template v-if="q.period!=='current'">{{periodName('current')}} · </template>{{periodName(q.period)}} · {{t('res.low')}} &lt; {{threshold}}% + {{t('res.cases')}}</el-dropdown-item>
      </el-dropdown-menu></template></el-dropdown>
    </div>
    <small v-if="confirmed">{{t('res.livePeriods')}}</small>
    <small v-if="dirty && !loading && !failed && auth.can('residence.manage')">{{t('res.searchFirst')}}</small>
    <p v-if="loading">{{t('common.loading')}}</p>
    <el-button v-else-if="failed" @click="load(q.page)">{{t('service.text.couldNotLoadTheListPleaseTryAgain')}}</el-button>
    <el-empty v-else-if="!data?.items.length" :description="t('common.noData')">
      <el-button @click="Object.assign(q,{q:'',status:'',classId:undefined,days:undefined,low:undefined,month:'',live:'0',period:'current'});load()">{{t('common.reset')}}</el-button>
    </el-empty>
    <template v-else-if="mobile">
      <div v-for="r in data.items" :key="r.campusId+':'+r.id" class="student"><button class="person" :disabled="!r.canOpen" @click="selected=r.id;open=true">
        <strong>{{r.name}} · {{r.studentNo}}</strong> · {{r.expiresAt}} <span v-if="r.days!=null" :class="{warn:r.days<=30}">{{expiry(r.days)}}</span><br>
        <span v-for="p in periods" :key="p">{{periodName(p)}} <b :class="{warn:r[p]!=null && r[p]<r.thresholds[p]}">{{pct(r[p])}}</b> </span><br>
        {{periodName(applied.period!)}} · {{t('report.preview.unrecordedSessions')}} {{r.missing}} · {{dict.label('residenceStatuses',r.status)}} · {{t('res.workPermit')}} {{r.workPermit==null?'—':t(r.workPermit?'common.yes':'common.no')}}
        <span v-if="r.suspended" class="warn">{{t('reg.checkVisa')}}</span><br>{{r.nationality}} · {{t('res.passportExpiresAt')}} {{r.passportExpiresAt || '—'}}
      </button><template v-for="p in periods" :key="p"><span v-if="r.stamps[p]?.other">{{periodName(p)}} · {{stamp(r,p)}}</span><button v-else-if="r.stamps[p]" class="person link" @click="review(r,p)">{{periodName(p)}} · {{stamp(r,p)}}</button></template></div>
    </template>
    <el-table v-else :data="data.items" :default-sort="{prop:q.sort,order:q.desc==='1'?'descending':'ascending'}" @sort-change="sort" stripe>
      <el-table-column fixed prop="studentNo" sortable="custom" :label="t('pt.student')" min-width="114"><template #default="{ row }: any"><el-button v-if="row.canOpen" link type="primary" @click="selected=row.id;open=true">{{row.name}}</el-button><span v-else>{{row.name}}</span><br>{{row.studentNo}}</template></el-table-column>
      <el-table-column prop="days" sortable="custom" :label="t('res.expiresAt')" min-width="108"><template #default="{ row }: any">{{row.expiresAt || '—'}} <el-tag v-if="row.days!=null" :type="row.days<=30?'danger':row.days<=90?'warning':'success'">{{expiry(row.days)}}</el-tag></template></el-table-column>
      <el-table-column v-for="p in periods" :key="p" :prop="p" sortable="custom" :label="periodName(p)" min-width="120"><template #default="{ row }: any"><span :class="{warn:row[p]!=null && row[p]<row.thresholds[p]}">{{pct(row[p])}}</span><div v-if="row.stamps[p]?.other">{{stamp(row,p)}}</div><button v-else-if="row.stamps[p]" class="person link" @click="review(row,p)">{{stamp(row,p)}}</button></template></el-table-column>
      <el-table-column min-width="108"><template #header>{{periodName(applied.period!)}}<br>{{t('report.preview.unrecordedSessions')}}</template><template #default="{ row }: any"><b v-if="row.missing" class="warn">{{t('learning.profile.unrecorded',{n:row.missing})}}</b><span v-else>0</span></template></el-table-column>
      <el-table-column :label="t('res.workPermit')" min-width="124"><template #default="{ row }: any">{{row.workPermit==null?'—':t(row.workPermit?'common.yes':'common.no')}}</template></el-table-column>
      <el-table-column :label="t('res.status')" min-width="86"><template #default="{ row }: any">{{dict.label('residenceStatuses',row.status) || '—'}}<el-tag v-if="row.suspended" type="warning">{{t('reg.checkVisa')}}</el-tag></template></el-table-column>
      <el-table-column prop="nationality" :label="t('res.nationality')" min-width="64"><template #default="{ row }: any">{{row.nationality || '—'}}</template></el-table-column>
      <el-table-column prop="passportExpiresAt" :label="t('res.passportExpiresAt')" min-width="108"><template #default="{ row }: any">{{row.passportExpiresAt || '—'}}</template></el-table-column>
    </el-table>
    <el-pagination :layout="mobile?'prev,pager,next':'total,prev,pager,next'" :pager-count="5" :total="data?.total??0" :current-page="q.page" :page-size="q.pageSize" @current-change="load" />
    <small v-if="confirmed" style="color:var(--xh-text-2)">{{t('res.internal')}}</small>
    <el-drawer v-model="open" :title="t('res.title')" size="min(800px,100%)" destroy-on-close><Detail v-if="selected" :key="selected" :student-id="selected" @saved="load(q.page)" /></el-drawer>
  </div></div>
</template>
<style scoped>
.person{display:block;background:none;border:none;text-align:left;font:inherit;color:inherit;padding:0;cursor:pointer;overflow-wrap:anywhere}.person.link{color:var(--xh-primary);font-size:13px}
.el-pagination{justify-content:flex-end;flex-wrap:wrap}
.el-table .el-button,.el-table .el-tag{max-width:100%;height:auto;min-height:24px;white-space:normal;overflow-wrap:anywhere;line-height:1.5}
.student{display:block;text-align:left;font:inherit;line-height:1.9;background:var(--el-bg-color);color:inherit;border:1px solid var(--xh-border);border-radius:10px;padding:12px;width:100%;margin:10px 0;overflow-wrap:anywhere}.break{flex-basis:100%}.filters{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:18px}.filters>:deep(.el-select),.filters>:deep(.el-input-number){width:180px}.warn{color:var(--el-color-danger)}.el-pagination{margin-top:16px}
</style>
