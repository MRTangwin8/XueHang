<script setup lang="ts">
/** 学生端 · 我的作业：待交（按截止时间）/ 提交与历史 */
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import PortalSurface from '@/modules/service/portal/components/PortalSurface.vue'
import { homeworkApi, type PortalRow } from '../api'
import StateTag from '../components/StateTag.vue'
import DueText from '../components/DueText.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const tab = ref<'todo' | 'done'>(route.query.tab === 'done' ? 'done' : 'todo')
const data = ref<{ todo: PortalRow[]; done: PortalRow[] }>({ todo: [], done: [] })
const loading = ref(false)
const failed = ref(false)
async function load() {
  loading.value = true
  failed.value = false
  try {
    data.value = await homeworkApi.portalList()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(load)
function selectTab(value: 'todo' | 'done') {
  tab.value = value
  router.replace({ query: { tab: value } })
}
const rows = computed(() => data.value[tab.value])
const open = (r: PortalRow) => router.push(`/portal/homework/${r.id}`)
</script>

<template>
  <div class="page">
    <PortalSurface>
      <el-segmented v-model="tab" :options="[
        { value: 'todo', label: `${t('homework.portal.tabTodo')} ${data.todo.length || ''}` },
        { value: 'done', label: t('homework.portal.tabDone') },
      ]" class="tabs" @change="selectTab" />
      <div v-loading="loading" class="stack">
        <div v-for="r in rows" :key="r.id" class="page-card hw-card" @click="open(r)">
          <div class="row">
            <h4>{{ r.title }}</h4>
            <StateTag :state="r.state" :blocked="!r.todo" :closed="r.status === 'CLOSED'" portal />
          </div>
          <div v-if="r.todo && r.state === 'RETURNED'" class="text-danger">{{ t('homework.portal.returnedTitle') }}</div>
          <div class="meta">
            <DueText :due="r.dueAt" :done="!r.todo" :returned="r.state === 'RETURNED'" />
            <span v-if="r.classGroupName"> · {{ r.classGroupName }}</span>
            <span v-if="r.teacherName"> · {{ r.teacherName }}</span>
          </div>
          <div class="meta tags">
            <el-tag v-if="r.late" size="small" type="danger">{{ t('homework.late') }}</el-tag>
            <el-tag v-if="r.status === 'CLOSED' && r.state !== 'TODO'" size="small" type="info">{{ t('homework.status.CLOSED') }}</el-tag>
            <b v-if="r.score != null" class="accent">{{ t('homework.portal.score', { s: r.score, m: r.maxScore }) }}</b>
          </div>
        </div>
        <el-empty v-if="failed" :image-size="64" :description="t('homework.loadFailed')"><el-button @click="load">{{ t('common.refresh') }}</el-button></el-empty>
        <el-empty v-else-if="!loading && !rows.length" :image-size="64" :description="tab === 'todo' ? t('homework.portal.emptyTodo') : t('homework.portal.emptyDone')">
          <el-button v-if="tab === 'todo'" type="primary" size="large" @click="selectTab('done')">{{ t('homework.portal.history') }}</el-button>
        </el-empty>
      </div>
    </PortalSurface>
  </div>
</template>

<style scoped>
.stack > .page-card, .stack > .el-alert { margin: 0; }
.tabs { margin-bottom: 14px; }
.hw-card { cursor: pointer; }
.hw-card .row { flex-wrap: wrap; }
.hw-card h4 { margin: 0; font-size: 16px; overflow-wrap: anywhere; }
.hw-card:hover { border-color: var(--xh-primary); }
.tags { display: flex; gap: 6px; align-items: center; }
.tags:empty { display: none; }
</style>
