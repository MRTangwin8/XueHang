<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '@/stores/auth'
import type { Group, Lesson } from './api'

const props = defineProps<{ rows: Lesson[]; groups: Group[] }>()
const { t } = useI18n(), auth = useAuth()
const page = ref(1), size = 12
watch(() => props.rows, () => { page.value = 1 })
const byId = computed(() => new Map(props.groups.map(g => [g.id, g])))
const items = computed(() => props.rows.slice((page.value - 1) * size, page.value * size).map(s => {
  const group = byId.value.get(s.classId)!
  const date = s.start.slice(0, 10)
  return { ...s, group, time: `${s.start} – ${s.end.startsWith(date) ? s.end.slice(11) : s.end}`,
    to: { name: 'schedule-timetable', query: { date, campusId: group.campusId, classGroupId: group.id, kind: 'CLASS' } } }
}))
</script>

<template>
  <el-empty v-if="!rows.length" :image-size="54" />
  <template v-else>
    <small>{{ t('lh.time') }}</small>
    <div v-for="s in items" :key="s.id" class="lesson">
      <div>
        <router-link v-if="auth.can('schedule.view')" :to="s.to" :title="t('lh.schedule')">{{ s.time }} ↗</router-link>
        <span v-else>{{ s.time }}</span>
        <small>{{ s.group.name }} · {{ s.group.campus }} · {{ s.group.timezone }}</small>
      </div>
      <span>{{ s.overlap ? t('lh.overlap') : `${t(s.done ? 'lh.done' : 'lh.planned')} · ${s.units}` }}</span>
    </div>
    <el-pagination v-if="rows.length > size" v-model:current-page="page" layout="prev, pager, next" :pager-count="5" :page-size="size" :total="rows.length" size="small" />
  </template>
</template>

<style scoped>
.lesson { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; padding: 10px 0; border-bottom: 1px solid var(--xh-border); font-size: 14px; }
small { display: block; margin-top: 4px; color: var(--xh-text-2); overflow-wrap: anywhere; }
a { color: var(--xh-primary); }
</style>
