<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { current, dropKey, type Choice, type Summary } from '../registration'
import { weekday } from '../useAcademic'
import ChoiceStatus from './ChoiceStatus.vue'
defineProps<{ data: Summary; termName?: string; canDrop?: boolean }>()
defineEmits<{ drop: [row: Choice] }>()
const { t } = useI18n()
</script>
<template>
  <div class="stats">
    <span>{{ t('academic.reg.total') }} <b>{{ data.confirmed }}</b></span>
    <span>{{ t('academic.reg.pending') }} <b>{{ data.pending }}</b></span>
    <span>{{ t('academic.creditCap') }} <b>{{ data.creditCap || t('academic.unlimited') }}</b></span>
  </div>
  <p>{{ t('academic.reg.capHint') }}</p>
  <el-empty v-if="!data.rows.length" :description="t('common.noData')" />
  <article v-for="r in data.rows" :key="r.sectionId">
    <div class="info">
      <small>{{ r.course.code }} · {{ r.course.credits }} {{ t('academic.credits') }}</small>
      <strong>{{ r.course.name }}</strong><template v-if="r.name !== `${r.course.name}（${termName}）`"> · {{ r.name }}</template>
      <div><span v-for="slot in r.slots" :key="slot.id">{{ weekday(slot.weekday) }} {{ t('academic.periodNo', { n: slot.period }) }}</span></div>
    </div>
    <ChoiceStatus :status="r.status" :position="r.position" />
    <el-button v-if="canDrop && current(r)" link @click="$emit('drop', r)">{{ t(dropKey(r.status)) }}</el-button>
  </article>
</template>
<style scoped>
.stats, article { display:flex; align-items:center; flex-wrap:wrap; gap:8px 20px; line-height:1.65; overflow-wrap:anywhere }
.stats { margin-top:16px; padding:14px; border-radius:10px; background:var(--xh-primary-soft) }
b { color:var(--xh-primary); font-size:19px; margin-left:5px }
article { border-top:1px solid var(--xh-border); padding:14px 0 }
.info { flex:1 1 225px }
.info span { color:var(--xh-teal); margin-right:10px; font-size:13px }
small, p { display:block; color:var(--xh-text-2); font-size:13px }
@media (max-width: 768px) {
  article { display:grid; grid-template-columns:minmax(0,1fr) fit-content(45%); align-items:start; gap:4px 8px }
  article :deep(.el-tag) { height:auto; white-space:normal; line-height:1.5; padding:4px }
  article .el-button { min-height:44px; grid-column:2; justify-self:end; white-space:normal }
  p { margin:6px 0 10px }
  .stats { gap:4px 12px; padding:8px; margin-top:8px }
}
</style>
