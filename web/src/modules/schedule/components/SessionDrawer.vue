<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/**
 * 课次详情抽屉：详情、状态、课时、课堂记录；操作按钮（编辑 / 确认 / 取消 / 删除已确认）按 canEdit 显示。
 *   <SessionDrawer v-model="drawer" :session-id="id" @changed="reload" />
 */
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import DictTag from '@/components/DictTag.vue'
import { useIsMobile } from '@/utils/format'
import { dayjs, fmtDateTime, fmtMonthDay, fmtTime, toApi, tz } from '@/utils/time'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { scheduleApi, type EditScope, type SessionDetail } from '../api'
import { canCheckIn, canCheckOut } from '../utils-check'
import { weekdayLabel, CONFIRMED_BY, KIND_LABEL, kindStyle, timeRange } from '../utils'
import SessionDialog from './SessionDialog.vue'
import SessionHomework from '@/modules/homework/components/SessionHomework.vue'
import MakeupPanel from '@/modules/makeup/components/MakeupPanel.vue'
import RollCallDialog from '@/modules/service/components/RollCallDialog.vue'
import CheckinDialog from '@/modules/learning/components/CheckinDialog.vue'

const { t } = useI18n()

const props = defineProps<{ sessionId: number | null }>()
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

async function load() {
  if (!props.sessionId) return
  loading.value = true
  try {
    s.value = await scheduleApi.session(props.sessionId)
    const r = s.value.record
    Object.assign(rec, { content: r?.content ?? '', homework: r?.homework ?? '', performance: r?.performance ?? '', studentVisible: r?.studentVisible ?? true })
    recEditing.value = false
  } finally {
    loading.value = false
  }
}
watch(() => [visible.value, props.sessionId], () => visible.value && load(), { immediate: true })

const changed = async () => {
  emit('changed')
  await load()
}

const started = computed(() => !!s.value && new Date(s.value.startAt).getTime() <= Date.now())
const weekdaysText = computed(() => s.value?.series?.weekdays.split(',').map((d) => weekdayLabel(+d)).join(' ') ?? '')

async function confirm() {
  if (!s.value) return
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
    await scheduleApi.confirm(s.value.id)
    ElMessage.success(t('schedule.confirmed'))
    await changed()
  } finally {
    busy.value = false
  }
}

// ---------------- 取消 / 删除 ----------------
const cancelVisible = ref(false)
const cancelForm = reactive({ scope: 'one' as EditScope, reason: '', notify: true })
const canNotify = computed(() => useDict().rules?.scheduleNotice !== false && !!s.value
  && (cancelForm.scope !== 'one' || new Date(s.value.endAt) > new Date()) && (s.value.kind !== 'OTHER' || !!s.value.teacher))
const isConfirmed = computed(() => s.value?.status === 'CONFIRMED')
function openCancel() {
  Object.assign(cancelForm, { scope: 'one', reason: '', notify: true })
  cancelVisible.value = true
}
async function doCancel() {
  if (!s.value) return
  busy.value = true
  try {
    const r = await scheduleApi.cancel(s.value.id, { scope: isConfirmed.value ? 'one' : cancelForm.scope, reason: cancelForm.reason.trim() || undefined, notify: cancelForm.notify })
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
const checkOn = computed(() => !!useDict().rules?.teacherCheckIn)
const mine = computed(() => !!s.value && s.value.teacherId === auth.me?.id)
const canFixCheck = computed(() => !!s.value?.canEdit && auth.can('schedule.edit') && s.value.status !== 'CANCELLED')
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
  return !!v && v.kind === 'CLASS' && !!v.classGroup && v.status !== 'CANCELLED' && auth.can('attendance.manage') && (mine.value || auth.can('schedule.edit'))
})
const inCheckinWindow = computed(() => {
  const v = s.value
  if (!v) return false
  const now = Date.now()
  return now >= new Date(v.startAt).getTime() - 30 * 60_000 && now <= new Date(v.endAt).getTime() + 15 * 60_000
})
const studentCheckOn = computed(() => !!useDict().rules?.studentCheckIn)
const checkinOpen = ref(false)
const rollCallId = ref<number | null>(null)

const fixOpen = ref(false)
const fix = reactive({ date: '', in: '', out: '' })
function openFix() {
  const v = s.value!
  Object.assign(fix, { date: tz(v.checkInAt ?? v.startAt).format('YYYY-MM-DD'), in: v.checkInAt ? fmtTime(v.checkInAt) : fmtTime(v.startAt), out: v.checkOutAt ? fmtTime(v.checkOutAt) : fmtTime(v.endAt) })
  fixOpen.value = true
}
async function saveFix(clear = false) {
  if (!s.value) return
  let inAt: string | null = null
  let outAt: string | null = null
  if (!clear) {
    if (!fix.in) return ElMessage.warning(t('schedule.check.needIn'))
    inAt = toApi(fix.date, fix.in)
    // 签退时刻早于签到：视为第二天
    outAt = fix.out ? toApi(fix.out <= fix.in ? dayjs(fix.date).add(1, 'day').format('YYYY-MM-DD') : fix.date, fix.out) : null
  }
  await scheduleApi.setCheck(s.value.id, { checkInAt: inAt, checkOutAt: outAt })
  ElMessage.success(t('common.saved'))
  fixOpen.value = false
  await changed()
}

