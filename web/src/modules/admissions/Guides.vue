<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { studentsApi } from '@/modules/students/api'
import { useAuth } from '@/stores/auth'
import { today } from '@/utils/time'
import { useDialogWidth } from '@/utils/format'
import { admissions, label, milestones, type Guide } from './api'
const emit = defineEmits<{changed:[]}>()
const { t } = useI18n(), auth = useAuth(), width = useDialogWidth('720px')
const manage = computed(() => !auth.me?.readOnly && auth.can('student.all') && (auth.me?.dataScope==='ALL' || auth.can('*')))
const year = ref<number>(), archived = ref<string>()
const q = ref(''), rows = ref<Guide[]>([]), open = ref(false), busy = ref(false), lines = ref('')
const blank = ():Guide => ({ id:0, version:0, year:Number(today().slice(0,4))+1, university:'', faculty:'', department:'', round:'', url:null,
  conditions:'', materials:[], opens:'', deadline:'', result:null, interview:null, exam:null, archived:false })
const form = ref(blank())
const fields = ['faculty','department','round'] as const
async function search() { rows.value = await admissions.guides(q.value,year.value,archived.value) }
onMounted(search)
async function suggest(text:string, cb:(items:{value:string}[])=>void) {
  cb((await studentsApi.universities(text)).map(value => ({value})))
}
function edit(g = blank()) {
  form.value = {...g}; lines.value = g.materials.join('\n'); open.value = true
}
const valid = computed(() => {
  const g = form.value
  return g.year && g.university.trim() && g.faculty.trim() && g.round.trim() && g.opens && g.deadline && g.opens <= g.deadline
    && (!g.result || [g.deadline,g.exam,g.interview].every(d => !d || d <= g.result!))
})
async function save() {
  if (!valid.value || busy.value) return
  busy.value = true
  try {
    const g = form.value
    await admissions.saveGuide({...g,url:g.url?.trim() || null, materials:[...new Set(lines.value.split('\n').map(s=>s.trim()).filter(Boolean))]})
    open.value = false; ElMessage.success(t('common.saved')); emit('changed'); await search()
  } finally { busy.value = false }
}
</script>
<template>
  <div class="toolbar">
    <el-input v-model="q" clearable maxlength="100" :placeholder="t('admission.university')" style="max-width:340px" @keyup.enter="search" @clear="search" />
    <el-input-number v-model="year" :min="2000" :max="2100" :placeholder="t('admission.year')" @change="search" />
    <el-select v-model="archived" clearable :placeholder="t('common.status')" style="width:160px" @change="search">
      <el-option value="0" :label="t('admission.active')" /><el-option value="1" :label="t('admission.archived')" />
    </el-select>
    <span v-if="rows.length===500">{{ t('admission.limit') }}</span>
    <el-button @click="search">{{ t('common.search') }}</el-button>
    <el-button v-if="manage" type="primary" @click="edit()">{{ t('common.add') }}</el-button>
  </div>
  <el-table :data="rows" stripe>
    <el-table-column type="expand"><template #default="{ row }">
      <div style="padding:12px;white-space:pre-wrap">{{ row.conditions }}<p>{{ t('admission.materials') }} · {{ row.materials.join(' / ') }}</p>
        <el-link v-if="row.url" type="primary" :href="row.url" target="_blank" rel="noopener noreferrer">{{ t('admission.url') }}</el-link>
      </div>
    </template></el-table-column>
    <el-table-column :label="t('admission.guides')" min-width="260"><template #default="{row}">{{ label(row as Guide) }} <el-tag v-if="row.archived" type="info">{{ t('admission.archived') }}</el-tag></template></el-table-column>
    <el-table-column v-for="k in milestones" :key="k" :prop="k" :label="t('admission.'+k)" min-width="124" sortable />
    <el-table-column v-if="manage" fixed="right" width="86"><template #default="{row}"><el-button link type="primary" @click="edit(row as Guide)">{{ t('common.edit') }}</el-button></template></el-table-column>
  </el-table>
  <el-dialog v-model="open" :width="width" :title="t('admission.guides')" append-to-body>
    <el-form label-position="top" class="grid">
      <el-form-item required :label="t('admission.year')"><el-input-number v-model="form.year" :disabled="form.used" :min="2000" :max="2100" /></el-form-item>
      <el-form-item required :label="t('admission.university')"><el-autocomplete v-model="form.university" :disabled="form.used" :fetch-suggestions="suggest" maxlength="100" /></el-form-item>
      <el-form-item v-for="k in fields" :key="k" :required="k!=='department'" :label="t('admission.'+k)"><el-input v-model="form[k]" :disabled="form.used" maxlength="100" /></el-form-item>
      <el-form-item v-for="k in milestones" :key="k" :required="k==='opens'||k==='deadline'" :label="t('admission.'+k)"><el-date-picker v-model="form[k]" value-format="YYYY-MM-DD" /></el-form-item>
      <el-form-item class="wide" :label="t('admission.url')"><el-input v-model="form.url" maxlength="1500" placeholder="https://" /></el-form-item>
      <el-form-item :label="t('admission.conditions')"><el-input v-model="form.conditions" type="textarea" :rows="4" maxlength="5000" /></el-form-item>
      <el-form-item :label="t('admission.lines')"><el-input v-model="lines" type="textarea" :rows="4" /></el-form-item>
      <el-checkbox v-model="form.archived">{{ t('admission.archived') }}</el-checkbox>
    </el-form>
    <template #footer><el-button @click="open=false">{{ t('common.cancel') }}</el-button><el-button type="primary" :loading="busy" :disabled="!valid" @click="save">{{ t('common.save') }}</el-button></template>
  </el-dialog>
</template>
<style scoped>
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(250px,100%),1fr));gap:0 16px}.wide{grid-column:1/-1}
</style>
