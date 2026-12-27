<script setup lang="ts">
/** 作业详情：说明与附件、提交统计、学员名单（筛选 / 批改 / 免交 / 延期 / 补加）、催交、发布 / 结束 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { fmtDateTime, toApi } from '@/utils/time'
import { homeworkApi, type AssignmentDetail, type RosterRow } from '../api'
import AssignmentDialog from '../components/AssignmentDialog.vue'
import GradeDrawer from '../components/GradeDrawer.vue'
import HwFiles from '../components/HwFiles.vue'
import StateTag from '../components/StateTag.vue'
import ToGradesDialog from '../components/ToGradesDialog.vue'
import { useAuth } from '@/stores/auth'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const id = computed(() => Number(route.params.id))

const a = ref<AssignmentDetail | null>(null)
const loading = ref(false)
type Filter = 'all' | 'toGrade' | 'missing' | 'graded'
const filter = ref<Filter>((route.query.filter as Filter) || 'all')
const editVisible = ref(false)
const gradesVisible = ref(false)
const auth = useAuth()
const gradeVisible = ref(false)
const gradeStudent = ref<number | null>(null)
const fromTodo = computed(() => route.query.filter === 'toGrade')
const gradingQueue = computed(() => fromTodo.value && filter.value === 'toGrade')
const failed = ref(false)

let request = 0
onBeforeUnmount(() => { request++ })
async function load() {
  const seq = ++request
  loading.value = true
  try {
    const detail = await homeworkApi.detail(id.value)
    if (seq !== request) return
    a.value = detail
    failed.value = false
    return detail
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}

const rows = computed(() => {
  const list = a.value?.students ?? []
  if (filter.value === 'toGrade') return list.filter((r) => r.state === 'SUBMITTED')
  if (filter.value === 'missing') return list.filter((r) => r.state === 'TODO' || r.state === 'RETURNED')
  if (filter.value === 'graded') return list.filter((r) => r.state === 'GRADED')
  return list
})
const order = computed(() => rows.value.map((r) => r.studentId))

function openGrade(r: RosterRow) {
  gradeStudent.value = r.studentId
  gradeVisible.value = true
}

async function enter() {
  if (await load() && gradingQueue.value && rows.value.length) openGrade(rows.value[0])
}

async function afterGrade(advance: boolean) {
  const student = gradeStudent.value
  if (student == null) return
  const next = order.value.slice(order.value.indexOf(student) + 1)
  const queue = gradingQueue.value
  const detail = await load()
  if (!detail || !gradeVisible.value || gradeStudent.value !== student) return
  if (queue && gradingQueue.value && !detail.counts?.toGrade && !detail.students.some(r => r.state === 'SUBMITTED')) {
    gradeVisible.value = false
    await router.replace('/teacher/grading')
  } else if (advance) {
    const target = next.find(sid => order.value.includes(sid)) ?? (queue && gradingQueue.value ? order.value[0] : null)
    if (target) gradeStudent.value = target
  }
}

async function setStatus(status: 'PUBLISHED' | 'CLOSED') {
  const assignmentId = id.value
  const msg = status === 'CLOSED' ? t('homework.detail.closeConfirm') : a.value?.status === 'DRAFT' ? t('homework.detail.publishConfirm') : t('homework.detail.reopenConfirm')
  await ElMessageBox.confirm(msg, t('common.confirmTitle'), { type: 'warning' })
  if (assignmentId !== id.value) return
  await homeworkApi.setStatus(assignmentId, status)
  ElMessage.success(t('homework.detail.statusSaved'))
  load()
}
async function remind() {
  const assignmentId = id.value
  await ElMessageBox.confirm(t('homework.detail.remindConfirm', { n: a.value?.counts?.missing ?? 0 }), t('common.confirmTitle'))
  if (assignmentId !== id.value) return
  const r = await homeworkApi.remind(assignmentId)
  ElMessage.success(t('homework.detail.reminded', { n: r.count }))
  load()
}
async function remove() {
  const assignmentId = id.value
  await ElMessageBox.confirm(t('homework.detail.deleteConfirm'), t('common.confirmTitle'), { type: 'warning' })
  if (assignmentId !== id.value) return
  await homeworkApi.remove(assignmentId)
  if (assignmentId !== id.value) return
  ElMessage.success(t('homework.detail.deleted'))
  router.replace('/teacher/homework')
}
async function toggleExempt(r: RosterRow) {
  await homeworkApi.setTarget(id.value, r.studentId, { exempt: !r.exempt })
  load()
}

const extendVisible = ref(false)
const extendRow = ref<RosterRow | null>(null)
const extendDue = ref<string | null>(null)
watch(id, () => {
  a.value = null
  editVisible.value = gradesVisible.value = gradeVisible.value = extendVisible.value = false
  gradeStudent.value = extendRow.value = null
  filter.value = (route.query.filter as Filter) || 'all'
  enter()
}, { immediate: true })
function openExtend(r: RosterRow) {
  extendRow.value = r
  extendDue.value = fmtDateTime(r.dueAt ?? a.value?.dueAt) || null
  extendVisible.value = true
}
async function saveExtend(clear = false) {
  if (!extendRow.value) return
  await homeworkApi.setTarget(id.value, extendRow.value.studentId, { dueAt: clear || !extendDue.value ? null : toApi(extendDue.value.slice(0, 10), extendDue.value.slice(11)) })
  extendVisible.value = false
  load()
}
async function addCandidates() {
  if (!a.value) return
  const r = await homeworkApi.addTargets(id.value, a.value.candidates.map((c) => c.id))
  ElMessage.success(t('homework.detail.added', { n: r.added }))
  load()
}
function onCommand(cmd: string, r: RosterRow) {
  if (cmd === 'exempt') toggleExempt(r)
  else if (cmd === 'extend') openExtend(r)
}
const scoreText = (r: RosterRow) => (r.state === 'GRADED' && a.value?.maxScore != null ? `${r.latest?.score ?? '—'} / ${a.value.maxScore}` : '')
</script>

<template>
  <div v-loading="loading" class="page">
    <el-alert v-if="failed" type="error" :closable="false" :title="t('homework.loadFailed')">
      <el-button @click="a ? load() : enter()">{{ t('common.refresh') }}</el-button>
    </el-alert>
    <div v-if="fromTodo" class="toolbar">
      <router-link to="/teacher/grading">{{ t('homework.todo.back') }}</router-link>
      <span v-if="a && !failed && !a.students.some(r => r.state === 'SUBMITTED')">{{ t('homework.todo.finished') }}</span>
    </div>
    <template v-if="a">
      <div class="page-card head">
        <div class="head-main">
          <div class="title-row">
            <h2>{{ a.title }}</h2>
            <el-tag :type="a.status === 'PUBLISHED' ? 'success' : a.status === 'DRAFT' ? 'info' : 'warning'">{{ t(`homework.status.${a.status}`) }}</el-tag>
          </div>
          <div class="meta">
            <span v-if="a.classGroupName"><el-icon><Collection /></el-icon> {{ a.classGroupName }}</span>
            <span v-if="a.vipName"><el-icon><User /></el-icon> {{ a.vipName }}</span>
            <span v-if="a.session"><el-icon><Calendar /></el-icon> {{ t('homework.fromSession', { time: fmtDateTime(a.session.startAt) }) }}</span>
            <span v-if="a.teacherName"><el-icon><Avatar /></el-icon> {{ a.teacherName }}</span>
            <span><el-icon><AlarmClock /></el-icon> {{ t('homework.dueAt') }} {{ fmtDateTime(a.dueAt) }}</span>
            <span>{{ a.maxScore != null ? t('homework.fullScore', { n: a.maxScore }) : t('homework.form.commentOnly') }}</span>
            <span class="muted">{{ t(`homework.submitType.${a.submitType}`) }}<template v-if="!a.allowLate"> · {{ t('homework.noLate') }}</template><template v-if="!a.allowResubmit"> · {{ t('homework.noResubmit') }}</template></span>
          </div>
        </div>
        <div class="head-actions">
          <el-button icon="Edit" @click="editVisible = true">{{ t('common.edit') }}</el-button>
          <el-button v-if="a.status === 'DRAFT'" type="primary" icon="Promotion" @click="setStatus('PUBLISHED')">{{ t('homework.form.publish') }}</el-button>
          <el-button v-if="a.status === 'PUBLISHED' && (a.counts?.missing ?? 0) > 0" icon="Bell" @click="remind">{{ t('homework.detail.remind') }}</el-button>
          <el-button v-if="a.status === 'PUBLISHED'" @click="setStatus('CLOSED')">{{ t('homework.detail.close') }}</el-button>
          <el-button v-if="a.status === 'CLOSED'" @click="setStatus('PUBLISHED')">{{ t('homework.detail.reopen') }}</el-button>
          <el-button v-if="a.status !== 'DRAFT' && a.maxScore && auth.can('grade.manage')" icon="TrendCharts" @click="gradesVisible = true">{{ a.assessmentId ? t('homework.toGrades.btnAgain') : t('homework.toGrades.btn') }}</el-button>
          <el-button v-if="!a.counts?.submitted" type="danger" plain icon="Delete" @click="remove">{{ t('common.delete') }}</el-button>
        </div>
      </div>

      <div v-if="a.body || a.attachments.length" class="page-card">
        <p v-if="a.body" class="pre body">{{ a.body }}</p>
        <HwFiles :files="a.attachments" />
      </div>

      <el-alert v-if="a.status === 'DRAFT'" type="info" :closable="false" :title="t('homework.detail.draftHint')" />

      <template v-else>
        <div class="stats">
          <div class="stat"><span>{{ t('homework.counts.total') }}</span><b>{{ a.counts?.total }}</b></div>
          <div class="stat"><span>{{ t('homework.counts.submitted') }}</span><b>{{ a.counts?.submitted }}</b></div>
          <div class="stat warn"><span>{{ t('homework.counts.toGrade') }}</span><b>{{ a.counts?.toGrade }}</b></div>
          <div class="stat ok"><span>{{ t('homework.counts.graded') }}</span><b>{{ a.counts?.graded }}</b></div>
          <div class="stat bad"><span>{{ t('homework.counts.missing') }}</span><b>{{ a.counts?.missing }}</b></div>
          <div class="stat"><span>{{ t('homework.counts.late') }}</span><b>{{ a.counts?.late }}</b></div>
        </div>

        <el-alert v-if="a.candidates.length" type="warning" :closable="false" show-icon>
          <template #title>
            {{ t('homework.detail.candidates', { n: a.candidates.length, names: a.candidates.map((c) => c.name).join('、') }) }}
            <el-button link type="primary" @click="addCandidates">{{ t('homework.detail.addCandidates') }}</el-button>
          </template>
        </el-alert>

        <div class="page-card">
          <div class="toolbar">
            <el-segmented v-model="filter" :options="[
              { label: t('common.all'), value: 'all' },
              { label: `${t('homework.counts.toGrade')} ${a.counts?.toGrade ?? 0}`, value: 'toGrade' },
              { label: `${t('homework.counts.missing')} ${a.counts?.missing ?? 0}`, value: 'missing' },
              { label: t('homework.counts.graded'), value: 'graded' },
            ]" />
          </div>
          <el-table :data="rows" class="click-rows" @row-click="openGrade">
            <el-table-column :label="t('homework.roster.studentNo')" prop="studentNo" width="120" />
            <el-table-column :label="t('homework.roster.name')" prop="name" min-width="110" />
            <el-table-column :label="t('common.status')" min-width="150">
              <template #default="{ row }: any">
                <StateTag :state="row.state" />
                <el-tag v-if="row.latest?.late && row.state !== 'RETURNED'" size="small" type="danger" class="ml">{{ t('homework.late') }}</el-tag>
                <el-tag v-if="row.overdue" size="small" type="danger" effect="plain" class="ml">{{ t('homework.overdue') }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column :label="t('homework.roster.submittedAt')" min-width="150">
              <template #default="{ row }: any">
                {{ row.latest ? fmtDateTime(row.latest.submittedAt) : '—' }}
                <span v-if="row.latest && row.latest.version > 1" class="muted">（{{ t('homework.grade.version', { n: row.latest.version }) }}）</span>
              </template>
            </el-table-column>
            <el-table-column :label="t('homework.roster.score')" width="100"><template #default="{ row }: any">{{ scoreText(row as RosterRow) }}</template></el-table-column>
            <el-table-column :label="t('homework.roster.personalDue')" min-width="130">
              <template #default="{ row }: any">{{ row.dueAt ? fmtDateTime(row.dueAt) : '' }}</template>
            </el-table-column>
            <el-table-column :label="t('common.operation')" width="150" fixed="right">
              <template #default="{ row }: any"><div class="ops">
                <el-button link type="primary" @click.stop="openGrade(row as RosterRow)">{{ row.state === 'SUBMITTED' ? t('homework.roster.grade') : t('homework.roster.view') }}</el-button>
                <el-dropdown trigger="click" @command="(c: string) => onCommand(c, row as RosterRow)" @click.stop>
                  <el-button link @click.stop>{{ t('common.more') }}</el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item command="extend">{{ t('homework.roster.extend') }}</el-dropdown-item>
                      <el-dropdown-item command="exempt">{{ row.exempt ? t('homework.roster.unexempt') : t('homework.roster.exempt') }}</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </div></template>
            </el-table-column>
          </el-table>
        </div>
      </template>

      <AssignmentDialog v-model="editVisible" :editing="a" @saved="load" />
      <ToGradesDialog v-model="gradesVisible" :assignment="a" />
      <GradeDrawer v-model="gradeVisible" :assignment="a" :student-id="gradeStudent" :order="order" :queue="gradingQueue" :after-grade="afterGrade" @go="(sid) => (gradeStudent = sid)" />

      <el-dialog v-model="extendVisible" :title="t('homework.roster.extendTitle', { name: extendRow?.name })" width="420px" append-to-body>
        <el-date-picker v-model="extendDue" type="datetime" value-format="YYYY-MM-DD HH:mm" format="YYYY-MM-DD HH:mm" style="width: 100%" />
        <template #footer>
          <el-button v-if="extendRow?.dueAt" @click="saveExtend(true)">{{ t('homework.roster.clearExtend') }}</el-button>
          <el-button @click="extendVisible = false">{{ t('common.cancel') }}</el-button>
          <el-button type="primary" @click="saveExtend()">{{ t('common.save') }}</el-button>
        </template>
      </el-dialog>
    </template>
  </div>
</template>

<style scoped>
.ops { display: flex; align-items: center; gap: 14px; }
.ops .el-button { margin: 0; }
.page { display: flex; flex-direction: column; gap: 12px; }
.head { display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.title-row { display: flex; align-items: center; gap: 10px; }
.title-row h2 { margin: 0; font-size: 20px; }
.meta { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 8px; color: var(--el-text-color-regular); font-size: 13px; }
.meta span { display: inline-flex; align-items: center; gap: 4px; }
.head-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-start; }
.head-actions .el-button { margin: 0; }
.body { margin: 0 0 8px; line-height: 1.7; }
.pre { white-space: pre-wrap; word-break: break-word; }
.stats { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
.stat { background: var(--el-bg-color); border: 1px solid var(--el-border-color-lighter); border-radius: 8px; padding: 10px 14px; display: flex; flex-direction: column; gap: 4px; }
.stat span { font-size: 12px; color: var(--el-text-color-secondary); }
.stat b { font-size: 22px; }
.stat.warn b { color: var(--el-color-warning); }
.stat.ok b { color: var(--el-color-success); }
.stat.bad b { color: var(--el-color-danger); }
.toolbar { margin-bottom: 10px; }
.ml { margin-left: 4px; }
@media (max-width: 768px) { .stats { grid-template-columns: repeat(3, 1fr); } }
</style>
