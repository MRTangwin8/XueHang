<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Term } from '../api'
defineProps<{ terms: Term[] }>()
const model = defineModel<number>()
const { t } = useI18n()
</script>
<template>
  <el-select v-model="model" filterable :placeholder="t('academic.term')" style="width:260px;max-width:100%">
    <el-option v-for="r in terms" :key="r.id" :value="r.id" :label="r.name + ' · ' + r.campus.name" />
  </el-select>
</template>
