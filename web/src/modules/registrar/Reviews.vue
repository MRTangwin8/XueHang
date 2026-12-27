<script setup lang="ts">
import {onMounted,ref,computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {onBeforeRouteLeave} from 'vue-router'
import {ElMessageBox} from 'element-plus'
import {useAuth} from '@/stores/auth'
import {useDialogWidth} from '@/utils/format'
import {grades} from '../academic-grades/api'
import {get,post,ask} from './api'
const {t}=useI18n(),auth=useAuth(),width=useDialogWidth('500px'),editable=computed(()=>!auth.me?.readOnly)
const rows=ref<any[]>([]),batch=ref<any>(),terms=ref<any[]>([]),options=ref<any>(),form=ref<any>({}),open=ref(false),busy=ref(false),selected=ref<any[]>([]),ack=ref(false)
const results=['PASS','FAIL','HOLD']
const changed=(i:any)=>i.decision!==i.original[0]||i.note!==i.original[1]
const context=computed(()=>rows.value.find(r=>r.id===batch.value?.id))
const programs=computed(()=>{
  const term=terms.value.find(r=>r.id===form.value.termId)
  return term?options.value.programs.filter((p:any)=>!p.campusId||p.campusId===term.campusId):[]
})
function termName(r:any){return [options.value.campuses.find((c:any)=>c.id===r.campusId)?.name,r.name].filter(Boolean).join(' · ')}
async function leave(){
  if(busy.value)return false
  if(!batch.value?.items.some(changed))return true
  return ElMessageBox.confirm(t('reg.leave'),t('common.confirmTitle'),{type:'warning'}).then(()=>true).catch(()=>false)
}
onBeforeRouteLeave(leave)
async function back(){if(await leave())batch.value=null}
function execution(r:any){
  const grad=r.type==='GRADUATION',count=(k:string)=>r.items.filter((i:any)=>i.decision===k).length
  const pass=count('PASS'),repeat=!grad&&r.repeatFailed?count('FAIL'):0
  const lines=[t('reg.execute')+' · '+r.items.length, t('reg.'+(grad?(r.complete?'COMPLETE':'GRADUATE'):'PROMOTION'))+': '+pass]
  lines.push(t(!grad&&r.repeatFailed?'reg.REPEAT':'reg.FAIL')+': '+count('FAIL'),t('reg.HOLD')+': '+count('HOLD'))
  lines.push(t('reg.unchanged')+': '+(r.items.length-pass-repeat))
  return lines.join(' · ')+'?'
}
const failed=ref(false),loading=ref(true)
let version=0
async function load(id?:number){
  const v=++version,list=await get('reviews'),detail=id?await get('reviews/'+id):null
  if(v!==version)return
  rows.value=list;batch.value=detail
  for(const i of batch.value?.items??[])i.original=[i.decision,i.note]
  selected.value=[];ack.value=false
}
onMounted(async()=>{
  try{options.value=await grades.options();terms.value=await get('terms');await load()}
  catch{failed.value=true}finally{loading.value=false}
})
async function save(action:string){
  if(busy.value)return
  const r=batch.value
  const reason=action==='undo'?await ask(t('reg.restore')):undefined
  if(action==='undo' && !reason)return
  if(['execute','lock','refresh'].includes(action))await ElMessageBox.confirm(action==='execute'?execution(r):t('reg.'+(action==='lock'?'saveLock':action))+' · '+r.items.length+'?',t('reg.reviews'))
  busy.value=true
  try{
    const changes=['decide','lock'].includes(action)?r.items.filter(changed)
      .map(({studentId,decision,note,updatedAt}:any)=>({studentId,decision,note,updatedAt})):[]
    if(action==='decide'&&!changes.length)return
    const res=action==='create'?await post('reviews',form.value):await post('reviews/'+r.id,{action,updatedAt:r.updatedAt,acknowledged:ack.value,reason,decisions:changes.length?changes:undefined})
    open.value=false;await load(res.id)
  }finally{busy.value=false}
}
function assign(k:string){for(const r of selected.value)r.decision=k}
</script>
<template><div class="page"><div class="page-card">
<el-alert v-if="failed" type="error" :title="t('academic.loadFailed')" :closable="false"/>
<template v-else-if="loading">{{t('common.loading')}}</template>
<template v-else-if="!batch">
  <div class="toolbar"><el-button v-if="editable" type="primary" @click="form={type:'PROMOTION',year:1};open=true">{{t('reg.newReview')}}</el-button></div>
  <el-table :data="rows"><el-table-column prop="term.name" :label="t('academic.term')"/><el-table-column prop="program.name" :label="t('academic.reg.program')"/><el-table-column prop="year" :label="t('academic.reg.year')"/><el-table-column :label="t('reg.reviews')"><template #default="{ row }: any">{{t(row.type==='GRADUATION'?'reg.graduation':'reg.PROMOTION')}} {{row.graduateOn}}</template></el-table-column><el-table-column :label="t('common.status')"><template #default="{ row }: any">{{t('reg.'+row.status)}}</template></el-table-column><el-table-column :label="t('common.operation')"><template #default="{ row }: any"><el-button link type="primary" @click="load(row.id)">{{t('common.detail')}}</el-button></template></el-table-column></el-table>
</template>
<template v-else>
  <div class="toolbar"><el-button @click="back" :disabled="busy">{{t('common.back')}}</el-button><strong>{{context?.term.name}} · {{context?.program.name}} · {{t('academic.reg.year')}} {{batch.year}} · {{t(batch.type==='GRADUATION'?'reg.graduation':'reg.PROMOTION')}}</strong><small>#{{batch.id}}</small><el-tag>{{t('reg.'+batch.status)}}</el-tag>
    <template v-if="editable"><el-button v-for="a in batch.status==='DRAFT'?['decide','lock','refresh']:batch.status==='LOCKED'?['unlock','execute']:['undo']" :key="a" :style="a==='refresh'?{marginLeft:'auto'}:{}" :loading="busy" :type="['execute','lock'].includes(a)?'primary':'default'" @click="save(a)">{{t('reg.'+(a==='lock'?'saveLock':a))}}</el-button></template>
  </div>
  <div v-if="editable && batch.status==='DRAFT'" class="toolbar"><span>{{t('common.selected',{n:selected.length})}}</span><el-button v-for="k in results" :key="k" :disabled="busy||!selected.length" @click="assign(k)">{{t('reg.'+k)}}</el-button></div>
  <el-checkbox v-if="batch.status==='LOCKED' && batch.type==='PROMOTION'" v-model="ack" :disabled="busy">{{t('reg.limit')}}</el-checkbox>
  <el-table :data="batch.items" @selection-change="selected=$event"><el-table-column v-if="batch.status==='DRAFT'" type="selection"/><el-table-column prop="student.name" :label="t('search.student')" min-width="130"/>
    <el-table-column :label="t('transcript.earned')" min-width="145"><template #default="{ row }: any">{{row.snapshot.earned}} · GPA {{row.snapshot.gpa??'—'}}<div v-for="c in row.snapshot.byCategory" :key="c.category">{{c.category}} {{c.credits}}</div></template></el-table-column>
    <el-table-column :label="t('reg.attendance')" min-width="170"><template #default="{ row }: any">{{row.snapshot.attendance.rate??'—'}} %<div>{{t('reg.days',{n:row.snapshot.enrolledDays,m:row.snapshot.leaveDays})}}</div><el-tag v-if="row.snapshot.exceeded" type="warning">{{t('reg.max')}}</el-tag></template></el-table-column>
    <el-table-column :label="t('reg.recommend')" min-width="160"><template #default="{ row }: any"><el-tag :type="row.recommended?'success':'warning'">{{t(row.recommended?'common.yes':'common.no')}}</el-tag><div v-for="k in row.reasons" :key="k">{{t('reg.'+k)}}</div><div v-for="id in row.snapshot.missing" :key="id">{{options.courses.find((c:any)=>c.id===id)?.name||id}}</div></template></el-table-column>
    <el-table-column :label="t('reg.decision')" min-width="150"><template #default="{ row }: any"><el-select v-model="row.decision" :disabled="busy||batch.status!=='DRAFT'||!editable"><el-option v-for="k in results" :key="k" :label="t('reg.'+k)" :value="k"/></el-select></template></el-table-column>
    <el-table-column :label="t('common.remark')" min-width="145"><template #default="{ row }: any"><el-input v-model="row.note" :disabled="busy||batch.status!=='DRAFT'||!editable"/></template></el-table-column>
  </el-table>
</template>
<el-dialog v-model="open" :width="width" :title="t('reg.reviews')"><el-form label-position="top">
  <el-radio-group v-model="form.type"><el-radio v-for="k in ['PROMOTION','GRADUATION']" :key="k" :value="k">{{t(k==='GRADUATION'?'reg.graduation':'reg.PROMOTION')}}</el-radio></el-radio-group>
  <el-form-item :label="t('academic.term')"><el-select v-model="form.termId" @change="form.programId=undefined"><el-option v-for="r in terms" :key="r.id" :label="termName(r)" :value="r.id"/></el-select></el-form-item>
  <el-form-item :label="t('academic.reg.program')"><el-select v-model="form.programId" :disabled="!form.termId"><el-option v-for="r in programs" :key="r.id" :label="r.name" :value="r.id"/></el-select></el-form-item>
  <el-form-item :label="t('academic.reg.year')"><el-input-number v-model="form.year" :min="1" :max="6"/></el-form-item>
  <template v-if="form.type==='GRADUATION'"><el-form-item :label="t('reg.graduatedOn')"><el-date-picker v-model="form.graduateOn" value-format="YYYY-MM-DD"/></el-form-item><el-checkbox v-model="form.complete">{{t('reg.COMPLETE')}}</el-checkbox></template><el-checkbox v-else v-model="form.repeatFailed">{{t('reg.FAIL')}} → {{t('reg.REPEAT')}}</el-checkbox>
</el-form><template #footer><el-button type="primary" :loading="busy" :disabled="!form.termId || !form.programId || (form.type==='GRADUATION' && !form.graduateOn)" @click="save('create')">{{t('reg.newReview')}}</el-button></template></el-dialog>
</div></div></template>
