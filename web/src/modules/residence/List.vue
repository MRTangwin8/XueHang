<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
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
  classId: numeric('classId'), status: String(initial.status || ''), days: numeric('days'), low: numeric('low'),
  period: String(initial.period || 'current'), sort: String(initial.sort || 'days'), desc: String(initial.desc || '0') })
const data = ref<Paged<any>>(), classes = ref<{ id: number; name: string }[]>([]), selected = ref<number>(), open = ref(false)
const periods = ['current', 'previous', 'recent']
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
    const result = await api.get<Paged<any>>('/residence/students', query)
    if (key !== latest) return
    data.value = result; applied.value = query
    void router.replace({ query })
  } catch { if (key === latest) failed.value = true }
  finally { if (key === latest) loading.value = false }
}
function sort({ prop, order }: { prop: string | null; order: string | null }) { q.sort = order && prop ? prop : 'days'; q.desc = order === 'descending' ? '1' : '0'; load() }
function download(kind: string) {
  if (dirty.value || loading.value || failed.value) return
  return downloadFile('/api/residence/export/' + kind + '?' + new URLSearchParams(applied.value), `residence-${kind}.xlsx`)
}
onMounted(async () => { void load(q.page); classes.value = await api.get('/residence/classes') })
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
      <span>{{t('res.statMonth')}}</span><el-date-picker v-model="q.month" type="month" value-format="YYYY-MM" :placeholder="t('res.current')" />
      <span>{{t('res.ratePeriod')}}</span><el-select v-model="q.period"><el-option v-for="p in periods" :key="p" :value="p" :label="t('res.'+p)" /></el-select>
      <el-input-number v-model="q.low" :min="0" :max="100" :controls="false" :placeholder="t('res.below')" />
      <el-dropdown :disabled="dirty || loading || failed" v-if="auth.can('residence.manage')" @command="download"><el-button :disabled="dirty || loading || failed">{{t('common.export')}}</el-button><template #dropdown><el-dropdown-menu>
        <el-dropdown-item command="month">{{t('res.monthlyRate')}} · {{periodName('current')}}</el-dropdown-item><el-dropdown-item command="expiry">{{t('res.expiresAt')}} ≤ {{q.days ?? 90}} {{t('res.day')}}</el-dropdown-item><el-dropdown-item command="low"><template v-if="q.period!=='current'">{{periodName('current')}} · </template>{{periodName(q.period)}} · {{t('res.low')}} &lt; {{q.low ?? dict.rules?.residenceThreshold}}% + {{t('res.cases')}}</el-dropdown-item>
      </el-dropdown-menu></template></el-dropdown>
    </div>
    <small v-if="dirty && !loading && !failed && auth.can('residence.manage')">{{t('res.searchFirst')}}</small>
    <p v-if="loading">{{t('common.loading')}}</p>
    <el-button v-else-if="failed" @click="load(q.page)">{{t('service.text.couldNotLoadTheListPleaseTryAgain')}}</el-button>
    <el-empty v-else-if="!data?.items.length" :description="t('common.noData')">
      <el-button @click="Object.assign(q,{q:'',status:'',classId:undefined,days:undefined,low:undefined,month:'',period:'current'});load()">{{t('common.reset')}}</el-button>
    </el-empty>
    <template v-else-if="mobile">
      <button v-for="r in data.items" :key="r.id" class="student" @click="selected=r.id;open=true">
        <strong>{{r.name}} · {{r.studentNo}}</strong> · {{r.expiresAt}} <span v-if="r.days!=null" :class="{warn:r.days<=30}">{{expiry(r.days)}}</span><br>
        <span v-for="p in periods" :key="p">{{periodName(p)}} <b :class="{warn:r[p]!=null && r[p]<(dict.rules?.residenceThreshold??80)}">{{r[p]==null?'—':r[p].toFixed(1)+'%'}}</b> </span><br>
        {{periodName(applied.period!)}} · {{t('report.preview.unrecordedSessions')}} {{r.missing}} · {{dict.label('residenceStatuses',r.status)}} · {{t('res.workPermit')}} {{r.workPermit==null?'—':t(r.workPermit?'common.yes':'common.no')}}
        <span v-if="r.suspended" class="warn">{{t('reg.checkVisa')}}</span><br>{{r.nationality}} · {{t('res.passportExpiresAt')}} {{r.passportExpiresAt || '—'}}
      </button>
    </template>
    <el-table v-else :data="data.items" :default-sort="{prop:q.sort,order:q.desc==='1'?'descending':'ascending'}" @sort-change="sort" stripe>
      <el-table-column fixed prop="studentNo" sortable="custom" :label="t('pt.student')" min-width="114"><template #default="{ row }: any"><el-button link type="primary" @click="selected=row.id;open=true">{{row.name}}</el-button><br>{{row.studentNo}}</template></el-table-column>
      <el-table-column prop="days" sortable="custom" :label="t('res.expiresAt')" min-width="108"><template #default="{ row }: any">{{row.expiresAt || '—'}} <el-tag v-if="row.days!=null" :type="row.days<=30?'danger':row.days<=90?'warning':'success'">{{expiry(row.days)}}</el-tag></template></el-table-column>
      <el-table-column v-for="p in periods" :key="p" :prop="p" sortable="custom" :label="periodName(p)" min-width="98"><template #default="{ row }: any"><span :class="{warn:row[p]!=null && row[p]<(dict.rules?.residenceThreshold??80)}">{{row[p]==null?'—':row[p].toFixed(1)+'%'}}</span></template></el-table-column>
      <el-table-column min-width="108"><template #header>{{periodName(applied.period!)}}<br>{{t('report.preview.unrecordedSessions')}}</template><template #default="{ row }: any"><b v-if="row.missing" class="warn">{{t('learning.profile.unrecorded',{n:row.missing})}}</b><span v-else>0</span></template></el-table-column>
      <el-table-column :label="t('res.workPermit')" min-width="124"><template #default="{ row }: any">{{row.workPermit==null?'—':t(row.workPermit?'common.yes':'common.no')}}</template></el-table-column>
      <el-table-column :label="t('res.status')" min-width="86"><template #default="{ row }: any">{{dict.label('residenceStatuses',row.status) || '—'}}<el-tag v-if="row.suspended" type="warning">{{t('reg.checkVisa')}}</el-tag></template></el-table-column>
      <el-table-column prop="nationality" :label="t('res.nationality')" min-width="64"><template #default="{ row }: any">{{row.nationality || '—'}}</template></el-table-column>
      <el-table-column prop="passportExpiresAt" :label="t('res.passportExpiresAt')" min-width="108"><template #default="{ row }: any">{{row.passportExpiresAt || '—'}}</template></el-table-column>
    </el-table>
    <el-pagination :layout="mobile?'prev,pager,next':'total,prev,pager,next'" :pager-count="5" :total="data?.total??0" :current-page="q.page" :page-size="q.pageSize" @current-change="load" />
    <el-drawer v-model="open" :title="t('res.title')" size="min(800px,100%)" destroy-on-close><Detail v-if="selected" :key="selected" :student-id="selected" @saved="load(q.page)" /></el-drawer>
  </div></div>
</template>
<style scoped>
.el-pagination{justify-content:flex-end;flex-wrap:wrap}
.el-table .el-button,.el-table .el-tag{max-width:100%;height:auto;min-height:24px;white-space:normal;overflow-wrap:anywhere;line-height:1.5}
.student{display:block;text-align:left;font:inherit;line-height:1.9;background:var(--el-bg-color);color:inherit;border:1px solid var(--xh-border);border-radius:10px;padding:12px;width:100%;margin:10px 0;overflow-wrap:anywhere}.break{flex-basis:100%}.filters{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:18px}.filters>:deep(.el-select),.filters>:deep(.el-input-number){width:180px}.warn{color:var(--el-color-danger)}.el-pagination{margin-top:16px}
</style>
