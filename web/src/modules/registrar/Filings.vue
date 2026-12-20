<script setup lang="ts">
import {ref,onMounted} from 'vue'
import {useI18n} from 'vue-i18n'
import {useDialogWidth} from '@/utils/format'
import {useAuth} from '@/stores/auth'
import {today} from '@/utils/time'
import {get,post} from './api'
const {t}=useI18n(),width=useDialogWidth('430px'),auth=useAuth(),rows=ref<any[]>([]),form=ref<any>(),open=ref(false)
async function load(){rows.value=await get('filings')}
onMounted(load)
async function save(){await post('filings/'+form.value.id,form.value);open.value=false;await load()}
</script>
<template><div class="page"><div class="page-card"><el-table :data="rows"><el-table-column prop="student.name" :label="t('search.student')"/><el-table-column prop="student.studentNo" :label="t('report.preview.studentNo')"/><el-table-column :label="t('reg.changes')"><template #default="{ row }: any">{{t('reg.'+row.change.type)}} · {{row.change.effectiveOn}}</template></el-table-column><el-table-column prop="dueOn" :label="t('reg.due')"/><el-table-column prop="filedOn" :label="t('reg.filed')"/><el-table-column prop="note" :label="t('common.remark')"/><el-table-column><template #default="{ row }: any"><el-button v-if="!row.filedOn && !auth.me?.readOnly" link type="primary" @click="form={id:row.id,filedOn:today()};open=true">{{t('common.edit')}}</el-button></template></el-table-column></el-table>
<el-dialog v-model="open" :title="t('reg.filed')" :width="width"><template v-if="form"><el-date-picker v-model="form.filedOn" value-format="YYYY-MM-DD"/><el-input v-model="form.note" type="textarea" :placeholder="t('common.remark')"/></template><template #footer><el-button type="primary" @click="save">{{t('common.save')}}</el-button></template></el-dialog></div></div></template>
