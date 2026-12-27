<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/**
 * 点名表：班级全部学生 + 出勤状态 / 备注。
 * 学生自助签到的显示「自助签到 时间」；同一设备签了多人时提示。保存时只提交改动过的行，改了状态的服务器会留修改记录。
 */
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useDict } from '@/stores/dict'
import { useAuth } from '@/stores/auth'
import { fmtDate, fmtDateTime, fmtTime, tz } from '@/utils/time'
import { useDialogWidth, useIsMobile } from '@/utils/format'
import { attendanceApi, type AttChange, type SheetRow } from '../api'
import CheckinDialog from '@/modules/learning/components/CheckinDialog.vue'
import { useScheduleClock } from '@/modules/schedule/utils-check'

const { t: tr } = useI18n()

const props = defineProps<{ sessionId: number | null; missingFirst?: boolean; focusStudent?: number }>()
const emit = defineEmits<{ close: []; saved: [] }>()
const dict = useDict()
const isMobile = useIsMobile()
const dlgWidth = useDialogWidth('820px')

type Sheet = Awaited<ReturnType<typeof attendanceApi.sheet>>
const sheet = ref<Sheet | null>(null)
const rows = ref<(SheetRow & { status: string | null })[]>([])
const loading = ref(false)
const saving = ref(false)
const statuses = computed(() => dict.options('attendanceStatuses'))
const { now, tick } = useScheduleClock()
watch(sheet, tick)
const early = computed(() => !!sheet.value && Date.parse(sheet.value.session.startAt) > now.value)
const statusLabel = (v: string) => statuses.value.find((o) => o.value === v)?.label ?? v
/** 打开时的原始状态 / 备注（只提交改动过的行） */
const orig = new Map<number, { status: string | null; note: string }>()
const beforeJoin = ref(false)
const conflicts = ref<number[]>([])
const notesOpen = ref(new Set<number>())
let request = 0

const COLORS: Record<string, string> = { PRESENT: '#059669', ABSENT: '#dc2626', LEAVE: '#64748b', LATE: '#d97706', EARLY_LEAVE: '#ea580c' }

async function loadSheet(id: number, preserve = false, retry?: number[], showEarlier = beforeJoin.value) {
  const seq = ++request
  loading.value = true
  try {
    const fresh = await attendanceApi.sheet(id, showEarlier)
    if (seq !== request || id !== props.sessionId) return
    if (beforeJoin.value && !showEarlier) {
      const visible = new Set(fresh.students.map(s => s.id))
      if (rows.value.some(r => !visible.has(r.id) && (isDirty(r) || r.note?.trim()))) {
        ElMessage.warning(tr('service.text.saveBeforeHiding'))
        return
      }
    }
    beforeJoin.value = showEarlier
    const local = new Map(rows.value.map(r => [r.id, r]))
    sheet.value = fresh
    rows.value = fresh.students.map(s => {
      const r = local.get(s.id), o = orig.get(s.id)
      const base = { status: s.status, note: s.note ?? '' }
      const row = { ...s }
      if (preserve && r && o && (!retry || retry.includes(s.id))) {
        if (r.status !== o.status && (retry || o.status !== null || s.source !== 'SELF')) {
          row.status = r.status
          if (!retry) base.status = o.status
        }
        if ((r.note ?? '') !== o.note) {
          row.note = r.note
          if (!retry) base.note = o.note
        }
      }
      orig.set(s.id, base)
      return row
    })
    if (!preserve && (props.missingFirst || props.focusStudent)) {
      const rank = (r: SheetRow) => r.id === props.focusStudent ? 0 : r.status ? 2 : 1
      rows.value.sort((a, b) => rank(a) - rank(b))
    }
  } finally {
    if (seq === request) loading.value = false
  }
}
watch(
  () => props.sessionId,
  (id) => {
    request++
    sheet.value = null
    rows.value = []
    orig.clear()
    conflicts.value = []
    notesOpen.value.clear()
    beforeJoin.value = false
    if (!id) return
    loadSheet(id)
  },
  { immediate: true },
)
const isDirty = (r: SheetRow) => {
  const o = orig.get(r.id)
  return !!r.status && (!o || o.status !== r.status || (o.note ?? '') !== (r.note ?? ''))
}

const counts = computed(() => {
  const c: Record<string, number> = {}
  for (const r of rows.value) if (r.status) c[r.status] = (c[r.status] ?? 0) + 1
  return c
})
const unset = computed(() => rows.value.filter((r) => !r.status).length)

/** 只填还没点的（不覆盖已点名 / 已签到的学员） */
function fillUnset(status: string) {
  rows.value.forEach((r) => {
    if (!r.status) r.status = status
  })
}

