<script setup lang="ts">
import { useI18n } from 'vue-i18n'
defineProps<{ status: string; position?: number }>()
const { t } = useI18n()
</script>
<template>
  <el-tag :type="status === 'CONFIRMED' ? 'success' : status === 'APPLIED' ? 'primary' : status === 'WAITLIST' ? 'warning' : 'info'">
    {{ status === 'WAITLIST' && position ? t('academic.reg.rank', { n: position }) : t('academic.reg.status.' + status) }}
  </el-tag>
</template>
