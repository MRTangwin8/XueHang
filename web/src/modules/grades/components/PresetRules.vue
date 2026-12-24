<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { PresetRule } from '../api'

const { t } = useI18n()
const props = defineProps<{ rules: PresetRule[]; enabled?: PresetRule[] }>()
const selected = defineModel<PresetRule[]>({ required: true })
const checked = computed({
  get: () => [...(props.enabled ?? []), ...selected.value],
  set: (keys: PresetRule[]) => {
    selected.value = keys.filter((k) => !props.enabled?.includes(k) && (k !== 'workHoursEnabled' || keys.includes('residenceEnabled')))
  },
})
</script>

<template>
  <el-checkbox-group v-model="checked">
    <el-checkbox v-for="key in rules" :key="key" :value="key"
      :disabled="enabled?.includes(key) || (key === 'workHoursEnabled' && !checked.includes('residenceEnabled'))">
      {{ t(`system.rules.fields.${key}`) }}
    </el-checkbox>
  </el-checkbox-group>
</template>
