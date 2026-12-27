<script setup lang="ts">
import {ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {useDialogWidth} from '@/utils/format'
import {post} from './api'
const props=defineProps<{grade:any}>(),emit=defineEmits<{saved:[]}>(),{t}=useI18n(),width=useDialogWidth('410px'),open=ref(false),form=ref<any>({}),busy=ref(false)
async function save(){if(busy.value)return;busy.value=true;try{await post('attempts/'+props.grade.id,form.value);open.value=false;emit('saved')}finally{busy.value=false}}
</script>
<template><el-button v-for="k in grade.passed||grade.mark?['MAKEUP']:['MAKEUP','RESIT']" :key="k" link type="primary" @click="form={type:k,updatedAt:grade.updatedAt};open=true">{{t('reg.'+k)}}</el-button>
<el-dialog v-if="open" v-model="open" :width="width" append-to-body :title="t('reg.'+form.type)"><el-form label-position="top"><el-form-item :label="t('transcript.score')"><el-input-number v-model="form.score" :min="0" :max="100"/></el-form-item><el-form-item v-if="form.type==='MAKEUP'" :label="t('application.menu.manage')+' ID'"><el-input-number v-model="form.applicationId" :min="1"/></el-form-item><el-form-item :label="t('common.remark')"><el-input v-model="form.note" type="textarea"/></el-form-item></el-form><template #footer><el-button type="primary" :loading="busy" @click="save">{{t('common.save')}}</el-button></template></el-dialog></template>
