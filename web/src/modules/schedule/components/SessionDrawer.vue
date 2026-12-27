<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/**
 * 课次详情抽屉：详情、状态、课时、课堂记录；操作按钮（编辑 / 确认 / 取消 / 删除已确认）按 canEdit 显示。
 *   <SessionDrawer v-model="drawer" :session-id="id" @changed="reload" />
 */
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import DictTag from '@/components/DictTag.vue'
import { useIsMobile } from '@/utils/format'
import { dayjs, fmtDateTime, fmtMonthDay, fmtTime, toApi, tz } from '@/utils/time'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { scheduleApi, type EditScope, type SessionDetail } from '../api'
import { canCheckIn, canCheckOut, useScheduleClock } from '../utils-check'
import { weekdayLabel, CONFIRMED_BY, KIND_LABEL, kindStyle, timeRange } from '../utils'
import SessionDialog from './SessionDialog.vue'
import SessionHomework from '@/modules/homework/components/SessionHomework.vue'
import MakeupPanel from '@/modules/makeup/components/MakeupPanel.vue'
import RollCallDialog from '@/modules/service/components/RollCallDialog.vue'
import CheckinDialog from '@/modules/learning/components/CheckinDialog.vue'

const { t } = useI18n()

const props = defineProps<{ sessionId: number | null; editRecord?: boolean }>()
const visible = defineModel<boolean>({ default: false })
const emit = defineEmits<{ changed: [] }>()
const isMobile = useIsMobile()

const s = ref<SessionDetail | null>(null)
const loading = ref(false)
const busy = ref(false)
const editVisible = ref(false)

const rec = reactive({ content: '', homework: '', performance: '', studentVisible: true })
const recEditing = ref(false)
const recSaving = ref(false)
const { now, tick } = useScheduleClock()
const failed = ref(false)
const attended = ref(false)
const canAssign = ref(false)
const contentInput = ref<{ textarea?: HTMLTextAreaElement }>()
async function writeRecord() {
  recEditing.value = true
  await nextTick()
  contentInput.value?.textarea?.focus()
  contentInput.value?.textarea?.scrollIntoView({ block: 'center' })
}

let sequence = 0
let recordVersion: string | null = null
async function load(preserveRecord = false) {
  if (!props.sessionId) return
  const seq = ++sequence
  if (s.value?.id !== props.sessionId) s.value = null
  loading.value = true
  failed.value = false
  try {
    const detail = await scheduleApi.session(props.sessionId)
    if (seq !== sequence) return
    s.value = detail
    if (preserveRecord && recEditing.value) return
    const r = s.value.record
    recordVersion = r?.updatedAt ?? null
    Object.assign(rec, { content: r?.content ?? '', homework: r?.homework ?? '', performance: r?.performance ?? '', studentVisible: r?.studentVisible ?? true })
    recEditing.value = false
    if (!readOnly.value && !preserveRecord && props.editRecord && detail.canEdit && !r && detail.status !== 'CANCELLED') await writeRecord()
  } catch {
    if (seq === sequence) failed.value = true
  } finally {
    if (seq === sequence) loading.value = false
  }
}
watch(() => [visible.value, props.sessionId], () => {
  sequence++
  if (!visible.value) return
  tick()
  attended.value = false
  canAssign.value = false
  s.value = null
  recEditing.value = false
  load()
}, { immediate: true })

const changed = async () => {
  emit('changed')
  await load(true)
}

const started = computed(() => !!s.value && new Date(s.value.startAt).getTime() <= now.value)
const weekdaysText = computed(() => s.value?.series?.weekdays.split(',').map((d) => weekdayLabel(+d)).join(' ') ?? '')