async function save() {
  if (!rows.value.some(r => r.status) || rows.value.some(r => !r.status && r.note?.trim()))
    return ElMessage.warning(tr('service.text.selectAttendanceStatusesFirst'))
  const records = rows.value.filter(isDirty).map(r => ({ studentId: r.id, status: r.status!, note: r.note || null,
    originalStatus: orig.get(r.id)!.status, originalNote: orig.get(r.id)!.note || null }))
  if (!records.length) {
    ElMessage.info(tr('learning.rollcall.noChange'))
    return emit('close')
  }
  saving.value = true
  try {
    const id = props.sessionId!
    const result = await attendanceApi.save(id, records, beforeJoin.value)
    emit('saved')
    if (props.sessionId !== id) return
    if (result.conflicts.length) {
      conflicts.value = result.conflicts
      await loadSheet(id, true, result.conflicts)
      return ElMessage.warning(tr('service.text.rollConflict', { n: result.conflicts.length }))
    }
    ElMessage.success(unset.value ? tr('service.text.savedStudentsStillUnmarked', { v0: result.saved, v1: unset.value }) : tr('service.text.attendanceSaved'))
    emit('close')
  } finally {
    saving.value = false
  }
}
// ---------------- 修改记录 ----------------
const changesOpen = ref(false)
const changes = ref<AttChange[]>([])
async function openChanges() {
  changes.value = await attendanceApi.changes(props.sessionId!)
  changesOpen.value = true
}

// ---------------- 学生自助签到 ----------------
const auth = useAuth()
const checkinOpen = ref(false)
const checkinOn = computed(() => !!dict.rules?.studentCheckIn)
const inWindow = computed(() => {
  const s = sheet.value?.session
  if (!s) return false
  return now.value >= Date.parse(s.startAt) - 30 * 60_000 && now.value <= Date.parse(s.endAt) + 15 * 60_000
})
const canCheckin = computed(() => !!sheet.value?.session.classGroup && checkinOn.value && inWindow.value && auth.can('attendance.manage'))
async function afterCheckin() {
  if (!props.sessionId) return
  await loadSheet(props.sessionId, true)
}

const title = computed(() => {
  const s = sheet.value?.session
  if (!s) return tr('service.text.takeAttendance')
  return tr('service.text.attendance', { v0: s.classGroup?.name ?? s.title })
})
</script>

