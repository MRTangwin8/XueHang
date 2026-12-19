<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDialogWidth } from '@/utils/format'
import { surveys, type Evaluation } from './api'
import Report from './Report.vue'

const { t } = useI18n()
const width = useDialogWidth('720px')
const rows = ref<Evaluation[]>()
const selected = ref<Evaluation>()
const open = ref(false)
const loading = ref(false)
async function load() {
  loading.value = true
  try { rows.value = await surveys.mine() }
  catch { rows.value = undefined }
  finally { loading.value = false }
}
onMounted(load)
</script>

<template>
  <div class="page">
    <section class="page-card" v-loading="loading">
      <el-alert type="info" :closable="false" :title="t('survey.mineHint')" />
      <el-button v-if="!rows && !loading" @click="load">{{ t('common.refresh') }}</el-button>
      <el-empty v-if="rows && !rows.length" :description="t('common.noData')" />
      <div v-for="r in rows" :key="r.id + ':' + r.classGroupId" class="entry">
        <div><b>{{ r.title }}</b><p>{{ r.className }} · {{ t('survey.responses', { n: r.count }) }}</p></div>
        <el-button type="primary" plain @click="selected = r; open = true">{{ t('survey.report') }}</el-button>
      </div>
    </section>
    <el-dialog v-model="open" :width="width" :title="selected?.title + ' · ' + selected?.className" destroy-on-close>
      <Report v-if="selected" :evaluation="selected" />
    </el-dialog>
  </div>
</template>

<style scoped>
.entry { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 0; border-bottom: 1px solid var(--xh-border); overflow-wrap: anywhere; }
.entry p { color: var(--xh-text-2); margin: 6px 0 0; }
</style>
