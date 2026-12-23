<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { useDialogWidth } from '@/utils/format'
import Fields from './Fields.vue'
import { basic, clean } from './model'

const props = defineProps<{ terms: any[]; termId: number }>()
const open = defineModel<boolean>()
const { t } = useI18n()
const router = useRouter(), auth = useAuth(), width = useDialogWidth('810px')
const form = ref<any>({}), errors = ref<Record<string, string>>({})
const expanded = ref<string[]>([]), busy = ref(false)
const groups = { study: basic.slice(11), source: basic.slice(8, 11) }
function reset() {
  form.value = { termId: props.termId, language: 'zh-CN', ownerId: auth.me?.id }
  expanded.value = []
  errors.value = {}
}
async function locate() {
  const key = Object.keys(errors.value)[0]
  for (const [section, keys] of Object.entries(groups)) {
    if (keys.includes(key) && !expanded.value.includes(section)) expanded.value.push(section)
  }
  await nextTick()
  document.querySelector<HTMLElement>('.intake-new .is-error input')?.focus()
}
async function create() {
  const data = clean(form.value)
  errors.value = {}
  if (!data.termId) errors.value.termId = t('intake.requiredHint')
  if (!form.value.name?.trim()) errors.value.name = t('intake.requiredHint')
  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.value.email)) errors.value.email = t('intake.emailHint')
  if (Object.keys(errors.value).length) return locate()
  busy.value = true
  try {
    const { id } = await api.post<any>('/intake/applicants', data)
    open.value = false
    await router.push('/intake/' + id)
  } catch (e: any) {
    const issues = e.response?.data?.details
    if (Array.isArray(issues)) {
      for (const issue of issues) errors.value[issue.path[0]] = issue.message
      await locate()
    }
  } finally { busy.value = false }
}
</script>
<template>
  <el-dialog v-model="open" class="intake-new" :title="t('intake.addApplicant')" :width="width"
    destroy-on-close :close-on-click-modal="false" @open="reset">
    <h3>{{ t('intake.basic') }}</h3>
    <el-form label-position="top">
      <el-form-item required :label="t('intake.terms')" :error="errors.termId">
        <el-select v-model="form.termId">
          <el-option v-for="r in terms" :key="r.id" :value="r.id" :label="`${r.campus.name} · ${r.name}`" />
        </el-select>
      </el-form-item>
    </el-form>
    <Fields v-model="form" :keys="basic.slice(0, 8)" :required-keys="['name']" :errors="errors" />
    <el-collapse v-model="expanded">
      <el-collapse-item v-for="(keys, section) in groups" :key="section" :name="section" :title="t('intake.' + section)">
        <Fields v-model="form" :keys="keys" :errors="errors" />
      </el-collapse-item>
    </el-collapse>
    <template #footer>
      <el-button @click="open = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="busy" @click="create">{{ t('common.create') }}</el-button>
    </template>
  </el-dialog>
</template>
