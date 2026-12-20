<script setup lang="ts">
import {ref,onMounted,computed} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute,useRouter} from 'vue-router'
import {useAuth} from '@/stores/auth'
import {useDict} from '@/stores/dict'
import {useDialogWidth} from '@/utils/format'
import {today} from '@/utils/time'
import StudentSelect from '@/components/StudentSelect.vue'
import DictSelect from '@/components/DictSelect.vue'
import {grades,type Section} from '../academic-grades/api'
import {get,post,ask} from './api'
const {t}=useI18n(),auth=useAuth(),dict=useDict(),route=useRoute(),router=useRouter(),width=useDialogWidth('485px')
const manage=auth.can('academic.grade'),write=manage && !auth.me?.readOnly,tab=ref('exam'),sections=ref<Section[]>([]),section=ref<number>(),asOf=ref(today()),data=ref<any>(),excuses=ref<any[]>([]),open=ref(false),form=ref<any>({})
const missing=computed(()=>data.value?.rows.reduce((n:number,r:any)=>n+(r.missing||0),0))
let revision=0
async function load(){const v=++revision;data.value=null;if(!section.value)return;await router.replace({query:{section:section.value}});const r=await get('exams/'+section.value,{asOf:asOf.value});if(v===revision){data.value=r;asOf.value=r.until}}
async function list(){excuses.value=await get('excuses')}
onMounted(async()=>{sections.value=await grades.sections();section.value=sections.value.find(s=>s.id===Number(route.query.section))?.id??sections.value[0]?.id;await load();if(manage)await list()})
async function change(action:string,row?:any,reset=false){
  const reason=row&&!reset?await ask(t('reg.override')):undefined
  if(row&&!reset&&!reason)return
  const {examRate,allowResit}=data.value
  const payload=data.value.lockedAt && action==='save' ? {action,allowResit} :
    {action,asOf:asOf.value,examRate:examRate??null,allowResit,studentId:row?.student.id,override:row&&!reset?!row.eligible:null,reason}
  await post('exams/'+section.value,payload);await load()
}
async function save(confirm:boolean){await post('excuses',{...form.value,confirm,sectionId:form.value.sectionId??null});open.value=false;await list();await load()}
</script>
<template><div class="page"><div class="page-card">
  <el-tabs v-model="tab"><el-tab-pane name="exam" :label="t('reg.exams')"/><el-tab-pane v-if="manage" name="excuses" :label="t('reg.EXCUSE')"/></el-tabs>
  <template v-if="tab==='exam'"><div class="toolbar"><el-select v-model="section" filterable style="width:min(420px,100%)" @change="load"><el-option v-for="s in sections" :key="s.id" :value="s.id" :label="s.term.name+' · '+s.classGroup.name"/></el-select><el-date-picker v-model="asOf" :disabled="!!data?.lockedAt" :clearable="false" value-format="YYYY-MM-DD" @change="load"/></div>
    <el-empty v-if="!data" :description="t('transcript.noSections')"/>
    <template v-else><div class="toolbar"><span>{{t('reg.threshold')}} · {{data.threshold}}%</span>
      <template v-if="write"><el-input-number v-if="!data.lockedAt" v-model="data.examRate" :min="0" :max="100" :placeholder="t('academic.defaultCap')"/><el-checkbox v-model="data.allowResit">{{t('reg.allowResit')}}</el-checkbox><el-button @click="change('save')">{{t('common.save')}}</el-button></template>
      <el-button v-if="write" type="primary" @click="change(data.lockedAt?'unlock':'lock')">{{t(data.lockedAt?'reg.unlock':'reg.lock')}}</el-button></div>
      <el-alert v-if="missing" type="warning" :title="t('reg.unmarked',{n:missing})" :closable="false"/>
      <el-table :data="data.rows"><el-table-column prop="student.name" :label="t('search.student')" min-width="120"/><el-table-column :label="t('reg.attendance')" min-width="140"><template #default="{ row }: any">{{row.attended}} / {{row.total}} · {{row.rate??'—'}}%</template></el-table-column><el-table-column prop="excused" :label="t('reg.EXCUSE')"/><el-table-column prop="missing" :label="t('reg.missing')"/><el-table-column :label="t('reg.exams')" min-width="140"><template #default="{ row }: any"><el-tag :type="row.eligible?'success':'warning'">{{t(row.eligible==null?'reg.pending':row.eligible?'reg.yes':'reg.NE')}}</el-tag> {{row.reason}}</template></el-table-column>
        <el-table-column v-if="write && !data.lockedAt" min-width="135"><template #default="{ row }: any"><el-button link type="primary" @click="change('override',row)">{{t('reg.override')}}</el-button><el-button v-if="row.override!=null" link @click="change('override',row,true)">{{t('common.reset')}}</el-button></template></el-table-column>
      </el-table>
    </template>
  </template>
  <template v-else><el-button v-if="write" type="primary" @click="form={startOn:today(),endOn:today()};open=true">{{t('common.add')}}</el-button>
    <el-table :data="excuses"><el-table-column prop="student.name" :label="t('search.student')"/><el-table-column :label="t('academic.sections')"><template #default="{ row }: any">{{row.section?.course.name||t('common.all')}}</template></el-table-column><el-table-column prop="startOn" :label="t('academic.start')" min-width="110"/><el-table-column prop="endOn" :label="t('academic.end')" min-width="110"/><el-table-column :label="t('transcript.reason')"><template #default="{ row }: any">{{dict.label('excusedReasons',row.reason)}}</template></el-table-column><el-table-column :label="t('common.status')"><template #default="{ row }: any">{{t('reg.'+row.status)}}<el-button v-if="write && row.status==='DRAFT'" link type="primary" @click="form={...row};open=true">{{t('common.edit')}}</el-button></template></el-table-column></el-table>
  </template>
  <el-dialog v-model="open" :width="width" :title="t('reg.EXCUSE')"><el-form label-position="top"><el-form-item :label="t('search.student')"><StudentSelect v-model="form.studentId" :disabled="!!form.id"/></el-form-item><el-form-item :label="t('academic.sections')"><el-select v-model="form.sectionId" clearable filterable :placeholder="t('common.all')"><el-option v-for="s in sections" :key="s.id" :value="s.id" :label="s.term.name+' · '+s.classGroup.name"/></el-select></el-form-item>
    <el-form-item v-for="k in ['start','end']" :key="k" :label="t('academic.'+k)"><el-date-picker v-model="form[k+'On']" value-format="YYYY-MM-DD"/></el-form-item><el-form-item :label="t('transcript.reason')"><DictSelect v-model="form.reason" dict="excusedReasons"/></el-form-item></el-form><template #footer><el-button @click="save(false)">{{t('common.save')}}</el-button><el-button type="primary" @click="save(true)">{{t('common.confirm')}}</el-button></template></el-dialog>
</div></div></template>
