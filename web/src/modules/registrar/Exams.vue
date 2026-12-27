<script setup lang="ts">
import {ref,onMounted,computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute,useRouter} from 'vue-router'
import {useAuth} from '@/stores/auth'
import {useDict} from '@/stores/dict'
import {useDialogWidth,useIsMobile} from '@/utils/format'
import {today} from '@/utils/time'
import StudentSelect from '@/components/StudentSelect.vue'
import DictSelect from '@/components/DictSelect.vue'
import {grades,sectionLabel,type Section} from '../academic-grades/api'
import {get,post,ask} from './api'
const {t}=useI18n(),auth=useAuth(),dict=useDict(),route=useRoute(),router=useRouter(),width=useDialogWidth('485px')
const mobile=useIsMobile(),pagePath=route.path
const manage=auth.can('academic.grade'),write=manage && !auth.me?.readOnly,tab=ref('exam'),sections=ref<Section[]>([]),section=ref<number>(),asOf=ref<string>(),data=ref<any>(),excuses=ref<any[]>([]),open=ref(false),form=ref<any>({})
const missing=computed(()=>data.value?.rows.reduce((n:number,r:any)=>n+(r.missing||0),0))
const unassessed=computed(()=>data.value?.lockedAt && data.value.rows.some((r:any)=>r.eligible==null))
const saved=ref<any>(),busy=ref(false),locking=ref(false),failed=ref(false),loading=ref(true)
const dirty=computed(()=>!!data.value && ((data.value.examRate??null)!==saved.value.rate || data.value.allowResit!==saved.value.resit))
let revision=0
async function load(){
  const v=++revision,id=section.value
  data.value=null;failed.value=false;loading.value=true
  try{
    if(!id||route.path!==pagePath)return
    await router.replace({query:{section:id}})
    if(v!==revision)return
    const r=await get('exams/'+id,{asOf:asOf.value})
    if(v===revision){saved.value={rate:r.examRate??null,resit:r.allowResit};data.value=r;asOf.value=r.until}
  }catch{if(v===revision)failed.value=true}finally{if(v===revision)loading.value=false}
}
async function list(){excuses.value=await get('excuses')}
onMounted(async()=>{
  try{sections.value=await grades.sections()}catch{failed.value=true;loading.value=false;return}
  section.value=route.query.section?sections.value.find(s=>s.id===Number(route.query.section))?.id:sections.value[0]?.id
  await load();if(manage)await list()
})
async function change(action:string,row?:any,reset=false){
  if(busy.value || !data.value || (dirty.value && action!=='save'))return
  const current=data.value
  const reason=row&&!reset?await ask(t('reg.override')):undefined
  if(current!==data.value || (row&&!reset&&!reason) || (dirty.value && action!=='save'))return
  const {examRate,allowResit}=data.value
  const payload=data.value.lockedAt && action==='save' ? {action,allowResit} :
    {action,asOf:asOf.value,examRate:examRate??null,allowResit,studentId:row?.student.id,override:row&&!reset?!row.eligible:null,reason}
  busy.value=true;locking.value=action==='lock'
  try{
    await post('exams/'+section.value,{...payload,updatedAt:data.value.updatedAt})
    locking.value=false
    if(action==='unlock')asOf.value=undefined
    await load()
  }finally{busy.value=false;locking.value=false}
}
async function save(confirm:boolean){await post('excuses',{...form.value,confirm,sectionId:form.value.sectionId??null});open.value=false;await list();if(!dirty.value)await load()}
</script>
<template><div class="page"><div class="page-card">
  <el-tabs v-model="tab"><el-tab-pane name="exam" :label="t('reg.exams')"/><el-tab-pane v-if="manage" name="excuses" :label="t('reg.EXCUSE')"/></el-tabs>
  <template v-if="tab==='exam'"><div class="toolbar"><el-select v-model="section" :disabled="busy || dirty" filterable style="width:min(420px,100%)" @change="asOf=undefined;load()"><el-option v-for="s in sections" :key="s.id" :value="s.id" :label="sectionLabel(s)"/></el-select><span>{{t('reg.cutoff')}}</span><el-date-picker v-model="asOf" :disabled="busy || dirty || !!data?.lockedAt" :clearable="false" value-format="YYYY-MM-DD" @change="load"/></div>
    <el-alert v-if="failed" :title="t('academic.loadFailed')" type="error" :closable="false"/>
    <el-empty v-else-if="!data && !loading" :description="t(route.query.section?'transcript.unavailable':'transcript.noSections')"/>
    <template v-else-if="data"><div class="toolbar"><span>{{t('reg.threshold')}}<template v-if="!dirty"> · {{data.threshold}}%</template></span>
      <template v-if="write"><el-input-number v-if="!data.lockedAt" v-model="data.examRate" :aria-label="t('reg.threshold')" :min="0" :max="100" :disabled="busy"/><small v-if="!data.lockedAt" style="color:var(--xh-text-2);margin-right:8px">{{t('academic.defaultCap')}}</small><el-checkbox v-model="data.allowResit" :disabled="busy">{{t('reg.allowResit')}}</el-checkbox><el-button :type="dirty?'primary':'default'" :disabled="busy" @click="change('save')">{{t('reg.saveRules')}}</el-button><el-button v-if="dirty" :disabled="busy" @click="data.examRate=saved.rate;data.allowResit=saved.resit">{{t('common.reset')}}</el-button></template>
      <el-button v-if="write" :loading="locking" :disabled="dirty || busy" :type="dirty?'default':'primary'" @click="change(data.lockedAt?'unlock':'lock')">{{t(locking?'reg.calculating':data.lockedAt?'reg.unlock':'reg.lock')}}</el-button></div>
      <p>{{t(dirty?'reg.recalculate':data.lockedAt?'reg.LOCKED':'reg.trial')}}
        <el-button v-if="data.lockedAt" link type="primary" :disabled="dirty || busy" @click="router.push({path:'/academic/grades',query:{section}})">{{t('transcript.grades')}}</el-button>
      </p>
      <el-alert v-if="unassessed" type="warning" :title="t('reg.relockHint')" :closable="false"/>
      <el-alert v-if="missing" type="warning" :title="t('reg.unmarked',{n:missing})" :closable="false"/>
      <div v-if="mobile">
        <el-empty v-if="!data.rows.length" :description="t('common.noData')"/>
        <article v-for="row in data.rows" :key="row.student.id" class="m-card">
          <b>{{row.student.name}}</b> · {{row.student.studentNo}}
          <div>{{row.rate==null?t('reg.noAttendance'):row.attended+' / '+row.total+' · '+row.rate+'%'}}</div>
          <div>{{t('reg.EXCUSE')}} {{row.excused??'—'}} · {{t('reg.missing')}} {{row.missing??'—'}}</div>
          <strong>{{!data.lockedAt?t('reg.preview')+' · ':''}}{{t(row.eligible==null?'reg.pending':row.eligible?'reg.yes':'reg.NE')}}</strong> {{row.reason}}
          <div v-if="write && !data.lockedAt">
            <el-button link type="primary" :disabled="dirty || busy" @click="change('override',row)">{{t(row.eligible?'reg.deny':'reg.grant')}}</el-button>
            <el-button v-if="row.override!=null" link :disabled="dirty || busy" @click="change('override',row,true)">{{t('common.reset')}}</el-button>
          </div>
        </article>
      </div>
      <el-table v-else :data="data.rows"><el-table-column prop="student.name" :label="t('search.student')" min-width="120"/><el-table-column :label="t('reg.attendance')" min-width="140"><template #default="{ row }: any"><template v-if="row.rate!=null">{{row.attended}} / {{row.total}} · {{row.rate}}%</template><template v-else>{{t('reg.noAttendance')}}</template></template></el-table-column><el-table-column prop="excused" :label="t('reg.EXCUSE')"/><el-table-column prop="missing" :label="t('reg.missing')"/><el-table-column :label="t('reg.exams')" min-width="140"><template #default="{ row }: any"><el-tag class="result" :type="row.eligible?'success':'warning'">{{!data.lockedAt?t('reg.preview')+' · ':''}}{{t(row.eligible==null?'reg.pending':row.eligible?'reg.yes':'reg.NE')}}</el-tag> {{row.reason}}</template></el-table-column>
        <el-table-column v-if="write && !data.lockedAt" :label="t('common.operation')" min-width="135"><template #default="{ row }: any"><el-button link type="primary" :disabled="dirty || busy" @click="change('override',row)">{{t(row.eligible?'reg.deny':'reg.grant')}}</el-button><el-button v-if="row.override!=null" link :disabled="dirty || busy" @click="change('override',row,true)">{{t('common.reset')}}</el-button></template></el-table-column>
      </el-table>
    </template>
  </template>
  <template v-else><el-button v-if="write" type="primary" @click="form={startOn:today(),endOn:today()};open=true">{{t('common.add')}}</el-button>
    <el-table :data="excuses"><el-table-column prop="student.name" :label="t('search.student')"/><el-table-column :label="t('academic.sections')"><template #default="{ row }: any">{{row.section?.course.name||t('common.all')}}</template></el-table-column><el-table-column prop="startOn" :label="t('academic.start')" min-width="110"/><el-table-column prop="endOn" :label="t('academic.end')" min-width="110"/><el-table-column :label="t('transcript.reason')"><template #default="{ row }: any">{{dict.label('excusedReasons',row.reason)}}</template></el-table-column><el-table-column :label="t('common.status')"><template #default="{ row }: any">{{t(row.status==='CONFIRMED'?'reg.APPLIED':'reg.'+row.status)}}<el-button v-if="write && row.status==='DRAFT'" link type="primary" @click="form={...row};open=true">{{t('common.edit')}}</el-button></template></el-table-column></el-table>
  </template>
  <el-dialog v-model="open" :width="width" :title="t('reg.EXCUSE')"><el-form label-position="top"><el-form-item :label="t('search.student')"><StudentSelect v-model="form.studentId" :disabled="!!form.id"/></el-form-item><el-form-item :label="t('academic.sections')"><el-select v-model="form.sectionId" clearable filterable :placeholder="t('common.all')"><el-option v-for="s in sections" :key="s.id" :value="s.id" :label="sectionLabel(s)"/></el-select></el-form-item>
    <el-form-item v-for="k in ['start','end']" :key="k" :label="t('academic.'+k)"><el-date-picker v-model="form[k+'On']" value-format="YYYY-MM-DD"/></el-form-item><el-form-item :label="t('transcript.reason')"><DictSelect v-model="form.reason" dict="excusedReasons"/></el-form-item></el-form><template #footer><el-button @click="save(false)">{{t('reg.saveDraft')}}</el-button><el-button type="primary" @click="save(true)">{{t('reg.confirmExcuse')}}</el-button></template></el-dialog>
</div></div></template>

<style scoped>
.m-card { padding:12px 0; border-top:1px solid var(--xh-border); overflow-wrap:anywhere; line-height:1.7 }
.m-card .el-button { min-height:44px }
.result { height:auto; white-space:normal; line-height:1.5 }
</style>
