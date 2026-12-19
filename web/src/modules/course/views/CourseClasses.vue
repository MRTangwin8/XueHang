<script setup lang="ts">
/** 课程内容（教师中心）：本人主讲的班课；有「全部班课」权限时为数据范围内的全部 */
import { onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { fmtDate, fmtDateTime } from '@/utils/time'
import { courseApi, type ClassRow } from '../api'

const { t } = useI18n()
const router = useRouter()
const q = reactive({ status: 'ACTIVE', q: '' })
const rows = ref<ClassRow[]>([])
const loading = ref(false)

async function load() {
  loading.value = true
  try {
    rows.value = await courseApi.classes({ status: q.status, q: q.q || undefined })
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(() => q.status, load)
const open = (row: ClassRow) => router.push(`/teacher/course/${row.id}`)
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
      <el-table v-loading="loading" :data="rows" class="click-rows" :empty-text="t('course.list.empty')" @row-click="open">
        <el-table-column :label="t('course.list.class')" min-width="220">
          <template #default="{ row }">
            <span class="dot" :style="{ background: row.color || 'var(--xh-primary)' }" />
            <b>{{ row.name }}</b>
            <el-tag v-if="row.status === 'FINISHED'" size="small" type="info" class="ml">{{ t('course.list.finished') }}</el-tag>
            <div class="muted small">{{ row.campusName }}<template v-if="row.startDate"> · {{ fmtDate(row.startDate) }} ~ {{ fmtDate(row.endDate) }}</template></div>
          </template>
        </el-table-column>
        <el-table-column :label="t('course.list.teacher')" prop="teacherName" width="120" />
        <el-table-column :label="t('course.list.students')" prop="studentCount" width="90" align="center" />
        <el-table-column :label="t('course.list.units')" width="130" align="center">
          <template #default="{ row }">
            <template v-if="row.unitCount">{{ t('course.list.unitsValue', { p: row.publishedCount, n: row.unitCount }) }}</template>
            <span v-else class="muted">{{ t('course.list.noUnits') }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('course.list.items')" prop="itemCount" width="90" align="center" />
        <el-table-column :label="t('course.list.updated')" width="150">
          <template #default="{ row }">{{ fmtDateTime(row.updatedAt) || '—' }}</template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<style scoped>
.toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 6px; }
.hint { font-size: 12px; margin-bottom: 8px; }
.small { font-size: 12px; }
.ml { margin-left: 6px; }
.dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: 1px; }
</style>
