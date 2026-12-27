<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Transcript from '../components/Transcript.vue'
import { grades, type Snapshot } from '../api'

const { t } = useI18n()
const data = ref<Snapshot>(), loading = ref(true)
async function load() {
  loading.value = true
  try { data.value = await grades.record() } finally { loading.value = false }
}
onMounted(load)
</script>
<template>
  <div class="page"><div class="page-card" v-loading="loading">
    <Transcript v-if="data" :data="data" />
    <el-alert v-else-if="!loading" type="error" :title="t('academic.loadFailed')" :closable="false"><el-button @click="load">{{ t('common.refresh') }}</el-button></el-alert>
  </div></div>
</template>
