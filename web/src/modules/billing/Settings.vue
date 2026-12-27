<script setup lang="ts">
import { computed,onMounted,ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { today } from '@/utils/time'
import { clone } from '@/utils/format'
import FileUpload from '@/components/FileUpload.vue'
import { languages,honorifics } from './printText'
import Sheet from './Sheet.vue'
const {t}=useI18n(),auth=useAuth(),data=ref<any>(),campus=ref(0),receipt=ref(false),busy=ref(false)
let original:any
async function load(){
  data.value=await api.get('/billing/settings')
  for(const c of data.value.options) data.value.campuses[c.id]??={}
  original=clone(data.value)
  if(!data.value.campuses[campus.value]) campus.value=data.value.canEditBase?0:data.value.options[0]?.id ?? 0
}
onMounted(load)
const form=computed(()=>campus.value?data.value.campuses[campus.value]:data.value.base)
const cfg=computed(()=>({...data.value.base,...form.value}))
function toggle(k:string,on:unknown){if(on) form.value[k]=data.value.base[k];else delete form.value[k]}
const preview=computed(()=>{
  const c=cfg.value,r=receipt.value,tax=c.defaultTax
  return {kind:r?'RECEIPT':'INVOICE',lang:c.defaultLang,serial:(r?'RCP':'INV')+'-2026-00001',issuedOn:today(),dueOn:today(),amount:120000,currency:'JPY',addressee:t('billing.example'),
    snapshot:{issuer:c,honorific:c.honorific,student:{no:'S001',name:t('billing.example')},orderNo:'SO001',lines:[{name:t('billing.fee'),amount:120000,tax}],taxes:{T10:120000,tax:10909,EXEMPT:120000},
      proviso:c.proviso,method:'—',bank:r?'':c.bank,note:r?c.receiptNote:c.invoiceNote}}
})
async function save(){
  busy.value=true
  try {
    const patch:any={campuses:{},unset:{},original:{campuses:{}}}
    function diff(current:any,before:any,id?:number){
      for(const k of Object.keys(data.value.base)){
        if(current[k]===before[k])continue
        if(id){
          if(k in current)(patch.campuses[id]??={})[k]=current[k]
          else (patch.unset[id]??=[]).push(k)
          ;(patch.original.campuses[id]??={})[k]=before[k]
        }else{
          ;(patch.base??={})[k]=current[k]
          ;(patch.original.base??={})[k]=before[k]
        }
      }
    }
    if(data.value.canEditBase)diff(data.value.base,original.base)
    for(const {id} of data.value.options)diff(data.value.campuses[id],original.campuses[id],id)
    await api.put('/billing/settings',patch)
    await load()
    ElMessage.success(t('common.saved'))
  } finally {busy.value=false}
}
</script>
<template><div class="page" v-if="data"><div class="page-head"><h2>{{t('billing.settings')}}</h2><span class="spacer"/>
  <el-button type="primary" v-if="!auth.me?.readOnly && (campus||data.canEditBase)" :loading="busy" @click="save">{{t('common.save')}}</el-button></div>
  <div class="columns"><div class="page-card"><el-select v-model="campus"><el-option v-if="data.canEditBase" :value="0" :label="t('billing.base')"/><el-option v-for="c in data.options" :key="c.id" :label="c.name" :value="c.id"/></el-select>
    <el-form label-position="top" :disabled="busy || auth.me?.readOnly || (!campus&&!data.canEditBase)">
      <el-form-item v-for="key in Object.keys(data.base)" :key="key"><template #label>{{t('billing.'+key)}}
        <el-checkbox v-if="campus" :model-value="key in form" @change="v=>toggle(key,v)">{{t('billing.override')}}</el-checkbox></template>
        <span v-if="!(key in form)" class="muted">{{cfg[key]||'—'}}</span>
        <el-select v-else-if="key==='defaultLang'" v-model="form[key]"><el-option v-for="(label,k) in languages" :key="k" :label="label" :value="k"/></el-select>
        <el-select v-else-if="key==='defaultTax'" v-model="form[key]"><el-option v-for="k in ['NONE','EXEMPT','T10']" :key="k" :label="t('billing.tax.'+k)" :value="k"/></el-select>
        <el-select v-else-if="key==='honorific'" v-model="form[key]"><el-option v-for="k in honorifics" :key="k" :value="k"/></el-select>
        <template v-else-if="key==='sealUrl'"><FileUpload kind="image" @uploaded="f=>form[key]=f.url"/><el-button v-if="form[key]" link @click="form[key]=''">{{t('common.delete')}}</el-button></template>
        <el-input v-else v-model="form[key]" :type="['bank','invoiceNote','receiptNote','address'].includes(key)?'textarea':'text'" autosize/>
      </el-form-item>
    </el-form></div>
    <div class="preview"><div class="toolbar">{{t('billing.preview')}}<el-radio-group v-model="receipt"><el-radio-button :value="false">{{t('billing.print.INVOICE')}}</el-radio-button><el-radio-button :value="true">{{t('billing.print.RECEIPT')}}</el-radio-button></el-radio-group></div><Sheet :doc="preview"/></div>
  </div></div></template>
<style scoped>.columns{display:grid;grid-template-columns:minmax(300px,36%) 1fr;gap:20px;align-items:start}.preview{position:sticky;top:10px;min-width:0}.el-form{margin-top:16px}.el-checkbox{margin-left:8px}@media(max-width:900px){.columns{display:block}.preview{position:static;margin-top:18px}}</style>
