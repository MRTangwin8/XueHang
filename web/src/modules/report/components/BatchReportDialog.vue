<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
import { LOCALES, type LocaleCode } from '@/i18n'
import { useDialogWidth } from '@/utils/format'
import { dayjs } from '@/utils/time'
import { reportApi, type BatchResult, type ReportClass } from '../api'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; done: [BatchResult] }>()

const { t } = useI18n()
const dlgWidth = useDialogWidth('540px')
const classes = ref<ReportClass[]>([])
const loadingClasses = ref(false)
const submitting = ref(false)
const result = ref<BatchResult | null>(null)

const defaultFrom = dayjs().subtract(1, 'month').startOf('month').format('YYYY-MM-DD')
const defaultTo = dayjs().subtract(1, 'month').endOf('month').format('YYYY-MM-DD')

const form = reactive({
  classGroupId: null as number | null,
  title: '',
  range: [defaultFrom, defaultTo] as [string, string] | null,
  primaryLang: 'zh-CN' as LocaleCode,
  secondaryLang: 'ja' as LocaleCode | '',
})

const secondaryOptions = computed(() => LOCALES.filter((l) => l.code !== form.primaryLang))
const count = ref<number>()
watch(() => [form.classGroupId, form.range, props.modelValue], async (_, __, cleanup) => {
  let active = true
  cleanup(() => { active = false })
  count.value = undefined
  if (!props.modelValue || !form.classGroupId || !form.range) return
  const data = await api.get<{ count: number }>('/report/batch/count', { classGroupId: form.classGroupId, fromDate: form.range[0], toDate: form.range[1] })
  if (active) count.value = data.count
})

let searchId = 0
async function searchClasses(q = '') {
  const id = ++searchId
  loadingClasses.value = true
  try {
    const rows = await reportApi.classes(q)
    if (id === searchId) classes.value = rows
  } finally {
    if (id === searchId) loadingClasses.value = false
  }
}
watch(() => props.modelValue, open => {
  if (!open) return
  result.value = null
  form.classGroupId = null
  searchClasses()
})

watch(() => form.primaryLang, (p) => {
  if (form.secondaryLang === p) form.secondaryLang = ''
})

async function submit() {
  if (!form.classGroupId) return ElMessage.warning(t('report.selectClass'))
  if (!form.range || form.range.length !== 2) return ElMessage.warning(t('report.period'))
  const langs: LocaleCode[] = form.secondaryLang ? [form.primaryLang, form.secondaryLang] : [form.primaryLang]
  submitting.value = true
  try {
    const r = await reportApi.batch({
      classGroupId: form.classGroupId,
      title: form.title.trim() || null,
      fromDate: form.range[0],
      toDate: form.range[1],
      langs,
    })
    result.value = r
    ElMessage.success(t('report.batchDone', { c: r.createdCount, s: r.skippedCount }))
    emit('done', r)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog :model-value="modelValue" :title="t('report.batchCreate')" :width="dlgWidth" @close="emit('update:modelValue', false)">
    <el-form label-width="100px">
      <el-form-item :label="t('report.selectClass')" required>
        <el-select v-model="form.classGroupId" :loading="loadingClasses" filterable remote :remote-method="searchClasses" style="width: 100%" :placeholder="t('report.selectClass')">
          <el-option v-for="c in classes" :key="c.id" :value="c.id" :label="`${c.name}（${c.campusName} · ${t('report.currentCount', { n: c.studentCount })}）`" />
        </el-select>
      </el-form-item>
      <el-form-item :label="t('report.period')" required>
        <el-date-picker
          v-model="form.range"
          type="daterange"
          value-format="YYYY-MM-DD"
          :range-separator="t('common.to')"
          :start-placeholder="t('report.fromDate')"
          :end-placeholder="t('report.toDate')"
          style="width: 100%"
        />
        <div class="muted">{{ t('report.periodHint') }}</div>
        <strong v-if="count != null">{{ t('report.periodCount', { n: count }) }}</strong>
      </el-form-item>
      <el-form-item :label="t('report.reportTitle')">
        <el-input v-model="form.title" maxlength="120" show-word-limit :placeholder="t('report.reportTitlePh')" />
      </el-form-item>
      <el-form-item :label="t('report.primaryLang')">
        <el-select v-model="form.primaryLang" style="width: 100%">
          <el-option v-for="l in LOCALES" :key="l.code" :value="l.code" :label="l.name" />
        </el-select>
      </el-form-item>
      <el-form-item :label="t('report.secondaryLang')">
        <el-select v-model="form.secondaryLang" clearable style="width: 100%" :placeholder="t('report.noSecondLang')">
          <el-option v-for="l in secondaryOptions" :key="l.code" :value="l.code" :label="l.name" />
        </el-select>
      </el-form-item>
    </el-form>

    <div v-if="result" class="result-box">
      <el-alert type="success" :closable="false" :title="t('report.batchDone', { c: result.createdCount, s: result.skippedCount })" />
      <div v-if="result.skipped.length" class="skipped-box">
        <div class="skipped-title">{{ t('report.batchSkipped') }}</div>
        <ul>
          <li v-for="sk in result.skipped" :key="sk.studentId">
            {{ sk.name ? `${sk.name}（${sk.studentNo ?? ''}）` : `#${sk.studentId}` }} — {{ sk.reason }}
          </li>
        </ul>
      </div>
    </div>

    <template #footer>
      <el-button @click="emit('update:modelValue', false)">{{ t('common.close') }}</el-button>
      <el-button type="primary" :loading="submitting" :disabled="!count" @click="submit">{{ t('report.create') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.result-box { margin-top: 12px; display: grid; gap: 10px; }
.skipped-box { border: 1px solid var(--el-color-warning-light-5); background: var(--el-color-warning-light-9); border-radius: 8px; padding: 10px 14px; font-size: 13px; }
.skipped-title { font-weight: 600; margin-bottom: 4px; }
.skipped-box ul { margin: 0; padding-left: 18px; }
</style>
