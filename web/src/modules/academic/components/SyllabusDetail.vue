<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useDialogWidth } from '@/utils/format'
import type { Section, Period } from '../api'
import { weekday } from '../useAcademic'
defineProps<{ row: Section; periods?: Period[] }>()
defineEmits<{ close: [] }>()
const { t } = useI18n()
const width = useDialogWidth('680px')
const fields = ['evaluation', 'textbooks', 'notes'] as const
</script>
<template>
  <el-dialog :model-value="true" :title="row.course.code + ' · ' + row.course.name" :width="width" @close="$emit('close')">
    <article>
      <strong>{{ row.name }} · {{ row.teacher?.name }}</strong>
      <p>{{ row.course.nameEn }} {{ row.course.category }} · {{ row.course.credits }} {{ t('academic.credits') }} · {{ t('academic.' + row.selectionMode) }} · {{ t('academic.capacity') }} {{ row.capacity ?? t('academic.unlimited') }}</p>
      <div v-for="p in row.slots" :key="p.id" class="meeting">
        {{ weekday(p.weekday) }} · {{ t('academic.periodNo', { n: p.period }) }}
        <span v-if="periods?.[p.period - 1]">{{ periods[p.period - 1].start }}–{{ periods[p.period - 1].end }}</span> · {{ p.roomName }}
      </div>
      <p v-if="!row.slots.length">{{ t('academic.noSlots') }}</p>
      <p>{{ row.course.description }}</p>
      <h4>{{ t('academic.objectives') }}</h4><p>{{ row.syllabus.objectives || '—' }}</p>
      <h4>{{ t('academic.plan') }}</h4>
      <div v-for="item in row.syllabus.plan" :key="item.week" class="week"><b>{{ t('academic.week', { n: item.week }) }}</b><span>{{ item.topic }}</span></div>
      <span v-if="!row.syllabus.plan.length">—</span>
      <template v-for="k in fields" :key="k"><h4>{{ t('academic.' + k) }}</h4><p>{{ row.syllabus[k] || '—' }}</p></template>
    </article>
    <template #footer><el-button @click="$emit('close')">{{ t('common.close') }}</el-button> <slot name="actions" :row="row" /></template>
  </el-dialog>
</template>
<style scoped>
article { line-height:1.65; overflow-wrap:anywhere }
h4 { margin:18px 0 4px; color:var(--xh-primary) }
p, .week span { white-space:pre-wrap; margin:4px 0 10px }
.meeting { color:var(--xh-teal); font-weight:600 }
.week { display:grid; grid-template-columns:80px 1fr; border-bottom:1px solid var(--xh-border); align-items:baseline }
</style>
