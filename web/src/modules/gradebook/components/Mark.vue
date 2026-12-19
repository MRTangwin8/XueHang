<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { books, type Cell, type Item } from '../api'

const props = defineProps<{ item: Item; studentId: number; cell: Cell; dropped: boolean; zero: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const saving = ref(false), value = ref<number | null>(null)
watch(() => props.cell.score, n => { value.value = n ?? null }, { immediate: true })
async function save(fields: { score?: number | null; excused?: boolean }) {
  if (saving.value) return
  saving.value = true
  try { await books.mark(props.item.id, props.studentId, fields); emit('saved') }
  catch { value.value = props.cell.score ?? null }
  finally { saving.value = false }
}
</script>

<template>
  <div class="mark" v-loading="saving">
    <template v-if="item.source === 'MANUAL' && cell.status !== 'excused'">
      <el-input-number v-model="value" :min="0" :max="item.maxScore!" :controls="false" size="small" :placeholder="t('gradebook.status.ungraded')" :aria-label="item.name" @change="save({ score: value ?? null })" />
      <span>/ {{ item.maxScore }}</span>
    </template>
    <span v-else-if="cell.status === 'scored'">{{ cell.score }} / {{ cell.max }}</span>
    <el-tag v-else size="small" :type="cell.status === 'missing' ? 'danger' : cell.status === 'ungraded' ? 'warning' : 'info'">
      {{ t('gradebook.status.' + cell.status) }}{{ zero && cell.status === 'missing' ? ' · 0%' : '' }}
    </el-tag>
    <el-button v-if="cell.status !== 'excused' || cell.manualExcuse" link size="small" type="primary" @click="save({ excused: !cell.manualExcuse })">{{ t(cell.manualExcuse ? 'common.restore' : 'gradebook.status.excused') }}</el-button>
    <el-text v-if="dropped" type="info" size="small">{{ t('gradebook.dropped') }}</el-text>
  </div>
</template>

<style scoped>
.mark { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-variant-numeric: tabular-nums; }
.el-input-number { width: 76px; }
</style>
