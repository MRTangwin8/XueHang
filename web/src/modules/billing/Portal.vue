<script setup lang="ts">
import {onMounted,ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {money} from '@/utils/format'
import {api} from '@/api/http'
const {t}=useI18n(),data=ref<any>()
const failed=ref(false)
onMounted(async()=>{try{data.value=await api.get('/billing/portal')}catch{failed.value=true}})
function current(o:any){
  return data.value.documents.find((d:any)=>d.orderId===o.id && d.kind==='INVOICE' && d.snapshot?.source==='installment' &&
    d.dueOn===o.next.dueOn && ['OVERDUE','OPEN'].includes(d.state))
}
</script>
<template><el-alert v-if="failed" :title="t('orders.ux.failed')" type="error" :closable="false"/><div v-else-if="data" class="page">
  <div class="page-head"><h2>{{t('billing.portal.title')}}</h2></div>
  <div class="orders"><section v-for="o in data.orders" :key="o.id" class="page-card"><template v-if="o.next">
      {{t('billing.ux.current')}} <el-tag v-if="current(o)" :type="current(o).state==='OVERDUE'?'danger':'warning'">{{t('billing.state.'+current(o).state)}}</el-tag>
      <strong>{{money(o.next.amount,o.currency)}}</strong>{{t('billing.print.due')}} {{o.next.dueOn}}
    </template>
    <el-tag v-else-if="o.status==='PAID'" type="success">{{t('billing.state.SETTLED')}}</el-tag>
    <p>{{t('billing.portal.payable')}}　{{money(o.payableAmount,o.currency)}}</p><p>{{t('billing.portal.paid')}}　{{money(o.paidAmount,o.currency)}}</p>
    <small>{{t('orders.messages.orderNumber')}} {{o.orderNo}}</small>
  </section></div>
  <div class="page-card"><h3 class="page-title">{{t('billing.portal.docs')}}</h3><el-empty v-if="!data.documents.length" :description="t('billing.ux.noDocs')"/>
    <component v-for="d in data.documents" :key="d.id" class="doc" :is="d.state==='OUTDATED'?'div':'router-link'" :to="'/portal/billing/print/'+d.id">
      <div>{{t('billing.ux.'+d.kind)}} · <time>{{d.issuedOn}}</time><br><small>{{d.serial}}</small><div v-if="d.dueOn">{{t('billing.print.due')}} <time>{{d.dueOn}}</time></div></div>
      <div v-if="d.state === 'OUTDATED'">{{ t('billing.state.OUTDATED') }}<br>{{ t('billing.portal.waitInvoice') }}</div>
      <div v-else><b>{{money(d.amount,d.currency)}}</b><br><el-tag :type="d.state==='OVERDUE'?'danger':d.state==='SETTLED'?'success':d.state==='OPEN'?'warning':'info'">{{t('billing.state.'+d.state)}}</el-tag> <span class="view">{{t('common.view')}} →</span></div>
    </component></div></div></template>
<style scoped>.orders{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px}strong{display:block;font-size:22px;margin:8px 0}.doc{text-decoration:none;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;line-height:1.8;padding:16px 0;border-bottom:1px solid var(--xh-border);color:var(--xh-text);overflow-wrap:anywhere}.view{color:var(--xh-primary)}.doc>div:last-child{text-align:right;margin-left:auto}small{color:var(--xh-text-2)}
.doc:last-child{border-bottom:0;padding-bottom:0}.doc time,.doc b{white-space:nowrap}.doc .view{margin-left:6px}
</style>
