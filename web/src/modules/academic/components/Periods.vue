<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { academic, type Campus, type Period } from '../api'
import { useManagement } from '../useAcademic'
const props = defineProps<{ campus: Campus }>()
const { t } = useI18n()
const { busy, writable, run } = useManagement()
const rows = ref<Period[]>([])
const loaded = ref(false)
watch(() => props.campus.id, async id => {
  loaded.value = false
  const result = await academic.periods(id)
  if (props.campus.id === id) { rows.value = result; loaded.value = true }
}, { immediate: true })
function save() {
  run(async () => { await academic.savePeriods(props.campus.id, rows.value.map((p, i) => ({ ...p, no: i + 1 }))) })
}
</script>
<template>
  <div v-loading="!loaded">
    <h3 class="page-title">{{ campus.name }} · {{ t('academic.periods') }}</h3>
    <p>{{ t('academic.zone', { zone: campus.timezone }) }}</p>
    <p>{{ t('academic.periodHint') }}</p>
    <div v-for="(p, i) in rows" :key="i" class="period">
      <strong>{{ i + 1 }}</strong>
      <el-time-picker v-model="p.start" :disabled="!writable" format="HH:mm" value-format="HH:mm" :placeholder="t('academic.start')" />
      <el-time-picker v-model="p.end" :disabled="!writable" format="HH:mm" value-format="HH:mm" :placeholder="t('academic.end')" />
      <el-button v-if="writable" link type="danger" @click="rows.splice(i, 1)">{{ t('common.delete') }}</el-button>
    </div>
    <div v-if="writable && loaded" class="toolbar">
      <el-button :disabled="rows.length >= 10" @click="rows.push({ no: rows.length + 1, start: '', end: '' })">{{ t('academic.addPeriod') }}</el-button>
      <el-button type="primary" plain :loading="busy" @click="save">{{ t('common.save') }}</el-button>
    </div>
  </div>
</template>
<style scoped>
.period { display:flex; align-items:center; gap:8px; margin-bottom:12px }
.period :deep(.el-date-editor) { flex:1; min-width:0 }
p { color:var(--xh-text-2); font-size:13px; line-height:1.6 }
</style>