async function saveRecord() {
  if (!s.value) return
  if (!rec.content.trim()) return ElMessage.warning(t('schedule.pleaseEnterTheLessonContent'))
  recSaving.value = true
  try {
    await scheduleApi.saveRecord(s.value.id, { content: rec.content.trim(), homework: rec.homework.trim() || null, performance: rec.performance.trim() ||
      null, studentVisible: rec.studentVisible })
    ElMessage.success(t('schedule.lessonRecordSaved'))
    await changed()
  } finally {
    recSaving.value = false
  }
}
</script>

<template>
  <el-drawer v-model="visible" :size="isMobile ? '100%' : '460px'" :with-header="false" append-to-body class="session-drawer">
    <div v-loading="loading" class="wrap">
      <template v-if="s">
        <div class="hero" :style="kindStyle(s.kind)">
          <div class="hero-top">
            <span class="kind">{{ KIND_LABEL[s.kind] }}</span>
            <DictTag dict="sessionStatuses" :value="s.status" />
            <span class="spacer" />
            <el-button text circle icon="Close" @click="visible = false" />
          </div>
          <h3>{{ s.title }}</h3>
          <div class="when">{{ fmtMonthDay(s.startAt) }} <b>{{ timeRange(s) }}</b></div>
        </div>

        <div class="actions" v-if="s.canEdit && s.status !== 'CANCELLED'">
          <el-button v-if="s.status === 'SCHEDULED'" type="primary" icon="Select" :loading="busy" @click="confirm">{{
            t('schedule.confirmSession')
          }}</el-button>
          <el-button icon="Edit" @click="editVisible = true">{{ isConfirmed ? t('common.remark') : t('schedule.modify') }}</el-button>
          <el-button v-if="s.status === 'SCHEDULED'" icon="CloseBold" @click="openCancel">{{ t('schedule.cancelSession') }}</el-button>
          <el-button v-else-if="isConfirmed && s.canCancelConfirmed" type="danger" plain icon="Delete" @click="openCancel">{{
            t('schedule.deleteConfirmed')
          }}</el-button>
        </div>

        <!-- 老师本人签到 / 签退 -->
        <div v-if="checkOn && mine && (canCheckIn(s) || canCheckOut(s))" class="check-bar">
          <el-button v-if="canCheckIn(s)" type="success" icon="Clock" :loading="busy" @click="doCheck('in')">{{ t('schedule.check.in') }}</el-button>
          <el-button v-else type="warning" icon="Clock" :loading="busy" @click="doCheck('out')">{{ t('schedule.check.out') }}</el-button>
          <span class="muted">{{ canCheckIn(s) ? t('schedule.check.inHint') : t('schedule.check.outHint') }}</span>
        </div>

        <!-- 班课：学生自助签到、点名 -->
        <div v-if="canAttend && (inCheckinWindow || started)" class="check-bar">
          <el-button v-if="studentCheckOn && inCheckinWindow" type="primary" icon="Iphone" @click="checkinOpen = true">{{ t('learning.checkin.button') }}</el-button>
          <el-button icon="Finished" @click="rollCallId = s.id">{{ t('service.text.takeAttendance') }}</el-button>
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

        <div v-if="s.status !== 'CANCELLED'" class="record">
          <div class="record-head">
            <h4>{{ t('schedule.lessonRecord') }}</h4>
            <span class="spacer" />
            <el-button v-if="s.canEdit && !recEditing" link type="primary" icon="EditPen" @click="recEditing = true">{{
              s.record ? t('common.edit') : t('schedule.fillIn')
            }}</el-button>
          </div>
          <el-form v-if="recEditing" label-position="top" size="small">
            <el-form-item :label="t('schedule.lessonContent')" required><el-input
              v-model="rec.content"
              type="textarea"
              :rows="4"
              maxlength="5000"
              show-word-limit
            /></el-form-item>
            <el-form-item :label="t('schedule.homework')"><el-input v-model="rec.homework" type="textarea" :rows="2" maxlength="2000" /></el-form-item>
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
            <div v-if="s.record.homework" class="rec-block"><label>{{ t('schedule.homework') }}</label><p class="pre">{{ s.record.homework }}</p></div>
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
          <el-empty v-else :description="t('schedule.noLessonRecord')" :image-size="60" />
        </div>
        <MakeupPanel v-if="s.kind === 'CLASS' && s.status !== 'CANCELLED'" :session-id="s.id" />
        <SessionHomework v-if="s.kind !== 'OTHER' && auth.can(['homework.own', 'homework.manage'])" :session-id="s.id" :start-at="s.startAt" />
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
        <el-form-item v-if="s?.seriesId && !isConfirmed" :label="t('schedule.scope')">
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
  <RollCallDialog :session-id="rollCallId" @close="rollCallId = null" @saved="changed" />
</template>

<style scoped>
.wrap { min-height: 200px; }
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
  .hero { margin: -20px -20px 0; padding-left: 16px; padding-right: 16px; }
  .actions .el-button { flex: 1 1 calc(50% - 4px); }
  .ledger-nums { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rec-btns .el-button { flex: 1; }
}
</style>
