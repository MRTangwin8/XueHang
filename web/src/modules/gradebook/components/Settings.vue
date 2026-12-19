<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { useDialogWidth } from '@/utils/format'
import { books, type Book, type Settings, type Step } from '../api'

const { t } = useI18n()
const props = defineProps<{ book: Book }>()
const emit = defineEmits<{ saved: [] }>()
const width = useDialogWidth('740px'), open = ref(false), saving = ref(false)
const draft = ref<Settings>(), preset = ref('standard'), steps = ref<Step[]>([])
const sum = computed(() => +((draft.value?.categories ?? []).reduce((n, c) => n + (c.weight || 0), 0)).toFixed(6))
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))
function show() {
  draft.value = clone(props.book.settings)
  steps.value = clone(draft.value.scale ?? props.book.presets.standard)
  preset.value = Object.keys(props.book.presets).find(key => JSON.stringify(props.book.presets[key]) === JSON.stringify(steps.value)) ?? 'custom'
  open.value = true
}
function addCategory() {
  draft.value!.categories.push({ id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2), name: '', weight: 0, dropLowest: 0 })
}
function selectPreset(key: string) {
  if (key !== 'custom') steps.value = clone(props.book.presets[key])
}
async function save() {
  if (!draft.value) return
  saving.value = true
  try {
    await books.settings(props.book.group.id, { ...draft.value, scale: preset.value === 'standard' ? null : steps.value })
    open.value = false
    ElMessage.success(t('common.saved'))
    emit('saved')
  } finally { saving.value = false }
}
defineExpose({ show })
</script>

<template>
  <el-dialog v-model="open" :title="t('gradebook.settings')" :width="width" destroy-on-close>
    <template v-if="draft">
      <el-table :data="draft.categories" size="small">
        <el-table-column :label="t('gradebook.category')" min-width="120">
          <template #default="{ row }: any"><el-input v-model="row.name" maxlength="60" /></template>
        </el-table-column>
        <el-table-column :label="t('gradebook.weight')" width="102">
          <template #default="{ row }: any"><el-input-number v-model="row.weight" :min="0" :max="100" :controls="false" /></template>
        </el-table-column>
        <el-table-column :label="t('gradebook.drop')" width="112">
          <template #default="{ row }: any"><el-input-number v-model="row.dropLowest" :min="0" :precision="0" :controls="false" /></template>
        </el-table-column>
        <el-table-column width="65">
          <template #default="{ row }: any"><el-button link type="danger" :disabled="draft.categories.length === 1 || book.items.some(i => i.categoryId === row.id)" @click="draft.categories.splice(draft.categories.indexOf(row), 1)">{{ t('common.delete') }}</el-button></template>
        </el-table-column>
      </el-table>
      <div class="toolbar">
        <el-button link type="primary" icon="Plus" @click="addCategory">{{ t('gradebook.addCategory') }}</el-button>
        <b>{{ t('gradebook.weightSum', { n: sum }) }}</b>
        <el-text v-if="sum !== 100" type="warning">{{ t(sum ? 'gradebook.relative' : 'gradebook.noWeight') }}</el-text>
      </div>
      <p class="muted">{{ t('gradebook.dropHint') }}</p>
      <el-form label-position="top">
        <el-form-item :label="t('gradebook.policy')">
          <el-radio-group v-model="draft.missingPolicy"><el-radio value="skip">{{ t('gradebook.skip') }}</el-radio><el-radio value="zero">{{ t('gradebook.zero') }}</el-radio></el-radio-group>
        </el-form-item>
        <el-form-item :label="t('gradebook.basis')">
          <el-radio-group v-model="draft.quizBasis"><el-radio v-for="k in ['best', 'first', 'last']" :key="k" :value="k">{{ t('gradebook.' + k) }}</el-radio></el-radio-group>
        </el-form-item>
        <el-form-item :label="t('gradebook.scale')">
          <el-select v-model="preset" @change="selectPreset">
            <el-option v-for="(scale, k) in book.presets" :key="k" :value="k" :label="scale.map(s => s.letter).join(' / ')" />
            <el-option value="custom" :label="t('gradebook.custom')" />
          </el-select>
        </el-form-item>
        <div v-if="preset !== 'custom'" class="toolbar"><el-tag v-for="s in steps" :key="s.letter">{{ s.letter }} ≥ {{ s.min }}% {{ s.gp == null ? '' : ' · GP ' + s.gp }}</el-tag></div>
        <template v-else>
          <p class="muted">{{ t('gradebook.scaleHint') }}</p>
          <div v-for="(s, i) in steps" :key="i" class="step">
            <el-input v-model="s.letter" maxlength="4" :placeholder="t('gradebook.letter')" /> ≥
            <el-input-number v-model="s.min" :min="0" :max="100" :controls="false" /> %
            <el-button link type="danger" :disabled="steps.length === 1" @click="steps.splice(i, 1)">{{ t('common.delete') }}</el-button>
          </div>
          <el-button link icon="Plus" type="primary" :disabled="steps.length >= 12" @click="steps.push({ letter: '', min: 0 })">{{ t('gradebook.addStep') }}</el-button>
        </template>
      </el-form>
    </template>
    <template #footer><el-button @click="open = false">{{ t('common.cancel') }}</el-button><el-button type="primary" :loading="saving" @click="save">{{ t('common.save') }}</el-button></template>
  </el-dialog>
</template>

<style scoped>
.el-input-number { width: 100%; }
.toolbar { margin-top: 12px; }
.step { display: grid; grid-template-columns: minmax(66px, 130px) auto minmax(60px, 120px) auto 52px; align-items: center; gap: 10px; margin-bottom: 8px; }
</style>
