<script setup lang="ts">
import {computed,ref,onMounted,watch} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {ElMessage,ElMessageBox} from 'element-plus'
import {api} from '@/api/http'
import {useAuth} from '@/stores/auth'
import {useDict} from '@/stores/dict'
import {financeMoney as money} from '../orders/financeMoney'
import {downloadFile,useIsMobile} from '@/utils/format'
import CampusSelect from '@/components/CampusSelect.vue'
import {useUrlFilters} from '../orders/useUrlFilters'
import IssueDialog from './IssueDialog.vue'
import OrderDrawer from '../orders/components/OrderDrawer.vue'
const drawer=ref(false),orderId=ref<number|null>(null)
const {t}=useI18n(),router=useRouter(),auth=useAuth(),dict=useDict()
const rows=ref<any[]>([]),total=ref(0),selected=ref<any[]>([]),groups=ref<any[]>([]),sums=ref<Record<string,number>>({})
const dialog=ref<InstanceType<typeof IssueDialog>>(),busy=ref(false),notify=ref(false)
const manage=computed(()=>auth.can('order.all')&&!auth.me?.readOnly)
const pay=computed(()=>manage.value||auth.can('order.pay')&&!auth.me?.readOnly)
const applied=ref<Record<string,unknown>>()
const mobile=useIsMobile(), invoiceId=ref<number>(), loading=ref(false), failed=ref(false)
watch(mobile,()=>{selected.value=[]})
const canCollect=(row:any)=>auth.can('order.pay')&&!auth.me?.readOnly&&!row.student.deletedAt&&row.kind==='INVOICE'&&['OPEN','OVERDUE'].includes(row.state)
function showOrder(row:any,collect=false){invoiceId.value=collect?row.id:undefined;orderId.value=row.orderId;drawer.value=true}
function switchView(view:string){router.replace({query:{view,q:f.q||undefined,campusId:f.campusId||undefined}})}
function part(row:any){return row.index??row.snapshot?.installment?.index}
function selectable(row:any){return ledger.value ? row.state!=='OUTDATED' : !row.stale}
let request=0
async function load(params:Record<string,unknown>){
  const id=++request
  applied.value=undefined
  selected.value=[]
  rows.value=[]
  sums.value={}
  loading.value=true;failed.value=false
  let result
  try {result=await api.get<any>(params.view==='ledger'?'/billing':'/billing/pending',params)}
  catch {if(id===request){failed.value=true;total.value=0} return}
  finally {if(id===request)loading.value=false}
  if(id!==request)return
  const last=Math.max(1,Math.ceil(result.total/pageSize.value))
  if(page.value>last)return uf.setPage(last)
  applied.value=params
  rows.value=result.items;total.value=result.total;sums.value=result.sums??{};selected.value=[]
}
const uf=useUrlFilters(['view','q','kind','state','dueBefore','from','to'],['campusId','classGroupId'],load)
const f=uf.filters as Record<string,any>,ledger=computed(()=>f.view==='ledger')
const {page,pageSize,range}=uf
onMounted(async()=>{groups.value=await api.get('/billing/classes')})
function print(items:any[]){router.push({path:'/orders/billing/print',query:{ids:items.map(d=>d.id).join(',')}})}
async function batch(){
  if(busy.value||!selected.value.length)return
  if(selected.value.length>100)return ElMessage.warning(t('billing.limit'))
  if(ledger.value)return print(selected.value)
  busy.value=true
  try {
    const result=await api.post<any>('/billing/invoices/batch',selected.value.map(({orderId,dueOn,amount,index,currency})=>({orderId,dueOn,expectedAmount:amount,index,currency,notifyStudent:notify.value})))
    if(result.failed.length) await ElMessageBox.alert(result.failed.map((r:any)=>`#${r.orderId} ${r.dueOn??''} ${r.reason}`).join('\n'),t('billing.pending')).catch(()=>undefined)
    uf.reload()
    if(result.success.length)print(result.success)
  }finally{busy.value=false}
}
async function cancel(id:number){
  const answer=await ElMessageBox.prompt(t('billing.reason'),t('billing.void'),{inputPattern:/\S/,inputErrorMessage:t('billing.reason')}).catch(()=>null)
  if(!answer)return
  await api.post(`/billing/${id}/void`,{reason:answer.value});uf.reload()
}
function exportRows(){return downloadFile('/api/billing/export?'+new URLSearchParams(applied.value as Record<string,string>),t('billing.ledger')+'.xlsx')}
</script>
<template><div class="page">
  <div class="page-head"><el-radio-group :model-value="ledger?'ledger':'pending'" @change="v=>switchView(String(v))"><el-radio-button v-for="k in ['pending','ledger']" :key="k" :value="k">{{t('billing.'+k)}}</el-radio-button></el-radio-group><span class="spacer"/>
    <el-button v-if="auth.can('order.billing')" icon="Setting" @click="router.push('/orders/billing/settings')">{{t('billing.settings')}}</el-button></div>
  <div class="page-card" v-loading="loading"><div class="toolbar">
    <el-input v-model="f.q" clearable style="width:252px" :placeholder="t(ledger?'billing.searchLedger':'billing.search')" @keyup.enter="uf.search"/>
    <CampusSelect v-model="f.campusId" style="width:128px"/>
    <template v-if="ledger"><el-select clearable v-model="f.kind" style="width:110px" :placeholder="t('billing.kind')"><el-option v-for="k in ['INVOICE','RECEIPT']" :key="k" :value="k" :label="t('billing.print.'+k)"/></el-select>
      <el-select v-model="f.state" clearable style="width:128px" :placeholder="t('common.status')"><el-option v-for="k in ['OPEN','OVERDUE','OUTDATED','SETTLED','CANCELLED','VALID','REFUNDED','VOID']" :key="k" :value="k" :label="t('billing.state.'+k)"/></el-select>
      <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD" :start-placeholder="t('billing.ux.from')" :end-placeholder="t('billing.ux.to')" style="flex:1 1 234px;min-width:0;max-width:320px"/>
    </template>
    <template v-else><el-select v-model="f.classGroupId" filterable clearable style="width:170px" :placeholder="t('billing.group')"><el-option v-for="g in groups" :key="g.id" :value="g.id" :label="g.name"/></el-select>
      <el-date-picker v-model="f.dueBefore" value-format="YYYY-MM-DD" :placeholder="t('billing.before')" style="width:280px"/></template>
    <el-button icon="Search" @click="uf.search">{{t('common.search')}}</el-button>
    <el-button v-if="ledger" :disabled="!applied||JSON.stringify(applied)!==JSON.stringify(uf.params())" @click="exportRows">{{t('common.export')}}</el-button>
  </div>
  <p v-if="!ledger" class="muted">{{t('billing.ux.hint')}}</p>
  <div v-if="applied?.kind||(!mobile&&selected.length)" class="toolbar"><b v-for="(n,c) in applied?.kind?sums:{}" :key="c">{{t('billing.print.total')}} {{money(n,c)}}</b><span class="spacer"/>
    <el-checkbox v-if="!mobile&&pay&&!ledger&&dict.rules?.billingPortal" v-model="notify">{{t('billing.notify')}}</el-checkbox>
    <el-button v-if="!mobile&&selected.length" type="primary" :disabled="!selected.length" :loading="busy" @click="batch">{{t(ledger?'billing.ux.printSelected':'billing.batch')}} ({{selected.length}})</el-button></div>
  <el-alert v-if="failed" :closable="false" type="error" :title="t('orders.ux.failed')"/>
  <el-empty v-else-if="!loading&&!rows.length" :description="t(ledger?'orders.ux.empty':'billing.ux.empty')">
    <el-button v-if="!ledger" @click="switchView('ledger')">{{t('billing.ledger')}}</el-button>
    <el-button v-else @click="router.replace({query:{view:'ledger'}})">{{t('common.reset')}}</el-button>
  </el-empty>
  <div v-else-if="mobile">
    <div v-for="row in rows" :key="row.id??row.orderId+':'+row.dueOn" class="bill-card">
      <el-checkbox v-if="ledger||pay" :model-value="selected.includes(row)" @change="v=>selected=v?[...selected,row]:selected.filter(r=>r!==row)" :disabled="!selectable(row)">{{row.student.name}} · {{row.student.studentNo}}</el-checkbox>
      <b v-else>{{row.student.name}} · {{row.student.studentNo}}</b>
      <el-tag v-if="row.student.deletedAt" type="info">{{t('billing.deletedStudent')}}</el-tag>
      <div v-if="ledger">{{row.serial}} · {{row.issuedOn}} · {{row.addressee}} <el-tag :type="row.state==='OVERDUE'?'danger':'info'">{{t('billing.state.'+row.state)}}</el-tag> {{row.voidReason}}</div>
      <div><b>{{money(row.amount,row.currency)}}</b> <small v-if="part(row)">{{t('billing.part',{n:part(row)})}}</small> <span :class="{'text-danger':row.state==='OVERDUE'}">{{row.dueOn || (row.kind==='RECEIPT'?'':t('billing.ux.noDue'))}}</span></div>
      <div v-if="row.stale" class="text-danger">{{t('billing.stale')}}</div>
      <el-button link type="primary" @click="showOrder(row)">{{row.orderNo}}</el-button>
      <div class="bill-actions">
      <template v-if="ledger">
        <el-button v-if="canCollect(row)" :link="!mobile" type="primary" @click="showOrder(row,true)">{{t('orders.messages.recordPayment')}}</el-button>
        <el-button v-if="row.state !== 'OUTDATED'" link type="primary" @click="print([row])">{{t('billing.ux.original')}}</el-button>
        <el-button v-else-if="pay&&!row.student.deletedAt" link type="primary" @click="dialog?.open(row.orderId,row.reopenDueOn||undefined)">{{ t('billing.reopen') }}</el-button>
        <template v-if="manage&&!row.voidedAt"><el-button v-if="row.kind==='RECEIPT'&&row.snapshot&&!row.student.deletedAt" link type="primary" @click="dialog?.open(row.orderId,undefined,row.paymentId,row)">{{t('billing.reissue')}}</el-button><el-button link type="danger" @click="cancel(row.id)">{{t('billing.void')}}</el-button></template></template>
      <el-button v-else-if="pay" link type="primary" @click="dialog?.open(row.orderId,row.dueOn||undefined)">{{t('billing.issue')}}</el-button>
      </div>
    </div>
    <div v-if="selected.length" class="batch">
      <el-checkbox v-if="pay&&!ledger&&dict.rules?.billingPortal" v-model="notify">{{t('billing.notify')}}</el-checkbox>
      <el-button type="primary" :loading="busy" @click="batch">{{t(ledger?'billing.ux.printSelected':'billing.batch')}} ({{selected.length}})</el-button>
    </div>
  </div>
  <el-table v-else :data="rows" @selection-change="v=>selected=v">
    <el-table-column v-if="ledger||pay" type="selection" width="45" :selectable="selectable"/>
    <el-table-column v-if="ledger" :label="t('billing.serial')" min-width="170"><template #default="{ row }: any">{{row.serial}}<div class="muted">{{row.issuedOn}} · {{row.addressee}}</div></template></el-table-column>
    <el-table-column :label="t('orders.messages.student')" min-width="160"><template #default="{ row }: any">{{row.student.name}} · {{row.student.studentNo}}<el-tag v-if="row.student.deletedAt" type="info">{{t('billing.deletedStudent')}}</el-tag><div class="muted"><el-button v-if="ledger" link type="primary" @click="showOrder(row)">{{row.orderNo}}</el-button><template v-else>{{row.orderNo}}</template></div></template></el-table-column>
    <el-table-column :label="t('billing.print.due')" min-width="145"><template #default="{ row }: any"><span :class="{'text-danger':row.state==='OVERDUE'}"><small v-if="part(row)">{{t('billing.part',{n:part(row)})}} · </small>{{row.dueOn||(row.kind==='RECEIPT'?'—':t('billing.ux.noDue'))}}</span><span v-if="row.stale" class="text-danger">{{t('billing.stale')}}</span></template></el-table-column>
    <el-table-column :label="t('billing.print.amount')" min-width="140" align="right"><template #default="{ row }: any">{{money(row.amount,row.currency)}}</template></el-table-column>
    <el-table-column v-if="ledger" :label="t('common.status')" min-width="110"><template #default="{ row }: any"><el-tag :type="['OVERDUE','REFUNDED'].includes(row.state)?'warning':'info'">{{t('billing.state.'+row.state)}}</el-tag><div>{{row.voidReason}}</div></template></el-table-column>
    <el-table-column :label="t('common.operation')" :width="ledger?250:125" fixed="right"><template #default="{ row }: any">
      <div class="bill-actions">
      <template v-if="ledger">
        <el-button v-if="canCollect(row)" :link="!mobile" type="primary" @click="showOrder(row,true)">{{t('orders.messages.recordPayment')}}</el-button>
        <el-button v-if="row.state !== 'OUTDATED'" link type="primary" @click="print([row])">{{t('billing.ux.original')}}</el-button>
        <el-button v-else-if="pay&&!row.student.deletedAt" link type="primary" @click="dialog?.open(row.orderId,row.reopenDueOn||undefined)">{{ t('billing.reopen') }}</el-button>
        <template v-if="manage&&!row.voidedAt"><el-button v-if="row.kind==='RECEIPT'&&row.snapshot&&!row.student.deletedAt" link type="primary" @click="dialog?.open(row.orderId,undefined,row.paymentId,row)">{{t('billing.reissue')}}</el-button><el-button link type="danger" @click="cancel(row.id)">{{t('billing.void')}}</el-button></template></template>
      <el-button v-else-if="pay" link type="primary" @click="dialog?.open(row.orderId,row.dueOn||undefined)">{{t('billing.issue')}}</el-button>
      </div>
    </template></el-table-column>
  </el-table>
  <div v-if="total>pageSize" class="pager"><el-pagination :pager-count="5" :current-page="page" :page-size="pageSize" :total="total" layout="total, prev, pager, next" @current-change="uf.setPage"/></div></div>
  <IssueDialog ref="dialog" @changed="uf.reload"/>
  <OrderDrawer v-model="drawer" :order-id="orderId" :invoice-id="invoiceId" @changed="uf.reload"/>
</div></template>
<style scoped>
.bill-card{padding:12px;border:1px solid var(--xh-border);border-radius:10px;margin-bottom:10px;overflow-wrap:anywhere;line-height:1.7}
.bill-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.bill-actions .el-button{margin:0;white-space:normal;height:auto}
.bill-card .bill-actions .el-button{min-height:44px}
.toolbar .el-button{margin-left:0}
.bill-actions .el-button--danger{margin-left:auto}
.bill-card>.el-button,.bill-card .el-checkbox{min-height:44px;height:auto;white-space:normal;max-width:100%}
.bill-card :deep(.el-checkbox__label){white-space:normal}
.batch{position:sticky;bottom:0;background:var(--el-bg-color);padding:8px 8px calc(8px + env(safe-area-inset-bottom));z-index:2}
.batch :is(.el-button,.el-checkbox){white-space:normal;min-height:44px;height:auto;max-width:100%}
.batch :deep(.el-checkbox__label){white-space:normal}
:deep(.el-table .el-button){white-space:normal;height:auto}
:deep(.el-table){font-variant-numeric:tabular-nums}
</style>
