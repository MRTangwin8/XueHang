<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import { api, type Paged } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { today } from '@/utils/time'
import { downloadFile, hours, useIsMobile, useDialogWidth } from '@/utils/format'
import CampusSelect from '@/components/CampusSelect.vue'
import Worktime from './Worktime.vue'
import { reviewedAlert } from './review'
const worktime = ref<InstanceType<typeof Worktime>>()
const { t } = useI18n(), dict = useDict(), auth = useAuth(), can = auth.can('residence.manage') && !auth.me?.readOnly, router = useRouter(), route = useRoute(), width = useDialogWidth('640px')
const initial = route.query, tab = ref(String(initial.tab || 'students'))
const q = reactive({ month: String(initial.month || today().slice(0, 7)), page: Number(initial.page) || 1, campusId: Number(initial.campusId) || undefined, q: String(initial.q || ''), filter: String(initial.filter || 'all'), status: String(initial.status || 'OPEN'), kind: String(initial.kind || '') })
const mobile = useIsMobile(), alert = ref<any>(), record = ref(''), saving = ref(false), loading = ref(true), failed = ref(false)
const data = ref<Paged<any>>(), selected = ref<number>(), drawer = ref(false), dialog = ref(false)
const form = ref<{ id?: number; campusId?: number; name: string; fromOn: string; toOn: string }>({ name: '', fromOn: '', toOn: '' })
const params = computed(() => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)])))
let seq = 0
async function load(page = 1) {
  q.page = page
  const key = ++seq
  void router.replace({ query: { tab: tab.value, ...params.value } })
  loading.value = true; failed.value = false
  try {
    if (tab.value === 'vacations') {
      const items = await api.get<Record<string, unknown>[]>('/parttime/vacations', params.value)
      if (key === seq) data.value = { items, total: items.length, page: 1, pageSize: items.length }
    } else {
      const result = await api.get<Paged<Record<string, unknown>>>(tab.value === 'alerts' ? '/parttime/alerts' : '/parttime', params.value)
      if (key !== seq) return
      if (!result.items.length && page > 1) return void load(page - 1)
      data.value = result
    }
  } catch { if (key === seq) failed.value = true }
  finally { if (key === seq) loading.value = false }
}
onMounted(() => load(q.page))
function show(id: number, warning?: any) {
  selected.value = id; alert.value = warning; record.value = ''; drawer.value = true
}
const identity = computed(() => {
  const row = data.value?.items.find(r => (r.studentId ?? r.id) === selected.value)
  const student = row?.student ?? row
  return student ? student.name + ' · ' + student.studentNo : ''
})
const focusDate = computed(() => alert.value?.peakOn || alert.value?.fromOn)
function syncAlerts(rows: any[]) {
  if (alert.value) alert.value = reviewedAlert(alert.value, rows)
}
async function resolveAlert() {
  if (saving.value || !record.value.trim()) return
  const id = alert.value.id
  saving.value = true
  try {
    await api.post('/parttime/alerts/' + id + '/close', { record: record.value, updatedAt: alert.value.updatedAt })
    if (alert.value?.id === id) drawer.value = false
    await load(q.page)
  } catch (e: any) {
    if (e.response?.status === 409 && alert.value?.id === id) await Promise.all([worktime.value?.load(), load(q.page)])
  } finally { saving.value = false }
}
async function save() {
  const f = form.value
  if (f.id) await api.put('/parttime/vacations/' + f.id, f)
  else await api.post('/parttime/vacations', f)
  dialog.value = false; await load()
}
async function remove(id: number, name: string) {
  if (!await ElMessageBox.confirm(t('common.confirmDelete', { name })).then(() => true, () => false)) return
  await api.delete('/parttime/vacations/' + id); await load()
}
function download() { return downloadFile('/api/parttime/export?' + new URLSearchParams(params.value), 'worktime.xlsx') }
</script>
<template>
  <div class="page"><div class="page-card">
    <el-tabs v-model="tab" @tab-change="data=undefined;load()"><el-tab-pane v-for="key in ['students','alerts','vacations']" :key="key" :name="key" :label="t('pt.'+key)"/></el-tabs>
    <el-alert v-if="tab==='vacations'" type="info" :closable="false" :title="t('pt.hint')"/>
    <div class="toolbar">
      <CampusSelect v-model="q.campusId" style="width:160px" @change="load()"/>
      <template v-if="tab==='students'"><el-date-picker v-model="q.month" type="month" value-format="YYYY-MM" :clearable="false" style="width:145px" @change="load()"/><el-input v-model="q.q" clearable :placeholder="t('pt.search')" style="width:190px" @keyup.enter="load()" @clear="load()"/><el-button @click="load()">{{ t('common.search') }}</el-button><el-button v-if="auth.can('residence.manage')" @click="download">{{ t('common.export') }}</el-button></template>
      <template v-else-if="tab==='alerts'"><el-radio-group v-model="q.status" @change="load()"><el-radio-button v-for="k in ['OPEN','CLOSED']" :key="k" :value="k">{{ t('pt.'+k) }}</el-radio-button></el-radio-group><el-select v-model="q.kind" style="width:180px" :placeholder="t('pt.kind')" clearable @change="load()"><el-option v-for="k in ['WEEK','DAY','CHECK','PERMIT']" :key="k" :value="k" :label="t('pt.'+k)"/></el-select></template>
      <el-button v-else-if="can" type="primary" @click="form={campusId:q.campusId,name:'',fromOn:'',toOn:''};dialog=true">{{ t('pt.addVacation') }}</el-button>
    </div>
    <template v-if="tab==='students'">
      <el-radio-group v-model="q.filter" @change="load()"><el-radio-button v-for="k in ['all','allOpen','unreported','monthFlags','nojob']" :key="k" :value="k==='monthFlags'?'over':k==='allOpen'?'alert':k">{{ t('pt.'+k) }}</el-radio-button></el-radio-group>
    </template>
    <p v-if="loading">{{t('common.loading')}}</p>
    <el-button v-else-if="failed" @click="load(q.page)">{{t('service.text.couldNotLoadTheListPleaseTryAgain')}}</el-button>
    <el-empty v-else-if="!data?.items.length" :description="t('pt.'+tab)+' · '+t('common.noData')" />
    <template v-else-if="mobile && tab!=='vacations'">
      <article v-for="r in data.items" :key="r.id" class="page-card">
        <template v-if="tab==='students'">
          <el-button link type="primary" @click="show(r.id)">{{r.name}} · {{r.studentNo}}</el-button>
          <p>{{t('pt.max')}} {{hours(r.max/60)}} · {{t('pt.total')}} {{hours(r.minutes/60)}} · {{t(r.report==null?'pt.unreported':r.report?'pt.worked':'pt.nojob')}}</p>
          <p>{{r.status?dict.label('residenceStatuses',r.status):t('pt.unknown')}} · {{t('pt.'+r.permit)}} · {{t('pt.jobs')}} {{r.jobs}}</p>
          <span v-for="k in r.kinds" :key="k" class="danger">{{t('pt.'+k)}} </span>
          <el-button v-if="r.alerts" type="danger" plain @click="show(r.id,r.latestAlert)">{{t('pt.allOpen')}} {{r.alerts}}</el-button>
        </template>
        <template v-else>
          <strong>{{r.student.name}} · {{r.student.studentNo}}</strong>
          <p>{{t('pt.'+r.kind)}} · {{r.fromOn}} – {{r.toOn}}</p>
          <p>{{r.peakOn}} · {{hours(r.minutes/60)}} {{r.record}}</p>
          <el-button type="primary" plain @click="show(r.studentId,r)">{{t('pt.history')}}</el-button>
        </template>
      </article>
    </template>
    <template v-else-if="tab==='students'">
      <el-table :data="data?.items" @row-click="(r:any)=>show(r.id)">
        <el-table-column :label="t('pt.student')" min-width="155" fixed><template #default="{ row }: any"><el-button type="primary" link @click.stop="show(row.id)">{{ row.studentNo }} · {{ row.name }}</el-button></template></el-table-column>
        <el-table-column :label="t('pt.visa')" min-width="140"><template #default="{ row }: any">{{ row.status?dict.label('residenceStatuses',row.status):t('pt.unknown') }}</template></el-table-column>
        <el-table-column :label="t('pt.permit')" min-width="135"><template #default="{ row }: any">{{ t('pt.'+row.permit) }}</template></el-table-column>
        <el-table-column prop="jobs" :label="t('pt.jobs')"/>
        <el-table-column v-for="k in ['total','max']" :key="k" :label="t('pt.'+k)" min-width="115"><template #default="{ row }: any"><span :class="{danger:k==='max'&&row.kinds.includes('WEEK')}">{{ hours((k==='total'?row.minutes:row.max)/60) }}</span><template v-if="k==='total'"><div v-for="kind in row.kinds" :key="kind" class="danger">{{t('pt.'+kind)}}</div></template></template></el-table-column>
        <el-table-column :label="t('pt.allOpen')" min-width="152"><template #default="{ row }: any"><el-button v-if="row.alerts" link type="danger" @click.stop="show(row.id,row.latestAlert)">{{ t('pt.OPEN') }} {{ row.alerts }}</el-button><span v-else>0</span></template></el-table-column>
        <el-table-column :label="t('pt.report')" min-width="95"><template #default="{ row }: any"><el-tag :type="row.report==null?'warning':'success'">{{ t(row.report==null?'pt.unreported':row.report?'pt.worked':'pt.nojob') }}</el-tag></template></el-table-column>
      </el-table>
    </template>
    <el-table v-else-if="tab==='alerts'" :data="data?.items">
      <el-table-column :label="t('pt.student')" min-width="160"><template #default="{ row }: any"><el-button link type="primary" @click="show(row.studentId,row)">{{ row.student.studentNo }} · {{ row.student.name }}</el-button></template></el-table-column>
      <el-table-column :label="t('pt.kind')" min-width="130"><template #default="{ row }: any">{{ t('pt.'+row.kind) }}</template></el-table-column>
      <el-table-column :label="t('pt.range')" min-width="210"><template #default="{ row }: any">{{ row.fromOn }} – {{ row.toOn }}</template></el-table-column>
      <el-table-column :label="t('pt.peak')" min-width="160"><template #default="{ row }: any">{{ row.kind==='PERMIT'?'':row.peakOn }} {{ hours(row.minutes/60) }}</template></el-table-column>
      <el-table-column :label="t('pt.record')" min-width="130"><template #default="{ row }: any"><el-button v-if="can&&row.status==='OPEN'" link type="primary" @click="show(row.studentId,row)">{{ t('pt.record') }}</el-button>{{ row.record }}</template></el-table-column>
    </el-table>
    <el-table v-else :data="data?.items"><el-table-column prop="campus.name" :label="t('pt.campus')"/><el-table-column prop="name" :label="t('pt.name')"/><el-table-column prop="fromOn" :label="t('pt.start')" min-width="115"/><el-table-column prop="toOn" :label="t('pt.end')" min-width="115"/>
      <el-table-column v-if="can" min-width="120"><template #default="{ row }: any"><el-button link @click="form={...row};dialog=true">{{ t('common.edit') }}</el-button><el-button type="danger" link @click="remove(row.id,row.name)">{{ t('common.delete') }}</el-button></template></el-table-column>
    </el-table>
    <div class="pager" v-if="tab!=='vacations'"><el-pagination :current-page="q.page" :page-size="20" :total="data?.total??0" :layout="mobile?'prev,pager,next':'total,prev,pager,next'" :pager-count="5" @current-change="load"/></div>
    <el-drawer v-model="drawer" :size="mobile?'100%':width" :title="alert?identity+' · '+t('pt.'+alert.kind)+' · '+focusDate:t('pt.title')" destroy-on-close>
      <Worktime v-if="selected" ref="worktime" :key="selected+':'+alert?.id" :student-id="selected" :focus-date="focusDate" :initial-month="focusDate?.slice(0,7) || q.month" @changed="load(q.page)" @alerts="syncAlerts"/>
      <template #footer v-if="alert">
        <div>{{alert.fromOn}} – {{alert.toOn}} · {{t('pt.'+alert.kind)}} · {{hours(alert.minutes/60)}} · {{t('pt.'+alert.status)}} {{alert.record}}</div>
        <el-input v-if="record && alert.status!=='OPEN'" :model-value="record" type="textarea" readonly/>
        <template v-if="can && alert.status==='OPEN'">
          <el-input v-model="record" :placeholder="t('pt.record')" type="textarea" maxlength="4000"/>
          <el-button type="primary" size="large" :loading="saving" :disabled="!record.trim()" @click="resolveAlert">{{t('pt.saveAlert')}}</el-button>
        </template>
      </template>
    </el-drawer>
    <el-dialog v-model="dialog" :width="width" :title="t(form.id?'pt.editVacation':'pt.addVacation')"><el-form label-position="top">
      <el-form-item :label="t('pt.campus')"><CampusSelect v-model="form.campusId" :disabled="!!form.id" :clearable="false"/></el-form-item><el-form-item :label="t('pt.name')"><el-input v-model="form.name"/></el-form-item>
      <el-form-item :label="t('pt.start')"><el-date-picker v-model="form.fromOn" value-format="YYYY-MM-DD"/></el-form-item><el-form-item :label="t('pt.end')"><el-date-picker v-model="form.toOn" value-format="YYYY-MM-DD"/></el-form-item>
    </el-form><template #footer><el-button @click="dialog=false">{{ t('common.cancel') }}</el-button><el-button type="primary" @click="save">{{ t('common.save') }}</el-button></template></el-dialog>
  </div></div>
</template>
<style scoped>.el-alert+.toolbar,.el-table{margin-top:16px}.danger{color:var(--el-color-danger)}article{overflow-wrap:anywhere;line-height:1.65}article .el-button{min-height:44px;white-space:normal;height:auto;max-width:100%}.el-radio-group{flex-wrap:wrap}</style>
