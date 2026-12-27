<script setup lang="ts">
/** 学员详情页嵌入标签页：列出该学员的学习报告并支持新建 / 发布 / 撤回 / 删除 */
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { LOCALES, type LocaleCode } from '@/i18n'
import { dayjs, fmtDate, fmtDateTime } from '@/utils/time'
import { useDialogWidth } from '@/utils/format'
import { reportApi, type ReportSummary } from '../api'

const props = defineProps<{ studentId: number }>()
const { t } = useI18n()
const router = useRouter()
const dlgWidth = useDialogWidth('500px')

const page = ref(1), total = ref(0)
let revision = 0
const items = ref<ReportSummary[]>([])
const loading = ref(false)
const createDlg = ref(false)
const creating = ref(false)

const form = reactive({
  title: '',
  range: [dayjs().subtract(1, 'month').startOf('month').format('YYYY-MM-DD'), dayjs().subtract(1, 'month').endOf('month').format('YYYY-MM-DD')] as [string, string] | null,
  primaryLang: 'zh-CN' as LocaleCode,
  secondaryLang: 'ja' as LocaleCode | '',
})
const secondaryOptions = computed(() => LOCALES.filter((l) => l.code !== form.primaryLang))
watch(() => form.primaryLang, (p) => { if (form.secondaryLang === p) form.secondaryLang = '' })

const langLabel = (codes: LocaleCode[]) => codes.map((c) => LOCALES.find((l) => l.code === c)?.name ?? c).join(' / ')

async function load() {
  const v = ++revision
  loading.value = true
  try {
    const r = await reportApi.list({ studentId: props.studentId, page: page.value, pageSize: 50 })
    if (v !== revision) return
    total.value = r.total
    if (!r.items.length && page.value > 1) { page.value--; return }
    items.value = r.items
  } finally {
    if (v === revision) loading.value = false
  }
}
watch(() => props.studentId, () => { page.value = 1; items.value = []; total.value = 0 })
watch([() => props.studentId, page], load, { immediate: true })

async function createReport() {
  if (!form.range || form.range.length !== 2) return ElMessage.warning(t('report.period'))
  creating.value = true
  try {
    const langs: LocaleCode[] = form.secondaryLang ? [form.primaryLang, form.secondaryLang] : [form.primaryLang]
    const created = await reportApi.create({
      studentId: props.studentId,
      title: form.title.trim() || null,
      fromDate: form.range[0],
      toDate: form.range[1],
      langs,
    })
    createDlg.value = false
    router.push(`/teacher/reports/${created.id}`)
  } finally {
    creating.value = false
  }
}

async function publish(row: ReportSummary) {
  await ElMessageBox.confirm(t('report.publishConfirm'), t('common.confirmTitle'), { type: 'info' })
  await reportApi.publish(row.id, row.updatedAt)
  ElMessage.success(t('report.published'))
  load()
}

async function unpublish(row: ReportSummary) {
  await ElMessageBox.confirm(t('report.unpublishConfirm'), t('common.confirmTitle'), { type: 'warning' })
  await reportApi.unpublish(row.id, row.updatedAt)
  ElMessage.success(t('report.unpublished'))
  load()
}

async function remove(row: ReportSummary) {
  await ElMessageBox.confirm(t('report.deleteConfirm'), t('common.confirmTitle'), { type: 'warning' })
  await reportApi.remove(row.id, row.updatedAt)
  ElMessage.success(t('common.deleted'))
  load()
}
</script>

<template>
  <div v-loading="loading">
    <div class="toolbar">
      <span class="spacer" />
      <el-button type="primary" icon="Plus" @click="createDlg = true">{{ t('report.create') }}</el-button>
    </div>

    <el-table :data="items" size="small">
      <el-table-column :label="t('report.reportTitle')" min-width="180">
        <template #default="{ row }: any">{{ row.title || `${row.from ?? fmtDate(row.fromDate)} – ${row.to ?? fmtDate(row.toDate)}` }}</template>
      </el-table-column>
      <el-table-column :label="t('report.period')" width="190">
        <template #default="{ row }: any">{{ row.from ?? fmtDate(row.fromDate) }} – {{ row.to ?? fmtDate(row.toDate) }}</template>
      </el-table-column>
      <el-table-column :label="t('report.langs')" width="160">
        <template #default="{ row }: any">{{ langLabel(row.langs) }}</template>
      </el-table-column>
      <el-table-column :label="t('common.status')" width="95">
        <template #default="{ row }: any">
          <el-tag :type="row.status === 'PUBLISHED' ? 'success' : 'info'" size="small">{{ t(`report.status.${row.status}`) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column :label="t('report.preview.generatedAt')" width="150">
        <template #default="{ row }: any">{{ fmtDateTime(row.createdAt) }}</template>
      </el-table-column>
      <el-table-column :label="t('common.operation')" width="210" fixed="right">
        <template #default="{ row }: any">
          <el-button link type="primary" @click="router.push(`/teacher/reports/${row.id}`)">
            {{ row.status === 'PUBLISHED' ? t('common.view') : t('common.edit') }}
          </el-button>
          <el-button v-if="row.status === 'DRAFT'" link type="success" @click="publish(row)">{{ t('report.publish') }}</el-button>
          <el-button v-else link type="warning" @click="unpublish(row)">{{ t('report.unpublish') }}</el-button>
          <el-button v-if="row.status === 'DRAFT'" link type="danger" @click="remove(row)">{{ t('common.delete') }}</el-button>
        </template>
      </el-table-column>
      <template #empty><el-empty :description="t('report.noReports')" :image-size="60" /></template>
    </el-table>
    <div v-if="total > 50" class="pager"><el-pagination v-model:current-page="page" :total="total" :page-size="50" layout="prev, pager, next" /></div>

    <el-dialog v-model="createDlg" :title="t('report.create')" :width="dlgWidth">
      <el-form label-width="100px">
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
      <template #footer>
        <el-button @click="createDlg = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="creating" @click="createReport">{{ t('report.create') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>
