<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Term } from '../api'
defineProps<{ terms: Term[] }>()
const model = defineModel<number>()
const { t } = useI18n()
</script>
<template>
  <el-select v-model="model" filterable :placeholder="t('academic.term')" class="term-select" style="width:min(100%,350px);max-width:100%">
    <el-option v-for="r in terms" :key="r.id" :value="r.id" :label="r.campus.name + ' · ' + r.name" />
  </el-select>
</template>
<style scoped>
@media (min-width:768px) { .term-select { flex:0 1 350px !important; max-width:min(100%,350px) !important } }
@media (max-width:767px) { .term-select { flex:1 1 100% !important; max-width:100% !important } }
</style>
