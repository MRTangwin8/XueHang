<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useAuth } from '@/stores/auth'
import { grades, type Settings } from '../api'

const auth = useAuth(), { t } = useI18n()
const form = ref<Settings>(), busy = ref(false)
const writable = computed(() => form.value?.canEdit && !auth.me?.readOnly)
const passFail = computed(() => form.value?.scale.length === 2 && form.value.scale.every(s => s.gp === undefined))
let original: Pick<Settings, 'scale' | 'retake' | 'includeFailed'>
onMounted(async () => {
  const data = await grades.settings()
  original = structuredClone(data)
  form.value = data
})
function preset(key: keyof Settings['presets']) {
  if (form.value) form.value.scale = form.value.presets[key].map(s => ({ ...s }))
}
async function save() {
  if (!form.value || busy.value) return
  const patch = Object.fromEntries((['scale', 'retake', 'includeFailed'] as const)
    .filter(k => JSON.stringify(form.value![k]) !== JSON.stringify(original[k])).map(k => [k, form.value![k]]))
  busy.value = true
  try {
    const saved = await grades.saveSettings({ ...patch, updatedAt: form.value.updatedAt })
    original = structuredClone(saved)
    Object.assign(form.value, saved)
    ElMessage.success(t('common.saved'))
  }
  finally { busy.value = false }
}
</script>
<template>
  <div class="page"><div v-if="form" class="page-card">
    <h3 class="page-title">{{ t('transcript.settings') }}</h3>
    <el-alert :title="t(form.canEdit ? 'transcript.scaleHint' : 'transcript.global')" type="info" :closable="false" />
    <el-form :disabled="!writable || busy" label-position="top" class="grading-form">
      <el-form-item :label="t('gradebook.scale')">
        <div class="toolbar">
          <el-button v-for="(steps,key) in form.presets" :key="key" @click="preset(key)">{{ key === 'passFail' ? t('transcript.passFail') : steps.map(s => s.letter).join(' / ') }}</el-button>
        </div>
      </el-form-item>
      <el-table :data="form.scale">
        <el-table-column :label="t('transcript.letter')" min-width="115"><template #default="{ row }: any"><el-input v-model="row.letter" maxlength="4" /></template></el-table-column>
        <el-table-column :label="t('transcript.minimum')" min-width="155"><template #default="{ row }: any"><el-input-number v-model="row.min" :min="0" :max="100" controls-position="right" /></template></el-table-column>
        <el-table-column v-if="!passFail" label="GP" min-width="155"><template #default="{ row }: any"><el-input-number v-model="row.gp" :min="0" :max="100" :step="0.1" controls-position="right" /></template></el-table-column>
        <el-table-column :label="t('transcript.pass')" min-width="90"><template #default="{ row }: any"><el-switch v-model="row.pass" :disabled="passFail" /></template></el-table-column>
        <el-table-column v-if="!passFail && writable" width="98"><template #default="{ $index }"><el-button link type="danger" :disabled="form.scale.length <= 1" @click="form.scale.splice($index,1)">{{ t('common.delete') }}</el-button></template></el-table-column>
      </el-table>
      <el-button v-if="!passFail && writable" :disabled="form.scale.length >= 12" @click="form.scale.splice(-1, 0, { min: 0, letter: '', gp: 0, pass: true })">{{ t('gradebook.addStep') }}</el-button>
      <el-form-item :label="t('transcript.retake')"><el-radio-group v-model="form.retake">
        <el-radio value="latest">{{ t('transcript.latest') }}</el-radio><el-radio value="best">{{ t('transcript.best') }}</el-radio>
      </el-radio-group></el-form-item>
      <el-form-item><el-checkbox v-model="form.includeFailed">{{ t('transcript.includeFailed') }}</el-checkbox></el-form-item>
      <el-button v-if="writable" type="primary" :loading="busy" @click="save">{{ t('common.save') }}</el-button>
    </el-form>
  </div></div>
</template>
<style scoped>
.grading-form { max-width: 880px; margin-top: 20px; }
.el-table { margin: 0 0 12px; } .el-form-item { margin: 16px 0; }
.el-input-number { width: 135px; }
</style>
