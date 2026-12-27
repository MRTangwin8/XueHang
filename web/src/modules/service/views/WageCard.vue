<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import DictTag from '@/components/DictTag.vue'
import { hours, wageMoney } from '@/utils/format'
import { fmtDate, fmtTime } from '@/utils/time'
import { claimDetail } from '@/modules/wage/claim'
import type { WageClaim } from '../api'

defineProps<{ row: WageClaim & { paidMinutes?: number }; selected?: boolean; review?: boolean }>()
defineEmits<{ toggle: [] }>()
const { t } = useI18n()
</script>

<template>
  <div class="m-item" :class="{ selected }">
    <div :class="{ selectable: review }" :role="review ? 'checkbox' : undefined" :aria-checked="review ? !!selected : undefined"
      :tabindex="review ? 0 : undefined" @click="review && $emit('toggle')" @keydown.space.prevent="review && $emit('toggle')">
      <div class="m-top">
        <strong v-if="review"><el-icon aria-hidden="true"><CircleCheckFilled v-if="selected" /><CircleCheck v-else /></el-icon> {{ row.user?.name }}</strong>
        <span v-else>{{ fmtDate(row.workDate) }}</span>
        <strong>{{ wageMoney(row.amount + row.transportFee) }}</strong>
      </div>
      <div class="m-top">
        <span v-if="review">{{ fmtDate(row.workDate) }}</span>
        <DictTag dict="wageCategories" :value="row.category" />
        <span v-if="row.source === 'AUTO'">{{ t('service.text.wageAuto') }}</span>
        <span v-else-if="row.source === 'ADJUST'">{{ t('service.text.wageAdjust') }}</span>
        <span v-if="row.hours">{{ hours(row.hours) }}</span>
        <span v-if="row.paidMinutes != null">{{ t('wage.paidMinutes', { n: row.paidMinutes }) }}</span>
        <DictTag dict="wageStatuses" :value="row.status" />
      </div>
      <div v-if="review">{{ t('wage.claimId') }} #{{ row.id }} · {{ claimDetail(row, fmtTime, t('wage.sessionId')) }}</div>
      <div v-if="row.reviewNote" class="muted">{{ row.reviewNote }}</div>
    </div>
    <details v-if="review && row.calcNote">
      <summary>{{ t('wage.calc') }}</summary>{{ row.calcNote }}
    </details>
    <div v-else-if="row.calcNote" class="muted">{{ row.calcNote }}</div>
    <slot />
  </div>
</template>

<style scoped>
.m-item { border: 1px solid var(--xh-border); border-radius: 10px; padding: 12px; margin-bottom: 8px; overflow-wrap: anywhere; }
.m-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px; }
.selected { border-color: var(--xh-primary); background: var(--xh-primary-soft); }
.selectable, summary { cursor: pointer; min-height: 44px; }
summary, .el-icon { color: var(--xh-primary); }
summary { line-height: 44px; }
</style>
