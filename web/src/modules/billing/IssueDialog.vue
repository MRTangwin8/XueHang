<script setup lang="ts">
import {computed,ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'
import {api} from '@/api/http'
import {ElMessage} from 'element-plus'
import {financeMoney as money} from '../orders/financeMoney'
import {useDialogWidth} from '@/utils/format'
import {useDict} from '@/stores/dict'
import {languages,honorifics} from './printText'
const {t}=useI18n(),router=useRouter(),dict=useDict(),width=useDialogWidth('680px')
const emit=defineEmits<{changed:[]}>()
const visible=ref(false),busy=ref(false),form=ref<any>(),draft=ref<any>()
const isReceipt=computed(()=>!!form.value.paymentId)
const mismatch=computed(()=>form.value.lines.reduce((n:number,l:any)=>n+l.amount,0)!==form.value.amount)
let request=0
const afterPayment=ref(false)
function warnPending(){if(afterPayment.value) ElMessage.warning(t('orders.ux.unissued'))}
async function open(orderId:number,dueOn?:string,paymentId?:number,old?:any,paid=false){
  const id=++request
  let d
  try { d=old ?? await api.get<any>('/billing/draft',{orderId,dueOn,paymentId}) }
  catch { if(paid) ElMessage.warning(t('orders.ux.unissued')); return }
  if(id!==request)return
  afterPayment.value=paid
  draft.value=d
  form.value={orderId,paymentId,dueOn,source:dueOn?'installment':'balance',amount:d.amount,addressee:d.addressee,lang:d.lang,
    honorific:d.snapshot.honorific,lines:d.snapshot.lines.map((l:any)=>({...l})),note:d.snapshot.note,proviso:d.snapshot.proviso,stampBox:d.snapshot.stampBox,
    voidPrevious:true,notifyStudent:false,replacesId:old?.id}
  visible.value=true
}
defineExpose({open})
function changeAmount(){
  const f=form.value,d=draft.value
  f.lines=f.source==='custom'?[{name:d.snapshot.lines[0].name,amount:f.amount,tax:d.snapshot.lines[0].tax}]:d.snapshot.lines.map((l:any)=>({...l}))
}
function sourceChanged(){form.value.amount=draft.value.balance;form.value.voidPrevious=form.value.source!=='custom';changeAmount()}
async function submit(){
  if(busy.value) return
  const f=form.value
  const path=f.replacesId?`receipts/${f.replacesId}/reissue`:isReceipt.value?'receipts':'invoices'
  busy.value=true
  try {
    const doc=await api.post<any>('/billing/'+path,f)
    afterPayment.value=false
    visible.value=false
    emit('changed')
    await router.push({path:'/orders/billing/print',query:{ids:doc.id}})
  } catch { warnPending() } finally {busy.value=false}
}
</script>
<template><el-dialog v-model="visible" :before-close="done=>!busy&&done()" @close="warnPending" append-to-body destroy-on-close :width="width" :title="t(form?.replacesId?'billing.reissue':form?.paymentId?'billing.print.RECEIPT':'billing.issue')">
  <el-alert v-if="form?.replacesId" :title="t('billing.ux.replace',{serial:draft.serial})" type="warning" :closable="false"/>
  <el-alert v-if="afterPayment" :title="t('orders.ux.unissued')" type="info" :closable="false"/>
  <el-form v-if="form" label-position="top">
    <el-form-item v-if="!isReceipt && form.source!=='installment'"><el-radio-group v-model="form.source" @change="sourceChanged"><el-radio-button v-for="k in ['balance','custom']" :key="k" :value="k">{{t('billing.'+k)}}</el-radio-button></el-radio-group></el-form-item>
    <el-form-item :label="t('billing.print.amount')"><el-input-number v-if="form.source==='custom'" v-model="form.amount" :min="1" :max="draft.balance" :precision="0" @change="changeAmount"/><span v-if="form.source==='custom'">{{draft.currency}}</span><strong v-else>{{money(form.amount,draft.currency)}}</strong></el-form-item>
    <el-form-item :label="t('billing.addressee')"><el-input style="flex:1" v-model="form.addressee"/><el-select v-model="form.honorific" style="width:100px"><el-option v-for="h in honorifics" :key="h" :value="h"/></el-select></el-form-item>
    <el-form-item v-if="isReceipt" :label="t('billing.proviso')"><el-input v-model="form.proviso"/></el-form-item>
    <el-form-item v-else :label="t('billing.print.due')"><el-date-picker v-model="form.dueOn" value-format="YYYY-MM-DD" :disabled="form.source==='installment'"/></el-form-item>
    <el-collapse><el-collapse-item :title="t('billing.more')">
      <div v-for="(line,i) in form.lines" :key="i" class="line"><el-input v-model="line.name"/><el-input-number v-model="line.amount" :precision="0" :controls="false"/>
        <el-select v-model="line.tax"><el-option v-for="k in ['NONE','T10','EXEMPT']" :key="k" :label="t('billing.tax.'+k)" :value="k" :disabled="draft.currency!=='JPY'&&k==='T10'"/></el-select>
        <el-button icon="Delete" :disabled="form.lines.length===1" @click="form.lines.splice(i,1)"/></div>
      <el-button link type="primary" @click="form.lines.push({name:'',amount:0,tax:form.lines[0].tax})">{{t('billing.add')}}</el-button>
      <el-form-item :label="t('billing.lang')"><el-select v-model="form.lang"><el-option v-for="(name,k) in languages" :key="k" :value="k" :label="name"/></el-select></el-form-item>
      <el-form-item :label="t('common.remark')"><el-input v-model="form.note" type="textarea"/></el-form-item>
      <el-checkbox v-if="isReceipt" v-model="form.stampBox">{{t('billing.stampBox')}}</el-checkbox>
    </el-collapse-item></el-collapse>
    <el-alert v-if="mismatch" type="warning" :title="t('billing.mismatch')" :closable="false"/>
    <el-checkbox v-if="!isReceipt" v-model="form.voidPrevious">{{t(form.source==='installment'?'billing.voidPrevious':'billing.voidAll')}}</el-checkbox>
    <el-checkbox v-if="dict.rules?.billingPortal" v-model="form.notifyStudent">{{t('billing.notify')}}</el-checkbox>
  </el-form>
  <template #footer><el-button :disabled="busy" @click="visible=false">{{t('common.cancel')}}</el-button><el-button type="primary" :disabled="mismatch" :loading="busy" @click="submit">{{t('billing.confirm')}}</el-button></template>
</el-dialog></template>
<style scoped>.line{display:grid;grid-template-columns:2fr 1fr 1.2fr auto;gap:6px;margin-bottom:6px}.line>*{min-width:0;width:100%}@media(max-width:550px){.line{grid-template-columns:1fr 1fr}}</style>
