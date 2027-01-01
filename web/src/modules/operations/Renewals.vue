<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { useAuth } from '@/stores/auth'
import { api } from '@/api/http'
import { hours, useIsMobile, useDialogWidth } from '@/utils/format'
import { fmtDate, fmtDateTime } from '@/utils/time'
import CampusSelect from '@/components/CampusSelect.vue'
import { useList } from './list'
import OrderCreateDialog from '@/modules/orders/components/OrderCreateDialog.vue'
import OrderDrawer from '@/modules/orders/components/OrderDrawer.vue'

interface Contact { id: number; createdAt: string; status: string; nextDate: string | null; note: string }
interface Package { id: number; name: string; student: { id: number; name: string; studentNo: string; campusId: number; canView:boolean; sales?:{name:string} }; hours:number; totalHours:number; usedHours:number; pendingHours:number; expireAt?:string; due:boolean; ordered:boolean; orderId?:number; latest?: Contact }
const route = useRoute(), router = useRouter()
const campusId = ref(Number(route.query.campusId) || undefined)
const mobile = useIsMobile()
const auth = useAuth(), { t } = useI18n(), width = useDialogWidth('570px'), threshold = ref(3)
if (route.query.hours && Number(route.query.hours)>=0 && Number(route.query.hours)<=1000) threshold.value=Number(route.query.hours)
const canCreate = computed(()=>!auth.me?.readOnly && auth.can(['student.enroll','order.pay']))
const orderState = ref(route.query.due === '1' ? 'pending' : route.query.orderState === 'marked' || route.query.orderState === 'ordered' ? route.query.orderState : '')
const { q, due, result, page, loading, load: fetchPage } = useList<Package,{pending:number;marked:number;ordered:number}>('renewals',
  () => ({ campusId: campusId.value || undefined, hours: threshold.value, orderState: orderState.value === 'pending' ? undefined : orderState.value || undefined }))
const drawer = ref(false), orderId = ref<number|null>(null), orderOpen = ref(false), orderStudent = ref<Package['student'] | null>(null)
function filter(state: string) {
  orderState.value = orderState.value === state ? '' : state
  due.value = orderState.value === 'pending'
  load()
}

