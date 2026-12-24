<script setup lang="ts">
import {ref,watch,nextTick} from 'vue'
import {useRoute} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {ensureLocales} from '@/i18n'
import {api} from '@/api/http'
import Sheet from './Sheet.vue'
import {languages,type Lang} from './printText'
const {t}=useI18n(),route=useRoute(),docs=ref<any[]>([]),lang=ref<Lang>()
watch(()=>route.fullPath,async()=>{
  docs.value=[]
  const rows=route.params.id?[await api.get<any>('/billing/portal/documents/'+route.params.id)]:await api.get<any[]>('/billing/documents',{ids:route.query.ids})
  await ensureLocales([...new Set<Lang>(rows.map(r=>r.lang))])
  lang.value=rows.every(r=>r.lang===rows[0].lang)?rows[0]?.lang:undefined
  docs.value=rows
},{immediate:true})
async function change(value:Lang){if(await ensureLocales([value])) lang.value=value}
async function print(){
  await nextTick()
  await Promise.allSettled([...document.querySelectorAll<HTMLImageElement>('.bill-pages img')].map(i=>i.decode()))
  window.print()
}
</script>
<template><div class="page"><div class="toolbar"><el-button @click="$router.back()">{{t('common.back')}}</el-button>
  <el-select style="width:150px" :model-value="lang" :placeholder="t('billing.lang')" @change="change"><el-option v-for="(name,k) in languages" :key="k" :label="name" :value="k"/></el-select>
  <el-button type="primary" icon="Printer" :disabled="!docs.length||docs.some(d=>!d.snapshot)" @click="print">{{t('billing.printAction')}}</el-button></div>
  <div class="bill-pages"><Sheet v-for="d in docs" :key="d.id" :doc="d" :lang="lang"/></div></div></template>
<style>
@media print{@page{size:A4 portrait;margin:16mm}body:has(.bill-pages) :is(.sidebar,.topbar,.portal .bar,.toolbar,.el-overlay,.tabs,.portal nav){display:none!important}body:has(.bill-pages) :is(.layout,.main,.content,.portal,.body,.page,.page-card,.bill-pages){display:block!important;overflow:visible!important;height:auto!important;padding:0!important;margin:0!important;box-shadow:none!important;background:white!important}}
</style>
