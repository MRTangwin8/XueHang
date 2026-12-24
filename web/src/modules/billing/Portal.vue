<script setup lang="ts">
import {onMounted,ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {money} from '@/utils/format'
import {api} from '@/api/http'
const {t}=useI18n(),data=ref<any>()
onMounted(async()=>{data.value=await api.get('/billing/portal')})
</script>
<template><div v-if="data" class="page">
  <h2>{{t('billing.portal.title')}}</h2>
  <div class="orders"><section v-for="o in data.orders" :key="o.id" class="page-card"><b>{{o.orderNo}}</b>
    <p>{{t('billing.portal.payable')}}　{{money(o.payableAmount,o.currency)}}</p><p>{{t('billing.portal.paid')}}　{{money(o.paidAmount,o.currency)}}</p>
    <strong v-if="o.next">{{t('billing.portal.next')}}　{{o.next.dueOn}} · {{money(o.next.amount,o.currency)}}</strong>
  </section></div>
  <div class="page-card"><h3 class="page-title">{{t('billing.portal.docs')}}</h3><el-empty v-if="!data.documents.length"/>
    <router-link v-for="d in data.documents" :key="d.id" :to="'/portal/billing/print/'+d.id">
      <div>{{t('billing.print.'+d.kind)}} · {{d.issuedOn}}<br><small>{{d.serial}}</small><div v-if="d.dueOn">{{t('billing.print.due')}} {{d.dueOn}}</div></div>
      <div><b>{{money(d.amount,d.currency)}}</b><br>{{t('billing.state.'+d.state)}}</div>
    </router-link></div></div></template>
<style scoped>.orders{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:12px}strong{color:var(--xh-teal)}a{text-decoration:none;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;line-height:1.8;padding:16px 0;border-bottom:1px solid var(--xh-border);color:var(--xh-primary)}a>div:last-child{text-align:right}small{color:var(--xh-text-2)}</style>
