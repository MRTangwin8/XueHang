<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { fmtDateTime } from '@/utils/time'
import { surveys, type RequestRow } from './api'

const props = defineProps<{ home?: boolean }>()
const { t } = useI18n()
const rows = ref<RequestRow[]>([])
const loading = ref(false)
const failed = ref(false)
const todo = computed(() => rows.value.filter(r => r.status === 'OPEN').sort((a, b) => (a.closeAt ?? 'z').localeCompare(b.closeAt ?? 'z')))
const shown = computed(() => props.home ? todo.value.slice(0, 3) : [...todo.value, ...rows.value.filter(r => r.status !== 'OPEN')])
async function load() {
  loading.value = true
  failed.value = false
  try { rows.value = await surveys.portal() }
  catch { failed.value = true }
  finally { loading.value = false }
}
onMounted(load)
</script>

<template>
  <section v-loading="loading" class="page-card survey-list" :class="{ full: !home }">
    <div class="section-head">
      <h3 class="page-title">{{ t(home ? 'survey.portal.homeTitle' : 'survey.menu.portal') }} <el-badge v-if="todo.length" :value="todo.length" /></h3>
      <router-link v-if="home" to="/portal/survey">{{ t('common.more') }}</router-link>
    </div>
    <el-button v-if="failed" @click="load">{{ t('common.refresh') }}</el-button>
    <el-empty v-else-if="!loading && !shown.length" :image-size="60" :description="t(home ? 'survey.portal.empty' : 'common.noData')" />
    <article v-for="r in shown" :key="r.id" class="request">
      <div>
        <strong>{{ r.title }}</strong>
        <el-tag v-if="r.anonymous" size="small" type="info">{{ t('survey.anonymous') }}</el-tag>
        <div v-if="r.className" class="meta">{{ r.className }} · {{ r.teacherName }}</div>
        <div v-if="r.status === 'WAITING'" class="meta">{{ t('quiz.detail.openAt') }} · {{ fmtDateTime(r.openAt) }}</div>
        <div v-else-if="r.closeAt && r.status === 'OPEN'" class="meta">{{ t('quiz.portal.closeAt', { time: fmtDateTime(r.closeAt) }) }}</div>
      </div>
      <router-link v-if="r.status === 'OPEN'" :to="`/portal/survey/${r.id}`"><el-button type="primary" plain>{{ t('survey.portal.fill') }}</el-button></router-link>
      <el-tag v-else :type="r.status === 'DONE' ? 'success' : 'info'">{{ t('survey.status.' + r.status) }}</el-tag>
    </article>
  </section>
</template>

<style scoped>
.full { max-width: 820px; margin: auto; }
.section-head, .request { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.section-head { margin-bottom: 12px; }
.page-title { margin: 0; }
.request { border-top: 1px solid var(--xh-border); padding: 14px 0; line-height: 1.8; overflow-wrap: anywhere; }
strong { margin-right: 8px; }
.meta { color: var(--xh-text-2); font-size: 13px; }
</style>
