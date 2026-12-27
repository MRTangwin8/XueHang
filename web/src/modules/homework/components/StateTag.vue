<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { HwState } from '../api'

const { t } = useI18n()
defineProps<{ state: HwState; portal?: boolean; blocked?: boolean; closed?: boolean }>()
const TYPE: Record<HwState, 'info' | 'warning' | 'success' | 'danger' | 'primary'> = {
  TODO: 'info', SUBMITTED: 'warning', GRADED: 'success', RETURNED: 'danger', EXEMPT: 'info',
}
</script>

<template>
  <el-tag v-if="portal && blocked && state === 'TODO'" type="info" size="small">{{ t('homework.state.TODO') }} · {{ t(closed ? 'homework.status.CLOSED' : 'homework.overdue') }}</el-tag>
  <el-tag v-else-if="portal && state === 'TODO'" type="info" size="small">{{ t('homework.portal.tabTodo') }}</el-tag>
  <el-tag v-else :type="TYPE[state]" size="small" :effect="state === 'SUBMITTED' ? 'dark' : 'light'">{{ t(portal && !(closed && state === 'RETURNED') ? `homework.portal.state.${state}` : `homework.state.${state}`) }}</el-tag>
</template>