async function confirm() {
  if (!s.value) return
  const { id, updatedAt } = s.value
  const tip = s.value.kind === 'VIP' ? t('schedule.afterConfirmationHMoveFromPendingTo',
    { p0: s.value.hours }) : t('schedule.confirmThatThisSessionHasBeenCompleted')
  try {
    await ElMessageBox.confirm(`${started.value ?
      '' : t('schedule.thisSessionHasNotStartedYet')}${tip}`, t('schedule.confirmSession'), { type: started.value ? 'info' : 'warning' })
  } catch {
    return
  }
  busy.value = true
  try {
    await scheduleApi.confirm(id, updatedAt)
    ElMessage.success(t('schedule.confirmed'))
    await changed()
  } finally {
    busy.value = false
  }
}

// ---------------- 取消 / 删除 ----------------
const cancelVisible = ref(false)
const cancelForm = reactive({ scope: 'one' as EditScope, reason: '', notify: true })
const canNotify = computed(() => !readOnly.value && useDict().rules?.scheduleNotice !== false && !!s.value
  && (cancelForm.scope !== 'one' || new Date(s.value.endAt) > new Date()) && (s.value.kind !== 'OTHER' || !!s.value.teacher))
const isConfirmed = computed(() => s.value?.status === 'CONFIRMED')
let cancelTarget: SessionDetail | null = null
function openCancel() {
  cancelTarget = s.value ?? null
  Object.assign(cancelForm, { scope: 'one', reason: '', notify: true })
  cancelVisible.value = true
}
async function doCancel() {
  if (!cancelTarget || cancelTarget.id !== s.value?.id) return
  busy.value = true
  try {
    const r = await scheduleApi.cancel(cancelTarget.id, { updatedAt: cancelTarget.updatedAt, expectedStatus: cancelTarget.status, scope: cancelTarget.status === 'CONFIRMED' ? 'one' : cancelForm.scope, reason: cancelForm.reason.trim() || undefined, notify: !readOnly.value && cancelForm.notify })
    ElMessage.success(t('schedule.cancelResult', { p0: isConfirmed.value ? t('common.deleted') : t('schedule.cancelled'), p1: r.cancelled,
      p2: r.releasedHours ? t('schedule.hReturned', { p0: r.releasedHours }) : '', p3: r.skipped ? t('schedule.sessionsSkipped', { p0: r.skipped }) : '' }))
    cancelVisible.value = false
    await changed()
  } finally {
    busy.value = false
  }
}

// ---------------- 签到 / 签退 ----------------
const auth = useAuth()
const readOnly = computed(() => !!auth.me?.readOnly)
const checkOn = computed(() => !readOnly.value && !!useDict().rules?.teacherCheckIn)
const mine = computed(() => !!s.value && s.value.teacherId === auth.me?.id)
const canFixCheck = computed(() => !readOnly.value && !!s.value?.canEdit && auth.can('schedule.edit') && s.value.status !== 'CANCELLED')
const checkText = computed(() => {
  const v = s.value
  if (!v?.checkInAt) return ''
  const mins = v.checkOutAt ? Math.round((new Date(v.checkOutAt).getTime() - new Date(v.checkInAt).getTime()) / 60_000) : 0
  return `${fmtTime(v.checkInAt)} – ${v.checkOutAt ? fmtTime(v.checkOutAt) : t('schedule.check.notOut')}${mins ? `（${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}m）` : ''}`
})
async function doCheck(kind: 'in' | 'out') {
  if (!s.value) return
  busy.value = true
  try {
    if (kind === 'in') await scheduleApi.checkIn(s.value.id)
    else await scheduleApi.checkOut(s.value.id)
    ElMessage.success(kind === 'in' ? t('schedule.check.inDone') : t('schedule.check.outDone'))
    await changed()
  } finally {
    busy.value = false
  }
}
// ---------------- 班课：学生自助签到 / 点名 ----------------
const canAttend = computed(() => {
  const v = s.value
  return !readOnly.value && !!v && v.kind === 'CLASS' && !!v.classGroup && v.status !== 'CANCELLED' && auth.can('attendance.manage') && (mine.value || auth.can('schedule.edit'))
})
const inCheckinWindow = computed(() => {
  const v = s.value
  if (!v) return false
  return now.value >= new Date(v.startAt).getTime() - 30 * 60_000 && now.value <= new Date(v.endAt).getTime() + 15 * 60_000
})
const studentCheckOn = computed(() => !!useDict().rules?.studentCheckIn)
const checkinOpen = ref(false)
const rollCallId = ref<number | null>(null)

