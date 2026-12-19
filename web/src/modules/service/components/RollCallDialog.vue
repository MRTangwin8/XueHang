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

const { t: tr } = useI18n()

const props = defineProps<{ sessionId: number | null }>()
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
const statusLabel = (v: string) => statuses.value.find((o) => o.value === v)?.label ?? v
/** 打开时的原始状态 / 备注（只提交改动过的行） */
const orig = new Map<number, { status: string | null; note: string }>()

const COLORS: Record<string, string> = { PRESENT: '#059669', ABSENT: '#dc2626', LEAVE: '#64748b', LATE: '#d97706', EARLY_LEAVE: '#ea580c' }

async function loadSheet(id: number) {
  loading.value = true
  try {
    sheet.value = await attendanceApi.sheet(id)
    rows.value = sheet.value.students.map((s) => ({ ...s }))
    orig.clear()
    for (const r of rows.value) orig.set(r.id, { status: r.status, note: r.note ?? '' })
  } finally {
    loading.value = false
  }
}
watch(
  () => props.sessionId,
  (id) => {
    if (!id) return (sheet.value = null)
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
  if (!rows.value.some((r) => r.status)) return ElMessage.warning(tr('service.text.selectAttendanceStatusesFirst'))
  const records = rows.value.filter(isDirty).map((r) => ({ studentId: r.id, status: r.status!, note: r.note || null }))
  if (!records.length) {
    ElMessage.info(tr('learning.rollcall.noChange'))
    return emit('close')
  }
  saving.value = true
  try {
    await attendanceApi.save(props.sessionId!, records)
    ElMessage.success(unset.value ? tr('service.text.savedStudentsStillUnmarked', { v0: records.length, v1: unset.value }) : tr('service.text.attendanceSaved'))
    emit('saved')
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
  const now = Date.now()
  return now >= new Date(s.startAt).getTime() - 30 * 60_000 && now <= new Date(s.endAt).getTime() + 15 * 60_000
})
const canCheckin = computed(() => !!sheet.value?.session.classGroup && checkinOn.value && inWindow.value && auth.can('attendance.manage'))
/** 签到后重新读点名表；本地还没保存的修改保留（学生已签到的以签到为准） */
async function afterCheckin() {
  if (!props.sessionId) return
  const local = new Map(rows.value.filter(isDirty).map((r) => [r.id, { status: r.status, note: r.note }]))
  await loadSheet(props.sessionId)
  for (const r of rows.value) {
    const l = local.get(r.id)
    if (l && !r.status) Object.assign(r, l)
  }
}

const title = computed(() => {
  const s = sheet.value?.session
  if (!s) return tr('service.text.takeAttendance')
  return tr('service.text.attendance', { v0: s.classGroup?.name ?? s.title })
})
</script>

<template>
  <el-dialog :model-value="!!sessionId" :title="title" :width="dlgWidth" :fullscreen="isMobile" :close-on-click-modal="false" @close="emit('close')">
    <div v-loading="loading">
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
          <span class="muted">{{ tr('service.text.studentsInTotal', { n: rows.length }) }}</span>
          <span v-for="o in statuses" :key="o.value" class="cnt" :style="{ color: COLORS[o.value] }">{{ o.label }} {{ counts[o.value] ?? 0 }}</span>
          <span v-if="unset" class="cnt text-danger">{{ tr('service.text.unmarked') }} {{ unset }}</span>
          <span class="spacer" />
          <el-button v-if="sheet.changes" size="small" text type="primary" @click="openChanges">{{ tr('learning.rollcall.changes', { n: sheet.changes }) }}</el-button>
          <el-button v-if="canCheckin" size="small" type="primary" plain icon="Iphone" @click="checkinOpen = true">{{ tr('learning.checkin.button') }}</el-button>
          <el-button size="small" type="success" plain :disabled="!unset" @click="fillUnset('PRESENT')">{{ tr('learning.rollcall.fillPresent') }}</el-button>
        </div>
        <el-empty v-if="!rows.length" :description="tr('service.text.thisClassHasNoStudentsAddStudentsToThe')" />
        <div v-for="r in rows" :key="r.id" class="stu" :class="{ unset: !r.status }">
          <div class="who">
            <div class="name">{{ r.name }}<span v-if="!r.status" class="unset-tag">{{ tr('service.text.unmarked') }}</span></div>
            <div class="muted">{{ r.studentNo }}</div>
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
                :class="{ on: r.status === o.value }"
                :style="r.status === o.value ? { background: COLORS[o.value], borderColor: COLORS[o.value] } : { color: COLORS[o.value] }"
                @click="r.status = o.value"
              >
                {{ o.label }}
              </button>
            </div>
            <el-input v-model="r.note" size="small" :placeholder="tr('service.text.teacherNotesOptional')" clearable class="note" />
          </div>
        </div>
      </template>
    </div>
    <template #footer>
      <el-button @click="emit('close')">{{ tr('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" :disabled="!rows.length" @click="save">{{ tr('service.text.saveAttendance') }}</el-button>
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
.opt.on { color: #fff !important; }
.note { flex: 1; min-width: 160px; }
@media (max-width: 767px) {
  .stu { flex-direction: column; align-items: stretch; gap: 6px; }
  .who { width: auto; display: flex; gap: 8px; align-items: baseline; }
  .opt { padding: 6px 12px; }
}
</style>
