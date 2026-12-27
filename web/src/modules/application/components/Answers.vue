<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { customFieldText, type CustomField } from '@/utils/edu'
import { LOCALES } from '@/i18n'
import { fieldName, type Data } from '../api'

const props = defineProps<{ fields: CustomField[]; value: Data; preset?: string | null }>()
const { t } = useI18n()
function answer(f: CustomField) {
  const text = customFieldText(f, props.value.data[f.key]) || '—'
  if (props.preset !== 'CERTIFICATE') return text
  if (f.key === 'lang') return LOCALES.find(l => l.code === text)?.name ?? text
  if (f.key === 'kind' && ['ENROLLMENT','GRADUATION','EXPECTED'].includes(text)) return t('reg.' + text)
  return text
}
</script>

<template>
  <dl>
    <template v-for="f in fields" :key="f.key">
      <template v-if="!f.hidden">
        <dt>{{ fieldName(f) }}</dt><dd>{{ answer(f) }}</dd>
      </template>
    </template>
    <template v-if="value.files.length">
      <dt>{{ t('application.attachments') }}</dt>
      <dd>
        <div v-for="file in value.files" :key="file.url">
          <el-link :href="file.url" :download="file.name" type="primary">{{ file.name }}</el-link>
        </div>
      </dd>
    </template>
  </dl>
</template>

<style scoped>
dl { margin: 12px 0; background: var(--xh-bg); padding: 12px; border-radius: 8px; display: grid; grid-template-columns: minmax(68px, 30%) minmax(0, 1fr); gap: 8px 16px; line-height: 1.65; }
dt { color: var(--xh-text-2); }
dd { margin: 0; white-space: pre-wrap; }
dl:empty { display: none; }
</style>
