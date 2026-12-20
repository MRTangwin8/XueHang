<script setup lang="ts">
import { ref, onMounted, reactive, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { downloadFile, useDialogWidth } from '@/utils/format'
import UserSelect from '@/components/UserSelect.vue'
import OrgSelect from '@/modules/crm/components/OrgSelect.vue'
import Fields from './Fields.vue'
import { basic, clean, closed, stages } from './model'
const props = defineProps<{
  stats?: boolean
}>()
const route = useRoute(), router = useRouter(), auth = useAuth(), { t } = useI18n(), width = useDialogWidth('820px')
const admin = computed(() => auth.can('intake.manage') && !auth.me?.readOnly)
const terms = ref<any[]>([]), rows = ref<any[]>([]), counts = ref<any>({}), total = ref(0), open = ref(false), form = ref<any>({})
const q = reactive<any>({
  termId: Number(route.query.termId) || undefined, group: route.query.group || 'all', page: Number(route.query.page) || 1, status: route.query.status || '', q: route.query.q || '', nationality: route.query.nationality || '', ownerId: Number(route.query.ownerId) || undefined, organizationId: Number(route.query.organizationId) || undefined
})
const metrics = [
  'group', 'applied', 'accepted', 'submitted', 'issued', 'denied', 'takenBack', 'pending', 'denialRate', 'refused', 'withdrawn', 'arrived', 'enrolled', 'fillRate'
]
let seq = 0

async function load(reset = true) {
  if (!q.termId)
    return
  if (reset)
    q.page = 1
  const n = ++seq
  await router.replace({ query: { ...q } })
  const res = await api.get<any>(props.stats ? '/intake/stats' : '/intake/applicants', q)
  if (n !== seq)
    return
  rows.value = props.stats ? res : res.items
  counts.value = res.counts ?? {}
  total.value = res.total ?? 0
}
watch(() => props.stats, () => { rows.value = []; open.value = false; void load(); })
onMounted(async () => {
  terms.value = await api.get('/intake/terms')
  q.termId ||= terms.value.find(x => x.status === 'OPEN')?.id ?? terms.value[0]?.id
  await load(false)
})

function start() { form.value = { termId: q.termId, language: 'zh-CN', ownerId: auth.me?.id }; open.value = true; }

async function create() { const { id } = await api.post<any>('/intake/applicants', clean(form.value)); await router.push('/intake/' + id); }

function download() { const kind = props.stats ? 'stats' : 'list'; return downloadFile(`/api/intake/export?termId=${q.termId}&group=${encodeURIComponent(q.group)}&kind=${kind}`, `intake-${kind}.xlsx`); }
</script>
<template><div class="page">
  <div class="page-card"><div class="toolbar">
    <el-select v-model="q.termId" :placeholder="t('intake.terms')" style="width:260px" @change="load()"><el-option v-for="r in terms" :key="r.id" :label="r.campus.name+' · '+r.name" :value="r.id"/></el-select>
    <el-select v-if="stats" v-model="q.group" style="width:180px" @change="load()"><el-option v-for="g in ['all','nationality','organization']" :key="g" :value="g" :label="g==='all'?t('common.all'):t('intake.'+g)"/></el-select>
    <template v-else>
      <el-input v-model="q.q" clearable :placeholder="t('common.search')" @keyup.enter="load()"/>
      <el-input v-model="q.nationality" clearable :placeholder="t('res.nationality')" @keyup.enter="load()"/>
      <OrgSelect intake v-model="q.organizationId" :placeholder="t('intake.organization')"/><UserSelect v-model="q.ownerId" :placeholder="t('intake.ownerId')"/>
      <el-button @click="load()">{{t('common.search')}}</el-button>
      <el-button v-if="admin" type="primary" :disabled="!terms.some(x=>x.id===q.termId&&x.status==='OPEN')" @click="start">{{t('common.add')}}</el-button>
    </template>
    <el-button v-if="auth.can('intake.manage')" :disabled="!q.termId" @click="download">{{t('common.export')}}</el-button>
  </div>
  <template v-if="stats"><p>{{t('intake.formula')}}</p><el-table :data="rows"><el-table-column v-for="k in metrics" :key="k" :fixed="k==='group'" :label="t('intake.'+k)" min-width="130"><template #default="{ row }: any">{{row[k]==null?'—':k==='group'&&q.group==='all'?t('common.all'):row[k]+(k.endsWith('Rate')?'%':'')}}</template></el-table-column></el-table></template>
  <template v-else>
    <div class="statuses"><el-check-tag v-for="s in ['',...stages,...closed]" :key="s" :checked="q.status===s" @click="q.status=s;load()">{{s?t('intake.'+s)+' · '+(counts[s]||0):t('common.all')}}</el-check-tag></div>
    <el-table :data="rows"><el-table-column fixed :label="t('intake.name')" width="155"><template #default="{ row }: any"><router-link :to="'/intake/'+row.id">{{row.name}}</router-link></template></el-table-column>
      <el-table-column v-for="k in ['nativeName','nationality','organization','ownerId','status','progress','due']" :key="k" min-width="145" :label="t('intake.'+k)"><template #default="{ row }: any">{{k==='organization'?row.organization?.name:k==='ownerId'?row.owner.name:k==='status'?t('intake.'+row.status):k==='due'?row.due?.slice(0,10):row[k]}}</template></el-table-column>
    </el-table>
    <div class="pager"><el-pagination v-model:current-page="q.page" :page-size="20" :total="total" layout="total, prev, pager, next" @current-change="load(false)"/></div>
  </template></div>
  <el-dialog v-model="open" :title="t('intake.list')" :width="width"><Fields v-model="form" :keys="basic"/><template #footer><el-button type="primary" @click="create">{{t('common.create')}}</el-button></template></el-dialog>
</div></template>
<style scoped>.toolbar :deep(.el-select),.toolbar .el-input{width:170px}.statuses{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}.statuses .el-check-tag{font-size:13px}a{color:var(--xh-primary);font-weight:600}</style>
