<script setup lang="ts">
import {onMounted,ref,computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {ElMessageBox} from 'element-plus'
import {useAuth} from '@/stores/auth'
import {useDialogWidth} from '@/utils/format'
import {grades} from '../academic-grades/api'
import {get,post,ask} from './api'
const {t}=useI18n(),auth=useAuth(),width=useDialogWidth('500px'),editable=computed(()=>!auth.me?.readOnly)
const rows=ref<any[]>([]),batch=ref<any>(),terms=ref<any[]>([]),options=ref<any>(),form=ref<any>({}),open=ref(false),busy=ref(false),selected=ref<any[]>([]),ack=ref(false)
const results=['PASS','FAIL','HOLD']
async function load(id?:number){rows.value=await get('reviews');batch.value=id?await get('reviews/'+id):null;selected.value=[];ack.value=false}
onMounted(async()=>{options.value=await grades.options();terms.value=await get('terms');await load()})
async function save(action:string){
  if(busy.value)return
  const r=batch.value
  const reason=action==='undo'?await ask(t('reg.restore')):undefined
  if(action==='undo' && !reason)return
  if(['execute','lock','refresh'].includes(action))await ElMessageBox.confirm(t('reg.'+action)+' · '+r.items.length+'?',t('reg.reviews'))
  busy.value=true
  try{
    const res=action==='create'?await post('reviews',form.value):await post('reviews/'+r.id,{action,acknowledged:ack.value,reason,decisions:['decide','lock'].includes(action)?r.items.map(({studentId,decision,note}:any)=>({studentId,decision,note})):undefined})
    open.value=false;await load(res.id)
  }finally{busy.value=false}
}
function assign(k:string){for(const r of selected.value)r.decision=k}
</script>
<template><div class="page"><div class="page-card">
<template v-if="!batch">
  <div class="toolbar"><el-button v-if="editable" type="primary" @click="form={type:'PROMOTION',year:1};open=true">{{t('common.create')}}</el-button></div>
  <el-table :data="rows"><el-table-column prop="term.name" :label="t('academic.term')"/><el-table-column prop="program.name" :label="t('academic.reg.program')"/><el-table-column prop="year" :label="t('academic.reg.year')"/><el-table-column :label="t('reg.reviews')"><template #default="{ row }: any">{{t(row.type==='GRADUATION'?'reg.graduation':'reg.PROMOTION')}} {{row.graduateOn}}</template></el-table-column><el-table-column :label="t('common.status')"><template #default="{ row }: any">{{t('reg.'+row.status)}}</template></el-table-column><el-table-column><template #default="{ row }: any"><el-button link type="primary" @click="load(row.id)">{{t('common.detail')}}</el-button></template></el-table-column></el-table>
</template>
<template v-else>
  <div class="toolbar"><el-button @click="load()">{{t('common.back')}}</el-button><strong>#{{batch.id}} · {{t(batch.type==='GRADUATION'?'reg.graduation':'reg.PROMOTION')}}</strong><el-tag>{{t('reg.'+batch.status)}}</el-tag>
    <template v-if="editable"><el-button v-for="a in batch.status==='DRAFT'?['refresh','decide','lock']:batch.status==='LOCKED'?['unlock','execute']:['undo']" :key="a" :loading="busy" :type="['execute','decide'].includes(a)?'primary':'default'" @click="save(a)">{{t('reg.'+a)}}</el-button></template>
  </div>
  <div v-if="editable && batch.status==='DRAFT'" class="toolbar"><span>{{t('common.selected',{n:selected.length})}}</span><el-button v-for="k in results" :key="k" :disabled="!selected.length" @click="assign(k)">{{t('reg.'+k)}}</el-button></div>
  <el-checkbox v-if="batch.status==='LOCKED' && batch.type==='PROMOTION'" v-model="ack">{{t('reg.limit')}}</el-checkbox>
  <el-table :data="batch.items" @selection-change="selected=$event"><el-table-column v-if="batch.status==='DRAFT'" type="selection"/><el-table-column prop="student.name" :label="t('search.student')" min-width="130"/>
    <el-table-column :label="t('transcript.earned')" min-width="145"><template #default="{ row }: any">{{row.snapshot.earned}} · GPA {{row.snapshot.gpa??'—'}}<div v-for="c in row.snapshot.byCategory" :key="c.category">{{c.category}} {{c.credits}}</div></template></el-table-column>
    <el-table-column :label="t('reg.attendance')" min-width="170"><template #default="{ row }: any">{{row.snapshot.attendance.rate??'—'}} %<div>{{t('reg.days',{n:row.snapshot.enrolledDays,m:row.snapshot.leaveDays})}}</div><el-tag v-if="row.snapshot.exceeded" type="warning">{{t('reg.max')}}</el-tag></template></el-table-column>
    <el-table-column :label="t('reg.recommend')" min-width="160"><template #default="{ row }: any"><el-tag :type="row.recommended?'success':'warning'">{{t(row.recommended?'common.yes':'common.no')}}</el-tag><div v-for="k in row.reasons" :key="k">{{t('reg.'+k)}}</div><div v-for="id in row.snapshot.missing" :key="id">{{options.courses.find((c:any)=>c.id===id)?.name||id}}</div></template></el-table-column>
    <el-table-column :label="t('reg.decision')" min-width="150"><template #default="{ row }: any"><el-select v-model="row.decision" :disabled="batch.status!=='DRAFT'||!editable"><el-option v-for="k in results" :key="k" :label="t('reg.'+k)" :value="k"/></el-select></template></el-table-column>
    <el-table-column :label="t('common.remark')" min-width="145"><template #default="{ row }: any"><el-input v-model="row.note" :disabled="batch.status!=='DRAFT'||!editable"/></template></el-table-column>
  </el-table>
</template>
<el-dialog v-model="open" :width="width" :title="t('reg.reviews')"><el-form label-position="top">
  <el-radio-group v-model="form.type"><el-radio v-for="k in ['PROMOTION','GRADUATION']" :key="k" :value="k">{{t(k==='GRADUATION'?'reg.graduation':'reg.PROMOTION')}}</el-radio></el-radio-group>
  <el-form-item :label="t('academic.term')"><el-select v-model="form.termId"><el-option v-for="r in terms" :key="r.id" :label="r.name" :value="r.id"/></el-select></el-form-item>
  <el-form-item :label="t('academic.reg.program')"><el-select v-model="form.programId"><el-option v-for="r in options?.programs" :key="r.id" :label="r.name" :value="r.id"/></el-select></el-form-item>
  <el-form-item :label="t('academic.reg.year')"><el-input-number v-model="form.year" :min="1" :max="6"/></el-form-item>
  <template v-if="form.type==='GRADUATION'"><el-form-item :label="t('reg.graduatedOn')"><el-date-picker v-model="form.graduateOn" value-format="YYYY-MM-DD"/></el-form-item><el-checkbox v-model="form.complete">{{t('reg.COMPLETE')}}</el-checkbox></template><el-checkbox v-else v-model="form.repeatFailed">{{t('reg.FAIL')}} → {{t('reg.REPEAT')}}</el-checkbox>
</el-form><template #footer><el-button type="primary" :loading="busy" @click="save('create')">{{t('common.create')}}</el-button></template></el-dialog>
</div></div></template>
