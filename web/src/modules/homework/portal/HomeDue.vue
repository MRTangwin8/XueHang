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
onMounted(async () => {
  try {
    const r = await homeworkApi.portalDue()
    items.value = r.items
    total.value = r.total
  } catch {
    items.value = []
  } finally {
    loaded.value = true
  }
})
</script>

<template>
  <section class="page-card">
    <div class="section-head">
      <h3 class="page-title">{{ t('homework.portal.homeTitle') }} <el-badge v-if="total" :value="total" type="danger" /></h3>
      <router-link to="/portal/homework">{{ t('service.text.more') }}</router-link>
    </div>
    <router-link v-for="r in items" :key="r.id" :to="`/portal/homework/${r.id}`" class="list-link">
      <b>{{ r.title }}</b>
      <el-tag v-if="r.state === 'RETURNED'" size="small" type="danger">{{ t('homework.portal.state.RETURNED') }}</el-tag>
      <div class="meta"><DueText :due="r.dueAt" :returned="r.state === 'RETURNED'" /></div>
    </router-link>
    <p v-if="loaded && !items.length" class="meta empty">{{ t('homework.portal.homeEmpty') }}</p>
  </section>
</template>

<style scoped>
.empty { margin: 4px 0; }
.list-link b { margin-right: 6px; }
</style>
