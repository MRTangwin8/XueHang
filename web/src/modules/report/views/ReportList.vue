<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { LOCALES, type LocaleCode } from '@/i18n'
import { dayjs, fmtDate, fmtDateTime } from '@/utils/time'
import { useDialogWidth, useIsMobile } from '@/utils/format'
import StudentSelect from '@/components/StudentSelect.vue'
import CampusSelect from '@/components/CampusSelect.vue'
import { reportApi, type ReportSummary } from '../api'
import BatchReportDialog from '../components/BatchReportDialog.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const isMobile = useIsMobile()
const dlgWidth = useDialogWidth('500px')

const q = reactive({
  studentId: route.query.studentId ? Number(route.query.studentId) : null as number | null,
  campusId: route.query.campusId ? Number(route.query.campusId) : null as number | null,
  status: typeof route.query.status === 'string' ? route.query.status : '',
  page: Number(route.query.page) || 1,
  pageSize: 20,
})
const items = ref<ReportSummary[]>([])
const total = ref(0)
const loading = ref(false)
const batchDlg = ref(false)
const createDlg = ref(false)
const creating = ref(false)

const form = reactive({
  studentId: null as number | null,
  title: '',
  range: [dayjs().subtract(1, 'month').startOf('month').format('YYYY-MM-DD'), dayjs().subtract(1, 'month').endOf('month').format('YYYY-MM-DD')] as [string, string] | null,
  primaryLang: 'zh-CN' as LocaleCode,
  secondaryLang: 'ja' as LocaleCode | '',
})
const secondaryOptions = computed(() => LOCALES.filter((l) => l.code !== form.primaryLang))
const langLabel = (codes: LocaleCode[]) => codes.map((c) => LOCALES.find((l) => l.code === c)?.name ?? c).join(' / ')

let revision = 0
async function load() {
  const v = ++revision
  loading.value = true
  try {
    const r = await reportApi.list({
      studentId: q.studentId || undefined,
      campusId: q.campusId || undefined,
      status: q.status || undefined,
      page: q.page,
      pageSize: q.pageSize,
    })
    if (v !== revision) return
    if (!r.items.length && q.page > 1) {
      q.page = Math.max(1, Math.ceil(r.total / q.pageSize))
      return sync()
    }
    items.value = r.items
    total.value = r.total
  } finally {
    if (v === revision) loading.value = false
  }
}

function sync() {
  router.replace({
    query: {
      studentId: q.studentId ? String(q.studentId) : undefined,
      campusId: q.campusId ? String(q.campusId) : undefined,
      status: q.status || undefined,
      page: q.page > 1 ? String(q.page) : undefined,
    },
  })
  load()
}
function search() {
  q.page = 1
  sync()
}

async function createReport() {
  if (!form.studentId) return ElMessage.warning(t('report.selectStudent'))
  if (!form.range || form.range.length !== 2) return ElMessage.warning(t('report.period'))
  if (form.secondaryLang === form.primaryLang) form.secondaryLang = ''
  creating.value = true
  try {
    const langs: LocaleCode[] = form.secondaryLang ? [form.primaryLang, form.secondaryLang] : [form.primaryLang]
    const created = await reportApi.create({
      studentId: form.studentId,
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

onMounted(load)
</script>

<template>
  <div class="page">
    <div class="page-head">
      <h2>{{ t('report.title') }}</h2>
      <span class="spacer" />
      <el-button icon="Files" @click="batchDlg = true">{{ t('report.batchCreate') }}</el-button>
      <el-button type="primary" icon="Plus" @click="createDlg = true">{{ t('report.create') }}</el-button>
    </div>

    <div class="page-card">
      <div class="toolbar">
        <StudentSelect v-model="q.studentId" :placeholder="t('report.selectStudent')" @change="search" />
        <CampusSelect v-model="q.campusId" @change="search" />
        <el-select v-model="q.status" clearable :placeholder="t('common.status')" @change="search">
          <el-option value="DRAFT" :label="t('report.status.DRAFT')" />
          <el-option value="PUBLISHED" :label="t('report.status.PUBLISHED')" />
        </el-select>
        <el-button type="primary" @click="search">{{ t('common.search') }}</el-button>
      </div>

      <el-table v-loading="loading" :data="items">
        <el-table-column :label="t('report.preview.student')" min-width="140">
          <template #default="{ row }: any">
            <b>{{ row.student?.name }}</b>
            <div class="muted">{{ row.student?.studentNo }}</div>
          </template>
        </el-table-column>
        <el-table-column :label="t('report.reportTitle')" min-width="180">
          <template #default="{ row }: any">{{ row.title || `${row.from ?? fmtDate(row.fromDate)} – ${row.to ?? fmtDate(row.toDate)}` }}</template>
        </el-table-column>
        <el-table-column v-if="!isMobile" :label="t('report.period')" width="190">
          <template #default="{ row }: any">{{ row.from ?? fmtDate(row.fromDate) }} – {{ row.to ?? fmtDate(row.toDate) }}</template>
        </el-table-column>
        <el-table-column v-if="!isMobile" :label="t('report.langs')" width="150">
          <template #default="{ row }: any">{{ langLabel(row.langs) }}</template>
        </el-table-column>
        <el-table-column :label="t('common.status')" width="95">
          <template #default="{ row }: any">
            <el-tag :type="row.status === 'PUBLISHED' ? 'success' : 'info'" size="small">{{ t(`report.status.${row.status}`) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column v-if="!isMobile" :label="t('report.preview.generatedAt')" width="150">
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
        <template #empty><el-empty :description="t('report.noReports')" /></template>
      </el-table>

      <div class="pager">
        <el-pagination v-model:current-page="q.page" :page-size="q.pageSize" :total="total" layout="total, prev, pager, next" background @current-change="sync" />
      </div>
    </div>

    <el-dialog v-model="createDlg" :title="t('report.create')" :width="dlgWidth">
      <el-form label-width="100px">
        <el-form-item :label="t('report.selectStudent')" required>
          <StudentSelect v-model="form.studentId" style="width: 100%" />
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

    <BatchReportDialog v-model="batchDlg" @done="load" />
  </div>
</template>
