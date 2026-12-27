<script setup lang="ts">
import {onMounted,ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useAuth} from '@/stores/auth'
import {LOCALES,ensureLocales} from '@/i18n'
import {useRoute} from 'vue-router'
import {useDialogWidth,useIsMobile} from '@/utils/format'
import {portalOn} from '@/utils/portal'
import StudentSelect from '@/components/StudentSelect.vue'
import {get,post,ask} from './api'
import Print from './Print.vue'
const props=defineProps<{portal?:boolean}>(),{t}=useI18n(),auth=useAuth(),width=useDialogWidth('520px')
const path=props.portal?'portal/certificates':'certificates',rows=ref<any[]>([]),requests=ref<any[]>([]),form=ref<any>(),print=ref<any>(),open=ref(false),busy=ref(false)
const route=useRoute(),mobile=useIsMobile(),failed=ref(false),loading=ref(true),unavailable=ref(false),identity=ref('')
const eligible=(r:any)=>['ENROLLMENT','GRADUATION','EXPECTED'].includes(r.data?.kind)&&['ja','zh-CN','en'].includes(r.data?.lang)
let target=props.portal?undefined:route.query.applicationId,seq=0
async function load(){
  const key=++seq
  loading.value=true;failed.value=false
  try{
    const [issued,pending]=await Promise.all([get(path),props.portal?[]:get('requests')])
    if(key!==seq)return
    rows.value=issued;requests.value=pending
    if(target!=null){
      const match=pending.find((r:any)=>String(r.id)===target&&eligible(r))
      target=undefined
      if(!match)unavailable.value=true
      else if(!auth.me?.readOnly)edit(match)
    }
  }catch{if(key===seq)failed.value=true}finally{if(key===seq)loading.value=false}
}
onMounted(load)
const langName=(k:string)=>LOCALES.find(l=>l.code===k)?.name??k
function edit(r?:any){identity.value=r?.student?[r.student.name,r.student.studentNo].filter(Boolean).join(' · '):'';form.value={studentId:r?.studentId,type:r?.type??r?.data?.kind??'ENROLLMENT',lang:r?.lang??r?.data?.lang??'ja',applicationId:r?.data?r.id:null,replacesId:r?.serial?r.id:null};open.value=true}
async function issue(){if(busy.value)return;busy.value=true;try{const row=await post(path,{...form.value,exception:form.value.exception||null});open.value=false;await show(row);await load()}finally{busy.value=false}}
async function invalidate(r:any){const reason=await ask(t('transcript.voidHint'));if(reason){await post(path+'/'+r.id+'/void',{reason});await load()}}
async function show(row:any){if(await ensureLocales([row.lang]))print.value=row}
async function view(id:number){await show(await get(path+'/'+id))}
</script>
<template><div class="page"><div class="page-card">
  <Print v-if="print" :row="print" @close="print=null;load()"/>
  <el-button v-else-if="failed" @click="load">{{t('service.text.couldNotLoadTheListPleaseTryAgain')}}</el-button>
  <p v-else-if="loading">{{t('common.loading')}}</p>
  <template v-else>
    <el-alert v-if="unavailable" type="warning" :title="t('application.unavailable')" @close="unavailable=false"/>
    <template v-if="!portal"><div class="toolbar"><h3 class="page-title" style="margin:0">{{t('reg.requests')}} ({{requests.length}})</h3><span class="spacer"/><el-button v-if="!auth.me?.readOnly" plain @click="edit()">{{t('application.standalone')}}</el-button></div>
      <div v-for="r in requests" :key="r.id" class="toolbar">{{r.student.name}} · {{r.student.studentNo}} · #{{r.id}}
        <template v-if="eligible(r)">{{t('reg.'+r.data.kind)}} · {{langName(r.data.lang)}} × {{r.data.copies ?? 1}} · {{r.data.purpose}}
          <el-button v-if="!auth.me?.readOnly" style="margin-left:auto" link type="primary" @click="edit(r)">{{t('application.byRequest')}}</el-button>
        </template>
        <router-link v-else-if="auth.can('application.review')" :to="{path:'/service/applications',query:{id:r.id}}">{{t('common.detail')}} · {{t('application.actions.RETURN')}}</router-link>
        <span v-else>{{t('application.unavailable')}}</span>
      </div>
      <h3 class="page-title" style="margin-top:24px">{{t('transcript.issues')}}</h3>
    </template>
    <el-empty v-if="portal && !rows.length" :description="t(portalOn('applications')?'application.noCertificates':'common.noData')">
      <router-link v-if="portalOn('applications')" to="/portal/applications">{{t('application.mine')}}</router-link>
    </el-empty>
    <template v-else-if="mobile">
      <article v-for="row in rows" :key="row.id" class="page-card">
        <p v-if="!portal">{{row.student.name}} · {{row.student.studentNo}}</p>
        <strong>{{t('reg.'+row.type)}} · {{langName(row.lang)}}</strong>
        <p>{{row.serial}} · {{row.issuedOn}}</p>
        <el-button v-if="!row.voidedAt" type="primary" plain size="large" @click="view(row.id)">{{t('transcript.print')}}</el-button>
        <el-tag v-else type="danger">{{t('transcript.voided')}}</el-tag>
        <template v-if="!portal && !auth.me?.readOnly">
          <el-button v-if="!row.voidedAt" text type="danger" @click="invalidate(row)">{{t('transcript.void')}}</el-button>
          <el-button v-else-if="!rows.some(r=>r.replacesId===row.id)" text @click="edit(row)">{{t('transcript.reissue')}}</el-button>
        </template>
      </article>
    </template>
    <el-table v-else :data="rows"><el-table-column prop="serial" :label="t('transcript.serial')" min-width="140"/><el-table-column v-if="!portal" :label="t('search.student')" min-width="150"><template #default="{ row }: any">{{row.student.name}} · {{row.student.studentNo}}</template></el-table-column>
      <el-table-column :label="t('reg.certificates')" min-width="175"><template #default="{ row }: any">{{t('reg.'+row.type)}} · {{langName(row.lang)}}</template></el-table-column>
      <el-table-column prop="issuedOn" :label="t('transcript.issued')" min-width="120"/><el-table-column :label="t('common.operation')" min-width="170"><template #default="{ row }: any">
        <el-button v-if="!row.voidedAt" link type="primary" @click="view(row.id)">{{t('transcript.print')}}</el-button><el-tag v-else type="danger">{{t('transcript.voided')}}</el-tag>
        <template v-if="!portal && !auth.me?.readOnly"><el-button v-if="!row.voidedAt" link type="danger" @click="invalidate(row)">{{t('transcript.void')}}</el-button><el-button v-else-if="!rows.some(r=>r.replacesId===row.id)" link @click="edit(row)">{{t('transcript.reissue')}}</el-button></template>
      </template></el-table-column></el-table>
  </template>
  <el-dialog v-model="open" :width="width" :title="[t('reg.issue'),identity].filter(Boolean).join(' · ')"><el-form v-if="form" label-position="top">
    <el-form-item :label="t('search.student')"><StudentSelect v-model="form.studentId" :disabled="!!form.replacesId || !!form.applicationId"/></el-form-item>
    <el-form-item :label="t('reg.certificates')"><el-select v-model="form.type" :disabled="!!form.replacesId || !!form.applicationId"><el-option v-for="k in ['ENROLLMENT','GRADUATION','EXPECTED']" :key="k" :value="k" :label="t('reg.'+k)"/></el-select></el-form-item>
    <el-radio-group v-model="form.lang" :disabled="!!form.applicationId"><el-radio v-for="k in ['ja','zh-CN','en']" :key="k" :value="k">{{langName(k)}}</el-radio></el-radio-group>
    <template v-if="form.type==='EXPECTED'"><el-form-item :label="t('reg.expectedOn')"><el-date-picker v-model="form.expectedOn" value-format="YYYY-MM-DD"/></el-form-item><el-form-item :label="t('reg.exception')"><el-input v-model="form.exception" type="textarea"/></el-form-item></template>
  </el-form><template #footer><el-button type="primary" :loading="busy" @click="issue">{{t('reg.issue')}}</el-button></template></el-dialog>
</div></div></template>
