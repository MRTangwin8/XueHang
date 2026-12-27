<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { api } from '@/api/http'

const props = defineProps<{ group: number; start: string; end?: string | null; periodId?: number; target?: number }>()
const { t } = useI18n()
const lessons = ref<string[]>([])
const ready = ref(false), failed = ref(false)
defineExpose({ ready })
const months = computed(() => [...new Set(lessons.value.map(item => item.slice(0, 7)))].join(', '))
watch(() => ({ ...props }), async (p, _, cleanup) => {
  let active = true
  cleanup(() => { active = false })
  lessons.value = []
  ready.value = failed.value = false
  if (!p.start || !p.group) return
  try {
    const rows = await Promise.all([p.group, ...(p.target ? [p.target] : [])].map(id =>
      api.get<string[]>(`/schedule/roster/${id}/impact`, { start: p.start, end: p.end || undefined, periodId: p.periodId })))
    if (active) { lessons.value = rows.flat().sort(); ready.value = true }
  } catch { if (active) failed.value = true }
}, { immediate: true })
</script>

<template>
  <div v-if="!ready" class="muted">{{ failed ? t('schedule.loadFailed') : t('common.loading') }}</div>
  <el-alert v-else-if="lessons.length" type="warning" :closable="false" :title="t('schedule.member.impact', { n: lessons.length })">
    <strong>{{ months }}</strong>
    <div style="max-height: 120px; overflow: auto"><div v-for="(item, i) in lessons" :key="i">{{ item }}</div></div>
  </el-alert>
</template>
