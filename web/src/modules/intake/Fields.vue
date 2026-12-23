<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { LOCALES } from '@/i18n'
import DictSelect from '@/components/DictSelect.vue'
import UserSelect from '@/components/UserSelect.vue'
import OrgSelect from '@/modules/crm/components/OrgSelect.vue'
import ChannelSelect from '@/modules/crm/components/ChannelSelect.vue'
import { categories, isDate } from './model'
const { t } = useI18n()
const f = defineModel<any>({ required: true })
const props = defineProps<{
  keys: string[]
  disabled?: boolean
  requiredKeys?: string[]
  errors?: Record<string, string>
  labels?: Record<string, string>
}>()
const dicts: Record<string, string> = { education: 'educations', gender: 'genders', duration: 'intakeDurations', relation: 'intakeRelations', bureau: 'intakeBureaus' }
const options: Record<string, string[]> = {
  category: categories, delivery: ['PAPER', 'ELECTRONIC'], method: ['INTERVIEW', 'WRITTEN', 'ONLINE'], result: ['PASS', 'FAIL', 'HOLD'], status: ['OPEN', 'CLOSED', 'FINISHED']
}
</script>
<template>
  <el-form label-position="top" :disabled="disabled" class="fields">
    <el-form-item v-for="k in keys" :key="k" :data-field="k" :required="requiredKeys?.includes(k)" :error="errors?.[k]" :label="t('intake.'+(props.labels?.[k] ?? k))">
      <DictSelect v-if="dicts[k]" v-model="f[k]" :dict="dicts[k]" />
      <span v-else-if="disabled && k==='ownerId'">{{ f.owner?.name || '—' }}</span>
      <span v-else-if="disabled && k==='organizationId'">{{ f.organization?.name || '—' }}</span>
      <UserSelect v-else-if="k==='ownerId'" v-model="f[k]" :clearable="false" />
      <OrgSelect v-else-if="k==='organizationId'" intake v-model="f[k]" :initial="f.organization" />
      <ChannelSelect v-else-if="k==='channelId'" v-model="f[k]" />
      <el-select v-else-if="k==='language'" v-model="f[k]"><el-option v-for="l in LOCALES" :key="l.code" :label="l.name" :value="l.code" /></el-select>
      <el-select v-else-if="options[k]" v-model="f[k]" clearable><el-option v-for="v in options[k]" :key="v" :value="v" :label="t('intake.'+v)" /></el-select>
      <el-date-picker v-else-if="isDate(k)" v-model="f[k]" :type="k==='graduatedAt'?'month':'date'" value-format="YYYY-MM-DD" style="width:100%" />
      <el-switch v-else-if="['translation','required','pickup'].includes(k)" v-model="f[k]" />
      <el-input-number v-else-if="['hours','income','deposit','tuition','capacity','score'].includes(k)" v-model="f[k]" :min="0" :controls="false" />
      <el-input v-else v-model="f[k]" :maxlength="k.endsWith('Currency')?3:500" :placeholder="k.endsWith('Currency')?'JPY / USD / CNY':''" />
    </el-form-item>
  </el-form>
</template>
<style scoped>.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:0 16px}.fields :deep(.el-form-item){min-width:0}.fields :deep(.el-input-number){width:100%}</style>
