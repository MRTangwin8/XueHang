<script setup lang="ts">
import { useI18n } from 'vue-i18n'
defineProps<{ row: any }>()
defineEmits<{ open: [month: string] }>()
const { t } = useI18n()
</script>
<template>
  <div v-for="m in row.months" :key="m.month">
    <el-button v-if="m.missing" link type="danger" @click="$emit('open', m.month)">{{m.month}} · {{t('learning.profile.unrecorded',{n:m.missing})}}</el-button>
    <span v-else>{{m.month}} · 0</span>
  </div>
  <el-tag v-if="row.undelivered" type="danger">{{t('rollcall.undelivered')}}</el-tag>
</template>
