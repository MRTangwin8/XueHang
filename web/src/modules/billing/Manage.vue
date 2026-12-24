<script setup lang="ts">
import {computed,ref,onMounted} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {ElMessage,ElMessageBox} from 'element-plus'
import {api} from '@/api/http'
import {useAuth} from '@/stores/auth'
import {useDict} from '@/stores/dict'
import {today} from '@/utils/time'
import {money,downloadFile} from '@/utils/format'
import CampusSelect from '@/components/CampusSelect.vue'
import {useUrlFilters} from '../orders/useUrlFilters'
import IssueDialog from './IssueDialog.vue'
const {t}=useI18n(),router=useRouter(),auth=useAuth(),dict=useDict()
const rows=ref<any[]>([]),total=ref(0),selected=ref<any[]>([]),groups=ref<any[]>([]),sums=ref<Record<string,number>>({})
const dialog=ref<InstanceType<typeof IssueDialog>>(),busy=ref(false),notify=ref(false)
const manage=computed(()=>auth.can('order.all')&&!auth.me?.readOnly)
const pay=computed(()=>manage.value||auth.can('order.pay')&&!auth.me?.readOnly)
let request=0
async function load(params:Record<string,unknown>){
  const id=++request
  const result=await api.get<any>(params.view==='ledger'?'/billing':'/billing/pending',params)
  if(id!==request)return
  rows.value=result.items;total.value=result.total;sums.value=result.sums??{};selected.value=[]
}
const uf=useUrlFilters(['view','q','kind','state','dueBefore','from','to'],['campusId','classGroupId'],load)
const f=uf.filters as Record<string,any>,ledger=computed(()=>f.view==='ledger')
const {page,pageSize,range}=uf
onMounted(async()=>{groups.value=await api.get('/billing/classes')})
function print(items:any[]){router.push({path:'/orders/billing/print',query:{ids:items.map(d=>d.id).join(',')}})}
async function batch(){
  if(selected.value.length>100)return ElMessage.warning(t('billing.limit'))
  if(ledger.value)return print(selected.value)
  busy.value=true
  try {
    const result=await api.post<any>('/billing/invoices/batch',selected.value.map(({orderId,dueOn})=>({orderId,dueOn,notifyStudent:notify.value})))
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
function exportRows(){return downloadFile('/api/billing/export?'+new URLSearchParams(uf.params() as Record<string,string>),t('billing.ledger')+'.xlsx')}
</script>
<template><div class="page">
  <div class="page-head"><el-radio-group :model-value="ledger?'ledger':'pending'" @change="v=>router.replace({query:{view:String(v)}})"><el-radio-button v-for="k in ['pending','ledger']" :key="k" :value="k">{{t('billing.'+k)}}</el-radio-button></el-radio-group><span class="spacer"/>
    <el-button v-if="auth.can('order.billing')" icon="Setting" @click="router.push('/orders/billing/settings')">{{t('billing.settings')}}</el-button></div>
  <div class="page-card"><div class="toolbar">
    <el-input v-model="f.q" clearable style="width:225px" :placeholder="t(ledger?'billing.searchLedger':'billing.search')" @keyup.enter="uf.search"/>
    <CampusSelect v-model="f.campusId" style="width:140px"/>
    <template v-if="ledger"><el-select clearable v-model="f.kind" style="width:125px" :placeholder="t('billing.kind')"><el-option v-for="k in ['INVOICE','RECEIPT']" :key="k" :value="k" :label="t('billing.print.'+k)"/></el-select>
      <el-select v-model="f.state" clearable style="width:130px" :placeholder="t('common.status')"><el-option v-for="k in ['OPEN','OVERDUE','SETTLED','CANCELLED','VALID','REFUNDED','VOID']" :key="k" :value="k" :label="t('billing.state.'+k)"/></el-select>
      <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD" style="max-width:280px"/>
    </template>
    <template v-else><el-select v-model="f.classGroupId" filterable clearable style="width:170px" :placeholder="t('billing.group')"><el-option v-for="g in groups" :key="g.id" :value="g.id" :label="g.name"/></el-select>
      <el-date-picker v-model="f.dueBefore" value-format="YYYY-MM-DD" :placeholder="t('billing.before')"/></template>
    <el-button icon="Search" @click="uf.search">{{t('common.search')}}</el-button>
    <el-button v-if="ledger" @click="exportRows">{{t('common.export')}}</el-button>
  </div>
  <div class="toolbar"><b v-for="(n,c) in f.kind?sums:{}" :key="c">{{t('billing.print.total')}} {{money(n,c)}}</b><span class="spacer"/>
    <el-checkbox v-if="pay&&!ledger&&dict.rules?.billingPortal" v-model="notify">{{t('billing.notify')}}</el-checkbox>
    <el-button v-if="ledger||pay" type="primary" :disabled="!selected.length" :loading="busy" @click="batch">{{t(ledger?'billing.printAction':'billing.batch')}} ({{selected.length}})</el-button></div>
  <el-table :data="rows" @selection-change="v=>selected=v">
    <el-table-column v-if="ledger||pay" type="selection" width="45"/>
    <el-table-column v-if="ledger" :label="t('billing.serial')" min-width="170"><template #default="{ row }: any">{{row.serial}}<div class="muted">{{row.issuedOn}} · {{row.addressee}}</div></template></el-table-column>
    <el-table-column :label="t('orders.messages.student')" min-width="160"><template #default="{ row }: any">{{row.student.name}} · {{row.student.studentNo}}<div class="muted">{{row.orderNo}}</div></template></el-table-column>
    <el-table-column :label="t('billing.print.due')" min-width="145"><template #default="{ row }: any"><span :class="{'text-danger':!ledger&&row.dueOn&&row.dueOn<today()}">{{row.dueOn||'—'}}</span> <small v-if="row.index">{{t('billing.part',{n:row.index})}}</small><span v-if="row.stale" class="text-danger">{{t('billing.stale')}}</span></template></el-table-column>
    <el-table-column :label="t('billing.print.amount')" min-width="110" align="right"><template #default="{ row }: any">{{money(row.amount,row.currency)}}</template></el-table-column>
    <el-table-column v-if="ledger" :label="t('common.status')" min-width="110"><template #default="{ row }: any"><el-tag :type="['OVERDUE','REFUNDED'].includes(row.state)?'warning':'info'">{{t('billing.state.'+row.state)}}</el-tag><div>{{row.voidReason}}</div></template></el-table-column>
    <el-table-column :label="t('common.operation')" :width="ledger?170:105" fixed="right"><template #default="{ row }: any">
      <template v-if="ledger"><el-button link type="primary" @click="print([row])">{{t('billing.printAction')}}</el-button>
        <template v-if="manage&&!row.voidedAt"><el-button v-if="row.kind==='RECEIPT'&&row.snapshot" link type="primary" @click="dialog?.open(row.orderId,undefined,row.paymentId,row)">{{t('billing.reissue')}}</el-button><el-button link type="danger" @click="cancel(row.id)">{{t('billing.void')}}</el-button></template></template>
      <el-button v-else-if="pay" link type="primary" @click="dialog?.open(row.orderId,row.dueOn||undefined)">{{t('billing.issue')}}</el-button>
    </template></el-table-column>
  </el-table>
  <div class="pager"><el-pagination :current-page="page" :page-size="pageSize" :total="total" layout="total, prev, pager, next" @current-change="uf.setPage"/></div></div>
  <IssueDialog ref="dialog" @changed="uf.reload"/>
</div></template>
