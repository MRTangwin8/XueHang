<script setup lang="ts">
import {onMounted,ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAuth} from '@/stores/auth'
import {LOCALES,ensureLocales} from '@/i18n'
import {useDialogWidth} from '@/utils/format'
import StudentSelect from '@/components/StudentSelect.vue'
import {get,post,ask} from './api'
import Print from './Print.vue'
const props=defineProps<{portal?:boolean}>(),{t}=useI18n(),auth=useAuth(),width=useDialogWidth('520px')
const path=props.portal?'portal/certificates':'certificates',rows=ref<any[]>([]),requests=ref<any[]>([]),form=ref<any>(),print=ref<any>(),open=ref(false),busy=ref(false)
async function load(){rows.value=await get(path);if(!props.portal)requests.value=await get('requests')}
onMounted(load)
const langName=(k:string)=>LOCALES.find(l=>l.code===k)?.name??k
function edit(r?:any){form.value={studentId:r?.studentId,type:r?.type??r?.data?.kind??'ENROLLMENT',lang:r?.lang??r?.data?.lang??'ja',applicationId:r?.data?r.id:null,replacesId:r?.serial?r.id:null};open.value=true}
async function issue(){if(busy.value)return;busy.value=true;try{const row=await post(path,{...form.value,exception:form.value.exception||null});open.value=false;await show(row);await load()}finally{busy.value=false}}
async function invalidate(r:any){const reason=await ask(t('transcript.voidHint'));if(reason){await post(path+'/'+r.id+'/void',{reason});await load()}}
async function show(row:any){if(await ensureLocales([row.lang]))print.value=row}
async function view(id:number){await show(await get(path+'/'+id))}
</script>
<template><div class="page"><div class="page-card">
  <Print v-if="print" :row="print" @close="print=null;load()"/>
  <template v-else>
    <template v-if="!portal"><div class="toolbar"><h3>{{t('reg.requests')}}</h3><el-button v-if="!auth.me?.readOnly" type="primary" @click="edit()">{{t('reg.issue')}}</el-button></div>
      <div v-for="r in requests" :key="r.id" class="toolbar">{{r.student.name}} · {{t('reg.'+r.data.kind)}} · {{langName(r.data.lang)}} × {{r.data.copies}} · {{r.data.purpose}} <el-button v-if="!auth.me?.readOnly" link type="primary" @click="edit(r)">{{t('reg.issue')}}</el-button></div>
      <el-divider/>
    </template>
    <el-table :data="rows"><el-table-column prop="serial" :label="t('transcript.serial')" min-width="140"/><el-table-column v-if="!portal" prop="student.name" :label="t('search.student')" min-width="125"/>
      <el-table-column :label="t('reg.certificates')" min-width="175"><template #default="{ row }: any">{{t('reg.'+row.type)}} · {{langName(row.lang)}}</template></el-table-column>
      <el-table-column prop="issuedOn" :label="t('transcript.issued')" min-width="120"/><el-table-column :label="t('common.operation')" min-width="170"><template #default="{ row }: any">
        <el-button v-if="!row.voidedAt" link type="primary" @click="view(row.id)">{{t('transcript.print')}}</el-button><el-tag v-else type="danger">{{t('transcript.voided')}}</el-tag>
        <template v-if="!portal && !auth.me?.readOnly"><el-button v-if="!row.voidedAt" link type="danger" @click="invalidate(row)">{{t('transcript.void')}}</el-button><el-button v-else-if="!rows.some(r=>r.replacesId===row.id)" link @click="edit(row)">{{t('transcript.reissue')}}</el-button></template>
      </template></el-table-column></el-table>
  </template>
  <el-dialog v-model="open" :width="width" :title="t('reg.issue')"><el-form v-if="form" label-position="top">
    <el-form-item :label="t('search.student')"><StudentSelect v-model="form.studentId" :disabled="!!form.replacesId || !!form.applicationId"/></el-form-item>
    <el-form-item :label="t('reg.certificates')"><el-select v-model="form.type" :disabled="!!form.replacesId || !!form.applicationId"><el-option v-for="k in ['ENROLLMENT','GRADUATION','EXPECTED']" :key="k" :value="k" :label="t('reg.'+k)"/></el-select></el-form-item>
    <el-radio-group v-model="form.lang" :disabled="!!form.applicationId"><el-radio v-for="k in ['ja','zh-CN','en']" :key="k" :value="k">{{langName(k)}}</el-radio></el-radio-group>
    <template v-if="form.type==='EXPECTED'"><el-form-item :label="t('reg.expectedOn')"><el-date-picker v-model="form.expectedOn" value-format="YYYY-MM-DD"/></el-form-item><el-form-item :label="t('reg.exception')"><el-input v-model="form.exception" type="textarea"/></el-form-item></template>
  </el-form><template #footer><el-button type="primary" :loading="busy" @click="issue">{{t('reg.issue')}}</el-button></template></el-dialog>
</div></div></template>