q.value = typeof route.query.q==='string' ? route.query.q : ''
let revision = 0
async function load(p=1) {
  const id=++revision
  const keyword = q.value.trim()
  await fetchPage(p)
  if (id===revision && !loading.value && result.value && route.path==='/orders/renewals') {
    router.replace({query:{...route.query, campusId:campusId.value||undefined, q:keyword||undefined, page:page.value>1?page.value:undefined, due:due.value?'1':undefined,
      hours:threshold.value===3?undefined:threshold.value, orderState:due.value?undefined:orderState.value||undefined,}})
  }
}
onMounted(() => load(Number(route.query.page)||1))
const selected = ref<Package>(), history = ref<Contact[]>([]), status = ref('CONTACTED'), nextDate = ref<string>(), note = ref('')
const open = ref(false), busy = ref(false)
async function show(row: Package) {
  if (busy.value) return
  busy.value = true
  try {
    history.value = await api.get<Contact[]>('/operations/renewals/' + row.id)
    selected.value = row; status.value = 'CONTACTED'; note.value = ''; nextDate.value = undefined; open.value = true
  } finally { busy.value = false }
}
let matchRequest=0
async function proceed(row:Package, lastId?:number) {
  const id=++matchRequest
  const {items} = await api.get<{items:Package[]}>('/operations/renewals',{packageId:row.id})
  if(id!==matchRequest || open.value || drawer.value || orderOpen.value) return
  const current=items[0]
  if (!current || current.latest?.status!=='RENEWED' || current.latest.id!==lastId) return ElMessage.warning(t('ops.ux.recheck'))
  if (current.orderId) { orderId.value=current.orderId; drawer.value=true }
  else if (current.ordered) ElMessage.info(t('ops.ordered'))
  else if (canCreate.value) { orderStudent.value=current.student; orderOpen.value=true }
}
async function save(renew=false) {
  if (busy.value || !selected.value) return
  busy.value = true
  try {
    const row=selected.value
    const saved=await api.post<Contact>('/operations/renewals/' + row.id, {lastId:history.value[0]?.id ?? null,status:status.value,note:note.value,nextDate:nextDate.value || null})
    ElMessage.success(t('common.saved')); open.value = false; void load(page.value)
    if (renew && saved.status==='RENEWED') await proceed(row,saved.id)
  } finally { busy.value = false }
}
</script>
<template>
  <div class="page"><div class="page-card" v-loading="loading">
    <div class="toolbar">
      <CampusSelect v-model="campusId" style="width:180px" @change="load()" />
      <el-input v-model="q" maxlength="100" clearable style="width:220px" :placeholder="t('application.search')" @clear="load()" @keyup.enter="load()" />
      <label>{{ t('ops.threshold') }} <el-input-number v-model="threshold" :min="0" :max="1000" :step="0.5" @change="load()" /></label>
      <el-button @click="load()">{{ t('common.search') }}</el-button>
      <el-check-tag v-for="s in (['pending','marked','ordered'] as const)" :key="s" :checked="orderState === s" @change="filter(s)">
        {{ s === 'pending' ? t('home.todos.renewDue') : t(`ops.${s}`) }} <template v-if="result">({{ result[s] }})</template>
      </el-check-tag>
    </div>
    <el-alert v-if="!loading&&!result" type="error" :title="t('orders.ux.failed')" :closable="false"/>
    <el-empty v-else-if="result&&!result.items.length" :description="t(orderState==='pending'?'ops.ux.clear':'orders.ux.empty')">
      <el-button v-if="orderState==='pending'" @click="filter('marked')">{{t('ops.marked')}}</el-button>
      <el-button v-else @click="campusId=undefined;q='';threshold=3;filter('')">{{t('common.reset')}}</el-button>
    </el-empty>
    <div v-else-if="mobile">
      <div class="op-card" v-for="row in result?.items" :key="row.id">
        <router-link v-if="row.student.canView" :to="`/students/${row.student.id}`">{{ row.student.name }}</router-link><b v-else>{{row.student.name}}</b> · {{row.student.studentNo}}
        <div>{{row.name}} · <el-tag :type="row.due?'warning':'info'">{{hours(row.hours)}}</el-tag>
        <span v-if="row.due">{{t(row.latest?.nextDate?'ops.ux.due':'ops.ux.low')}}</span>
        <div class="muted">{{t('orders.messages.totalUsedPending')}} {{hours(row.totalHours)}} / {{hours(row.usedHours)}} / {{hours(row.pendingHours)}}</div></div>
        <div>{{ t('orders.messages.validUntil') }} {{fmtDate(row.expireAt)||'—'}} · {{row.student.sales?.name}}</div>
        <template v-if="row.latest?.status==='RENEWED'">
          <el-button v-if="row.orderId" link type="primary" @click="orderId=row.orderId;drawer=true">{{t('ops.ordered')}}</el-button>
          <span v-else>{{t(row.ordered?'ops.ordered':'ops.marked')}}</span>
          <el-button v-if="canCreate&&!row.ordered" type="primary" @click="proceed(row,row.latest.id)">{{t('ops.createRenewal')}}</el-button>
        </template>
        <span v-else-if="row.latest">{{t('ops.'+row.latest.status)}} {{row.latest.nextDate}}</span>
        <el-button link type="primary" @click="show(row)">{{t('ops.follow')}}</el-button>
      </div>
    </div>
    <el-table v-else :data="result?.items ?? []">
      <el-table-column :label="t('search.student')" min-width="160"><template #default="{ row }: any">
        <router-link v-if="row.student.canView" :to="`/students/${row.student.id}`">{{ row.student.name }}</router-link>
        <span v-else>{{ row.student.name }}</span> · {{ row.student.studentNo }}
      </template></el-table-column>
      <el-table-column min-width="150">
        <template #header>{{ t('common.status') }} <el-tooltip :content="t('ops.orderHint')"><el-icon><QuestionFilled /></el-icon></el-tooltip></template>
        <template #default="{ row }: any">
          <template v-if="row.latest?.status === 'RENEWED'">
            <strong v-if="!row.ordered" style="color:var(--el-color-danger)">{{ t('ops.marked') }}</strong>
            <el-button v-else-if="row.orderId" link type="primary" @click="orderId = row.orderId; drawer = true">{{ t('ops.ordered') }}</el-button>
            <span v-else>{{ t('ops.ordered') }}</span>
          </template>
          <template v-else>{{ row.latest ? t(`ops.${row.latest.status}`) : '—' }}<div>{{ row.latest?.nextDate }}</div></template>
        </template>
      </el-table-column>
      <el-table-column :label="t('orders.messages.vipHourPackages')+' · '+t('ops.remaining')" min-width="245"><template #default="{ row }: any">
        {{row.name}} · <el-tag :type="row.due?'warning':'info'">{{hours(row.hours)}}</el-tag>
        <span v-if="row.due">{{t(row.latest?.nextDate?'ops.ux.due':'ops.ux.low')}}</span>
        <div class="muted">{{t('orders.messages.totalUsedPending')}} {{hours(row.totalHours)}} / {{hours(row.usedHours)}} / {{hours(row.pendingHours)}}</div>
      </template></el-table-column>
      <el-table-column :label="t('orders.messages.validUntil')" min-width="115"><template #default="{ row }: any">{{ fmtDate(row.expireAt) || '—' }}</template></el-table-column>
      <el-table-column prop="student.sales.name" :label="t('orders.messages.sales')" min-width="110" />
      <el-table-column fixed="right" width="150"><template #default="{ row }: any">
        <el-button link type="primary" @click="show(row as Package)">{{ t('ops.follow') }}</el-button>
        <el-button v-if="row.latest?.status === 'RENEWED' && !row.ordered && canCreate"
          link type="primary" @click="proceed(row,row.latest.id)">{{ t('ops.createRenewal') }}</el-button>
      </template></el-table-column>
    </el-table>
    <el-pagination v-if="result && result.total>20" :layout="mobile ? 'prev,pager,next' : 'total,prev,pager,next'" :pager-count="5" :page-size="20" :total="result.total" :current-page="page" @current-change="load" />
    <OrderCreateDialog v-model="orderOpen" :student="orderStudent" @created="load(page)" />
    <OrderDrawer v-model="drawer" :order-id="orderId" @changed="load(page)" />
    <el-dialog v-model="open" :width="width" :title="`${selected?.student.name} · ${selected?.name}`" :before-close="done => !busy && done()">
      <el-form v-if="!auth.me?.readOnly" label-position="top" :disabled="busy" @submit.prevent>
        <el-form-item :label="t('common.status')"><el-select v-model="status"><el-option v-for="s in ['CONTACTED','RENEWED','DECLINED']" :key="s" :value="s" :label="t(`ops.${s}`)" /></el-select></el-form-item>
        <el-form-item v-if="status === 'CONTACTED'" :label="t('crm.messages.nextFollowUp')"><el-date-picker v-model="nextDate" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item required :label="t('crm.messages.followUpDetails')"><el-input v-model="note" type="textarea" maxlength="1000" /></el-form-item>
        <div class="toolbar" v-if="status==='RENEWED' && canCreate">
          <el-button :disabled="!note.trim()" @click="save()">{{t('ops.ux.only')}}</el-button>
          <el-button type="primary" :disabled="!note.trim()" :loading="busy" @click="save(true)">{{t('ops.ux.continue')}}</el-button>
        </div>
        <el-button v-else type="primary" :disabled="!note.trim()" :loading="busy" @click="save()">{{ t('common.save') }}</el-button>
      </el-form>
      <el-divider>{{ t('crm.messages.followUpHistory') }}</el-divider>
      <div v-for="h in history" :key="h.id" style="overflow-wrap:anywhere"><strong>{{ fmtDateTime(h.createdAt) }} · {{ t(`ops.${h.status}`) }}</strong> {{ h.nextDate }}<p>{{ h.note }}</p></div>
    </el-dialog>
  </div></div>
</template>

<style scoped>
.toolbar .el-check-tag { white-space: normal; overflow-wrap: anywhere; }
.op-card{padding:12px;border:1px solid var(--xh-border);border-radius:10px;margin-bottom:10px;line-height:1.8;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.op-card :is(a,.el-button){min-height:44px;display:inline-flex;align-items:center;height:auto;white-space:normal}
:deep(.el-table .el-button),.toolbar .el-button{white-space:normal;height:auto}
</style>
