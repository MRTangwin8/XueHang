<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { api, type Paged } from '@/api/http'
import { useDict } from '@/stores/dict'
import { useAuth } from '@/stores/auth'
import { downloadFile } from '@/utils/format'
import DictSelect from '@/components/DictSelect.vue'
import Detail from './Detail.vue'
const { t } = useI18n(), dict = useDict(), auth = useAuth()
const q = reactive({ page: 1, pageSize: 20, month: '', classId: undefined as number | undefined, status: '', days: undefined as number | undefined, low: undefined as number | undefined, period: 'current', sort: 'days', desc: '0' })
const data = ref<Paged<Record<string, unknown>>>(), classes = ref<{ id: number; name: string }[]>([]), selected = ref<number>(), open = ref(false)
const periods = ['current', 'previous', 'recent']
let latest = 0
async function load(page = 1) {
  q.page = page
  const key = ++latest, result = await api.get<Paged<Record<string, unknown>>>('/residence/students', q)
  if (key === latest) data.value = result
}
function sort({ prop, order }: { prop: string | null; order: string | null }) { q.sort = order && prop ? prop : 'days'; q.desc = order === 'descending' ? '1' : '0'; load() }
function download(kind: string) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(q)) if (v != null && v !== '') params.set(k, String(v))
  return downloadFile('/api/residence/export/' + kind + '?' + params, `residence-${kind}.xlsx`)
}
onMounted(async () => { await load(); classes.value = await api.get('/residence/classes') })
</script>
<template>
  <div class="page-card">
    <h3 class="page-title">{{t('res.list')}}</h3>
    <div class="filters">
      <el-date-picker v-model="q.month" type="month" value-format="YYYY-MM" :placeholder="t('res.current')" />
      <DictSelect v-model="q.status" dict="residenceStatuses" clearable :placeholder="t('res.status')" />
      <el-select v-model="q.classId" clearable filterable :placeholder="t('res.class')"><el-option v-for="c in classes" :key="c.id" :label="c.name" :value="c.id" /></el-select>
      <el-input-number v-model="q.days" :min="0" :max="3650" :placeholder="t('res.days')" :controls="false" />
      <el-select v-model="q.period"><el-option v-for="p in periods" :key="p" :value="p" :label="t('res.'+p)" /></el-select>
      <el-input-number v-model="q.low" :min="0" :max="100" :controls="false" :placeholder="t('res.below')" />
      <el-button type="primary" @click="load()">{{t('common.search')}}</el-button>
      <el-dropdown v-if="auth.can('residence.manage')" @command="download"><el-button>{{t('common.export')}}</el-button><template #dropdown><el-dropdown-menu>
        <el-dropdown-item command="month">{{t('res.monthlyRate')}}</el-dropdown-item><el-dropdown-item command="expiry">{{t('res.expiresAt')}} ≤ {{q.days ?? 90}} {{t('res.day')}}</el-dropdown-item><el-dropdown-item command="low">{{t('res.' + q.period)}} · {{t('res.low')}} &lt; {{q.low ?? dict.rules?.residenceThreshold}}% + {{t('res.cases')}}</el-dropdown-item>
      </el-dropdown-menu></template></el-dropdown>
    </div>
    <el-table :data="data?.items" @sort-change="sort" stripe>
      <el-table-column prop="studentNo" sortable="custom" :label="t('auth.studentNo')" min-width="125" />
      <el-table-column :label="t('profile.name')" min-width="130"><template #default="{ row }: any"><el-button link type="primary" @click="selected=row.id;open=true">{{row.name}}</el-button></template></el-table-column>
      <el-table-column prop="nationality" :label="t('res.nationality')" min-width="100" />
      <el-table-column :label="t('res.status')" min-width="120"><template #default="{ row }: any">{{dict.label('residenceStatuses',row.status)}}<el-tag v-if="row.suspended" type="warning">{{t('reg.checkVisa')}}</el-tag></template></el-table-column>
      <el-table-column prop="days" sortable="custom" :label="t('res.expiresAt')" min-width="172"><template #default="{ row }: any">{{row.expiresAt}} <el-tag v-if="row.days!=null" :type="row.days<=30?'danger':row.days<=90?'warning':'success'">{{row.days}} {{t('res.day')}}</el-tag></template></el-table-column>
      <el-table-column :label="t('res.workPermit')" min-width="120"><template #default="{ row }: any">{{row.workPermit==null?'—':t(row.workPermit?'common.yes':'common.no')}}</template></el-table-column>
      <el-table-column prop="passportExpiresAt" :label="t('res.passportExpiresAt')" min-width="120" />
      <el-table-column v-for="p in periods" :key="p" :prop="p" sortable="custom" :label="t('res.'+p)" min-width="125"><template #default="{ row }: any"><span :class="{warn:row[p]!=null && row[p]<(dict.rules?.residenceThreshold??80)}">{{row[p]==null?'—':row[p].toFixed(1)+'%'}}</span></template></el-table-column>
      <el-table-column :label="t('report.preview.unrecordedSessions')" min-width="130"><template #default="{ row }: any"><b v-if="row.stats.missing" class="warn">{{t('learning.profile.unrecorded',{n:row.stats.missing})}}</b><span v-else>0</span></template></el-table-column>
    </el-table>
    <el-pagination layout="total, prev, pager, next" :total="data?.total??0" :current-page="q.page" :page-size="q.pageSize" @current-change="load" />
    <el-drawer v-model="open" :title="t('res.title')" size="min(800px,100%)" destroy-on-close><Detail v-if="selected" :key="selected" :student-id="selected" @saved="load(q.page)" /></el-drawer>
  </div>
</template>
<style scoped>
.filters{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:18px}.filters>:deep(.el-select),.filters>:deep(.el-input-number){width:180px}.warn{color:var(--el-color-danger)}.el-pagination{margin-top:16px}
</style>
