<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import {useSite} from '@/stores/site'
import {useDict} from '@/stores/dict'
import QrCode from '../learning/components/QrCode.vue'
const props=defineProps<{row:any}>(),emit=defineEmits<{close:[]}>(),{t}=useI18n(),site=useSite(),dict=useDict()
const tr=(k:string)=>t(k,{}, {locale:props.row.lang}),print=()=>window.print()
const data=props.row.snapshot
</script>
<template><div class="toolbar"><el-button @click="emit('close')">{{t('common.back')}}</el-button><el-button icon="Printer" type="primary" @click="print">{{t('transcript.print')}}</el-button></div>
<article class="reg-sheet" :lang="row.lang"><header>{{site.text('siteName')}} · {{row.serial}}</header><h1>{{tr('reg.'+row.type)}}</h1>
  <dl><template v-for="k in ['name','birthday','program','academicYear','enrolledOn','graduatedOn','expectedOn','diplomaNo']" :key="k"><template v-if="k in data"><dt>{{k==='diplomaNo'?(dict.rules as any)?.diplomaLabel:tr('reg.'+k)}}</dt><dd>{{data[k]??'—'}}</dd></template></template><dt>{{tr('common.status')}}</dt><dd>{{tr('reg.'+data.status)}}</dd></dl>
  <p>{{tr('reg.attest')}}</p><footer>{{row.issuedOn}}<br/>{{site.text('siteName')}}</footer><div v-if="row.url" class="qr"><QrCode :value="row.url" :size="110"/><small>{{row.url}}</small></div>
</article></template>
<style scoped>.reg-sheet{box-sizing:border-box;max-width:190mm;margin:auto;padding:8% 7%;font-family:serif;color:#182232;background:white}.reg-sheet header{text-align:right}h1{text-align:center;margin:15% 0 10%;font-size:clamp(22px,4vw,32px)}dl{display:grid;grid-template-columns:42% 58%;line-height:2.4;margin:2em 0}dd{margin:0;overflow-wrap:anywhere}footer{text-align:right;padding:3em 6em 6em 0;line-height:2}.qr{display:flex;align-items:center;gap:16px;overflow-wrap:anywhere}.qr svg{flex-shrink:0}</style>
<style>@media print{@page{size:A4 portrait;margin:16mm}body:has(.reg-sheet) :is(.sidebar,.topbar,.portal .bar,.toolbar,.el-overlay){display:none!important}body:has(.reg-sheet) :is(.layout,.main,.content,.portal,.body,.page,.page-card){display:block!important;overflow:visible!important;height:auto!important;padding:0!important;box-shadow:none!important;background:white!important}.reg-sheet{break-inside:avoid}}</style>
