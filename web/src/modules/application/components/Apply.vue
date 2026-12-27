<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { applications, fieldName, type Available, type Data, type Detail } from '../api'
import { LOCALES } from '@/i18n'
import Attachments from './Attachments.vue'

const props = defineProps<{ type?: Available; row?: Detail }>()
const emit = defineEmits<{ saved: [id: number]; cancel: [] }>()
const { t } = useI18n()
const form = computed(() => props.row?.form ?? props.type!)
const fields = computed(() => form.value.fields.filter(f => !f.hidden))
const body = reactive<Data>({ data: { ...props.row?.data }, files: [...(props.row?.files ?? [])] })
if (form.value.preset === 'CERTIFICATE' && fields.value.some(f => f.key === 'copies' && f.type === 'number') && body.data.copies == null) body.data.copies = 1
const language = (code: string) => LOCALES.find(l => l.code === code)?.name ?? code
const busy = ref(false)
const uploading = ref(false)
const action = computed(() => t(props.row ? 'application.actions.RESUBMIT' : 'application.actions.SUBMIT'))

async function save() {
  if (busy.value || uploading.value) return
  for (const f of fields.value) {
    if (!f.required) continue
    const value = body.data[f.key]
    if (f.type === 'boolean' && value !== true) return ElMessage.warning(fieldName(f) + ': ' + t('application.mustAgree'))
    if (value == null || (typeof value === 'string' && !value.trim())) return ElMessage.warning(t('grades.form.fieldRequired', { p1: fieldName(f) }))
  }
  if (form.value.needFile && !body.files.length) return ElMessage.warning(t('application.fileNeeded'))
  busy.value = true
  try {
    if (!await ElMessageBox.confirm(t('application.confirm', { action: action.value }), t('common.confirmTitle')).catch(() => false)) return
    if (props.row) {
      await applications.resubmit(props.row, body)
      emit('saved', props.row.id)
    } else {
      const { id } = await applications.submit(props.type!, body)
      emit('saved', id)
    }
    ElMessage.success(t('common.operationSuccess'))
  } finally { busy.value = false }
}
</script>

<template>
  <el-form label-position="top" @submit.prevent="save" :disabled="busy">
    <p v-if="form.description" class="description">{{ form.description }}</p>
    <p class="muted">{{ t('application.process') }} · {{ t('application.flow.' + form.flow) }}</p>
    <p v-if="row?.logs.at(-1)?.note" class="reason">{{ t('application.actions.RETURN') }} · {{ row.logs.at(-1)?.note }}</p>
    <el-form-item v-for="f in fields" :key="f.key" :label="fieldName(f)" :required="f.required">
      <el-input v-if="f.type === 'text'" v-model="body.data[f.key] as string" maxlength="200" />
      <el-input v-else-if="f.type === 'textarea'" v-model="body.data[f.key] as string" type="textarea" :rows="3" maxlength="3000" />
      <el-input-number v-else-if="f.type === 'number'" v-model="body.data[f.key] as number" :controls="false" style="width: 100%" />
      <el-date-picker v-else-if="f.type === 'date'" v-model="body.data[f.key] as string" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
      <el-select v-else-if="f.type === 'select'" v-model="body.data[f.key] as string" clearable>
        <el-option v-for="opt in f.options" :key="opt" :value="opt" :label="form.preset==='CERTIFICATE' && f.key==='kind' ? t('reg.'+opt) : form.preset==='CERTIFICATE' && f.key==='lang' ? language(opt) : opt" />
      </el-select>
      <el-checkbox v-else v-model="body.data[f.key] as boolean">{{ t('common.yes') }}</el-checkbox>
    </el-form-item>
    <el-form-item :label="t('application.attachments')" :required="form.needFile">
      <Attachments v-model="body.files" v-model:uploading="uploading" :type-id="type?.id" :request-id="row?.id" :disabled="busy" />
    </el-form-item>
    <div class="toolbar">
      <span class="spacer" />
      <el-button :disabled="busy || uploading" @click="emit('cancel')">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :disabled="uploading" :loading="busy" native-type="submit">{{ action }}</el-button>
    </div>
  </el-form>
</template>

<style scoped>
.reason, .description { overflow-wrap: anywhere; white-space: pre-wrap; line-height: 1.6; }
.reason { border-left: 3px solid var(--el-color-warning); padding-left: 12px; }
</style>
