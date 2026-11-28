<script setup lang="ts">
/**
 * 自定义档案字段的输入项（在学员档案表单中按栏目渲染，放在 <el-row> 里）。
 * <CustomFieldInputs v-model="form.customFields" section="basic" />
 */
import { useI18n } from 'vue-i18n'
import { useEdu } from '@/utils/edu'

const props = defineProps<{ section: 'basic' | 'education' }>()
const values = defineModel<Record<string, string | number | boolean | null>>({ required: true })
const { t } = useI18n()
const edu = useEdu()
const fields = () => edu.customFields(props.section)
</script>

<template>
  <el-col v-for="f in fields()" :key="f.key" :xs="24" :sm="f.type === 'textarea' ? 24 : 12" :md="f.type === 'textarea' ? 24 : 8">
    <el-form-item :label="f.label" :prop="`customFields.${f.key}`"
      :rules="f.required ? [{ required: true, message: t('grades.form.fieldRequired', { p1: f.label }), trigger: 'change' }] : []">
      <el-input v-if="f.type === 'text'" v-model="values[f.key] as string" maxlength="200" />
      <el-input v-else-if="f.type === 'textarea'" v-model="values[f.key] as string" type="textarea" :rows="2" maxlength="3000" />
      <el-input-number v-else-if="f.type === 'number'" v-model="values[f.key] as number" :controls="false" style="width: 100%" />
      <el-date-picker v-else-if="f.type === 'date'" v-model="values[f.key] as string" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
      <el-select v-else-if="f.type === 'select'" v-model="values[f.key] as string" clearable style="width: 100%">
        <el-option v-for="o in f.options" :key="o" :value="o" :label="o" />
      </el-select>
      <el-switch v-else-if="f.type === 'boolean'" v-model="values[f.key] as boolean" />
    </el-form-item>
  </el-col>
</template>
