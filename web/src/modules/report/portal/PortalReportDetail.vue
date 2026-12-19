<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import PortalSurface from '@/modules/service/portal/components/PortalSurface.vue'
import { reportApi, type PortalReportDetail } from '../api'
import ReportPreview from '../components/ReportPreview.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const id = computed(() => Number(route.params.id))
const report = ref<PortalReportDetail | null>(null)
const loading = ref(false)
const failed = ref(false)

async function load() {
  if (!id.value) {
    failed.value = true
    return
  }
  loading.value = true
  failed.value = false
  try {
    report.value = await reportApi.portalGet(id.value)
  } catch {
    report.value = null
    failed.value = true
  } finally {
    loading.value = false
  }
}
watch(id, load, { immediate: true })

function printPage() {
  window.print()
}
</script>

<template>
  <div class="page">
    <PortalSurface>
      <div class="page-head no-print">
        <el-button icon="ArrowLeft" @click="router.push('/portal/reports')">{{ t('report.backToList') }}</el-button>
        <span class="spacer" />
        <el-button v-if="report" type="primary" icon="Printer" @click="printPage">{{ t('report.print') }}</el-button>
      </div>
      <div v-loading="loading">
        <ReportPreview
          v-if="report"
          :title="report.title"
          :langs="report.langs"
          :snapshot="report.data"
          :comments="report.comments"
          status="PUBLISHED"
        />
        <div v-else-if="failed" class="page-card">
          <el-empty :description="t('report.portalEmpty')" />
        </div>
      </div>
    </PortalSurface>
  </div>
</template>
