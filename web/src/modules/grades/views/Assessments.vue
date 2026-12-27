<script setup lang="ts">
/** 成绩管理：考试列表（筛选 / 新建 / 发布 / 删除 / 回收站） */
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import CampusSelect from '@/components/CampusSelect.vue'
import DictSelect from '@/components/DictSelect.vue'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { useIsMobile } from '@/utils/format'
import { fmtDate, toApi, tz } from '@/utils/time'
import AssessmentDialog from '../components/AssessmentDialog.vue'
import { gradesApi, type AssessmentRow } from '../api'
import { entryAction } from '../progress'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuth()
const dict = useDict()
const isMobile = useIsMobile()
const canManage = computed(() => auth.can('grade.manage'))
const canPublish = computed(() => auth.can(['grade.publish', 'grade.manage']))

const q = route.query
const filters = reactive({
  q: (q.q as string) ?? '',
  kind: (q.kind as string) || null,
  campusId: q.campusId ? Number(q.campusId) : null,
  range: (q.from && q.to ? [q.from, q.to] : null) as string[] | null,
  deleted: q.deleted === '1',
})
const page = ref(Number(q.page) || 1)
const pageSize = ref(20)
const rows = ref<AssessmentRow[]>([])
const total = ref(0)
const loading = ref(false)

const failed = ref(false)
let revision = 0
async function load() {
  const v = ++revision
  failed.value = false
  loading.value = true
  const params = {
    q: filters.q || undefined,
    kind: filters.kind || undefined,
    campusId: filters.campusId || undefined,
    from: filters.range?.[0] ? toApi(filters.range[0]) : undefined,
    to: filters.range?.[1] ? tz(toApi(filters.range[1])).endOf('day').toISOString() : undefined,
    deleted: filters.deleted ? 1 : undefined,
    page: page.value,
    pageSize: pageSize.value,
  }
  router.replace({ query: { ...params, pageSize: undefined, from: filters.range?.[0] || undefined, to: filters.range?.[1] || undefined, deleted: filters.deleted ? '1' : undefined, page: page.value > 1 ? page.value : undefined } })
  try {
    const r = await gradesApi.list(params)
    if (v !== revision) return
    rows.value = r.items
    total.value = r.total
  } catch {
    if (v === revision) failed.value = true
  } finally {
    if (v === revision) loading.value = false
  }
}
const emptyText = computed(() => filters.deleted ? t('common.recycleBin') + ' · ' + t('common.noData') :
  filters.q || filters.kind || filters.campusId || filters.range ? t('reg.noMatch') : t(canManage.value ? 'grades.list.empty' : 'common.noData'))
function search() {
  page.value = 1
  load()
}
function reset() {
  Object.assign(filters, { q: '', kind: null, campusId: null, range: null, deleted: false })
  search()
}
onMounted(() => {
  dict.load()
  load()
})

const dlg = ref(false)
const editing = ref<AssessmentRow | null>(null)
function openCreate() {
  editing.value = null
  dlg.value = true
}
function openEdit(r: AssessmentRow) {
  editing.value = r
  dlg.value = true
}
function onSaved(id: number) {
  if (editing.value) load()
  else detail(id)
}
async function togglePublish(r: AssessmentRow) {
  await gradesApi.publish(r.id, !r.published, r.updatedAt)
  ElMessage.success(r.published ? t('grades.list.unpublished') : t('grades.list.publishedMsg'))
  load()
}
async function remove(r: AssessmentRow) {
  await ElMessageBox.confirm(t('common.confirmDelete', { name: r.name }), t('common.confirmTitle'), { type: 'warning' })
  await gradesApi.remove(r.id, r.updatedAt)
  ElMessage.success(t('common.deleted'))
  load()
}
async function restore(r: AssessmentRow) {
  if (loading.value) return
  const v = ++revision
  loading.value = true
  try { await gradesApi.restore(r.id) } finally { if (v === revision) loading.value = false }
  ElMessage.success(t('common.operationSuccess'))
  if (v === revision && rows.value.length === 1 && page.value > 1) page.value--
  load()
}
const pct = (r: AssessmentRow) => (r.summary.avg != null && r.summary.fullMark ? Math.round((r.summary.avg / r.summary.fullMark) * 100) : null)
const detail = (id: number) => router.push({ path: '/students/grades/' + id, query: { ...route.query, list: '1' } })
const open = (r: AssessmentRow) => !r.deletedAt && detail(r.id)
function action(r: AssessmentRow) {
  return t(entryAction(r.summary, !auth.me?.readOnly && auth.can(['grade.enter', 'grade.manage'])))
}
</script>

