<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ fallback: string | null }>()
defineEmits<{ retry: [] }>()
const { t } = useI18n()
</script>

<template>
  <div class="full" role="status">
    {{ t('demo.full') }}
    <el-button link type="primary" @click="$emit('retry')">{{ t('demo.retry') }}</el-button>
    <a v-if="fallback && /^https?:\/\//i.test(fallback)" :href="fallback" target="_blank" rel="noopener noreferrer">{{ t('demo.readOnly') }}</a>
  </div>
</template>

<style scoped>
.full { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px 14px; padding: 8px; background: var(--el-color-warning-light-9); color: var(--xh-text); }
a { color: var(--xh-primary); }
</style>
