<script setup lang="ts">
import {ref,onMounted} from 'vue'
import {useI18n} from 'vue-i18n'
import {useDict} from '@/stores/dict'
import {fmtDateTime} from '@/utils/time'
import {get} from './api'
const props=defineProps<{id:number}>(),{t}=useI18n(),data=ref<any>(),rows=ref<any[]>([]),dict=useDict()
onMounted(async()=>{data.value=await get('students/'+props.id);rows.value=await get('changes',{studentId:props.id})})
</script>
<template><div v-if="data">
  <h3>{{data.program}} · {{t('academic.reg.year')}} {{data.year}}</h3>
  <p v-if="data.graduatedOn">{{t('reg.graduatedOn')}}: {{data.graduatedOn}} · {{(dict.rules as any).diplomaLabel}}: {{data.diplomaNo}}</p>
  <p>{{t('reg.days',{n:data.enrolledDays,m:data.leaveDays})}}</p>
  <el-alert v-if="data.exceeded" type="warning" :title="t('reg.limit')" />
  <el-table :data="rows"><el-table-column :label="t('reg.changes')"><template #default="{ row }: any">{{t('reg.'+row.type)}}</template></el-table-column><el-table-column prop="effectiveOn" :label="t('reg.effective')"/><el-table-column :label="t('transcript.reason')"><template #default="{ row }: any">{{dict.label('statusChangeReasons',row.reason)}}</template></el-table-column><el-table-column :label="t('common.status')"><template #default="{ row }: any">{{t('reg.'+row.status)}}</template></el-table-column></el-table>
  <el-timeline style="margin-top:24px"><el-timeline-item v-for="(h,i) in data.history" :key="i" :timestamp="fmtDateTime(h.createdAt)">{{t('reg.'+h.action)}} · <template v-if="h.action==='yearCorrection'">{{JSON.parse(h.detail).before}} → {{JSON.parse(h.detail).after}}</template><template v-else>#{{JSON.parse(h.detail).changeId || JSON.parse(h.detail).reviewId}}</template> {{JSON.parse(h.detail).reason}}</el-timeline-item></el-timeline>
</div></template>
