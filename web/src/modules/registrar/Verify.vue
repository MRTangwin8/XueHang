<script setup lang="ts">
import {ref,onBeforeUnmount} from 'vue'
import {useI18n} from 'vue-i18n'
import { fetchApi } from '@/api/http'
import { publicLink } from '@/utils/publicLink'
import LangSwitcher from '@/components/LangSwitcher.vue'
const {t}=useI18n(),data=ref<any>(),failed=ref(false)
const tags=['referrer','robots'].map((name,i)=>{const tag=document.createElement('meta');tag.name=name;tag.content=i?'noindex, nofollow':'no-referrer';document.head.append(tag);return tag})
onBeforeUnmount(()=>tags.forEach(tag=>tag.remove()))
const { token, forget } = publicLink('xh.certificate', 'c')
const unavailable = ref(false)
async function verify(){
  unavailable.value = false
  if (!token) { failed.value = true; return }
  try{
    const res=await fetchApi('/api/registrar/verify',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})})
    if(res.status===404) { forget(); failed.value=true; return }
    if(!res.ok){unavailable.value=true;return}
    data.value=await res.json()
  }catch{unavailable.value=true}
}
void verify()
</script>
<template><main class="page-card"><LangSwitcher/><h2>{{t('reg.verify')}}</h2>
  <el-result v-if="failed" icon="warning" :title="t('res.invalid')"/>
  <el-result v-else-if="unavailable" icon="warning" :title="t('orders.ux.failed')">
    <template #extra><el-button type="primary" @click="verify">{{ t('res.retry') }}</el-button></template>
  </el-result>
  <el-result v-else-if="data" :icon="data.valid?'success':'error'" :title="t(data.valid?'transcript.valid':'transcript.voided')" :sub-title="t('reg.'+data.type)"><template #extra><strong>{{data.serial}}</strong><p>{{data.issuedOn}}</p><p>{{[data.name,data.program].filter(Boolean).join(' · ')}}</p></template></el-result><p v-else>{{t('common.loading')}}</p></main></template>
<style scoped>main{max-width:560px;margin:8vh auto;padding:32px}h2{text-align:center}</style>
