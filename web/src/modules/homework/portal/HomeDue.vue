<script setup lang="ts">
/** 学生端首页 · 近期截止的作业 */
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { homeworkApi, type PortalRow } from '../api'
import DueText from '../components/DueText.vue'

const { t } = useI18n()
const items = ref<PortalRow[]>([])
const total = ref(0)
const loaded = ref(false)
const failed = ref(false)
async function load() {
  loaded.value = failed.value = false
  try {
    const r = await homeworkApi.portalDue()
    items.value = r.items
    total.value = r.total
  } catch {
    failed.value = true
  } finally {
    loaded.value = true
  }
}
onMounted(load)
</script>

<template>
  <section class="page-card">
    <div class="section-head">
      <h3 class="page-title">{{ t('homework.portal.homeTitle') }} <el-badge v-if="total" :value="total" type="danger" /></h3>
      <router-link to="/portal/homework">{{ t('service.text.more') }}</router-link>
    </div>
    <router-link v-for="r in items" :key="r.id" :to="`/portal/homework/${r.id}`" class="list-link">
      <b>{{ r.title }}</b>
      <div v-if="r.classGroupName" class="meta">{{ r.classGroupName }}</div>
      <div v-if="r.state === 'RETURNED'" class="text-danger">{{ t('homework.portal.returnedTitle') }}</div>
      <div class="meta"><DueText :due="r.dueAt" :returned="r.state === 'RETURNED'" /></div>
    </router-link>
    <p v-if="failed">{{ t('homework.loadFailed') }} <el-button link type="primary" @click="load">{{ t('common.refresh') }}</el-button></p>
    <p v-else-if="loaded && !items.length" class="meta empty">{{ t('homework.portal.homeEmpty') }}</p>
  </section>
</template>

<style scoped>
.empty { margin: 4px 0; }
.list-link b { margin-right: 6px; }
</style>