<template>
  <el-dialog :model-value="!!sessionId" :append-to-body="!!focusStudent" :title="title" :width="dlgWidth" :fullscreen="isMobile" :close-on-click-modal="false" @close="emit('close')">
    <div v-loading="loading || saving">
      <template v-if="sheet">
        <div class="info">
          <span>
            <el-icon><Calendar /></el-icon>
            {{ fmtDate(sheet.session.startAt) }}
            {{ tz(sheet.session.startAt).format('ddd') }}
            {{ fmtTime(sheet.session.startAt) }}-
            {{ fmtTime(sheet.session.endAt) }}
          </span>
          <span v-if="sheet.session.room"><el-icon><Location /></el-icon>{{ sheet.session.room.name }}</span>
          <span v-if="sheet.session.teacher"><el-icon><User /></el-icon>{{ sheet.session.teacher.name }}</span>
        </div>
        <div class="bar">
          <el-switch v-if="sheet.backfill" :model-value="beforeJoin" :active-text="tr('service.text.beforeJoin')" :disabled="loading || saving" @change="loadSheet(sheet.session.id, true, undefined, !beforeJoin)" />
          <span class="muted">{{ tr('service.text.studentsInTotal', { n: rows.length }) }}</span>
          <span v-for="o in statuses" :key="o.value" class="cnt" :style="{ color: COLORS[o.value] }">{{ o.label }} {{ counts[o.value] ?? 0 }}</span>
          <span v-if="unset" class="cnt text-danger">{{ tr('service.text.unmarked') }} {{ unset }}</span>
          <span class="spacer" />
          <el-button v-if="sheet.changes" size="small" text type="primary" @click="openChanges">{{ tr('learning.rollcall.changes', { n: sheet.changes }) }}</el-button>
          <el-button v-if="canCheckin" size="small" type="primary" plain icon="Iphone" @click="checkinOpen = true">{{ tr('schedule.selfCheck') }}</el-button>
          <el-button size="small" :type="early ? 'default' : 'success'" :text="early" :plain="!early" :disabled="!unset" @click="fillUnset('PRESENT')">{{ tr('learning.rollcall.fillPresent') }}</el-button>
        </div>
        <el-empty v-if="!rows.length" :description="tr('service.text.thisClassHasNoStudentsAddStudentsToThe')" />
        <div v-for="r in rows" :key="r.id" class="stu" :class="{ unset: !r.status }">
          <div class="who">
            <div class="name">{{ r.name }}<el-tag v-if="r.leftClass" size="small" type="info">{{ tr('schedule.member.left') }}</el-tag><span v-if="!r.status" class="unset-tag">{{ tr('service.text.unmarked') }}</span></div>
            <div class="muted">{{ r.studentNo }}</div>
            <div v-if="conflicts.includes(r.id)" class="text-danger">{{ tr('service.text.currentRoll', { status: statusLabel(orig.get(r.id)?.status || ''), note: orig.get(r.id)?.note || '—' }) }}</div>
            <div v-if="r.source === 'SELF' || r.checkedInAt" class="tags">
              <el-tag v-if="r.checkedInAt" size="small" type="success" effect="plain" round>{{ tr('learning.rollcall.self', { time: fmtTime(r.checkedInAt) }) }}</el-tag>
              <el-tooltip v-if="r.sameDevice" :content="tr('learning.rollcall.sameDeviceTip')">
                <el-tag size="small" type="warning" effect="plain" round>{{ tr('learning.rollcall.sameDevice') }}</el-tag>
              </el-tooltip>
            </div>
          </div>
          <div class="ctrl">
            <div class="opts">
              <button
                v-for="o in statuses"
                :key="o.value"
                type="button"
                class="opt"
                :class="{ on: r.status === o.value, leave: early && o.value === 'LEAVE' }"
                :style="r.status === o.value ? { background: COLORS[o.value], borderColor: COLORS[o.value] } : { color: COLORS[o.value] }"
                @click="r.status = o.value"
              >
                {{ o.label }}
              </button>
            </div>
            <el-input v-if="!isMobile || r.note || notesOpen.has(r.id) || conflicts.includes(r.id)" v-model="r.note" :size="isMobile ? 'large' : 'small'" :placeholder="tr('service.text.teacherNotesOptional')" clearable class="note" @focus="notesOpen.add(r.id)" />
            <el-button v-else link @click="notesOpen.add(r.id)">+ {{ tr('common.remark') }}</el-button>
          </div>
        </div>
      </template>
    </div>
    <template #footer>
      <el-button @click="emit('close')">{{ tr('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" :disabled="loading || !rows.length" @click="save">{{ tr('service.text.saveAttendance') }}</el-button>
    </template>

    <el-dialog v-model="changesOpen" :title="tr('learning.rollcall.changesTitle')" width="min(520px, 94vw)" append-to-body>
      <div v-for="c in changes" :key="c.id" class="chg">
        <div>
          <b>{{ c.student.name }}</b>
          <span class="muted sno">{{ c.student.studentNo }}</span>
          <div>
            {{ tr('learning.rollcall.changeLine', { from: statusLabel(c.fromStatus), to: statusLabel(c.toStatus) }) }}
            <span v-if="c.fromSource === 'SELF'" class="muted">（{{ tr('learning.rollcall.fromSelf') }}）</span>
          </div>
        </div>
        <div class="muted small right">{{ c.by }}<br />{{ fmtDateTime(c.at) }}</div>
      </div>
    </el-dialog>
  </el-dialog>
  <CheckinDialog v-model="checkinOpen" :session-id="sessionId" @changed="afterCheckin" @review="afterCheckin" />
</template>

<style scoped>
.info { display: flex; flex-wrap: wrap; gap: 16px; color: var(--xh-text-2); margin: -6px 0 12px; }
.info span { display: inline-flex; align-items: center; gap: 4px; }
.bar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; padding: 10px 12px; background: #f7f8fc; border-radius: 8px; margin-bottom: 8px; font-size: 13px; }
.bar .spacer { flex: 1; }
.cnt { font-weight: 600; }
.stu { display: flex; align-items: center; gap: 12px; padding: 10px 4px; border-bottom: 1px solid var(--xh-border); }
.unset-tag { margin-left: 6px; color: var(--el-color-danger); font-size: 12px; font-weight: 400; }
.tags { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 4px; }
.chg { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--xh-border); }
.chg:last-child { border-bottom: none; }
.small { font-size: 12px; }
.sno { margin-left: 6px; }
.right { text-align: right; flex-shrink: 0; }
.who { width: 120px; flex-shrink: 0; }
.name { font-weight: 600; }
.ctrl { flex: 1; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.opts { display: flex; gap: 6px; flex-wrap: wrap; }
.opt { border: 1px solid var(--xh-border); background: #fff; border-radius: 16px; padding: 4px 12px; font-size: 13px; cursor: pointer; transition: all 0.12s; font-weight: 500; }
.opt:hover { border-color: currentColor; }
.opt.leave { order: -1; font-weight: 700; }
.opt.leave:not(.on) { border-color: var(--xh-primary); color: var(--xh-primary) !important; background: var(--xh-primary-soft); }
.opt.on { color: #fff !important; }
.note { flex: 1; min-width: 160px; }
@media (max-width: 767px) {
  .stu { flex-direction: column; align-items: stretch; gap: 6px; }
  .who { width: auto; display: flex; gap: 8px; align-items: baseline; }
  .who { flex-wrap: wrap; overflow-wrap: anywhere; }
  .opts { width: 100%; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); }
  .opt { padding: 4px 2px; min-height: 44px; overflow-wrap: anywhere; }
  .ctrl .el-button { min-height: 44px; }
}
@media (max-width: 380px) {
  .opts { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
