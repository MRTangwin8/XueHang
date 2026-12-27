<script setup lang="ts">
/** 作业列表（教师中心）：本人相关的作业；有「全部作业」权限时为数据范围内的全部 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'
import { useIsMobile } from '@/utils/format'
import { useI18n } from 'vue-i18n'
import { fmtDateTime } from '@/utils/time'
import { homeworkApi, type Assignment } from '../api'
import AssignmentDialog from '../components/AssignmentDialog.vue'

const { t } = useI18n()
const router = useRouter()
const auth = useAuth()
const mobile = useIsMobile()
const { query } = useRoute()
const tab = String(query.tab ?? '')
const q = reactive({
  tab: ['todo', 'PUBLISHED', 'DRAFT', 'CLOSED'].includes(tab) ? tab : 'all',
  classGroupId: Number(query.classGroupId) || null, q: String(query.q ?? ''),
  page: Math.max(1, Number(query.page) || 1), pageSize: 20,
})
const filtered = computed(() => q.tab !== 'all' || !!q.classGroupId || !!q.q)
const failed = ref(false)
const rows = ref<Assignment[]>([])
const total = ref(0)
const loading = ref(false)
const groups = ref<{ id: number; name: string }[]>([])
const createVisible = ref(false)

let request = 0
async function load() {
  const seq = ++request
  router.replace({ query: { tab: q.tab === 'all' ? undefined : q.tab, classGroupId: q.classGroupId || undefined, q: q.q || undefined, page: q.page > 1 ? q.page : undefined } })
  loading.value = true
  try {
    const params: Record<string, unknown> = { page: q.page, pageSize: q.pageSize, classGroupId: q.classGroupId || undefined, q: q.q || undefined }
    if (q.tab === 'todo') params.todo = 1
    else if (q.tab !== 'all') params.status = q.tab
    const r = await homeworkApi.list(params)
    if (seq !== request) return
    rows.value = r.items
    total.value = r.total
    failed.value = false
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}
onMounted(async () => {
  load()
  groups.value = (await homeworkApi.meta()).classGroups
})
function search() {
  q.page = 1
  load()
}
watch(() => [q.tab, q.classGroupId], search)
function clearFilters() {
  const watched = q.tab !== 'all' || !!q.classGroupId
  Object.assign(q, { tab: 'all', classGroupId: null, q: '' })
  if (!watched) search()
}
const open = (row: Assignment) => router.push(`/teacher/homework/${row.id}`)
const overdue = (row: Assignment) => row.status === 'PUBLISHED' && new Date(row.dueAt).getTime() < Date.now()
</script>

<template>
  <div class="page">
    <div class="page-head">
      <h2>{{ t('homework.menu.list') }}</h2><span class="spacer" />
      <el-button type="primary" icon="Plus" @click="createVisible = true">{{ t('homework.form.newTitle') }}</el-button>
    </div>
    <div class="page-card">
      <div class="toolbar">
        <el-segmented v-model="q.tab" :options="[
          { label: t('common.all'), value: 'all' },
          { label: t('homework.list.pending'), value: 'todo' },
          { label: t('homework.status.PUBLISHED'), value: 'PUBLISHED' },
          { label: t('homework.status.DRAFT'), value: 'DRAFT' },
          { label: t('homework.status.CLOSED'), value: 'CLOSED' },
        ]" />
        <el-select v-model="q.classGroupId" clearable filterable :placeholder="t('homework.form.classGroup')" style="width: 200px">
          <el-option v-for="g in groups" :key="g.id" :label="g.name" :value="g.id" />
        </el-select>
        <el-input v-model="q.q" clearable :placeholder="t('homework.list.searchPh')" style="width: 200px" @keyup.enter="search" @clear="search" />
      </div>
      <div v-loading="loading" class="results">
      <el-empty v-if="failed" :description="t('homework.loadFailed')"><el-button @click="load">{{ t('common.refresh') }}</el-button></el-empty>
      <el-empty v-else-if="!rows.length && !loading" :description="t(filtered ? 'homework.list.noMatch' : 'homework.list.empty')">
        <el-button v-if="filtered" @click="clearFilters">{{ t('homework.list.clear') }}</el-button>
      </el-empty>
      <template v-else-if="mobile">
        <router-link v-for="r in rows" :key="r.id" class="card" :to="`/teacher/homework/${r.id}`">
          <b>{{ r.title }}</b>
          <span>{{ r.classGroupName ?? r.vipName }}<template v-if="r.teacherName && r.teacherId !== auth.me?.id"> · {{ r.teacherName }}</template></span>
          <span><span :class="{ danger: overdue(r) }">{{ t(overdue(r) ? 'homework.overdue' : `homework.status.${r.status}`) }}</span> · {{ fmtDateTime(r.dueAt) }} {{ t('homework.dueAt') }}</span>
          <div v-if="r.status !== 'DRAFT'" class="progress">
            {{ t('homework.counts.submitted') }} {{ r.counts?.submitted ?? 0 }}/{{ r.counts?.total ?? 0 }}
            <el-tag :type="r.counts?.toGrade ? 'warning' : 'info'">{{ t('homework.todo.pending', { n: r.counts?.toGrade ?? 0 }) }}</el-tag>
          </div>
        </router-link>
      </template>
      <el-table v-else-if="rows.length" :data="rows" class="click-rows" @row-click="open">
        <el-table-column :label="t('homework.form.title')" min-width="200">
          <template #default="{ row }: any">
            <b>{{ row.title }}</b>
            <div class="muted small">{{ row.classGroupName ?? row.vipName }}<template v-if="row.session"> · {{ t('homework.fromSession', { time: fmtDateTime(row.session.startAt) }) }}</template></div>
          </template>
        </el-table-column>
        <el-table-column :label="t('homework.dueAt')" width="160">
          <template #default="{ row }: any">{{ fmtDateTime(row.dueAt) }} <span v-if="overdue(row)" class="danger">{{ t('homework.overdue') }}</span></template>
        </el-table-column>
        <el-table-column :label="t('common.status')" width="100">
          <template #default="{ row }: any"><el-tag size="small" :type="row.status === 'PUBLISHED' ? 'success' : row.status === 'DRAFT' ? 'info' : 'warning'">{{ t(`homework.status.${row.status}`) }}</el-tag></template>
        </el-table-column>
        <el-table-column :label="t('homework.counts.submitted')" width="110">
          <template #default="{ row }: any">{{ row.status === 'DRAFT' ? '—' : `${row.counts?.submitted ?? 0} / ${row.counts?.total ?? 0}` }}</template>
        </el-table-column>
        <el-table-column :label="t('homework.counts.toGrade')" width="100">
          <template #default="{ row }: any"><el-badge v-if="row.counts?.toGrade" :value="row.counts.toGrade" type="warning" /></template>
        </el-table-column>
        <el-table-column :label="t('homework.teacher')" prop="teacherName" width="110" />
      </el-table>
      </div>
      <el-pagination v-if="!failed && total" v-model:current-page="q.page" :page-size="q.pageSize" :total="total" :layout="mobile ? 'prev, pager, next' : 'total, prev, pager, next'" :pager-count="mobile ? 5 : 7" class="pager" @current-change="load" />
    </div>
    <AssignmentDialog v-model="createVisible" @saved="(id) => router.push(`/teacher/homework/${id}`)" />
  </div>
</template>

<style scoped>
.toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 6px; }
.spacer { flex: 1; }
.results { min-height: 64px; }
.card { display: flex; flex-direction: column; gap: 6px; padding: 12px; margin-top: 10px; border: 1px solid var(--xh-border); border-radius: 10px; color: inherit; text-decoration: none; overflow-wrap: anywhere; }
.progress { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; }
@media (max-width: 768px) {
  .page-head { align-items: center; justify-content: space-between; }
  .page-head > .el-button { flex: 0 1 auto; min-height: 44px; white-space: normal; height: auto; }
  .toolbar .el-segmented { width: 100%; height: auto; }
  .toolbar :deep(.el-segmented__group) { flex-wrap: wrap; }
  .toolbar :deep(.el-segmented__item-selected) { display: none; }
  .toolbar :deep(.el-segmented__item.is-selected) { background: var(--el-segmented-item-selected-bg-color); }
  .toolbar :deep(.el-segmented__item) { min-height: 44px; flex: auto; }
  .toolbar .el-input, .toolbar .el-select { flex: 1 1 120px; min-width: 0; }
}
.small { font-size: 12px; }
.danger { color: var(--el-color-danger); }
.pager { margin-top: 12px; justify-content: flex-end; }
</style>