<template>
  <div class="page">
    <div class="page-card">
      <div class="toolbar">
        <el-input v-model="filters.q" :placeholder="t('grades.list.searchPh')" clearable style="width: 166px" @keyup.enter="search" />
        <DictSelect v-model="filters.kind" dict="assessmentKinds" :placeholder="t('grades.dialog.kind')" style="width: 128px" />
        <CampusSelect v-model="filters.campusId" :placeholder="t('common.allCampuses')" style="width: 128px" />
        <el-date-picker v-model="filters.range" type="daterange" value-format="YYYY-MM-DD" :start-placeholder="t('common.startDate')"
          :end-placeholder="t('common.endDate')" style="width: 220px; min-width: 220px" />
        <el-checkbox v-if="canManage" v-model="filters.deleted" @change="search">{{ t('common.recycleBin') }}</el-checkbox>
        <el-button :type="canManage ? 'default' : 'primary'" icon="Search" @click="search">{{ t('common.search') }}</el-button>
        <el-button @click="reset">{{ t('common.reset') }}</el-button>
        <el-button v-if="canManage" class="create" type="primary" icon="Plus" @click="openCreate">{{ t('grades.list.create') }}</el-button>
      </div>

      <!-- 手机：卡片 -->
      <el-alert v-if="failed" type="error" :title="t('academic.loadFailed')" :closable="false" />
      <div v-else-if="isMobile" v-loading="loading" class="cards">
        <div v-for="r in rows" :key="r.id" class="m-card" @click="open(r)">
          <div class="m-top">
            <b>{{ r.name }}</b>
            <el-tag v-if="r.published" size="small" type="success" disable-transitions>{{ t('grades.list.published') }}</el-tag>
          </div>
          <div class="muted">{{ fmtDate(r.examDate) }} · {{ dict.label('assessmentKinds', r.kind) }} · {{ r.classGroup?.name ?? r.campus.name }}</div>
          <div class="m-stat">
            <span>{{ t('grades.list.entered', { p1: r.summary.completed, p2: r.summary.students }) }}</span>
            <span v-if="r.summary.avg != null">{{ t('grades.stats.avg') }} <b>{{ r.summary.avg }}</b> / {{ r.summary.fullMark }}</span>
          </div>
          <el-button v-if="r.deletedAt && canManage && !auth.me?.readOnly" link type="primary" @click.stop="restore(r)">{{ t('common.restore') }}</el-button>
          <el-button v-else-if="!r.deletedAt" link type="primary" @click.stop="open(r)">{{ action(r) }} ›</el-button>
        </div>
        <el-empty v-if="!rows.length && !loading" :description="emptyText" />
      </div>

      <el-table v-else v-loading="loading" :data="rows" class="click-rows" @row-click="open">
        <el-table-column :label="t('grades.dialog.date')" width="110"><template #default="{ row }: any">{{ fmtDate(row.examDate) }}</template></el-table-column>
        <el-table-column :label="t('grades.dialog.name')" min-width="160">
          <template #default="{ row }: any">
            <b>{{ row.name }}</b>
            <div class="muted">{{ t('grades.list.creator') }}: {{ row.createdBy.name }}</div>
            <el-tag v-if="row.published" size="small" type="success" effect="plain" disable-transitions style="margin-left: 6px">
              {{ t('grades.list.published') }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('grades.dialog.kind')" width="100"><template #default="{ row }: any">{{ dict.label('assessmentKinds', row.kind) }}</template></el-table-column>
        <el-table-column :label="t('grades.list.scope')" min-width="120" show-overflow-tooltip>
          <template #default="{ row }: any">{{ row.campus.name }}<span v-if="row.classGroup" class="muted"> · {{ row.classGroup.name }}</span></template>
        </el-table-column>
        <el-table-column :label="t('grades.list.subjects')" min-width="120" show-overflow-tooltip>
          <template #default="{ row }: any">{{ row.conf.subjects.map((s: { name: string }) => s.name).join(' / ') }}</template>
        </el-table-column>
        <el-table-column :label="t('grades.list.progress')" min-width="135" align="center">
          <template #default="{ row }: any">{{ row.summary.completed }} / {{ row.summary.students }} <el-button v-if="!row.deletedAt" link type="primary" @click.stop="open(row)">{{ action(row) }}</el-button></template>
        </el-table-column>
        <el-table-column :label="t('grades.stats.avg')" width="114" align="center">
          <template #default="{ row }: any">
            <template v-if="row.summary.avg != null">
              <b>{{ row.summary.avg }}</b> <span class="muted">/ {{ row.summary.fullMark }}</span>
              <el-progress :percentage="pct(row) ?? 0" :show-text="false" :stroke-width="4" />
            </template>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>
        <el-table-column v-if="canManage || canPublish" :label="t('common.operation')" :width="canManage ? 175 : 90" fixed="right">
          <template #default="{ row }: any">
            <template v-if="row.deletedAt">
              <el-button v-if="canManage && !auth.me?.readOnly" link type="primary" @click.stop="restore(row)">{{ t('common.restore') }}</el-button>
            </template>
            <template v-else>
              <el-button v-if="canManage" link @click.stop="openEdit(row)">{{ t('grades.examSettings') }}</el-button>
              <el-button v-if="canPublish" link @click.stop="togglePublish(row)">{{ row.published ? t('grades.list.unpublish') : t('grades.list.publish') }}</el-button>
              <el-dropdown v-if="canManage" trigger="click" @command="remove(row)">
                <el-button link @click.stop>{{ t('common.more') }}</el-button>
                <template #dropdown><el-dropdown-menu><el-dropdown-item command="delete">{{ t('common.delete') }}</el-dropdown-item></el-dropdown-menu></template>
              </el-dropdown>
            </template>
          </template>
        </el-table-column>
        <template #empty><el-empty :description="emptyText" /></template>
      </el-table>
      <div v-if="!failed" class="pager">
        <el-pagination v-model:current-page="page" :page-size="pageSize" :total="total" layout="total, prev, pager, next" background
          :small="isMobile" @current-change="load" />
      </div>
    </div>
    <AssessmentDialog v-model="dlg" :edit="editing" @saved="onSaved" />
  </div>
</template>

<style scoped>
.toolbar .el-button { margin-left: 0; }
.toolbar .create { margin-left: auto; }
.cards { display: grid; gap: 10px; }
.m-card { border: 1px solid var(--xh-border); border-radius: 10px; padding: 10px 12px; display: grid; gap: 4px; }
.m-top { display: flex; align-items: center; gap: 8px; justify-content: space-between; }
.m-stat { display: flex; gap: 12px; font-size: 13px; }
.m-stat b { color: var(--xh-primary); }
.m-card > .el-button { min-height:44px; justify-self:end }
.m-card { overflow-wrap:anywhere }
.m-stat { flex-wrap:wrap }
</style>