const needsRecord = computed(() => s.value?.kind === 'VIP' && !s.value.record && useDict().rules?.vipRecordRequired)
const primary = computed(() => {
  const v = s.value
  if (!v || v.status === 'CANCELLED' || recEditing.value) return ''
  if (readOnly.value) return v.canEdit ? 'edit' : ''
  if (!mine.value && v.canEdit && auth.can('schedule.edit') && !isConfirmed.value) return 'edit'
  if (mine.value && checkOn.value && canCheckIn(v, now.value)) return 'in'
  if (mine.value && checkOn.value && canCheckOut(v, now.value) && now.value >= Date.parse(v.endAt)) return 'out'
  if (canAttend.value && inCheckinWindow.value && now.value < Date.parse(v.endAt) && !attended.value && !v.record) return 'roll'
  if (v.canEdit && (started.value || needsRecord.value) && !v.record && v.kind !== 'OTHER') return 'record'
  if (canAssign.value && v.record && started.value && now.value < Date.parse(v.endAt) && !v.checkOutAt) return 'homework'
  if (v.canEdit && started.value && !isConfirmed.value && (v.checkOutAt || now.value >= Date.parse(v.endAt))) return 'confirm'
  if (started.value) return ''
  return !mine.value && v.canEdit && !isConfirmed.value ? 'edit' : ''
})
const actionType = (action: string) => primary.value === action ? 'primary' : 'default'
const fixOpen = ref(false)
let fixTarget: SessionDetail | null = null
const fix = reactive({ date: '', in: '', out: '' })
function openFix() {
  const v = s.value!
  fixTarget = v
  Object.assign(fix, { date: tz(v.checkInAt ?? v.startAt).format('YYYY-MM-DD'), in: v.checkInAt ? fmtTime(v.checkInAt) : fmtTime(v.startAt), out: v.checkOutAt ? fmtTime(v.checkOutAt) : fmtTime(v.endAt) })
  fixOpen.value = true
}
async function saveFix(clear = false) {
  if (!fixTarget || fixTarget.id !== s.value?.id) return
  let inAt: string | null = null
  let outAt: string | null = null
  if (!clear) {
    if (!fix.in) return ElMessage.warning(t('schedule.check.needIn'))
    inAt = toApi(fix.date, fix.in)
    // 签退时刻早于签到：视为第二天
    outAt = fix.out ? toApi(fix.out <= fix.in ? dayjs(fix.date).add(1, 'day').format('YYYY-MM-DD') : fix.date, fix.out) : null
  }
  await scheduleApi.setCheck(fixTarget.id, { updatedAt: fixTarget.updatedAt, checkInAt: inAt, checkOutAt: outAt })
  ElMessage.success(t('common.saved'))
  fixOpen.value = false
  await changed()
}

async function saveRecord() {
  if (!s.value) return
  if (!rec.content.trim()) return ElMessage.warning(t('schedule.pleaseEnterTheLessonContent'))
  recSaving.value = true
  try {
    const id = s.value.id
    const saved = await scheduleApi.saveRecord(s.value.id, { updatedAt: recordVersion, content: rec.content.trim(), homework: rec.homework.trim() || null, performance: rec.performance.trim() ||
      null, studentVisible: rec.studentVisible })
    if (s.value?.id !== id || !visible.value) return
    recordVersion = saved.updatedAt
    s.value.record = saved
    s.value.hasRecord = true
    recEditing.value = false
    ElMessage.success(t('schedule.lessonRecordSaved'))
    await changed()
  } finally {
    recSaving.value = false
  }
}
</script>

