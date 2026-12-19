<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { Section } from '../api'
import { weekday } from '../useAcademic'
defineProps<{ rows: Section[] }>()
defineEmits<{ view: [row: Section] }>()
const { t } = useI18n()
</script>
<template>
  <el-empty v-if="!rows.length" :description="t('common.noData')" />
  <article v-for="r in rows" :key="r.id">
    <div>
      <small>{{ r.course.code }} · {{ r.course.category }} · {{ r.course.credits }} {{ t('academic.credits') }}</small>
      <button @click="$emit('view', r)">{{ r.course.name }}</button>
      <div>{{ r.teacher?.name }} · {{ r.name }}</div>
      <span v-for="p in r.slots" :key="p.id">{{ weekday(p.weekday) }} {{ t('academic.periodNo', { n: p.period }) }} · {{ p.roomName }}</span>
    </div>
    <div><el-button plain type="primary" @click="$emit('view', r)">{{ t('common.detail') }}</el-button><slot name="actions" :row="r" /></div>
  </article>
</template>
<style scoped>
article { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:16px; padding:16px 0; border-top:1px solid var(--xh-border); line-height:1.7; overflow-wrap:anywhere }
article > div:first-child { flex:1 1 250px }
article > div:last-child { display:flex; gap:8px; align-items:baseline; flex-wrap:wrap }
button { display:block; background:none; border:none; color:var(--xh-primary); padding:0; text-align:left; font-size:17px; cursor:pointer; font-weight:600 }
span { display:inline-block; margin-right:12px; color:var(--xh-teal); font-size:13px }
small { color:var(--xh-text-2) }
</style>
