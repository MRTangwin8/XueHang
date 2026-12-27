<script setup lang="ts">
import { ruleOn } from '@/utils/portal'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuth } from '@/stores/auth'
import { CUSTOM_FIELD_TYPES, type CustomField } from '@/utils/edu'
import { useDialogWidth } from '@/utils/format'
import { applications, fieldName, title, type Settings, type TypeEntry } from '../api'

const { t } = useI18n()
const auth = useAuth()
const writable = computed(() => !auth.me?.readOnly)
const width = useDialogWidth('720px')
const settings = ref<Settings>()
const loading = ref(false)
const editing = ref(false)
const saving = ref(false)
const form = ref<TypeEntry>()
const campusName = (id: number | null) => id ? settings.value?.campuses.find(c => c.id === id)?.name : t('common.allCampuses')

async function load() {
  loading.value = true
  try { settings.value = await applications.settings() }
  finally { loading.value = false }
}
onMounted(load)
function edit(row?: TypeEntry) {
  form.value = row ? { ...row, fields: row.fields.map(f => ({ ...f, options: [...(f.options ?? [])] })) } : {
    name: '', description: '', flow: 'ONE', needFile: false, fields: [], active: false, sort: 50,
    campusId: settings.value?.all ? null : settings.value?.campuses[0]?.id ?? null,
  }
  editing.value = true
}
const fixed = (key: string) => form.value?.preset === 'CERTIFICATE' && ['kind', 'lang'].includes(key)
function add() {
  const field: CustomField = {
    key: 'field_' + Date.now().toString(36), type: 'text', label: '', section: 'basic', hidden: false, options: [], required: true,
  }
  form.value?.fields.push(field)
}
async function save() {
  const f = form.value
  if (!f || saving.value) return
  if (!f.name.trim() || (!settings.value?.all && !f.campusId) || f.fields.some(field => !field.label.trim() || (field.type === 'select' && !field.options.length))) {
    return ElMessage.warning(t('students.messages.completeTheRequiredFields'))
  }
  saving.value = true
  try {
    await applications.saveType({ ...f, campusId: f.campusId || null })
    editing.value = false
    ElMessage.success(t('common.saved'))
    await load()
  } finally { saving.value = false }
}
async function remove(row: TypeEntry) {
  if (!row.id || !await ElMessageBox.confirm(t('common.confirmDelete', { name: title(row) }), t('common.confirmTitle')).catch(() => false)) return
  await applications.removeType(row.id)
  ElMessage.success(t('common.deleted'))
  await load()
}
</script>

