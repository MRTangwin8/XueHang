<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessageBox } from 'element-plus'
import { api, type Paged } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { today } from '@/utils/time'
import { downloadFile, hours, useDialogWidth } from '@/utils/format'
import CampusSelect from '@/components/CampusSelect.vue'
import Worktime from './Worktime.vue'
const { t } = useI18n(), dict = useDict(), can = useAuth().can('residence.manage'), router = useRouter(), route = useRoute(), width = useDialogWidth('640px')
const initial = route.query, tab = ref(String(initial.tab || 'students'))
const q = reactive({ month: String(initial.month || today().slice(0, 7)), page: Number(initial.page) || 1, campusId: Number(initial.campusId) || undefined, q: String(initial.q || ''), filter: String(initial.filter || 'all'), status: String(initial.status || 'OPEN'), kind: String(initial.kind || '') })
const data = ref<Paged<Record<string, unknown>>>(), selected = ref<number>(), drawer = ref(false), dialog = ref(false)
const form = ref<{ id?: number; campusId?: number; name: string; fromOn: string; toOn: string }>({ name: '', fromOn: '', toOn: '' })
const params = computed(() => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)])))
let seq = 0
async function load(page = 1) {
  q.page = page
  const key = ++seq
  void router.replace({ query: { tab: tab.value, ...params.value } })
  if (tab.value === 'vacations') {
    const items = await api.get<Record<string, unknown>[]>('/parttime/vacations', params.value)
    if (key === seq) data.value = { items, total: items.length, page: 1, pageSize: items.length }
  } else {
    const result = await api.get<Paged<Record<string, unknown>>>(tab.value === 'alerts' ? '/parttime/alerts' : '/parttime', params.value)
    if (key === seq) data.value = result
  }
}
onMounted(() => load(q.page))
function show(id: number) { selected.value = id; drawer.value = true }
async function close(id: number) {
  const result = await ElMessageBox.prompt(t('pt.record'), t('pt.close'), { inputType: 'textarea', inputPattern: /\S/ }).catch(() => null)
  if (!result) return
  await api.post(`/parttime/alerts/${id}/close`, { record: result.value }); await load(q.page)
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
      <template v-if="tab==='students'"><el-date-picker v-model="q.month" type="month" value-format="YYYY-MM" :clearable="false" style="width:145px" @change="load()"/><el-input v-model="q.q" clearable :placeholder="t('pt.search')" style="width:190px" @keyup.enter="load()" @clear="load()"/><el-button @click="load()">{{ t('common.search') }}</el-button><el-button v-if="can" @click="download">{{ t('common.export') }}</el-button></template>
      <template v-else-if="tab==='alerts'"><el-radio-group v-model="q.status" @change="load()"><el-radio-button v-for="k in ['OPEN','CLOSED']" :key="k" :value="k">{{ t('pt.'+k) }}</el-radio-button></el-radio-group><el-select v-model="q.kind" style="width:180px" :placeholder="t('pt.kind')" clearable @change="load()"><el-option v-for="k in ['WEEK','DAY','CHECK','PERMIT']" :key="k" :value="k" :label="t('pt.'+k)"/></el-select></template>
      <el-button v-else-if="can" type="primary" @click="form={campusId:q.campusId,name:'',fromOn:'',toOn:''};dialog=true">{{ t('pt.addVacation') }}</el-button>
    </div>
    <template v-if="tab==='students'">
      <el-radio-group v-model="q.filter" @change="load()"><el-radio-button v-for="k in ['all','alert','unreported','over','nojob']" :key="k" :value="k">{{ t('pt.'+k) }}</el-radio-button></el-radio-group>
      <el-table :data="data?.items" @row-click="(r:any)=>show(r.id)">
        <el-table-column :label="t('pt.student')" min-width="155" fixed><template #default="{ row }: any"><el-button type="primary" link @click.stop="show(row.id)">{{ row.studentNo }} · {{ row.name }}</el-button></template></el-table-column>
        <el-table-column :label="t('pt.visa')" min-width="140"><template #default="{ row }: any">{{ row.status?dict.label('residenceStatuses',row.status):t('pt.unknown') }}</template></el-table-column>
        <el-table-column :label="t('pt.permit')" min-width="135"><template #default="{ row }: any">{{ t('pt.'+row.permit) }}</template></el-table-column>
        <el-table-column prop="jobs" :label="t('pt.jobs')"/>
        <el-table-column v-for="k in ['total','max']" :key="k" :label="t('pt.'+k)" min-width="115"><template #default="{ row }: any"><span :class="{danger:row.over}">{{ hours((k==='total'?row.minutes:row.max)/60) }}</span></template></el-table-column>
        <el-table-column :label="t('pt.alert')" min-width="110"><template #default="{ row }: any"><el-tag v-if="row.alerts" type="danger">{{ row.alerts }}</el-tag><span v-else>0</span></template></el-table-column>
        <el-table-column :label="t('pt.report')" min-width="95"><template #default="{ row }: any"><el-tag :type="row.report==null?'warning':'success'">{{ t(row.report==null?'pt.unreported':row.report?'pt.worked':'pt.nojob') }}</el-tag></template></el-table-column>
      </el-table>
    </template>
    <el-table v-else-if="tab==='alerts'" :data="data?.items">
      <el-table-column :label="t('pt.student')" min-width="160"><template #default="{ row }: any"><el-button link type="primary" @click="show(row.studentId)">{{ row.student.studentNo }} · {{ row.student.name }}</el-button></template></el-table-column>
      <el-table-column :label="t('pt.kind')" min-width="130"><template #default="{ row }: any">{{ t('pt.'+row.kind) }}</template></el-table-column>
      <el-table-column :label="t('pt.range')" min-width="210"><template #default="{ row }: any">{{ row.fromOn }} – {{ row.toOn }}</template></el-table-column>
      <el-table-column :label="t('pt.peak')" min-width="160"><template #default="{ row }: any">{{ row.kind==='PERMIT'?'':row.peakOn }} {{ hours(row.minutes/60) }}</template></el-table-column>
      <el-table-column :label="t('pt.record')" min-width="130"><template #default="{ row }: any"><el-button v-if="can&&row.status==='OPEN'" link type="primary" @click="close(row.id)">{{ t('pt.close') }}</el-button>{{ row.record }}</template></el-table-column>
    </el-table>
    <el-table v-else :data="data?.items"><el-table-column prop="campus.name" :label="t('pt.campus')"/><el-table-column prop="name" :label="t('pt.name')"/><el-table-column prop="fromOn" :label="t('pt.start')" min-width="115"/><el-table-column prop="toOn" :label="t('pt.end')" min-width="115"/>
      <el-table-column v-if="can" min-width="120"><template #default="{ row }: any"><el-button link @click="form={...row};dialog=true">{{ t('common.edit') }}</el-button><el-button type="danger" link @click="remove(row.id,row.name)">{{ t('common.delete') }}</el-button></template></el-table-column>
    </el-table>
    <div class="pager" v-if="tab!=='vacations'"><el-pagination :current-page="q.page" :page-size="20" :total="data?.total??0" layout="total,prev,pager,next" @current-change="load"/></div>
    <el-drawer v-model="drawer" :size="width" :title="t('pt.title')" destroy-on-close><Worktime v-if="selected" :key="selected" :student-id="selected" :initial-month="q.month" @changed="load(q.page)"/></el-drawer>
    <el-dialog v-model="dialog" :width="width" :title="t(form.id?'pt.editVacation':'pt.addVacation')"><el-form label-position="top">
      <el-form-item :label="t('pt.campus')"><CampusSelect v-model="form.campusId" :disabled="!!form.id" :clearable="false"/></el-form-item><el-form-item :label="t('pt.name')"><el-input v-model="form.name"/></el-form-item>
      <el-form-item :label="t('pt.start')"><el-date-picker v-model="form.fromOn" value-format="YYYY-MM-DD"/></el-form-item><el-form-item :label="t('pt.end')"><el-date-picker v-model="form.toOn" value-format="YYYY-MM-DD"/></el-form-item>
    </el-form><template #footer><el-button @click="dialog=false">{{ t('common.cancel') }}</el-button><el-button type="primary" @click="save">{{ t('common.save') }}</el-button></template></el-dialog>
  </div></div>
</template>
<style scoped>.toolbar,.el-table{margin-top:16px}.danger{color:var(--el-color-danger)}</style>
