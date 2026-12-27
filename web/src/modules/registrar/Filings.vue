<script setup lang="ts">
import {computed,ref,onMounted} from 'vue'
import {useI18n} from 'vue-i18n'
import {useDialogWidth,useIsMobile} from '@/utils/format'
import {useAuth} from '@/stores/auth'
import {filingDate} from './filingDate'
import {get,post} from './api'
const {t}=useI18n(),width=useDialogWidth('430px'),auth=useAuth(),rows=ref<any[]>([]),form=ref<any>(),open=ref(false)
const mobile=useIsMobile(),filed=ref(false),failed=ref(false),loading=ref(true),saving=ref(false)
const items=computed(()=>rows.value.filter(r=>!!r.filedOn===filed.value))
function deadline(row:any){
  const {days}=filingDate(row)
  return days===0?t('intake.today'):t(days<0?'intake.late':'intake.remaining',{n:Math.abs(days)})
}
function edit(row:any){form.value={id:row.id,filedOn:filingDate(row).today};open.value=true}
async function load(){
  failed.value=false;loading.value=true
  try{rows.value=await get('filings')}catch{failed.value=true}finally{loading.value=false}
}
onMounted(load)
async function save(){
  if(saving.value)return
  saving.value=true
  try{await post('filings/'+form.value.id,form.value);open.value=false;await load()}finally{saving.value=false}
}
</script>
<style scoped>
.reports{display:flex;justify-content:center;flex-wrap:wrap;gap:0 20px}.reports a{display:flex;align-items:center;min-height:44px;color:var(--xh-primary)}
</style>
<template><div class="page"><div class="page-card">
  <h3 class="page-title">{{t('res.filingTitle')}}</h3>
  <el-radio-group v-model="filed"><el-radio-button :value="false">{{t('res.pendingFiling')}}</el-radio-button><el-radio-button :value="true">{{t('res.filed')}}</el-radio-button></el-radio-group>
  <p>{{t('res.filingHint')}}</p>
  <p v-if="loading">{{t('common.loading')}}</p>
  <el-button v-else-if="failed" @click="load">{{t('service.text.couldNotLoadTheListPleaseTryAgain')}}</el-button>
  <el-empty v-else-if="!items.length" :image-size="80" :description="t(filed?'common.noData':'res.noFiling')">
    <div class="reports"><router-link to="/students/residence">{{t('res.monthlyRate')}} · {{t('res.list')}}</router-link><router-link to="/students/lesson-hours">{{t('lh.title')}}</router-link></div>
  </el-empty>
  <template v-else-if="mobile">
    <article v-for="row in items" :key="row.id" class="page-card">
      <strong>{{row.student.name}} · {{row.student.studentNo}}</strong>
      <p>{{t('reg.'+row.change.type)}} · {{row.change.effectiveOn}}</p>
      <p>{{t('reg.due')}} {{row.dueOn}} · {{filed?t('reg.filed')+' '+row.filedOn:deadline(row)}}</p>
      <p v-if="row.note">{{row.note}}</p>
      <el-button v-if="!filed && !auth.me?.readOnly" size="large" type="primary" @click="edit(row)">{{t('res.fileAction')}}</el-button>
    </article>
  </template>
  <el-table v-else :data="items"><el-table-column prop="student.name" :label="t('search.student')"/><el-table-column prop="student.studentNo" :label="t('report.preview.studentNo')"/><el-table-column :label="t('reg.changes')"><template #default="{ row }: any">{{t('reg.'+row.change.type)}} · {{row.change.effectiveOn}}</template></el-table-column><el-table-column :label="t('reg.due')" min-width="150"><template #default="{ row }: any">{{row.dueOn}} <b v-if="!filed" :style="filingDate(row).days<0?'color:var(--el-color-danger)':''">{{deadline(row)}}</b></template></el-table-column><el-table-column prop="filedOn" :label="t('reg.filed')"/><el-table-column prop="note" :label="t('common.remark')"/><el-table-column><template #default="{ row }: any"><el-button v-if="!row.filedOn && !auth.me?.readOnly" link type="primary" @click="edit(row)">{{t('res.fileAction')}}</el-button></template></el-table-column></el-table>
<el-dialog v-model="open" :title="t('res.fileAction')" :width="width"><template v-if="form"><el-date-picker v-model="form.filedOn" value-format="YYYY-MM-DD"/><el-input v-model="form.note" type="textarea" :placeholder="t('common.remark')"/></template><template #footer><el-button type="primary" :loading="saving" :disabled="!form?.filedOn" @click="save">{{t('res.confirmFiling')}}</el-button></template></el-dialog></div></div></template>