<template>
  <div class="page">
    <section class="page-card" v-loading="loading">
      <div class="toolbar">
        <span class="hint">{{ t('application.setupHint') }}</span>
        <el-button v-if="!settings" @click="load">{{ t('common.refresh') }}</el-button>
        <el-button v-else-if="writable" type="primary" icon="Plus" @click="edit()">{{ t('common.add') }}</el-button>
      </div>
      <el-empty v-if="settings && !settings.items.length" :description="t('common.noData')" />
      <article v-for="row in settings?.items" :key="row.id">
        <div class="info">
          <div class="name">
            <strong>{{ title(row) }}</strong>
            <el-tag :type="row.active ? 'success' : 'info'">{{ t(row.active ? 'system.shared.enabled' : 'system.shared.disabled') }}</el-tag>
            <el-tag v-if="row.preset" type="info" effect="plain">{{ t('application.preset') }}</el-tag>
          </div>
          <p class="muted">{{ campusName(row.campusId) }} · {{ t('application.flow.' + row.flow) }} · {{ t('application.fields') }} ({{ row.fields.length }})<template v-if="row.needFile"> · {{ t('application.needFile') }}</template></p>
        </div>
        <div v-if="writable">
          <el-button link type="primary" @click="edit(row)">{{ t('common.edit') }}</el-button>
          <el-button v-if="row.removable" link type="danger" @click="remove(row)">{{ t('common.delete') }}</el-button>
        </div>
      </article>
    </section>
    <el-dialog v-model="editing" :title="form?.id ? title(form) : t('application.type')" :width="width" destroy-on-close :close-on-click-modal="false" top="5vh">
      <el-form v-if="form" :disabled="saving" label-position="top" @submit.prevent>
        <div class="pair">
          <el-form-item required :label="t('application.typeName')"><el-input v-model="form.name" maxlength="100" /></el-form-item>
          <el-form-item :label="t('common.campus')" :required="!settings?.all">
            <el-select v-model="form.campusId" :clearable="settings?.all" :placeholder="t(settings?.all ? 'common.allCampuses' : 'common.pleaseSelect')">
              <el-option v-for="c in settings?.campuses" :key="c.id" :value="c.id" :label="c.name" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item v-if="ruleOn('academicEnabled') && form.preset!=='CERTIFICATE'" :label="t('reg.action')"><el-select v-model="form.academicAction" clearable :value-on-clear="null"><el-option v-for="a in ['LEAVE','RETURN','WITHDRAW','EXCUSE']" :key="a" :value="a" :label="t('reg.'+a)" /></el-select></el-form-item>
        <el-form-item :label="t('system.fields.description')"><el-input v-model="form.description" type="textarea" :rows="2" maxlength="3000" /></el-form-item>
        <div class="pair">
          <el-form-item :label="t('application.process')">
            <el-select v-model="form.flow">
              <el-option v-for="mode in ['ONE', 'TWO']" :key="mode" :value="mode" :label="t('application.flow.' + mode)" />
            </el-select>
            <span v-if="form.flow === 'TWO'" class="hint">{{ t('application.teacherHint') }}</span>
          </el-form-item>
          <el-form-item :label="t('system.fields.sort')"><el-input-number v-model="form.sort" :min="0" :max="9999" :precision="0" /></el-form-item>
        </div>
        <div class="toolbar">
          <el-switch v-model="form.active" :active-text="t('system.shared.enabled')" />
          <el-checkbox v-model="form.needFile">{{ t('application.needFile') }}</el-checkbox>
        </div>
        <h3 class="page-title">{{ t('application.fields') }}</h3>
        <div v-for="(field, i) in form.fields" :key="field.key" class="field">
          <div class="pair">
            <el-form-item :label="t('grades.settings.customLabel')" required>
              <el-input v-model="field.label" maxlength="30" />
              <span v-if="fieldName(field) !== field.label" class="hint">{{ fieldName(field) }}</span>
            </el-form-item>
            <el-form-item :label="t('grades.settings.customType')">
              <el-select v-model="field.type" :disabled="fixed(field.key)" @change="field.options = []">
                <el-option v-for="kind in CUSTOM_FIELD_TYPES" :key="kind" :value="kind" :label="t('grades.settings.customTypes.' + kind)" />
              </el-select>
            </el-form-item>
          </div>
          <el-form-item v-if="field.type === 'select'" :label="t('grades.settings.customOptions')" required>
            <el-select v-model="field.options" :disabled="fixed(field.key)" :placeholder="t('grades.settings.customOptionsPh')" multiple filterable allow-create default-first-option :multiple-limit="50">
              <el-option v-for="v in field.options" :key="v" :value="v" :label="v" />
            </el-select>
          </el-form-item>
          <div class="controls">
            <el-checkbox v-model="field.required" :disabled="fixed(field.key)">{{ t('grades.settings.required') }}</el-checkbox>
            <el-button link type="danger" icon="Delete" :disabled="fixed(field.key)" @click="form.fields.splice(i, 1)">{{ t('common.delete') }}</el-button>
          </div>
        </div>
        <el-button icon="Plus" :disabled="form.fields.length >= 50" @click="add">{{ t('grades.settings.customAdd') }}</el-button>
        <div class="toolbar footer">
          <span class="spacer" />
          <el-button @click="editing = false">{{ t('common.cancel') }}</el-button>
          <el-button type="primary" :loading="saving" @click="save">{{ t('common.save') }}</el-button>
        </div>
      </el-form>
    </el-dialog>
  </div>
</template>

<style scoped>
article, .name, .controls { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; overflow-wrap: anywhere; }
article { border-top: 1px solid var(--xh-border); padding: 15px 0; }
.controls { justify-content: space-between; }
.info, .toolbar > .hint { flex: 1 1 260px; }
.hint, .muted { color: var(--xh-text-2); font-size: 13px; line-height: 1.6; margin: 6px 0 0; }
.field { background: var(--xh-bg); border-radius: 10px; padding: 12px; margin: 12px 0; }
.pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: 0 12px; }
.footer { padding: 12px 0; margin: 12px 0 0; border-top: 1px solid var(--xh-border); position: sticky; bottom: 0; z-index: 3; background: var(--xh-card); }
</style>
