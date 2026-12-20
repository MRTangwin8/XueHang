<script setup lang="ts">
import {ref,onMounted,reactive} from 'vue'
import {useRoute,useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {useAuth} from '@/stores/auth'
import {useDict} from '@/stores/dict'
import {downloadFile,useDialogWidth} from '@/utils/format'
import {today} from '@/utils/time'
import StudentSelect from '@/components/StudentSelect.vue'
import DictSelect from '@/components/DictSelect.vue'
import {grades} from '../academic-grades/api'
import {get,post,types,ask} from './api'
const {t}=useI18n(),auth=useAuth(),dict=useDict(),route=useRoute(),router=useRouter(),width=useDialogWidth('520px')
const rows=ref<any[]>([]),terms=ref<any[]>([]),programs=ref<any[]>([]),form=ref<any>(),open=ref(false),busy=ref(false)
const q=reactive<any>({type:route.query.type,status:route.query.status,termId:Number(route.query.termId)||undefined,programId:Number(route.query.programId)||undefined})
async function load(){await router.replace({query:{...q}});rows.value=await get('changes',q)}
onMounted(async()=>{programs.value=(await grades.options()).programs;terms.value=await get('terms');await load()})
function edit(r?:any){form.value=r?{...r}:{type:'LEAVE',effectiveOn:today()};open.value=true}
async function save(){
  if(busy.value)return
  busy.value=true
  try{const b=form.value;await post(b.id?'changes/'+b.id:'changes',{...b,action:'confirm',reason:b.reason||null});open.value=false;await load()}catch(e:any){if(e?.response?.data?.details?.limitExceeded)form.value.needAck=true;throw e}finally{busy.value=false}
}
async function cancel(r:any){const cancelReason=await ask(t('reg.restore'));if(cancelReason){await post('changes/'+r.id,{version:r.version,action:'cancel',cancelReason});await load()}}
</script>
<template><div class="page"><div class="page-card">
  <div class="toolbar">
    <el-select v-model="q.type" clearable :placeholder="t('reg.changes')" @change="load"><el-option v-for="k in types" :key="k" :value="k" :label="t('reg.'+k)"/></el-select>
    <el-select v-model="q.status" clearable :placeholder="t('common.status')" @change="load"><el-option v-for="k in ['DRAFT','CONFIRMED','APPLIED','CANCELLED']" :key="k" :value="k" :label="t('reg.'+k)"/></el-select>
    <el-select v-for="k in ['termId','programId']" :key="k" v-model="q[k]" clearable filterable :placeholder="t(k==='termId'?'academic.term':'academic.reg.program')" @change="load"><el-option v-for="r in k==='termId'?terms:programs" :key="r.id" :value="r.id" :label="r.name"/></el-select>
    <el-button v-if="!auth.me?.readOnly" type="primary" @click="edit()">{{t('common.add')}}</el-button><el-button @click="downloadFile('/api/registrar/register.xlsx','register.xlsx')">{{t('reg.export')}}</el-button>
  </div>
  <el-table :data="rows"><el-table-column :label="t('search.student')" min-width="150"><template #default="{ row }: any">{{row.student.studentNo}} · {{row.student.name}}</template></el-table-column>
    <el-table-column v-for="k in ['type','status']" :key="k" :label="t(k==='type'?'reg.changes':'common.status')"><template #default="{ row }: any">{{t('reg.'+row[k])}}</template></el-table-column>
    <el-table-column prop="effectiveOn" :label="t('reg.effective')" min-width="115"/><el-table-column prop="endOn" :label="t('academic.end')" min-width="115"/>
    <el-table-column :label="t('transcript.reason')" min-width="170"><template #default="{ row }: any">{{dict.label('statusChangeReasons',row.reason)}} {{row.note}}<div v-if="row.result && JSON.parse(row.result).retained.length">{{t('reg.retained')}}: {{(JSON.parse(row.result).retainedNames ?? JSON.parse(row.result).retained).join(', ')}}</div></template></el-table-column>
    <el-table-column v-if="!auth.me?.readOnly" :label="t('common.operation')" width="155"><template #default="{ row }: any"><el-button v-if="row.status==='DRAFT'" link type="primary" @click="edit(row)">{{t('common.confirm')}}</el-button><el-button v-if="row.status!=='CANCELLED' && !row.reviewId" link type="danger" @click="cancel(row)">{{t('reg.cancel')}}</el-button></template></el-table-column>
  </el-table>
  <el-dialog v-model="open" :width="width" :title="t('reg.changes')"><el-form v-if="form" label-position="top">
    <el-form-item :label="t('search.student')"><StudentSelect v-if="!form.id" v-model="form.studentId"/><span v-else>{{form.student.name}}</span></el-form-item>
    <el-form-item :label="t('reg.changes')"><el-select v-model="form.type" :disabled="!!form.id"><el-option v-for="k in types" :key="k" :value="k" :label="t('reg.'+k)"/></el-select></el-form-item>
    <el-form-item :label="t('reg.effective')"><el-date-picker v-model="form.effectiveOn" value-format="YYYY-MM-DD"/></el-form-item>
    <el-form-item v-if="form.type==='LEAVE'" :label="t('academic.end')"><el-date-picker v-model="form.endOn" value-format="YYYY-MM-DD"/></el-form-item>
    <el-form-item v-if="form.type==='TRANSFER'" :label="t('reg.transferHint')"><el-select v-model="form.targetProgramId"><el-option v-for="p in programs" :key="p.id" :value="p.id" :label="p.name"/></el-select></el-form-item>
    <el-form-item :label="t('transcript.reason')"><DictSelect v-model="form.reason" dict="statusChangeReasons"/></el-form-item>
    <el-form-item :label="t('common.remark')"><el-input v-model="form.note" type="textarea"/></el-form-item>
    <el-checkbox v-if="form.id && form.needAck" v-model="form.acknowledged">{{t('reg.limit')}}</el-checkbox>
    <el-alert v-if="form.type==='RETURN'" :title="t('reg.reregister')" :closable="false"/>
  </el-form><template #footer><el-button type="primary" :loading="busy" @click="save">{{t(form?.id?'common.confirm':'common.save')}}</el-button></template></el-dialog>
</div></div></template>
<style scoped>.toolbar .el-select{width:175px}</style>
