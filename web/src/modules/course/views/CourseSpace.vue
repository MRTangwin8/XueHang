<script setup lang="ts">
/**
 * 班课的课程内容：单元（一般一节课一个）→ 预习 / 课堂 / 复习三栏 → 文件、链接、文字、测验、作业。
 * 新建、生成、复制的单元都是草稿，检查后再公开（可定时）；公开后几分钟内通知班里的学员。
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { fmtDateTime, fmtMonthDay, fmtTime } from '@/utils/time'
import { courseApi, SECTIONS, type ClassDetail, type Item, type ItemKind, type Section, type Unit } from '../api'
import ItemRow from '../components/ItemRow.vue'
import UnitDialog from '../components/UnitDialog.vue'
import ItemDialog from '../components/ItemDialog.vue'
import GenerateDialog from '../components/GenerateDialog.vue'
import CopyDialog from '../components/CopyDialog.vue'
import ViewsDrawer from '../components/ViewsDrawer.vue'
import ClassNoticeDrawer from '@/modules/service/components/ClassNoticeDrawer.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const id = computed(() => Number(route.params.id))
const data = ref<ClassDetail | null>(null)
const loading = ref(false)
const error = ref('')
const courseList = computed(() => ({ path: '/teacher/course', query: { q: route.query.q, status: route.query.status } }))
const expanded = ref(new Set<number>())
const selected = ref<number[]>([])
const studentView = ref(false)

const unitDlg = ref({ show: false, editing: null as Unit | null })
const itemDlg = ref({ show: false, unit: null as Unit | null, kind: 'FILE' as ItemKind, section: 'CLASS' as Section, editing: null as Item | null })
const genDlg = ref(false)
const copyDlg = ref(false)
const viewsDlg = ref({ show: false, item: null as Item | null, published: false })
const schedDlg = ref({ show: false, daysBefore: 1, time: '18:00', saving: false })
const noticeDlg = ref(false)

const KINDS: { kind: ItemKind; icon: string }[] = [
  { kind: 'FILE', icon: 'Document' },
  { kind: 'LINK', icon: 'Link' },
  { kind: 'TEXT', icon: 'Memo' },
  { kind: 'QUIZ', icon: 'Notebook' },
  { kind: 'HOMEWORK', icon: 'EditPen' },
]

let request = 0
async function load(first = false) {
  const seq = ++request
  loading.value = true
  try {
    const detail = await courseApi.detail(id.value)
    if (seq !== request) return
    data.value = detail
    error.value = ''
  } catch (e: any) {
    if (seq === request) error.value = e.response?.data?.message || t('course.loadFailed')
    return
  } finally {
    if (seq === request) loading.value = false
  }
  const units = data.value.units
  selected.value = selected.value.filter((x) => units.some((u) => u.id === x))
  if (first) {
    // 默认展开：单元不多时全部展开；多时只展开没有课次的和最近两周的
    const now = Date.now()
    const near = (u: Unit) => !u.session || Math.abs(new Date(u.session.startAt).getTime() - now) < 14 * 86_400_000
    expanded.value = new Set(units.filter((u) => units.length <= 6 || near(u)).map((u) => u.id))
    const focus = Number(route.query.unit)
    if (focus) {
      expanded.value.add(focus)
      await nextTick()
      document.getElementById(`unit-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }
}
watch(id, () => {
  error.value = ''
  data.value = null
  selected.value = []
  expanded.value.clear()
  studentView.value = genDlg.value = copyDlg.value = noticeDlg.value = false
  unitDlg.value.show = itemDlg.value.show = viewsDlg.value.show = schedDlg.value.show = false
  unitDlg.value.editing = itemDlg.value.unit = null
  itemDlg.value.editing = viewsDlg.value.item = null
  load(true)
}, { immediate: true })

const units = computed(() => (data.value?.units ?? []).filter((u) => !studentView.value || (u.state === 'PUBLISHED' && u.items.length)))
const publishedCount = computed(() => (data.value?.units ?? []).filter((u) => u.state === 'PUBLISHED').length)
const itemsOf = (u: Unit, s: Section) => u.items.filter((i) => i.section === s)
const toggle = (uid: number) => (expanded.value.has(uid) ? expanded.value.delete(uid) : expanded.value.add(uid))
const expandAll = (v: boolean) => (expanded.value = new Set(v ? units.value.map((u) => u.id) : []))
const allSelected = computed({
  get: () => !!units.value.length && selected.value.length === units.value.length,
  set: (v: boolean) => (selected.value = v ? units.value.map((u) => u.id) : []),
})
const toggleSel = (uid: number) => (selected.value = selected.value.includes(uid) ? selected.value.filter((x) => x !== uid) : [...selected.value, uid])
const sessionText = (u: Unit) => (u.session ? `${fmtMonthDay(u.session.startAt)} ${fmtTime(u.session.startAt)}–${fmtTime(u.session.endAt)}` : '')

function openUnit(u: Unit | null) {
  unitDlg.value = { show: true, editing: u }
}
function addItem(u: Unit, kind: ItemKind, section?: Section) {
  const def: Section = section ?? (kind === 'QUIZ' || kind === 'HOMEWORK' ? 'REVIEW' : 'CLASS')
  itemDlg.value = { show: true, unit: u, kind, section: def, editing: null }
}
function editItem(u: Unit, i: Item) {
  itemDlg.value = { show: true, unit: u, kind: i.kind, section: i.section, editing: i }
}
function showViews(u: Unit, i: Item) {
  viewsDlg.value = { show: true, item: i, published: u.state === 'PUBLISHED' }
}

async function quickPublish(u: Unit) {
  if (u.state === 'PUBLISHED') await courseApi.updateUnit(u.id, { hidden: true, updatedAt: u.updatedAt })
  else await courseApi.updateUnit(u.id, { hidden: false, publishAt: null, updatedAt: u.updatedAt })
  ElMessage.success(u.state === 'PUBLISHED' ? t('course.unit.hiddenDone') : t('course.unit.publishedDone'))
  load()
}
async function removeUnit(u: Unit) {
  await ElMessageBox.confirm(t('course.unit.removeConfirm', { title: u.title }), t('common.confirmTitle'), { type: 'warning' })
  await courseApi.removeUnit(u.id)
  ElMessage.success(t('common.deleted'))
  load()
}
async function moveUnit(u: Unit, dir: -1 | 1) {
  await courseApi.moveUnit(u.id, dir)
  load()
}
async function removeItem(i: Item) {
  const msg = i.kind === 'QUIZ' || i.kind === 'HOMEWORK' ? t('course.item.removeRefConfirm', { title: i.title }) : t('course.item.removeConfirm', { title: i.title })
  await ElMessageBox.confirm(msg, t('common.confirmTitle'), { type: 'warning' })
  await courseApi.removeItem(i.id)
  load()
}
async function moveItem(i: Item, dir: -1 | 1) {
  await courseApi.moveItem(i.id, dir)
  load()
}

async function batch(action: 'publish' | 'hide' | 'resort') {
  if (action !== 'resort' && !selected.value.length) return ElMessage.warning(t('course.batch.pickFirst'))
  const r = await courseApi.batch(id.value, { action, unitIds: selected.value })
  ElMessage.success(action === 'resort' ? t('course.batch.resorted') : t('course.batch.done', { n: r.updated }))
  load()
}
function openSchedule() {
  if (!selected.value.length) return ElMessage.warning(t('course.batch.pickFirst'))
  schedDlg.value.show = true
}
async function saveSchedule() {
  schedDlg.value.saving = true
  try {
    const r = await courseApi.batch(id.value, { action: 'schedule', unitIds: selected.value, daysBefore: schedDlg.value.daysBefore, time: schedDlg.value.time })
    ElMessage.success(r.skipped ? t('course.batch.scheduledSkipped', { n: r.updated, s: r.skipped }) : t('course.batch.scheduled', { n: r.updated }))
    schedDlg.value.show = false
    load()
  } finally {
    schedDlg.value.saving = false
  }
}
function onCommand(cmd: string) {
  if (cmd === 'schedule') openSchedule()
  else batch(cmd as 'publish' | 'hide' | 'resort')
}
async function copied(targetId: number) {
  await ElMessageBox.confirm(t('course.copy.goTarget'), t('common.confirmTitle'), { confirmButtonText: t('course.copy.goTargetBtn'), cancelButtonText: t('common.close'), type: 'success' })
    .then(() => router.push(`/teacher/course/${targetId}`))
    .catch(() => undefined)
}
</script>

<template>
  <div v-loading="loading && !data" class="page">
    <el-result v-if="error" icon="warning" :title="error">
      <template #extra><el-button @click="router.push(courseList)">{{ t('course.menu.list') }}</el-button><el-button type="primary" :loading="loading" @click="load(true)">{{ t('common.refresh') }}</el-button></template>
    </el-result>
    <template v-else-if="data">
      <div class="page-card head">
        <div class="head-main">
          <el-button link icon="ArrowLeft" @click="router.push(courseList)">{{ t('course.menu.list') }}</el-button>
          <h2><span class="dot" :style="{ background: data.class.color || 'var(--xh-primary)' }" />{{ data.class.name }}</h2>
          <div class="muted">
            {{ data.class.teacherName ?? '—' }} · {{ t('course.space.students', { n: data.class.studentCount }) }} ·
            {{ t('course.space.unitsInfo', { n: data.units.length, p: publishedCount }) }}
          </div>
        </div>
        <div class="head-ops">
          <el-button type="primary" icon="Plus" @click="openUnit(null)">{{ t('course.space.newUnit') }}</el-button>
          <el-button icon="Bell" @click="noticeDlg = true">{{ t('service.text.classNotice') }}</el-button>
          <el-button icon="Calendar" @click="genDlg = true">{{ t('course.space.generate') }}</el-button>
          <el-button icon="CopyDocument" :disabled="!data.units.length" @click="copyDlg = true">{{ t('course.space.copy') }}</el-button>
        </div>
      </div>

      <div v-if="data.units.length" class="bar">
        <template v-if="!studentView">
          <el-checkbox v-model="allSelected" :indeterminate="selected.length > 0 && selected.length < units.length">{{ t('course.batch.selectAll') }}</el-checkbox>
          <el-dropdown trigger="click" @command="onCommand">
            <el-button size="small">{{ selected.length ? t('course.batch.withSelected', { n: selected.length }) : t('course.batch.menu') }}<el-icon class="el-icon--right"><ArrowDown /></el-icon></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="publish" icon="View" :disabled="!selected.length">{{ t('course.batch.publish') }}</el-dropdown-item>
                <el-dropdown-item command="schedule" icon="Timer" :disabled="!selected.length">{{ t('course.batch.schedule') }}</el-dropdown-item>
                <el-dropdown-item command="hide" icon="Hide" :disabled="!selected.length">{{ t('course.batch.hide') }}</el-dropdown-item>
                <el-dropdown-item command="resort" icon="Sort" divided>{{ t('course.batch.resort') }}</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
        <span class="spacer" />
        <el-button link size="small" @click="expandAll(true)">{{ t('course.space.expandAll') }}</el-button>
        <el-button link size="small" @click="expandAll(false)">{{ t('course.space.collapseAll') }}</el-button>
        <el-switch v-model="studentView" :active-text="t('course.space.studentView')" size="small" />
      </div>

      <el-alert v-if="studentView" type="info" :closable="false" class="sv-tip" :title="t('course.space.studentViewTip')" />

      <div class="units">
        <div v-for="(u, k) in units" :id="`unit-${u.id}`" :key="u.id" class="page-card unit" :class="{ draft: u.state !== 'PUBLISHED' }">
          <div class="unit-head">
            <el-checkbox v-if="!studentView" :model-value="selected.includes(u.id)" @change="toggleSel(u.id)" />
            <button class="fold" :class="{ open: expanded.has(u.id) }" @click="toggle(u.id)"><el-icon><ArrowRight /></el-icon></button>
            <div class="htext" @click="toggle(u.id)">
              <div class="utitle">
                <span>{{ u.title }}</span>
                <el-tag v-if="u.state === 'DRAFT'" size="small" type="info">{{ t('course.state.DRAFT') }}</el-tag>
                <el-tag v-else-if="u.state === 'SCHEDULED'" size="small" type="warning">{{ t('course.state.SCHEDULED', { time: fmtDateTime(u.publishAt) }) }}</el-tag>
                <el-tag v-else size="small" type="success">{{ t('course.state.PUBLISHED') }}</el-tag>
                <el-tag v-if="u.session?.status === 'CANCELLED'" size="small" type="danger">{{ t('course.space.sessionCancelled') }}</el-tag>
              </div>
              <div class="muted small">
                <template v-if="u.session"><el-icon class="ic"><Calendar /></el-icon>{{ sessionText(u) }} · </template>
                {{ t('course.space.itemCount', { n: u.items.length }) }}
              </div>
            </div>
            <div v-if="!studentView" class="uops">
              <el-button size="small" :type="u.state === 'PUBLISHED' ? 'default' : 'primary'" plain @click="quickPublish(u)">
                {{ u.state === 'PUBLISHED' ? t('course.unit.toDraft') : t('course.unit.publishNowBtn') }}
              </el-button>
              <el-tooltip :content="t('common.edit')" placement="top"><el-button link icon="Edit" @click="openUnit(u)" /></el-tooltip>
              <el-dropdown trigger="click">
                <el-button link icon="MoreFilled" />
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item icon="Top" :disabled="k === 0" @click="moveUnit(u, -1)">{{ t('course.action.moveUp') }}</el-dropdown-item>
                    <el-dropdown-item icon="Bottom" :disabled="k === units.length - 1" @click="moveUnit(u, 1)">{{ t('course.action.moveDown') }}</el-dropdown-item>
                    <el-dropdown-item icon="Delete" divided @click="removeUnit(u)"><span class="danger">{{ t('course.unit.remove') }}</span></el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </div>

          <div v-if="expanded.has(u.id)" class="unit-body">
            <div v-if="u.summary" class="summary">{{ u.summary }}</div>
            <template v-for="s in SECTIONS" :key="s">
              <div v-if="itemsOf(u, s).length" class="sec">
                <div class="sec-head">
                  <span class="sec-label" :class="s.toLowerCase()">{{ t(`course.section.${s}`) }}</span>
                  <el-dropdown v-if="!studentView" trigger="click" @command="(kind: ItemKind) => addItem(u, kind, s)">
                    <el-button link size="small" icon="Plus" />
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item v-for="x in KINDS" :key="x.kind" :command="x.kind" :icon="x.icon">{{ t(`course.kind.${x.kind}`) }}</el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>
                <ItemRow
                  v-for="(i, n) in itemsOf(u, s)" :key="i.id" :item="i" :first="n === 0" :last="n === itemsOf(u, s).length - 1" :readonly="studentView"
                  @edit="editItem(u, i)" @remove="removeItem(i)" @move="(d) => moveItem(i, d)" @views="showViews(u, i)"
                />
              </div>
            </template>
            <div v-if="!u.items.length" class="muted empty">{{ t('course.space.emptyUnit') }}</div>
            <div v-if="!studentView" class="add-bar">
              <span class="muted small">{{ t('course.space.add') }}</span>
              <el-button v-for="x in KINDS" :key="x.kind" size="small" :icon="x.icon" @click="addItem(u, x.kind)">{{ t(`course.kind.${x.kind}`) }}</el-button>
            </div>
          </div>
        </div>
      </div>

      <div v-if="!data.units.length" class="page-card">
        <el-empty :description="t('course.space.empty')">
          <el-button type="primary" icon="Calendar" @click="genDlg = true">{{ t('course.space.generate') }}</el-button>
          <el-button icon="Plus" @click="openUnit(null)">{{ t('course.space.newUnit') }}</el-button>
        </el-empty>
      </div>
      <div v-else-if="studentView && !units.length" class="page-card"><el-empty :description="t('course.space.studentViewEmpty')" /></div>

      <UnitDialog v-model="unitDlg.show" :class-id="id" :editing="unitDlg.editing" @saved="load()" />
      <ItemDialog
        v-model="itemDlg.show" :class-id="id" :unit="itemDlg.unit" :kind="itemDlg.kind" :section="itemDlg.section" :editing="itemDlg.editing"
        :can-quiz="data.perms.quiz" :can-homework="data.perms.homework" @saved="load()"
      />
      <GenerateDialog v-model="genDlg" :class-id="id" @saved="load(true)" />
      <CopyDialog v-model="copyDlg" :class-id="id" :units="data.units" :selected="selected" @copied="copied" />
      <ViewsDrawer v-model="viewsDlg.show" :item="viewsDlg.item" :published="viewsDlg.published" />
      <ClassNoticeDrawer v-model="noticeDlg" :class-group-id="id" :class-name="data.class.name" />

      <el-dialog v-model="schedDlg.show" :title="t('course.batch.schedule')" width="420px" append-to-body>
        <div class="sched">
          <span>{{ t('course.batch.schedBefore') }}</span>
          <el-input-number v-model="schedDlg.daysBefore" :min="0" :max="30" size="small" />
          <span>{{ t('course.batch.schedDays') }}</span>
          <el-time-select v-model="schedDlg.time" start="06:00" end="23:30" step="00:30" size="small" style="width: 110px" />
        </div>
        <div class="muted tip">{{ t('course.batch.schedTip', { n: selected.length }) }}</div>
        <template #footer>
          <el-button @click="schedDlg.show = false">{{ t('common.cancel') }}</el-button>
          <el-button type="primary" :loading="schedDlg.saving" @click="saveSchedule">{{ t('common.confirm') }}</el-button>
        </template>
      </el-dialog>
    </template>
  </div>
</template>

<style scoped>
.head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
.head h2 { margin: 6px 0 4px; font-size: 20px; display: flex; align-items: center; }
.head-ops { display: flex; gap: 8px; flex-wrap: wrap; }
.head-ops .el-button { margin: 0; }
.dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 8px; }
.bar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 4px 2px 10px; }
.spacer { flex: 1; }
.sv-tip { margin-bottom: 12px; }
.units { display: flex; flex-direction: column; gap: 12px; }
.units > .page-card { margin: 0; }
.unit { padding-top: 12px; padding-bottom: 12px; }
.unit.draft { outline: 1px dashed var(--el-border-color); outline-offset: -1px; }
.unit-head { display: flex; align-items: center; gap: 8px; }
.fold { border: none; background: none; cursor: pointer; color: var(--el-text-color-secondary); padding: 4px; display: inline-flex; transition: transform 0.15s; }
.fold.open { transform: rotate(90deg); }
.htext { flex: 1; min-width: 0; cursor: pointer; }
.utitle { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-weight: 600; font-size: 15px; }
.small { font-size: 12px; }
.ic { vertical-align: -2px; margin-right: 3px; }
.uops { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
.uops .el-button { margin: 0; }
.unit-body { margin: 10px 0 0 34px; }
.summary { white-space: pre-wrap; font-size: 13px; color: var(--el-text-color-regular); margin-bottom: 8px; }
.sec { margin-bottom: 6px; }
.sec-head { display: flex; align-items: center; gap: 4px; margin: 6px 0 2px; }
.sec-label { font-size: 12px; font-weight: 600; padding: 1px 8px; border-radius: 10px; }
.sec-label.pre { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.sec-label.class { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.sec-label.review { background: var(--el-color-success-light-9); color: var(--el-color-success); }
.empty { font-size: 13px; padding: 6px 0; }
.add-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 8px; padding-top: 8px; border-top: 1px dashed var(--el-border-color-lighter); }
.add-bar .el-button { margin: 0; }
.danger { color: var(--el-color-danger); }
.sched { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.tip { font-size: 12px; margin-top: 10px; line-height: 1.6; }
@media (max-width: 768px) {
  .unit-body { margin-left: 0; }
  .uops .el-button--small { display: none; }
}
</style>
