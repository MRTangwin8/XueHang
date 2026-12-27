<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { LOCALES, type LocaleCode } from '@/i18n'
import { fmtDate, fmtDateTime } from '@/utils/time'
import PortalSurface from '@/modules/service/portal/components/PortalSurface.vue'
import { reportApi, type PortalReportSummary } from '../api'

const { t } = useI18n()
const router = useRouter()
const rows = ref<PortalReportSummary[]>([])
const loading = ref(false)

const langLabel = (codes: LocaleCode[]) => codes.map((c) => LOCALES.find((l) => l.code === c)?.name ?? c).join(' / ')

const failed = ref(false)
async function load() {
  loading.value = true
  failed.value = false
  try {
    rows.value = await reportApi.portalList()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>

<template>
  <div class="page">
    <PortalSurface>
      <div class="page-card">
        <h3 class="page-title">{{ t('report.menu.portal') }}</h3>
        <div v-loading="loading" class="list">
          <div v-for="r in rows" :key="r.id" class="report-card" @click="router.push(`/portal/reports/${r.id}`)">
            <div class="rc-main">
              <div class="rc-title">{{ r.title || `${r.from ?? fmtDate(r.fromDate)} – ${r.to ?? fmtDate(r.toDate)}` }}</div>
              <div v-if="r.title" class="meta">
                {{ t('report.period') }}: {{ r.from ?? fmtDate(r.fromDate) }} – {{ r.to ?? fmtDate(r.toDate) }}
              </div>
              <div v-if="r.langs.length" class="meta">{{ langLabel(r.langs) }}</div>
              <div v-if="r.publishedAt" class="meta">{{ t('report.status.PUBLISHED') }}: {{ fmtDateTime(r.publishedAt) }}</div>
            </div>
            <el-button type="primary" plain size="small">{{ t('common.view') }}</el-button>
          </div>
          <el-button v-if="failed" link type="primary" @click="load">{{ t('service.text.sectionRetry') }}</el-button>
          <el-empty v-else-if="!loading && !rows.length" :description="t('report.portalEmpty')" />
        </div>
      </div>
    </PortalSurface>
  </div>
</template>

<style scoped>
.list { display: grid; gap: 10px; min-height: 80px; }
.report-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  border: 1px solid var(--xh-border);
  border-radius: 10px;
  padding: 14px 16px;
  cursor: pointer;
}
.report-card:hover { border-color: var(--xh-primary); background: #fafbfe; }
.rc-main { min-width: 0; overflow-wrap: anywhere; }
.rc-title { font-weight: 600; font-size: 15px; margin-bottom: 4px; overflow-wrap: anywhere; }
</style>
