<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { books, type Cell, type Item } from '../api'
import { MarkEdit, type MarkChange } from '../markEdit'

const props = defineProps<{ item: Item; studentId: number; cell: Cell; dropped: boolean; zero: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const saving = ref(false), edit = reactive(new MarkEdit())
watch(() => props.cell, cell => {
  if (!saving.value) edit.refresh(cell)
}, { immediate: true })
async function save(fields: MarkChange, retry = false) {
  if (saving.value) return
  const body = retry ? edit.retry() : { ...fields, updatedAt: edit.updatedAt }
  if (!body || (edit.pending && !retry)) return
  saving.value = true
  try {
    const result = await books.mark(props.item.id, props.studentId, body)
    edit.updatedAt = result.versions[0].updatedAt
    edit.latest = edit.pending = undefined
    emit('saved')
  } catch (err: any) {
    if (err.response?.status === 409) {
      edit.conflict(fields)
      emit('saved')
    } else if (!edit.pending) edit.accept(props.cell)
  }
  finally { saving.value = false }
}
</script>

<template>
  <div class="mark" v-loading="saving">
    <template v-if="item.source === 'MANUAL' && (edit.pending ? 'score' in edit.pending : cell.status !== 'excused')">
      <el-input-number v-model="edit.value" :min="0" :max="item.maxScore!" :controls="false" size="small" :placeholder="t('gradebook.status.ungraded')" :aria-label="item.name" @change="save({ score: edit.value ?? null })" />
      <span>/ {{ item.maxScore }}</span>
    </template>
    <span v-else-if="cell.status === 'scored'">{{ cell.score }} / {{ cell.max }}</span>
    <el-tag v-else size="small" :type="cell.status === 'missing' ? 'danger' : cell.status === 'ungraded' ? 'warning' : 'info'">
      {{ t('gradebook.status.' + cell.status) }}{{ zero && cell.status === 'missing' ? ' · 0%' : '' }}
    </el-tag>
    <el-tag v-if="cell.incomplete" type="warning" size="small">{{ t('gradebook.incomplete') }}</el-tag>
    <template v-if="edit.pending">
      <el-text type="warning" size="small">{{ t('gradebook.unsaved') }} <template v-if="'excused' in edit.pending">{{ t(edit.pending.excused ? 'gradebook.status.excused' : 'common.restore') }}</template></el-text>
      <template v-if="edit.latest">
        <el-text size="small">{{ t('gradebook.latest', { value: edit.latest.score ?? t('gradebook.status.' + edit.latest.status) }) }}</el-text>
        <el-button link size="small" @click="edit.accept(edit.latest)">{{ t('gradebook.accept') }}</el-button>
        <el-button link size="small" type="primary" @click="save(edit.pending, true)">{{ t('gradebook.retry') }}</el-button>
      </template>
      <el-button v-else link size="small" @click="emit('saved')">{{ t('common.refresh') }}</el-button>
    </template>
    <el-button v-else-if="cell.status !== 'excused' || cell.manualExcuse" link size="small" type="primary" @click="save({ excused: !cell.manualExcuse })">{{ t(cell.manualExcuse ? 'common.restore' : 'gradebook.status.excused') }}</el-button>
    <el-text v-if="dropped" type="info" size="small">{{ t('gradebook.dropped') }}</el-text>
  </div>
</template>

<style scoped>
.mark { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; font-variant-numeric: tabular-nums; }
.el-input-number { width: 76px; }
</style>
