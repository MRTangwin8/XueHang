<script setup lang="ts">
/** 课程内容（教师中心）：本人主讲的班课；有「全部班课」权限时为数据范围内的全部 */
import { onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useIsMobile } from '@/utils/format'
import { useI18n } from 'vue-i18n'
import { fmtDate, fmtDateTime } from '@/utils/time'
import { courseApi, type ClassRow } from '../api'

const { t } = useI18n()
const router = useRouter()
const { query } = useRoute()
const mobile = useIsMobile()
const q = reactive({ status: query.status === 'FINISHED' || query.status === 'all' ? query.status : 'ACTIVE', q: String(query.q ?? '') })
const rows = ref<ClassRow[]>([])
const loading = ref(false)
const error = ref('')
let request = 0

async function load() {
  const seq = ++request
  router.replace({ query: { status: q.status === 'ACTIVE' ? undefined : q.status, q: q.q || undefined } })
  loading.value = true
  try {
    const result = await courseApi.classes({ status: q.status, q: q.q || undefined })
    if (seq !== request) return
    rows.value = result
    error.value = ''
  } catch (e: any) {
    if (seq === request) error.value = e.response?.data?.message || t('course.loadFailed')
  } finally {
    if (seq === request) loading.value = false
  }
}
onMounted(load)
watch(() => q.status, load)
function reset() {
  q.q = ''
  if (q.status === 'ACTIVE') load()
  else q.status = 'ACTIVE'
}
const open = (row: ClassRow) => router.push({ path: `/teacher/course/${row.id}`, query: router.currentRoute.value.query })
</script>

<template>
  <div class="page">
    <div class="page-card">
      <div class="toolbar">
        <el-segmented v-model="q.status" :options="[
          { label: t('course.list.active'), value: 'ACTIVE' },
          { label: t('course.list.finished'), value: 'FINISHED' },
          { label: t('common.all'), value: 'all' },
        ]" />
        <el-input v-model="q.q" clearable :placeholder="t('course.list.searchPh')" style="width: 220px" @keyup.enter="load" @clear="load" />
      </div>
      <div class="muted hint">{{ t('course.list.hint') }}</div>
      <el-result v-if="error" icon="warning" :title="error">
        <template #extra><el-button @click="router.push('/')">{{ t('menu.home') }}</el-button><el-button type="primary" :loading="loading" @click="load">{{ t('common.refresh') }}</el-button></template>
      </el-result>
      <el-empty v-else-if="!loading && !rows.length" :description="t(q.q || q.status !== 'ACTIVE' ? 'course.noMatch' : 'course.list.empty')">
        <el-button v-if="q.q || q.status !== 'ACTIVE'" @click="reset">{{ t('common.reset') }}</el-button>
      </el-empty>
      <div v-else-if="mobile" v-loading="loading">
        <button v-for="r in rows" :key="r.id" class="card" @click="open(r)">
          <b>{{ r.name }}</b>
          <span>{{ r.campusName }} · {{ r.teacherName }} · {{ t(r.status === 'FINISHED' ? 'course.list.finished' : 'course.list.active') }}</span>
          <span>{{ t('course.space.students', { n: r.studentCount }) }} · {{ t('course.space.unitsInfo', { n: r.unitCount, p: r.publishedCount }) }}</span>
          <span v-if="r.startDate">{{ fmtDate(r.startDate) }} ~ {{ fmtDate(r.endDate) }}</span>
          <span>{{ t('course.list.items') }} {{ r.itemCount }}<template v-if="r.updatedAt"> · {{ t('course.list.updated') }} {{ fmtDateTime(r.updatedAt) }}</template></span>
        </button>
      </div>
      <el-table v-else v-loading="loading" :data="rows" class="click-rows" :empty-text="t('common.loading')" @row-click="open">
        <el-table-column :label="t('course.list.class')" min-width="220">
          <template #default="{ row }: any">
            <span class="dot" :style="{ background: row.color || 'var(--xh-primary)' }" />
            <b>{{ row.name }}</b>
            <el-tag v-if="row.status === 'FINISHED'" size="small" type="info" class="ml">{{ t('course.list.finished') }}</el-tag>
            <div class="muted small">{{ row.campusName }}<template v-if="row.startDate"> · {{ fmtDate(row.startDate) }} ~ {{ fmtDate(row.endDate) }}</template></div>
          </template>
        </el-table-column>
        <el-table-column :label="t('course.list.teacher')" prop="teacherName" width="120" />
        <el-table-column :label="t('course.list.students')" prop="studentCount" width="90" align="center" />
        <el-table-column :label="t('course.list.units')" width="130" align="center">
          <template #default="{ row }: any">
            <template v-if="row.unitCount">{{ t('course.list.unitsValue', { p: row.publishedCount, n: row.unitCount }) }}</template>
            <span v-else class="muted">{{ t('course.list.noUnits') }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('course.list.items')" prop="itemCount" width="90" align="center" />
        <el-table-column :label="t('course.list.updated')" width="150">
          <template #default="{ row }: any">{{ fmtDateTime(row.updatedAt) || '—' }}</template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<style scoped>
.card { display: flex; flex-direction: column; gap: 6px; width: 100%; border: 1px solid var(--xh-border); border-radius: 10px; background: var(--el-bg-color); padding: 12px; margin-top: 10px; color: inherit; text-align: start; overflow-wrap: anywhere; }
.toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 6px; }
.hint { font-size: 12px; margin-bottom: 8px; }
.small { font-size: 12px; }
.ml { margin-left: 6px; }
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
</style>