<template>
  <el-drawer v-model="visible" :size="isMobile ? '100%' : '460px'" :with-header="false" append-to-body class="session-drawer">
    <div v-loading="loading" class="wrap" :class="{ teaching: mine && primary !== 'edit' }">
      <div v-if="failed" class="actions">{{ t('schedule.loadFailed') }}
        <el-button @click="load(!!s)">{{ t('common.refresh') }}</el-button>
        <el-button v-if="!s" @click="visible = false">{{ t('common.close') }}</el-button>
      </div>
      <template v-if="s">
        <div class="hero" :style="kindStyle(s.kind)">
          <div class="hero-top">
            <span class="kind">{{ KIND_LABEL[s.kind] }}</span>
            <DictTag dict="sessionStatuses" :value="s.status" />
            <span class="spacer" />
            <el-button text circle icon="Close" @click="visible = false" />
          </div>
          <h3>{{ s.title }}</h3>
          <div class="when">{{ fmtMonthDay(s.startAt) }} <b>{{ timeRange(s) }}</b> · {{ s.room?.name ?? t('schedule.noRoomAssigned') }}<template v-if="!mine && s.teacher"> · {{ s.teacher.name }}</template></div>
        </div>

        <div class="actions manage" v-if="s.canEdit && s.status !== 'CANCELLED'">
          <el-button :type="actionType('edit')" icon="Edit" @click="editVisible = true">{{ isConfirmed ? t('common.remark') : t('schedule.reschedule') }}</el-button>
          <el-button v-if="s.status === 'SCHEDULED'" icon="CloseBold" @click="openCancel">{{ t('schedule.cancelSession') }}</el-button>
          <el-button v-else-if="isConfirmed && s.canCancelConfirmed" type="danger" plain icon="Delete" @click="openCancel">{{
            t('schedule.deleteConfirmed')
          }}</el-button>
        </div>

        <div v-if="checkOn && mine && (canCheckIn(s, now) || s.checkInAt)" class="check-bar">
          <template v-if="canCheckIn(s, now)">
            <el-button :type="actionType('in')" icon="Clock" :loading="busy" @click="doCheck('in')">{{ t('schedule.check.in') }}</el-button>
            <span class="muted">{{ t('schedule.check.inHint') }}</span>
          </template>
          <span v-else>{{ t('schedule.check.inDone') }} {{ checkText }}</span>
        </div>
        <div v-if="canAttend" class="check-bar">
          <el-button :type="actionType('roll')" icon="Finished" @click="rollCallId = s.id">{{ t(inCheckinWindow || started ? 'service.text.takeAttendance' : 'schedule.registerLeave') }}</el-button>
          <el-button v-if="studentCheckOn && inCheckinWindow" icon="Iphone" @click="checkinOpen = true">{{ t('schedule.selfCheck') }}</el-button>
        </div>

        <div v-if="s.status !== 'CANCELLED'" class="record">
          <div class="record-head">
            <h4>{{ t('schedule.lessonRecord') }}</h4>
            <span class="spacer" />
            <el-button v-if="!readOnly && s.canEdit && !recEditing" :type="actionType('record')" icon="EditPen" @click="writeRecord">{{
              s.record ? t('common.edit') : t(needsRecord ? 'schedule.recordFirst' : 'schedule.writeRecord')
            }}</el-button>
          </div>
          <el-form v-if="recEditing" label-position="top" size="small">
            <el-form-item :label="t('schedule.lessonContent')" required><el-input
              ref="contentInput" v-model="rec.content"
              type="textarea"
              :rows="4"
              maxlength="5000"
              show-word-limit
            /></el-form-item>
            <el-form-item :label="t('schedule.practiceNote')"><el-input v-model="rec.homework" :placeholder="t('schedule.practiceHint')" type="textarea" :rows="2" maxlength="2000" /></el-form-item>
            <el-form-item :label="t('schedule.classPerformance')">
            <el-input v-model="rec.performance" type="textarea" :rows="2" maxlength="2000" />
            </el-form-item>
            <el-form-item><el-checkbox v-model="rec.studentVisible">{{ t('schedule.visibleInStudentPortal') }}</el-checkbox></el-form-item>
            <div class="rec-btns">
              <el-button size="small" @click="recEditing = false">{{ t('common.cancel') }}</el-button>
              <el-button size="small" type="primary" :loading="recSaving" @click="saveRecord">{{ t('schedule.saveRecord') }}</el-button>
            </div>
          </el-form>
          <template v-else-if="s.record">
            <div class="rec-block"><label>{{ t('schedule.lessonContent') }}</label><p class="pre">{{ s.record.content }}</p></div>
            <div v-if="s.record.homework" class="rec-block"><label>{{ t('schedule.practiceNote') }}</label><p class="pre">{{ s.record.homework }}</p></div>
            <div v-if="s.record.performance" class="rec-block">
            <label>{{ t('schedule.classPerformance') }}</label>
            <p class="pre">{{ s.record.performance }}</p>
            </div>
            <div class="muted">{{
              s.record.teacher?.name
            }} · {{
              fmtDateTime(s.record.updatedAt)
            }} · {{
              s.record.studentVisible ? t('schedule.visibleToStudents') : t('schedule.staffOnly')
            }}</div>
          </template>
          <span v-else class="muted">{{ t('schedule.noLessonRecord') }}</span>
        </div>
        <SessionHomework :key="s.id" v-if="!readOnly && s.kind !== 'OTHER' && auth.can(['homework.own', 'homework.manage'])" :session-id="s.id" :start-at="s.startAt"
          :primary="primary === 'homework'" @available="canAssign = $event" />
        <div v-if="mine && checkOn && canCheckOut(s, now)" class="check-bar">
          <el-button :type="actionType('out')" icon="Clock" :loading="busy" @click="doCheck('out')">{{ t('schedule.check.out') }}</el-button>
          <span class="muted">{{ t('schedule.check.outHint') }}</span>
        </div>
        <div v-if="!readOnly && s.canEdit && s.status === 'SCHEDULED'" class="actions">
          <el-button :type="actionType('confirm')" :disabled="!!needsRecord" icon="Select" :loading="busy" @click="confirm">{{ t('schedule.confirmSession') }}{{ s.kind === 'VIP' ? ' · ' + s.hours + 'h' : '' }}</el-button>
        </div>
        <el-descriptions :column="1" size="small" class="desc">
          <el-descriptions-item :label="t('common.campus')">{{ s.campus.name }}</el-descriptions-item>
          <el-descriptions-item :label="t('schedule.room')">{{ s.room?.name ?? '—' }}</el-descriptions-item>
          <el-descriptions-item :label="t('schedule.teacher')">{{ s.teacher?.name ?? '—' }}</el-descriptions-item>
          <el-descriptions-item v-if="s.classGroup" :label="t('schedule.groupClass')">{{
            t('schedule.students', { p0: s.classGroup.name, p1: s.classGroup._count.students })
          }}</el-descriptions-item>
          <el-descriptions-item v-if="s.vipPackage" :label="t('schedule.vipStudent')">{{
            s.vipPackage.student.name
          }} · {{
            s.vipPackage.name
          }}</el-descriptions-item>
          <el-descriptions-item v-if="s.kind === 'VIP' || s.hours" :label="t('schedule.lessonHours')">{{ s.hours }}h</el-descriptions-item>
          <el-descriptions-item v-if="s.series" :label="t('schedule.repeat')">
            {{ t('schedule.sessionsInTotal', { p0: s.series.startDate, p1: s.series.endDate, p2: weekdaysText, p3: s.seriesCount }) }}
          </el-descriptions-item>
          <el-descriptions-item v-if="s.confirmedAt" :label="t('common.confirmTitle')">{{
            fmtDateTime(s.confirmedAt)
          }} · {{
            CONFIRMED_BY[s.confirmedBy ?? ''] ?? s.confirmedBy
          }}</el-descriptions-item>
          <el-descriptions-item v-if="s.checkInAt || (checkOn && canFixCheck && s.status !== 'SCHEDULED') || (canFixCheck && s.checkInAt)" :label="t('schedule.check.label')">
            {{ checkText || t('schedule.check.none') }}
            <el-button v-if="canFixCheck" link type="primary" size="small" class="fix-btn" @click="openFix">{{ s.checkInAt ? t('common.edit') : t('schedule.check.add') }}</el-button>
          </el-descriptions-item>
          <el-descriptions-item v-if="s.note" :label="t('common.remark')"><span class="pre">{{ s.note }}</span></el-descriptions-item>
        </el-descriptions>

        <div v-if="s.vipPackage" class="ledger">
          <div class="ledger-title">{{ t('schedule.hoursLedger', { p0: s.vipPackage.name }) }}</div>
          <div class="ledger-nums">
            <div><span>{{ t('schedule.totalHours') }}</span><b>{{ s.vipPackage.totalHours }}</b></div>
            <div><span>{{ t('schedule.confirmed') }}</span><b class="used">{{ s.vipPackage.usedHours }}</b></div>
            <div><span>{{ t('schedule.pendingConfirmation') }}</span><b class="pending">{{ s.vipPackage.pendingHours }}</b></div>
            <div><span>{{ t('schedule.remaining') }}</span><b>{{ s.vipPackage.remaining }}</b></div>
          </div>
        </div>

        <MakeupPanel v-if="!readOnly && s.kind === 'CLASS' && s.status !== 'CANCELLED'" :session-id="s.id" />
      </template>
    </div>

    <SessionDialog v-model="editVisible" :session="s" @saved="changed" />

    <el-dialog v-model="fixOpen" :title="t('schedule.check.fixTitle')" width="min(400px, 94%)" append-to-body>
      <el-form label-position="top">
        <el-form-item :label="t('schedule.check.date')"><el-date-picker v-model="fix.date" type="date" value-format="YYYY-MM-DD" :clearable="false" /></el-form-item>
        <div class="fix-row">
          <el-form-item :label="t('schedule.check.inTime')"><el-time-picker v-model="fix.in" format="HH:mm" value-format="HH:mm" /></el-form-item>
          <el-form-item :label="t('schedule.check.outTime')"><el-time-picker v-model="fix.out" format="HH:mm" value-format="HH:mm" /></el-form-item>
        </div>
        <div class="muted">{{ t('schedule.check.fixHint') }}</div>
      </el-form>
      <template #footer>
        <el-button v-if="s?.checkInAt" type="danger" plain @click="saveFix(true)">{{ t('schedule.check.clear') }}</el-button>
        <el-button @click="fixOpen = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" @click="saveFix()">{{ t('common.save') }}</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="cancelVisible"
      :title="isConfirmed ? t('schedule.deleteConfirmedSession') : t('schedule.cancelSession')"
      width="min(440px, 94%)"
      append-to-body
    >
      <el-alert v-if="isConfirmed" type="warning" :closable="false" show-icon style="margin-bottom: 12px">
        {{
          t('schedule.thisSessionIsConfirmedThisActionWill', { p0: s?.kind === 'VIP' ? t('schedule.deletingItReturnsHToTheRemaining', { p0: s?.hours }) : '' })
        }}
      </el-alert>
      <el-form label-position="top">
        <el-form-item v-if="!readOnly && s?.seriesId && !isConfirmed" :label="t('schedule.scope')">
          <el-radio-group v-model="cancelForm.scope">
            <el-radio value="one">{{ t('schedule.thisSessionOnly') }}</el-radio>
            <el-radio value="following">{{ t('schedule.thisAndFollowingSessions') }}</el-radio>
            <el-radio value="all">{{ t('schedule.allSessionsInThisSeries') }}</el-radio>
          </el-radio-group>
          <div class="muted">{{
            t('schedule.bulkCancellationOnlyAffectsUnconfirmedSessions', { p0: s?.kind === 'VIP' ? t('schedule.hoursAreAutomaticallyReturned') : '' })
          }}</div>
        </el-form-item>
        <el-form-item :label="t('schedule.reasonOptional')"><el-input
          v-model="cancelForm.reason"
          maxlength="500"
          :placeholder="t('schedule.eGStudentAbsencePublicHoliday')"
        /></el-form-item>
        <el-checkbox v-if="canNotify" v-model="cancelForm.notify">{{ t(s?.kind === 'OTHER' ? 'schedule.notifyTeacher' : 'schedule.notifyPeople') }}</el-checkbox>
      </el-form>
      <template #footer>
        <el-button @click="cancelVisible = false">{{ t('common.back') }}</el-button>
        <el-button type="danger" :loading="busy" @click="doCancel">{{
          isConfirmed ? t('schedule.confirmDeletion') : t('schedule.confirmCancellation')
        }}</el-button>
      </template>
    </el-dialog>
  </el-drawer>
  <CheckinDialog v-model="checkinOpen" :session-id="s?.id ?? null" @review="rollCallId = s?.id ?? null" />
  <RollCallDialog :session-id="rollCallId" @close="rollCallId = null" @saved="attended = true; changed()" />
