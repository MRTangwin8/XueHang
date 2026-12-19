<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { HwState } from '../api'

const { t } = useI18n()
defineProps<{ state: HwState; portal?: boolean }>()
const TYPE: Record<HwState, 'info' | 'warning' | 'success' | 'danger' | 'primary'> = {
  TODO: 'info', SUBMITTED: 'warning', GRADED: 'success', RETURNED: 'danger', EXEMPT: 'info',
}
</script>

<template>
  <el-tag :type="TYPE[state]" size="small" :effect="state === 'SUBMITTED' ? 'dark' : 'light'">{{ t(portal ? `homework.portal.state.${state}` : `homework.state.${state}`) }}</el-tag>
</template>
