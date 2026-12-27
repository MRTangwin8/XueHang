<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 班课管理：CRUD + 学生名单 + 排课（批量） */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import CampusSelect from '@/components/CampusSelect.vue'
import RoomSelect from '@/components/RoomSelect.vue'
import StudentSelect from '@/components/StudentSelect.vue'
import UserSelect from '@/components/UserSelect.vue'
import { useDialogWidth, useIsMobile } from '@/utils/format'
import { today, fmtDate, fmtDay, fmtMonthDay, fmtTime } from '@/utils/time'
import { useAuth } from '@/stores/auth'
import { scheduleApi, type ClassPresetSource, type ClassDetail, type ClassGroup, type SessionPreset } from '../api'
import SessionDialog from '../components/SessionDialog.vue'

const { t } = useI18n()

const route = useRoute()
const router = useRouter()
const auth = useAuth()
/** 班课管理里的「课程内容」入口（教务有「全部班课的课程内容」权限时显示） */
const canCourse = computed(() => auth.can('course.manage'))
const isMobile = useIsMobile()
const dlgWidth = useDialogWidth('560px')

const q = reactive({
  q: (route.query.q as string) || '',
  campusId: route.query.campusId ? Number(route.query.campusId) : null,
  status: (route.query.status as string) ?? 'ACTIVE',
  page: Number(route.query.page) || 1,
  pageSize: 20,
})
const items = ref<ClassGroup[]>([])
const total = ref(0)
const loading = ref(false)
const failed = ref(false)
let request = 0
const filtered = computed(() => !!(q.q || q.campusId || q.status || q.page > 1))
function clearFilters() {
  const watched = !!(q.campusId || q.status)
  Object.assign(q, { q: '', campusId: null, status: '', page: 1 })
  if (!watched) search()
}
async function load() {
  const seq = ++request
  failed.value = false
  loading.value = true
  try {
    const r = await scheduleApi.classes({ ...q })
    if (seq !== request) return
    items.value = r.items
    total.value = r.total
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}
function reload() {
  router.replace({ query: { q: q.q || undefined, campusId: q.campusId ?? undefined, status: q.status, page: q.page > 1 ? q.page : undefined } })
  load()
}
function search() {
  q.page = 1
  reload()
}
watch(() => [q.campusId, q.status], search)
onMounted(load)

// ---------------- 编辑 ----------------
const editVisible = ref(false)
const editId = ref<number | null>(null)
let originalDates: [string, string] | null = null
const saving = ref(false)
const form = reactive({
  campusId: null as number | null, name: '', subject: '', teacherId: null as number | null, defaultRoomId: null as number | null,
  dates: null as [string, string] | null, note: '', studentIds: [] as number[],
})
function openEdit(c?: ClassGroup) {
  editId.value = c?.id ?? null
  Object.assign(form, c
    ? { campusId: c.campusId, name: c.name, subject: c.subject ?? '', teacherId: c.teacherId, defaultRoomId: c.defaultRoomId, dates: c.startDate &&
      c.endDate ? [fmtDay(c.startDate), fmtDay(c.endDate)] : null, note: c.note ?? '', studentIds: [] }
    : { campusId: auth.me?.campusId ?? null, name: '', subject: '', teacherId: null, defaultRoomId: null, dates: null, note: '', studentIds: [] })
  originalDates = form.dates && [...form.dates]
  editVisible.value = true
}
const canSchedule = computed(() => auth.can('schedule.edit') || (auth.can('schedule.own') && auth.can('schedule.class_own') && form.teacherId === auth.me?.id))
async function save(andSchedule = false) {
  if (!form.campusId) return ElMessage.warning(t('schedule.pleaseSelectACampus'))
  if (!form.name.trim()) return ElMessage.warning(t('schedule.pleaseEnterTheClassName'))
  saving.value = true
  try {
    const { dates, studentIds, ...rest } = form
    const period = dates?.join() === originalDates?.join() ? {} : { startDate: dates?.[0] ?? null, endDate: dates?.[1] ?? null }
    const saved = await scheduleApi.saveClass(
      { ...rest, name: rest.name.trim(), ...period, ...(editId.value ? {} : { studentIds }) },
      editId.value ?? undefined,
    )
    ElMessage.success(t(andSchedule ? 'schedule.classSaved' : 'common.saved'))
    if (andSchedule) schedule(saved)
    editVisible.value = false
    load()
  } finally {
    saving.value = false
  }
}
async function toggleFinish(c: ClassGroup) {
  const finish = c.status === 'ACTIVE'
  try {
    await ElMessageBox.confirm(finish ? t('schedule.markAsEnded', { p0: c.name }) : t('schedule.restoreToInProgress', { p0: c.name }),
      t('schedule.notice'), { type: 'warning' })
  } catch {
    return
  }
  await (finish ? scheduleApi.finishClass(c.id) : scheduleApi.reopenClass(c.id))
  ElMessage.success(t('schedule.updated'))
  load()
}
async function remove(c: ClassGroup) {
  try {
    await ElMessageBox.confirm(t('schedule.deleteGroupClassCancelUpcomingSessionsFirst', { p0: c.name }), t('common.delete'), { type: 'warning' })
  } catch {
    return
  }
  await scheduleApi.deleteClass(c.id)
  ElMessage.success(t('common.deleted'))
  load()
}

// ---------------- 学生名单 ----------------
const stuVisible = ref(false)
const detail = ref<ClassDetail | null>(null)
const addIds = ref<number[]>([])
async function openStudents(c: ClassGroup) {
  stuVisible.value = true
  addIds.value = []
  detail.value = await scheduleApi.classDetail(c.id)
}
async function addStudents() {
  if (!detail.value || !addIds.value.length) return
  const r = await scheduleApi.addClassStudents(detail.value.id, addIds.value)
  ElMessage.success(t('schedule.addedStudents', { p0: r.added }))
  addIds.value = []
  detail.value = await scheduleApi.classDetail(detail.value.id)
  load()
}
async function removeStudent(sid: number, name: string) {
  if (!detail.value) return
  try {
    await ElMessageBox.confirm(t('schedule.removeFromThisClass', { p0: name }), t('schedule.notice'), { type: 'warning' })
  } catch {
    return
  }
  await scheduleApi.removeClassStudent(detail.value.id, sid)
  detail.value = await scheduleApi.classDetail(detail.value.id)
  load()
}

// ---------------- 排课 ----------------
const scheduleVisible = ref(false)
const preset = ref<SessionPreset | null>(null)
function firstDate(c: ClassPresetSource) {
  const start = fmtDay(c.startDate)
  return start > today() ? start : today()
}
function schedule(c: ClassPresetSource) {
  preset.value = { date: firstDate(c), classEnd: fmtDay(c.endDate), repeat: true, kind: 'CLASS', classGroupId: c.id,
    campusId: c.campusId, roomId: c.defaultRoomId, useClassRoom: true, teacherId: c.teacherId }
  scheduleVisible.value = true
}
function viewTimetable(c: ClassGroup) {
  router.push({ path: '/schedule/timetable', query: { date: firstDate(c), classGroupId: c.id, campusId: c.campusId } })
}
</script>

<template>
  <div class="page">
    <div class="page-head">
      <h2>{{ t('schedule.menu.classes') }}</h2>
      <span class="spacer" />
      <el-button type="primary" icon="Plus" @click="openEdit()">{{ t('schedule.newGroupClass') }}</el-button>
    </div>
    <div class="page-card">
      <div class="toolbar">
        <el-input v-model="q.q" :placeholder="t('schedule.classNameSubject')" clearable prefix-icon="Search" @keyup.enter="search" @clear="search" />
        <CampusSelect v-model="q.campusId" :placeholder="t('common.allCampuses')" />
        <el-select v-model="q.status" :placeholder="t('schedule.allStatuses')" clearable>
          <el-option value="ACTIVE" :label="t('schedule.inProgress')" /><el-option value="FINISHED" :label="t('schedule.courseEnded')" />
        </el-select>
        <el-button @click="search">{{ t('schedule.search') }}</el-button>
      </div>
      <el-result v-if="failed" icon="error" :title="t('schedule.loadFailed')">
        <template #extra><el-button @click="load">{{ t('common.refresh') }}</el-button></template>
      </el-result>
      <el-empty v-else-if="!items.length && !loading" :description="t(filtered ? 'schedule.noClassMatch' : 'schedule.noGroupClasses')">
        <el-button v-if="filtered" @click="clearFilters">{{ t('schedule.clearFilters') }}</el-button>
        <el-button v-if="!filtered || q.status === 'ACTIVE'" link type="primary" @click="openEdit()">{{ t('schedule.newGroupClass') }}</el-button>
      </el-empty>
      <div v-else-if="isMobile" v-loading="loading">
        <div v-for="row in items" :key="row.id" class="vcard">
          <b>{{ row.name }}</b> · {{ t(row.status === 'ACTIVE' ? 'schedule.inProgress' : 'schedule.courseEnded') }}
          <div>{{ row.subject }} {{ row.campus?.name }} · {{ row.teacher?.name ?? '—' }} · {{ row.defaultRoom?.name ?? '—' }}</div>
          <div class="muted">{{ t('schedule.student') }} {{ row.studentCount }} · {{ t('schedule.sessions') }} {{ row.sessionCount }}
            <span v-if="row.startDate || row.endDate"> · {{ fmtDay(row.startDate) }} – {{ fmtDay(row.endDate) }}</span>
          </div>
          <div class="card-actions">
            <el-button v-if="row.status === 'ACTIVE'" link type="primary" @click="schedule(row)">{{ t('schedule.scheduleSessions') }}</el-button>
            <el-button link type="primary" @click="openStudents(row)">{{ t('schedule.student') }}</el-button>
            <el-button link type="primary" @click="viewTimetable(row)">{{ t('schedule.classTimetable') }}</el-button>
            <el-dropdown trigger="click" class="more">
              <el-button link type="primary">{{ t('common.more') }}</el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item v-if="isMobile && canCourse" @click="router.push(`/teacher/course/${row.id}`)">{{ t('course.menu.list') }}</el-dropdown-item>
                  <el-dropdown-item v-if="!row.rosterLocked" @click="openEdit(row)">{{ t('common.edit') }}</el-dropdown-item>
                  <el-dropdown-item @click="toggleFinish(row)">{{ row.status === 'ACTIVE' ? t('schedule.endCourse') : t('common.restore') }}</el-dropdown-item>
                  <el-dropdown-item v-if="!row.rosterLocked" @click="remove(row)">{{ t('common.delete') }}</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </div>
      </div>
      <el-table v-else v-loading="loading" :data="items">
        <el-table-column :label="t('schedule.class')" min-width="170">
          <template #default="{ row }: any"><b>{{ row.name }}</b><div class="muted">{{ row.subject }}</div></template>
        </el-table-column>
        <el-table-column v-if="!isMobile" :label="t('common.campus')" prop="campus.name" width="116" />
        <el-table-column :label="t('schedule.teacher')" width="100">
        <template #default="{ row }: any">{{ row.teacher?.name ?? '—' }}</template>
        </el-table-column>
        <el-table-column v-if="!isMobile" :label="t('schedule.defaultRoom')" width="110">
        <template #default="{ row }: any">{{ row.defaultRoom?.name ?? '—' }}</template>
        </el-table-column>
        <el-table-column v-if="!isMobile" :label="t('schedule.student')" width="70" align="center">
        <template #default="{ row }: any">{{ row.studentCount }}</template>
        </el-table-column>
        <el-table-column v-if="!isMobile" :label="t('schedule.sessions')" width="70" align="center">
        <template #default="{ row }: any">{{ row.sessionCount }}</template>
        </el-table-column>
        <el-table-column v-if="!isMobile" :label="t('schedule.recurrence')" width="115">
          <template #default="{ row }: any">{{ row.startDate ? `${fmtDay(row.startDate)} ~` : '—' }}<div>{{ fmtDay(row.endDate) }}</div></template>
        </el-table-column>
        <el-table-column :label="t('common.status')" width="80">
          <template #default="{ row }: any">
          <el-tag :type="row.status === 'ACTIVE' ? 'success' : 'info'" size="small" disable-transitions>{{
            row.status === 'ACTIVE' ? t('schedule.inProgress') : t('schedule.courseEnded')
          }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('common.operation')" :width="isMobile ? 120 : canCourse ? 279 : 204" fixed="right">
          <template #default="{ row }: any">
            <el-button v-if="row.status === 'ACTIVE'" link type="primary" @click="schedule(row)">{{ t('schedule.scheduleSessions') }}</el-button>
            <el-button link type="primary" @click="openStudents(row)">{{ t('schedule.student') }}</el-button>
            <el-button v-if="!isMobile" link type="primary" @click="viewTimetable(row)">{{ t('schedule.classTimetable') }}</el-button>
            <el-button v-if="!isMobile && canCourse" link type="primary" @click="router.push(`/teacher/course/${row.id}`)">{{ t('course.menu.list') }}</el-button>
            <el-dropdown trigger="click" class="more">
              <el-button link type="primary">{{ t('common.more') }}</el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item v-if="isMobile && canCourse" @click="router.push(`/teacher/course/${row.id}`)">{{ t('course.menu.list') }}</el-dropdown-item>
                  <el-dropdown-item v-if="isMobile" @click="viewTimetable(row)">{{ t('schedule.classTimetable') }}</el-dropdown-item>
                  <el-dropdown-item v-if="!row.rosterLocked" @click="openEdit(row)">{{ t('common.edit') }}</el-dropdown-item>
                  <el-dropdown-item @click="toggleFinish(row)">{{ row.status === 'ACTIVE' ? t('schedule.endCourse') : t('common.restore') }}</el-dropdown-item>
                  <el-dropdown-item v-if="!row.rosterLocked" @click="remove(row)">{{ t('common.delete') }}</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </el-table-column>
      </el-table>
      <div class="pager">
        <el-pagination
          v-model:current-page="q.page"
          :page-size="q.pageSize"
          :total="total"
          layout="total, prev, pager, next"
          :small="isMobile"
          @current-change="reload"
        />
      </div>
    </div>

    <el-dialog
      v-model="editVisible"
      :title="editId ? t('schedule.editGroupClass') : t('schedule.newGroupClass')"
      :width="dlgWidth"
      :close-on-click-modal="false"
      append-to-body
    >
      <el-form label-width="84px" :disabled="saving">
        <el-form-item :label="t('common.campus')" required><CampusSelect
          v-model="form.campusId"
          :clearable="false"
          :placeholder="t('schedule.selectCampus')"
          style="width: 100%"
        /></el-form-item>
        <el-form-item :label="t('schedule.className')" required><el-input v-model="form.name" maxlength="100" /></el-form-item>
        <el-form-item :label="t('schedule.subject')">
        <el-input v-model="form.subject" maxlength="50" :placeholder="t('schedule.eGEjuJapanese')" />
        </el-form-item>
        <el-form-item :label="t('schedule.assignedTeacher')"><UserSelect v-model="form.teacherId" identity="TEACHER" style="width: 100%" /></el-form-item>
        <el-form-item :label="t('schedule.defaultRoom')">
        <RoomSelect v-model="form.defaultRoomId" :campus-id="form.campusId" style="width: 100%" />
        </el-form-item>
        <el-form-item :label="t('schedule.coursePeriod')">
          <el-date-picker
            v-model="form.dates"
            type="daterange"
            value-format="YYYY-MM-DD"
            :range-separator="t('common.to')"
            :start-placeholder="t('schedule.start')"
            :end-placeholder="t('schedule.end')"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item v-if="!editId" :label="t('schedule.student')">
        <StudentSelect v-model="form.studentIds" multiple status="ENROLLED" style="width: 100%" />
        </el-form-item>
        <el-form-item :label="t('common.remark')"><el-input v-model="form.note" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">{{ t('common.cancel') }}</el-button>
        <el-button :type="!editId && canSchedule ? 'default' : 'primary'" :loading="saving" @click="save()">{{ t(!editId && canSchedule ? 'schedule.saveOnly' : 'common.save') }}</el-button>
        <el-button v-if="!editId && canSchedule" type="primary" :loading="saving" @click="save(true)">{{ t('schedule.saveSchedule') }}</el-button>
      </template>
    </el-dialog>

    <el-drawer
      v-model="stuVisible"
      :title="detail ? t('schedule.studentRoster', { p0: detail.name }) : t('schedule.studentRosterTitle')"
      :size="isMobile ? '100%' : '520px'"
      append-to-body
    >
      <template v-if="detail">
        <div class="muted" style="margin-bottom: 12px">
          {{
            t('schedule.teacherDefaultRoomSessionsScheduled', { p0: detail.teacher?.name ?? '—', p1: detail.defaultRoom?.name ?? '—',
              p2: (detail.sessionStats.SCHEDULED ?? 0) + (detail.sessionStats.CONFIRMED ?? 0) })
          }}
          <template v-if="detail.nextSession"> {{
            t('schedule.next', { p0: fmtMonthDay(detail.nextSession.startAt), p1: fmtTime(detail.nextSession.startAt), p2: detail.nextSession.room?.name })
          }}</template>
        </div>
        <el-alert v-if="detail.rosterLocked" :title="t('service.text.rosterLocked')" type="info" :closable="false" />
        <div v-else class="add-row">
          <StudentSelect v-model="addIds" multiple status="ENROLLED" :placeholder="t('schedule.searchAndAddStudents')" style="flex: 1" />
          <el-button type="primary" :disabled="!addIds.length" @click="addStudents">{{ t('schedule.add') }}</el-button>
        </div>
        <el-table :data="detail.students" size="small">
          <el-table-column :label="t('profile.name')" prop="name" />
          <el-table-column :label="t('auth.studentNo')" prop="studentNo" />
          <el-table-column :label="t('schedule.joined')" width="100"><template #default="{ row }: any">{{ fmtDate(row.joinedAt) }}</template></el-table-column>
          <el-table-column v-if="!detail.rosterLocked" width="70">
          <template #default="{ row }: any">
          <el-button link type="danger" @click="removeStudent(row.id, row.name)">{{ t('schedule.remove') }}</el-button>
          </template>
          </el-table-column>
          <template #empty><el-empty :description="t('schedule.noStudents')" :image-size="60" /></template>
        </el-table>
      </template>
    </el-drawer>

    <SessionDialog v-model="scheduleVisible" :preset="preset" @saved="load" />
  </div>
</template>

<style scoped>
.vcard { border: 1px solid var(--xh-border); border-radius: 10px; padding: 12px; margin-bottom: 10px; overflow-wrap: anywhere; line-height: 1.7; }
.card-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.card-actions .el-button { min-height: 44px; margin: 0; white-space: normal; }
.more { margin-left: 12px; vertical-align: middle; }
.add-row { display: flex; gap: 8px; margin-bottom: 12px; }
</style>
