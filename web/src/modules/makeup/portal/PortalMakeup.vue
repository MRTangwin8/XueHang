<script setup lang="ts">
/** 学生端 · 缺席补课列表：待办（默认最近 N 天未完成）与全部历史 */
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import DictTag from '@/components/DictTag.vue'
import PortalSurface from '@/modules/service/portal/components/PortalSurface.vue'
import { fmtDateTime, fmtMonthDay, fmtTime } from '@/utils/time'
import { makeupApi, type PortalMakeupRow } from '../api'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

type Mode = 'todo' | 'all'
const mode = ref<Mode>(route.query.all === '1' ? 'all' : 'todo')
const rows = ref<PortalMakeupRow[]>([])
const loading = ref(false)

const failed = ref(false)
let request = 0
async function load() {
  const seq = ++request
  failed.value = false
  rows.value = []
  loading.value = true
  try {
    const result = await makeupApi.portalList(mode.value === 'all')
    if (seq === request) rows.value = result
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}

watch(mode, (v) => {
  router.replace({ query: v === 'all' ? { all: '1' } : {} })
  load()
})

onMounted(load)
</script>

<template>
  <div class="page">
    <PortalSurface>
      <div class="bar">
        <el-segmented
          v-model="mode"
          :options="[
            { value: 'todo', label: t('makeup.portal.tabTodo') },
            { value: 'all', label: t('makeup.portal.tabAll') },
          ]"
        />
      </div>

      <div v-loading="loading" class="stack">
        <article
          v-for="r in rows"
          :key="r.sessionId"
          class="page-card item"
          @click="router.push({ path: `/portal/makeup/${r.sessionId}`, query: mode === 'all' ? { all: '1' } : {} })"
        >
          <div class="row">
            <h3 class="title">{{ r.title }}</h3>
            <div class="tags">
              <DictTag dict="attendanceStatuses" :value="r.attendanceStatus" />
              <el-tag :type="r.done ? 'success' : 'warning'" size="small" disable-transitions>
                {{ r.done ? t('makeup.portal.doneTag') : t('makeup.portal.todoTag') }}
              </el-tag>
            </div>
          </div>
          <div class="meta">
            <template v-if="r.className && r.className.trim() !== r.title.trim()">{{ r.className }} · </template>
            {{ fmtMonthDay(r.startAt) }} {{ fmtTime(r.startAt) }}–{{ fmtTime(r.endAt) }}
          </div>
          <span v-if="!r.done" class="go">{{ t('makeup.go') }} ›</span>
          <div v-if="r.doneAt" class="meta small">{{ t('makeup.portal.doneAt', { time: fmtDateTime(r.doneAt) }) }}</div>
        </article>

        <div v-if="failed">{{ t('makeup.loadFailed') }} <el-button @click="load">{{ t('common.refresh') }}</el-button></div>
        <div v-else-if="!loading && !rows.length" class="page-card">
          <el-empty :description="t(mode === 'todo' ? 'makeup.portal.emptyTodo' : 'makeup.portal.emptyAll')" />
        </div>
      </div>
    </PortalSurface>
  </div>
</template>

<style scoped>
.go { display: block; text-align: right; color: var(--xh-primary); }
.item .row { flex-wrap: wrap; overflow-wrap: anywhere; }
.bar { margin-bottom: 14px; }
.stack > .page-card { margin: 0; }
.item { cursor: pointer; transition: border-color 0.15s; border: 1px solid transparent; }
.item:hover { border-color: var(--xh-primary); }
.title { margin: 0; font-size: 16px; }
.tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.small { font-size: 12px; margin-top: 2px; }
</style>
