<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { local } from '../useAcademic'
import type { Term } from '../api'
import type { Phase } from '../registration'
defineProps<{ term: Term; phase: Phase }>()
const { t } = useI18n()
</script>
<template>
  <div class="phase">
    <el-tag :type="phase === 'CLOSED' ? 'info' : 'success'">{{ t('academic.reg.phase.' + phase) }}</el-tag>
    <span v-if="term.regStart">{{ local(term.regStart, term.campus.timezone) }} – {{ local(term.regEnd, term.campus.timezone) }}</span>
    <span v-if="term.changeEnd">{{ t('academic.changeEnd') }}：{{ local(term.changeEnd, term.campus.timezone) }}</span>
    <span v-if="term.regStart">{{ t('academic.zone', { zone: term.campus.timezone }) }}</span>
  </div>
</template>
<style scoped>
.phase { display:flex; flex-wrap:wrap; align-items:center; gap:6px 14px; color:var(--xh-text-2); font-size:13px; margin:12px 0 }
</style>