</template>

<style scoped>
.wrap { min-height: 200px; }
.teaching { display: flex; flex-direction: column; }
.teaching > * { flex-shrink: 0; }
.teaching .manage { order: 1; }
.hero { margin: -20px -20px 0; padding: 18px 20px 16px; background: var(--bg); border-bottom: 3px solid var(--c); }
.hero-top { display: flex; align-items: center; gap: 8px; }
.hero .spacer { flex: 1; }
.kind { color: #fff; background: var(--c); font-size: 12px; padding: 1px 8px; border-radius: 999px; }
.hero h3 { margin: 10px 0 4px; font-size: 18px; }
.when { color: var(--xh-text-2); }
.when b { color: var(--xh-text); font-variant-numeric: tabular-nums; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; padding: 14px 0; border-bottom: 1px solid var(--xh-border); }
.actions .el-button { margin-left: 0; }
.desc { margin-top: 14px; }
.pre { white-space: pre-wrap; margin: 0; }
.ledger { margin-top: 14px; padding: 12px 14px; border-radius: 10px; background: #f7f8fc; border: 1px solid var(--xh-border); }
.ledger-title { font-size: 13px; font-weight: 600; margin-bottom: 8px; }
.ledger-nums { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.ledger-nums div { display: flex; flex-direction: column; }
.ledger-nums span { font-size: 12px; color: var(--xh-text-2); }
.ledger-nums b { font-size: 18px; font-variant-numeric: tabular-nums; }
.ledger-nums .used { color: var(--xh-teal); }
.ledger-nums .pending { color: var(--xh-kind-vip); }
.record { margin-top: 18px; }
.record-head { display: flex; align-items: center; }
.record-head h4 { margin: 0 0 8px; font-size: 15px; }
.record-head .spacer { flex: 1; }
.rec-block { margin-bottom: 10px; }
.rec-block label { font-size: 12px; color: var(--xh-text-2); }
.rec-block p { margin-top: 2px; line-height: 1.6; }
.rec-btns { display: flex; justify-content: flex-end; gap: 8px; }
.check-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 12px 0; border-bottom: 1px solid var(--xh-border); }
.fix-btn { margin-left: 6px; }
.fix-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.fix-row .el-date-editor { width: 100%; }
@media (max-width: 767px) {
  .wrap { overflow-wrap: anywhere; }
  .wrap .el-button { min-height: 44px; height: auto; white-space: normal; margin-left: 0; }
  .rec-btns, .teaching > .check-bar:has(> .el-button--primary), .teaching > .actions:has(> .el-button--primary) {
    position: sticky; bottom: 0; background: white; padding: 6px 0; z-index: 2;
  }
  .hero { margin: -20px -20px 0; padding-left: 16px; padding-right: 16px; }
  .actions .el-button { flex: 1 1 calc(50% - 4px); }
  .ledger-nums { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rec-btns .el-button { flex: 1; }
}
</style>
