<script setup lang="ts">
/** 作业列表（教师中心）：本人相关的作业；有「全部作业」权限时为数据范围内的全部 */
import { onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { fmtDateTime } from '@/utils/time'
import { homeworkApi, type Assignment } from '../api'
import AssignmentDialog from '../components/AssignmentDialog.vue'

const { t } = useI18n()
const router = useRouter()
const q = reactive({ tab: 'all', classGroupId: null as number | null, q: '', page: 1, pageSize: 20 })
const rows = ref<Assignment[]>([])
const total = ref(0)
const loading = ref(false)
const groups = ref<{ id: number; name: string }[]>([])
const createVisible = ref(false)

async function load() {
  loading.value = true
  try {
    const params: Record<string, unknown> = { page: q.page, pageSize: q.pageSize, classGroupId: q.classGroupId || undefined, q: q.q || undefined }
    if (q.tab === 'todo') params.todo = 1
    else if (q.tab !== 'all') params.status = q.tab
    const r = await homeworkApi.list(params)
    rows.value = r.items
    total.value = r.total
  } finally {
    loading.value = false
  }
}
onMounted(async () => {
  load()
  groups.value = (await homeworkApi.meta()).classGroups
})
watch(() => [q.tab, q.classGroupId], () => {
  q.page = 1
  load()
})
const open = (row: Assignment) => router.push(`/teacher/homework/${row.id}`)
const overdue = (row: Assignment) => row.status === 'PUBLISHED' && new Date(row.dueAt).getTime() < Date.now()
</script>

<template>
  <div class="page">
    <div class="page-card">
      <div class="toolbar">
        <el-segmented v-model="q.tab" :options="[
          { label: t('common.all'), value: 'all' },
          { label: t('homework.counts.toGrade'), value: 'todo' },
          { label: t('homework.status.PUBLISHED'), value: 'PUBLISHED' },
          { label: t('homework.status.DRAFT'), value: 'DRAFT' },
          { label: t('homework.status.CLOSED'), value: 'CLOSED' },
        ]" />
        <el-select v-model="q.classGroupId" clearable filterable :placeholder="t('homework.form.classGroup')" style="width: 200px">
          <el-option v-for="g in groups" :key="g.id" :label="g.name" :value="g.id" />
        </el-select>
        <el-input v-model="q.q" clearable :placeholder="t('homework.list.searchPh')" style="width: 200px" @keyup.enter="load" @clear="load" />
        <span class="spacer" />
        <el-button type="primary" icon="Plus" @click="createVisible = true">{{ t('homework.form.newTitle') }}</el-button>
      </div>
      <div class="muted hint">{{ t('homework.list.hint') }}</div>
      <el-table v-loading="loading" :data="rows" class="click-rows" @row-click="open">
        <el-table-column :label="t('homework.form.title')" min-width="200">
          <template #default="{ row }">
            <b>{{ row.title }}</b>
            <div class="muted small">{{ row.classGroupName ?? row.vipName }}<template v-if="row.session"> · {{ t('homework.fromSession', { time: fmtDateTime(row.session.startAt) }) }}</template></div>
          </template>
        </el-table-column>
        <el-table-column :label="t('homework.dueAt')" width="160">
          <template #default="{ row }"><span :class="{ danger: overdue(row as Assignment) }">{{ fmtDateTime(row.dueAt) }}</span></template>
        </el-table-column>
        <el-table-column :label="t('common.status')" width="100">
          <template #default="{ row }"><el-tag size="small" :type="row.status === 'PUBLISHED' ? 'success' : row.status === 'DRAFT' ? 'info' : 'warning'">{{ t(`homework.status.${row.status}`) }}</el-tag></template>
        </el-table-column>
        <el-table-column :label="t('homework.counts.submitted')" width="110">
          <template #default="{ row }">{{ row.status === 'DRAFT' ? '—' : `${row.counts?.submitted ?? 0} / ${row.counts?.total ?? 0}` }}</template>
        </el-table-column>
        <el-table-column :label="t('homework.counts.toGrade')" width="100">
          <template #default="{ row }"><el-badge v-if="row.counts?.toGrade" :value="row.counts.toGrade" type="warning" /></template>
        </el-table-column>
        <el-table-column :label="t('homework.teacher')" prop="teacherName" width="110" />
      </el-table>
      <el-pagination v-model:current-page="q.page" :page-size="q.pageSize" :total="total" layout="total, prev, pager, next" class="pager" @current-change="load" />
    </div>
    <AssignmentDialog v-model="createVisible" @saved="(id) => router.push(`/teacher/homework/${id}`)" />
  </div>
</template>

<style scoped>
.toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 6px; }
.spacer { flex: 1; }
.hint { font-size: 12px; margin-bottom: 8px; }
.small { font-size: 12px; }
.danger { color: var(--el-color-danger); }
.pager { margin-top: 12px; justify-content: flex-end; }
</style>
