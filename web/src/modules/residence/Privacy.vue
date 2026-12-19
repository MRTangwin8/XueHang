<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
const { t } = useI18n(), url = '/guardian/portal/privacy'
const data = ref<{ canChoose: boolean; residenceEnabled: boolean; settings: Record<string, boolean> }>()
function blocked(key: string) {
  const d = data.value!
  return (key === 'residence' && !d.residenceEnabled) || (key === 'reports' && (!d.settings.attendance || !d.settings.grades))
}
const fields: Record<string, string> = { attendance: 'learning.profile.attendance', grades: 'report.preview.exams', reports: 'report.tab', residence: 'res.title' }
onMounted(async () => { data.value = await api.get(url) })
async function save() { await api.put(url, data.value?.settings); ElMessage.success(t('common.saved')) }
</script>
<template>
  <div v-if="data" class="page-card">
    <h3>{{t('res.privacy')}}</h3><p>{{t('res.privacyHint')}}</p>
    <el-alert v-if="!data.canChoose" type="info" :title="t('res.minor')" :closable="false" />
    <p v-for="(label,key) in fields" :key="key">
      <el-switch :model-value="!blocked(key) && data.settings[key]" :disabled="!data.canChoose || blocked(key)" :active-text="t(label)" @update:model-value="data.settings[key] = Boolean($event)" />
    </p>
    <el-button v-if="data.canChoose" type="primary" @click="save">{{t('common.save')}}</el-button>
  </div>
</template>
