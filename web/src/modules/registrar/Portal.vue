<script setup lang="ts">
import {ref,onMounted} from 'vue'
import {useI18n} from 'vue-i18n'
import {useDict} from '@/stores/dict'
import {get} from './api'
const {t}=useI18n(),dict=useDict(),data=ref<any>()
onMounted(async()=>{data.value=await get('portal/exams')})
</script>
<template><div v-if="data" class="page"><div class="page-card"><h3>{{t('reg.exams')}}</h3><el-empty v-if="!data.rows.length"/><section v-for="(r,i) in data.rows" :key="i"><strong>{{r.term}} · {{r.name}}</strong> <el-tag :type="r.eligible?'success':'warning'">{{t(r.eligible==null?'reg.pending':r.eligible?'reg.yes':'reg.NE')}}</el-tag><p v-for="(a,j) in r.attempts" :key="j">{{t('reg.'+a.type)}} · {{a.score}} {{a.mark?t('reg.'+a.mark):a.letter}}</p></section></div><div class="page-card"><h3>{{t('reg.EXCUSE')}}</h3><el-empty v-if="!data.excuses.length"/><section v-for="(e,i) in data.excuses" :key="i">{{e.startOn}} – {{e.endOn}} · {{e.section?.course.name||t('common.all')}} · {{dict.label('excusedReasons',e.reason)}}</section></div></div></template>
<style scoped>section{padding:15px 0;border-top:1px solid var(--xh-border)}</style>
