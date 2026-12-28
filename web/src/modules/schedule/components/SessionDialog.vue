<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import CampusSelect from '@/components/CampusSelect.vue'
import RoomSelect from '@/components/RoomSelect.vue'
import UserSelect from '@/components/UserSelect.vue'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { useDialogWidth } from '@/utils/format'
import { dayjs, fmtDay, TZ, today } from '@/utils/time'
import { scheduleApi, type SessionPreset, type ClassGroup, type Plan, type PlanInput, type PlanItem, type Repeat, type EditScope, type SessionDetail, type SessionItem, type SessionKind,
  type VipPackage } from '../api'
import { addDays, hm, weekdayLabel, conflictDetails, diffHours, errorMessage } from '../utils'
import DayTimeline from './DayTimeline.vue'
import ConflictList from './ConflictList.vue'
import VipSelect from './VipSelect.vue'
import ClassSelect from './ClassSelect.vue'
import { needsRepeat } from '../repeat'


const { t, locale } = useI18n()

const props = defineProps<{ session?: SessionItem | SessionDetail | null; preset?: SessionPreset | null }>()
const visible = defineModel<boolean>({ default: false })
const emit = defineEmits<{ saved: [] }>()

const auth = useAuth()
const readOnly = computed(() => !!auth.me?.readOnly)
const width = useDialogWidth('min(920px, 96vw)')
const canEditAll = computed(() => auth.can('schedule.edit'))
const ownOnly = computed(() => !canEditAll.value && auth.can('schedule.own'))
/** 班课由教务排；教师需要「为本人任课的班级排班课」权限 */
const canClass = computed(() => canEditAll.value || auth.can('schedule.class_own'))
const editing = computed(() => !!props.session)
const confirmed = computed(() => props.session?.status === 'CONFIRMED')
const canFixConfirmedHours = computed(() => confirmed.value && props.session?.kind === 'VIP' && auth.can('vip.delete_confirmed'))

const form = reactive({
  kind: 'CLASS' as SessionKind,
  campusId: null as number | null,
  classGroupId: null as number | null,
  vipPackageId: null as number | null,
  title: '',
  roomId: null as number | null,
  teacherId: null as number | null,
  date: today(),
  startTime: '10:00',
  endTime: '12:00',
  hours: 2,
  note: '',
  scope: 'one' as EditScope,
})
const hoursTouched = ref(false)
const pkg = ref<VipPackage | null>(null)
const saving = ref(false)
const result = ref<Plan>()
const timezone = ref(TZ)
const timeDisabled = computed(() => saving.value || confirmed.value)
function pickTime(start: string, end: string) {
  if (timeDisabled.value) return
  form.startTime = start
  form.endTime = end
}
const error = ref('')
const checking = ref(false)
const focus = ref('')
const repeat = ref(false)
const rule = reactive({ interval: 1, weekdays: [] as number[], mode: 'UNTIL' as Repeat['end']['mode'], until: '', count: 12,
  skipHolidays: true, excludeDates: [] as string[], includeDates: [] as string[], forceDates: [] as string[] })
const classEnd = ref('')
let roomPicked = false
let endTouched = false, daysTouched = false
const isSeries = computed(() => !!props.session?.seriesId && !confirmed.value && props.session.termSlot == null)
// 仅能调本人班课时，批量修改已有课次，不重建重复规则。
const canRepeat = computed(() => (!readOnly.value || !editing.value) && (form.kind !== 'CLASS' || canClass.value))
const repeating = computed(() => canRepeat.value && (isSeries.value ? form.scope === 'following' : repeat.value))
const timeInvalid = computed(() => !form.startTime || !form.endTime || form.endTime <= form.startTime)
const conflicts = computed(() => result.value?.items.flatMap(i => i.conflicts) ?? [])
const latestEnd = 23 * 60 + 45
const timeOpts = { start: '00:00', end: hm(latestEnd), step: '00:15' }
function defaults() {
  if (endTouched) return
  rule.mode = form.kind === 'VIP' ? 'HOURS' : 'UNTIL'
  rule.until = form.kind === 'CLASS' && classEnd.value >= form.date && classEnd.value >= today() ? classEnd.value : addDays(form.date, 84)
}
function resetDates() {
  rule.excludeDates = []
  rule.includeDates = []
  rule.forceDates = []
}
function changeStart(time: string) {
  const duration = Math.min(latestEnd, Math.max(15, Math.round(diffHours(form.startTime, form.endTime) * 60) || 60))
  const start = Math.round(diffHours('00:00', time) * 60)
  const end = Math.min(latestEnd, start + duration)
  pickTime(hm(end - duration), hm(end))
}
let initializing = false
/** 是否通知学员和老师：规则关闭、补录已结束的课、没有老师的占用都不会发通知，不显示 */
const canNotify = computed(() => !readOnly.value && useDict().rules?.scheduleNotice !== false && !confirmed.value
  && (repeating.value || form.scope !== 'one' || form.date >= today()) && (form.kind !== 'OTHER' || !!(form.teacherId || opened.teacherId)))
const notify = ref(true)
/** 打开时的内容：批量修改只提交真正改过的字段，不把这一节的特殊安排带给整组 */
let version: string | undefined
let checked = false
const opened = reactive({ ...form })
const rebuild = computed(() => repeating.value && needsRepeat(props.session?.series ?? null, rule, opened.date))
const originalTime = computed(() => form.scope !== 'one' && props.session?.detached && props.session.series || opened)
const timeChanged = computed(() => form.startTime !== originalTime.value.startTime || form.endTime !== originalTime.value.endTime)
const roomRequired = computed(() => useDict().rules?.sessionRoomRequired !== false && !confirmed.value && (
  !editing.value || rebuild.value || !!opened.roomId || form.date !== opened.date || timeChanged.value))

watch(visible, (v) => v && init(), { immediate: true })

async function init() {
  initializing = true
  notify.value = true
  timezone.value = props.session && 'campus' in props.session ? props.session.campus.timezone : TZ
  result.value = undefined
  classEnd.value = props.preset?.classEnd ?? ''
  hoursTouched.value = false
  pkg.value = null
  const s = props.session
  version = s?.updatedAt
  checked = !!(s?.checkInAt || s?.checkOutAt)
  const p = props.preset ?? {}
  roomPicked = !!p.roomId && !p.useClassRoom
  if (s) {
    const zone = 'campus' in s ? s.campus.timezone : TZ
    const start = dayjs(s.startAt).tz(zone)
    Object.assign(form, {
      kind: s.kind, campusId: s.campusId, classGroupId: s.classGroupId, vipPackageId: s.vipPackageId, title: s.title,
      roomId: s.roomId, teacherId: s.teacherId, date: start.format('YYYY-MM-DD'), startTime: start.format('HH:mm'), endTime: dayjs(s.endAt).tz(zone).format('HH:mm'),
      hours: s.hours, note: s.note ?? '', scope: 'one',
    })
    hoursTouched.value = Math.abs(s.hours - diffHours(form.startTime, form.endTime)) > 1e-6
  } else {
    Object.assign(form, {
      kind: readOnly.value ? (canClass.value && p.kind !== 'OTHER' ? 'CLASS' : 'OTHER') : p.kind ?? (p.vipPackageId || !canClass.value ? 'VIP' : 'CLASS'),
      campusId: p.campusId === undefined ? auth.me?.campusId ?? null : p.campusId,
      classGroupId: p.classGroupId ?? null, vipPackageId: p.vipPackageId ?? null, title: p.title ?? '',
      roomId: p.roomId ?? null, teacherId: ownOnly.value ? auth.me!.id : p.teacherId ?? null,
      date: p.date ?? today(), startTime: p.startTime ?? '10:00', endTime: p.endTime ?? hm(Math.min(1439, Math.round(diffHours('00:00', p.startTime ?? '10:00') * 60) + 120)),
      hours: 0, note: p.note ?? '', scope: 'one',
    })
    hoursTouched.value = p.hours != null
    form.hours = p.hours ?? diffHours(form.startTime, form.endTime)
  }
  Object.assign(opened, form)
  focus.value = form.date
  repeat.value = !s && !!p.repeat
  const prior = s?.series
  endTouched = daysTouched = !!prior
  Object.assign(rule, { interval: prior?.interval ?? 1, weekdays: prior?.weekdays.split(',').map(Number) ?? [dayjs(form.date).isoWeekday()],
    mode: 'UNTIL', until: prior && prior.endDate < form.date ? form.date : prior?.endDate ?? '', count: 12, skipHolidays: prior?.skipHolidays ?? true })
  resetDates()
  defaults()
  await nextTick()
  initializing = false
  refresh.value++
}

watch(() => [form.startTime, form.endTime], () => {
  if (!initializing && !hoursTouched.value && !confirmed.value) form.hours = diffHours(form.startTime, form.endTime)
})

function onClassPicked(c: ClassGroup | null) {
  classEnd.value = c ? fmtDay(c.endDate) : form.classGroupId && form.classGroupId === props.preset?.classGroupId ? props.preset.classEnd ?? '' : ''
  defaults()
  if (initializing || !c || editing.value) return
  if (form.campusId && form.campusId !== c.campusId) {
    form.roomId = null
    roomPicked = false
  }
  form.campusId = c.campusId
  if (!ownOnly.value && c.teacherId && (!form.teacherId || c.id !== props.preset?.classGroupId)) form.teacherId = c.teacherId
  if (!roomPicked) form.roomId = c.defaultRoomId ?? null
}
function onVipPicked(p: VipPackage | null) {
  pkg.value = p
  if (initializing || !p || editing.value) return
  form.campusId ??= p.student.campusId
  if (!form.teacherId && p.teachers.length === 1 && !ownOnly.value) form.teacherId = p.teachers[0].id
}

/** VIP 可用课时：编辑时把本节原课时加回 */
const available = computed(() => {
  if (!pkg.value) return null
  if (form.scope !== 'one' && result.value?.remaining != null) return Math.round((result.value.remaining + result.value.hours) * 100) / 100
  const back = editing.value && props.session?.status === 'SCHEDULED' ? props.session.hours : 0
  return Math.round((pkg.value.remaining + back) * 100) / 100
})
const hoursShort = computed(() => form.scope === 'one' && form.kind === 'VIP' && available.value != null && !confirmed.value && form.hours > available.value + 1e-6)


watch(() => form.date, date => {
  if (initializing) return
  focus.value = date
  if (!daysTouched) rule.weekdays = [dayjs(date).isoWeekday()]
  defaults()
})
watch(() => form.kind, kind => {
  if (initializing) return
  if (kind !== 'VIP' && rule.mode === 'HOURS') rule.mode = 'UNTIL'
  defaults()
})
watch(repeating, () => { focus.value = form.date })
watch(() => form.scope, scope => {
  if (scope !== 'one' && props.session) {
    const s = props.session
    form.date = dayjs(s.startAt).tz('campus' in s ? s.campus.timezone : TZ).format('YYYY-MM-DD')
  }
  // 单独改过时间的课次：改整组时以整组的时间为准
  const s = props.session, group = s?.detached && s.series
  if (group) {
    const [from, to] = scope === 'one' ? [group, opened] : [opened, group]
    if (form.startTime === from.startTime && form.endTime === from.endTime) Object.assign(form, { startTime: to.startTime, endTime: to.endTime })
  }
  focus.value = form.date
})
watch(() => [form.date, form.startTime, form.endTime, form.teacherId, form.roomId, form.kind, form.vipPackageId,
  form.campusId, form.classGroupId, form.scope, form.hours, repeating.value, rule.mode, rule.until, rule.count,
  rule.interval, rule.weekdays.join(), rule.skipHolidays], resetDates)
function toggleDay(n: number) {
  daysTouched = true
  rule.weekdays = rule.weekdays.includes(n) ? rule.weekdays.filter(x => x !== n) : [...rule.weekdays, n].sort()
}
const focusedConflict = computed(() => result.value?.items.find(i => i.date === focus.value && i.status === 'CONFLICT'))
const checkChanged = computed(() => !editing.value || form.roomId !== opened.roomId || form.teacherId !== opened.teacherId
  || form.date !== opened.date || form.startTime !== opened.startTime || form.endTime !== opened.endTime)
const forced = computed(() => result.value?.items.filter(i => i.status === 'CONFLICT' && i.included).length ?? 0)
function toggle(item: PlanItem) {
  focus.value = item.date
  if (item.status === 'CONFLICT') return
  resetDate(item.date)
  if (item.included) rule.excludeDates.push(item.date)
  else if (item.status === 'HOLIDAY') rule.includeDates.push(item.date)
}
function toggleForce(item: PlanItem) {
  if (!canEditAll.value || checking.value || saving.value) return
  resetDate(item.date)
  if (!item.included) rule.forceDates.push(item.date)
}
function resetDate(date: string) {
  for (const key of ['excludeDates', 'includeDates', 'forceDates'] as const) rule[key] = rule[key].filter(d => d !== date)
}
const input = computed<PlanInput>(() => ({
  ...form, roomId: form.roomId ?? null, teacherId: form.teacherId ?? null, sessionId: props.session?.id, focusDate: focus.value,
  title: form.kind === 'OTHER' || editing.value ? form.title.trim() || undefined : undefined,
  classGroupId: form.kind === 'CLASS' ? form.classGroupId : null, vipPackageId: form.kind === 'VIP' ? form.vipPackageId : null,
  hours: readOnly.value || form.kind === 'OTHER' || (form.scope !== 'one' && form.hours === opened.hours) ? undefined : form.hours, note: form.note.trim() || null,
  repeat: rebuild.value ? { interval: rule.interval, weekdays: rule.weekdays, skipHolidays: rule.skipHolidays,
    includeDates: rule.includeDates, excludeDates: rule.excludeDates, forceDates: rule.forceDates,
    end: rule.mode === 'UNTIL' ? { mode: rule.mode, date: rule.until } : rule.mode === 'COUNT' ? { mode: rule.mode, count: rule.count } : { mode: rule.mode } } : undefined,
}))
const refresh = ref(0)
watch([visible, input, refresh], ([open, body], _, invalidate) => {
  let stale = false
  checking.value = false
  error.value = ''
  if (!open || confirmed.value || initializing) return
  if (!form.date || timeInvalid.value || (body.repeat && !rule.weekdays.length) || (!form.campusId && !form.roomId && !body.classGroupId && !body.vipPackageId)) {
    result.value = undefined
    error.value = timeInvalid.value ? t('schedule.endTimeMustBeLaterThanStart') : body.repeat && !rule.weekdays.length ? t('schedule.pleaseSelectTheTeachingDays') : t('schedule.pleaseSelectACampus')
    return
  }
  if (body.repeat?.end.mode === 'HOURS' && !body.vipPackageId) {
    result.value = undefined
    error.value = t('schedule.pleaseSelectAVipLessonPackage')
    return
  }
  checking.value = true
  const timer = setTimeout(async () => {
    try {
      const data = await scheduleApi.plan(body)
      if (!stale) {
        result.value = data
        timezone.value = data.timezone
      }
    } catch (e) {
      if (!stale) { error.value = errorMessage(e); result.value = undefined }
    } finally { if (!stale) checking.value = false }
  }, 350)
  invalidate(() => { stale = true; clearTimeout(timer) })
})
const summary = computed(() => {
  const p = result.value
  if (!p?.endDate) return ''
  const days = rule.weekdays.map(n => weekdayLabel(n)).join(t('schedule.listSeparator'))
  return t(rule.interval === 1 ? 'schedule.weekSummary' : 'schedule.intervalSummary', {
    days, n: rule.interval, start: form.startTime, end: form.endTime, from: p.items.find(i => i.included)?.date, to: p.endDate, count: p.count,
  })
})
const hasChanges = computed(() => Object.values(result.value?.changes ?? {}).some(Boolean))
const disabled = computed(() => !confirmed.value && (checking.value || !result.value?.count || (result.value.remaining ?? 0) < 0))
function validate(): string | null {
  if (!form.campusId && !form.roomId) return t('schedule.pleaseSelectACampus')
  if (form.kind === 'CLASS' && !form.classGroupId) return t('schedule.pleaseSelectAGroupClass')
  if (form.kind === 'VIP' && !form.vipPackageId) return t('schedule.pleaseSelectAVipLessonPackage')
  if (form.kind === 'OTHER' && !form.title.trim()) return t('schedule.pleaseEnterTheBookingPurpose')
  if (roomRequired.value && !form.roomId) return t('schedule.pleaseSelectARoom')
  if (!form.date) return t('schedule.pleaseSelectADate')
  if (timeInvalid.value) return t('schedule.endTimeMustBeLaterThanStart')
  if (form.kind === 'VIP' && !(form.hours > 0)) return t('schedule.vipLessonHoursMustBeGreaterThan')
  if (hoursShort.value) return t('schedule.insufficientHoursHAvailable', { p0: available.value })
  return null
}

/** 改整组时去掉没动过的字段 */
function untouched() {
  const same = (...keys: (keyof typeof form)[]) => keys.every(k => form[k] === opened[k])
  const drop: Partial<Record<keyof typeof form, undefined>> = {}
  if (form.scope !== 'one' && same('note')) drop.note = undefined
  if (form.scope !== 'one' && !rebuild.value) {
    if (!timeChanged.value) drop.startTime = drop.endTime = undefined
    for (const k of ['teacherId', 'roomId'] as const) if (same(k)) drop[k] = undefined
  }
  return drop
}

async function save(force = false) {
  const err = validate()
  if (err) return ElMessage.warning(err)
  const clearCheckin = checked && form.scope === 'one' && !repeating.value && (form.teacherId !== opened.teacherId || form.date !== opened.date)
  if (clearCheckin) {
    try { await ElMessageBox.confirm(t('schedule.clearForMove'), t('schedule.notice'), { type: 'warning' }) }
    catch { return }
  }
  saving.value = true
  try {
    const body = { ...input.value, expected: result.value?.items.filter(i => i.included).map(i => i.date), force, notify: !readOnly.value && notify.value }
    if (!props.session) await scheduleApi.create(body)
    else if (confirmed.value) await scheduleApi.update(props.session.id, { updatedAt: version, note: body.note, hours: canFixConfirmedHours.value ? form.hours : undefined, scope: 'one' })
    else await scheduleApi.update(props.session.id, { ...body, ...untouched(), updatedAt: version, clearCheckin, title: form.scope === 'one' ? body.title || undefined : undefined,
      hours: body.hours ?? undefined, date: form.scope === 'one' ? form.date : undefined })
    ElMessage.success(t('common.saved'))
    visible.value = false
    emit('saved')
  } catch (e) {
    const clash = conflictDetails(e)
    if (clash) { refresh.value++; ElMessage.warning(clash.details ? t('schedule.justTaken') : clash.message) }
    else ElMessage.error(errorMessage(e))
  } finally { saving.value = false }
}
const title = computed(() => (editing.value ? (confirmed.value ? t('schedule.sessionNotes') : t('schedule.editSession')) : t('schedule.newSession')))
</script>

<template>
  <el-dialog v-model="visible" destroy-on-close :title="title" :width="width" :close-on-click-modal="false" append-to-body class="session-dialog" top="5vh">
    <el-alert v-if="confirmed" type="info" :closable="false" show-icon class="mb">
      {{ t(canFixConfirmedHours ? 'schedule.confirmedHoursHint' : 'schedule.confirmedNoteHint') }}
    </el-alert>
    <div class="layout">
    <main>
    <el-form label-position="top" :disabled="saving">
      <div v-if="editing && session" class="mb identity">{{ session.kind === 'CLASS' ? t('schedule.groupClass') : session.kind === 'VIP' ? 'VIP' : t('schedule.otherBooking') }} · {{ 'campus' in session ? session.campus.name : '' }} {{ session.classGroup?.name || session.vipPackage?.name }}</div>
      <div v-else class="pair">
      <el-form-item :label="t('schedule.type')">
        <el-radio-group class="kinds" v-model="form.kind" :disabled="editing">
          <el-radio-button v-if="canClass || form.kind === 'CLASS'" value="CLASS" :disabled="!canClass">{{ t('schedule.groupClass') }}</el-radio-button>
          <el-radio-button v-if="!readOnly" value="VIP">VIP</el-radio-button>
          <el-radio-button value="OTHER">{{ t('schedule.otherBooking') }}</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <el-form-item :label="t('common.campus')">
        <CampusSelect v-model="form.campusId" @update:model-value="form.roomId = form.classGroupId = null; roomPicked = false" :clearable="false" :placeholder="t('schedule.selectCampus')" :disabled="editing" style="width: 100%" />
      </el-form-item>
      </div>
      <el-form-item v-if="form.kind === 'CLASS' && !editing" :label="t('schedule.groupClass')" required>
        <ClassSelect
          v-model="form.classGroupId"
          :campus-id="editing ? null : form.campusId"
          :disabled="editing"
          :include-finished="editing"
          @picked="onClassPicked"
        />
      </el-form-item>
      <el-form-item v-if="form.kind === 'VIP'" :label="t('schedule.lessonPackage')" required>
        <VipSelect v-model="form.vipPackageId" :disabled="editing" @picked="onVipPicked" />
        <div v-if="pkg" class="muted pkg-line">
          {{ t('schedule.packageHoursSummary', { p0: pkg.totalHours, p1: pkg.usedHours, p2: pkg.pendingHours, p3: available }) }}
        </div>
      </el-form-item>
      <el-form-item v-if="form.kind === 'OTHER' || editing" :label="form.kind === 'OTHER' ? t('schedule.bookingPurpose') : t('schedule.title')"
        :required="form.kind === 'OTHER'">
        <el-input
          v-model="form.title"
          :disabled="confirmed || form.scope !== 'one'"
          maxlength="100"
          :placeholder="form.kind === 'OTHER' ? t('schedule.eGTeachingStaffMeetingMockInterview') : t('schedule.defaultsToClassNameVipStudentName')"
        />
      </el-form-item>
      <div class="pair">
      <el-form-item :label="t('schedule.teacher')">
        <UserSelect v-model="form.teacherId" identity="TEACHER" :disabled="ownOnly || confirmed" style="width: 100%" />
      </el-form-item>
      <el-form-item :label="t('schedule.room')" :required="roomRequired">
        <RoomSelect :availability="checking ? undefined : result?.rooms" v-model="form.roomId" :campus-id="form.campusId" :vip-only="form.kind === 'VIP'" :disabled="confirmed" style="width: 100%" @update:model-value="roomPicked = !!$event" />
      </el-form-item>
      </div>
      <el-form-item v-if="isSeries && !readOnly" :label="t('schedule.applyTo')">
        <el-radio-group class="scopes" v-model="form.scope">
          <el-radio value="one">{{ t('schedule.thisSessionOnly') }}</el-radio>
          <el-radio value="following">{{ t('schedule.thisAndFollowingSessions') }}</el-radio>
          <el-radio value="all">{{ t('schedule.allSessionsInThisSeries') }}</el-radio>
        </el-radio-group>
      </el-form-item>
      <el-form-item :label="t('schedule.time')">
        <div class="when">
          <el-date-picker v-model="form.date" value-format="YYYY-MM-DD" :clearable="false" :disabled="confirmed || form.scope !== 'one'" :aria-label="t('schedule.date')" />
          <el-time-select :model-value="form.startTime" v-bind="timeOpts" :disabled="timeDisabled" :clearable="false" :placeholder="t('schedule.start')" @update:model-value="changeStart" />
          –
          <el-time-select v-model="form.endTime" v-bind="timeOpts" :min-time="form.startTime" :disabled="timeDisabled" :clearable="false" :placeholder="t('schedule.end')" />
          <el-button v-if="canRepeat && (!session || (session.status === 'SCHEDULED' && !session.seriesId && session.termSlot == null))" icon="Refresh" :type="repeat ? 'primary' : 'default'" :plain="repeat" :aria-pressed="repeat" @click="repeat = !repeat">{{ t('schedule.repeat') }}</el-button>
        </div>
        <small v-if="timezone !== TZ" class="muted pkg-line">{{ timezone }}</small>
      </el-form-item>
      <section v-if="repeating" class="rule" :lang="locale">
        <i18n-t keypath="schedule.interval" scope="global" tag="label">
          <template #n><el-input-number v-model="rule.interval" size="small" :min="1" :max="8" controls-position="right" /></template>
        </i18n-t>
        <div class="days">
          <button v-for="n in 7" :key="n" type="button" :aria-pressed="rule.weekdays.includes(n)" :disabled="saving" @click="toggleDay(n)">{{ weekdayLabel(n, true) }}</button>
        </div>
        <label>{{ t('schedule.end') }}
          <el-select v-model="rule.mode" :class="{ hours: rule.mode === 'HOURS' }" size="small" @change="endTouched = true">
            <el-option value="UNTIL" :label="t('schedule.until')" />
            <el-option value="COUNT" :label="t('schedule.countEnd')" />
            <el-option v-if="form.kind === 'VIP'" value="HOURS" :label="t('schedule.useHours')" />
          </el-select>
          <el-date-picker v-if="rule.mode === 'UNTIL'" v-model="rule.until" size="small" value-format="YYYY-MM-DD" :clearable="false" @change="endTouched = true" />
          <el-input-number v-else-if="rule.mode === 'COUNT'" v-model="rule.count" :min="1" :max="200" size="small" controls-position="right" @change="endTouched = true" />
        </label>
        <el-checkbox v-model="rule.skipHolidays" size="small">{{ t('schedule.skipHolidays') }}</el-checkbox>
        <div v-if="rebuild && summary" class="summary" :class="{ checking }">{{ summary }}</div>
      </section>
      <el-form-item class="hours-row" v-if="!readOnly && form.kind !== 'OTHER'" :label="form.kind === 'VIP' ? t('schedule.hoursToDeduct') : t('schedule.lessonHours')">
        <el-input-number
          v-model="form.hours"
          :min="0"
          :max="12"
          :step="0.5"
          :precision="2"
          :disabled="confirmed && !canFixConfirmedHours"
          @change="hoursTouched = true"
        />
        <span v-if="form.kind === 'VIP' && !confirmed" class="muted duration">{{ t('schedule.vipDurationHint') }}</span>
      </el-form-item>
      <el-form-item :label="t('common.remark')">
        <el-input v-model="form.note" type="textarea" :rows="2" maxlength="1000" />
      </el-form-item>
    </el-form>

    <el-alert v-if="error" type="error" :closable="false" :title="error" />
    <div v-else-if="result" :class="{ checking }">
      <el-alert v-if="result.expiryWarning" type="warning" show-icon :closable="false"
        :title="t('schedule.afterExpiry', { until: result.expiryWarning.until, n: result.expiryWarning.dates.length,
          dates: result.expiryWarning.dates.slice(0, 3).join(t('schedule.listSeparator')) + (result.expiryWarning.dates.length > 3 ? '…' : '') })" />
      <template v-if="rebuild">
        <b>{{ t('schedule.planTotals', { n: result.count, holidays: result.items.filter(i => !i.included && i.status === 'HOLIDAY').length,
          conflicts: result.items.filter(i => !i.included && i.status === 'CONFLICT').length }) }}</b>
        <b v-if="forced" class="text-danger"> · {{ t('schedule.forcedCount', { n: forced }) }}</b>
        <div v-if="result.remaining != null" :class="{ 'text-danger': result.remaining < 0 }">{{ t('schedule.hourTotals', { used: result.hours, left: result.remaining }) }}</div>
        <div v-if="result.short != null" class="text-danger">{{ t('schedule.shortCount', { n: result.short }) }}</div>
        <div v-if="hasChanges" class="muted">{{ t('schedule.changes', result.changes!) }}</div>
        <div class="grid">
          <button v-for="i in result.items" :key="i.date" type="button" :class="[i.status, { included: i.included, focused: focus === i.date }]"
            :aria-pressed="i.status === 'CONFLICT' ? undefined : i.included" :disabled="saving || checking" @click="toggle(i)" :title="i.date + ' ' + i.conflicts.map(c => c.hidden ? t('schedule.occupied') : c.title).join(t('schedule.listSeparator'))">
            {{ i.included ? '✓' : '' }} {{ i.date.slice(5) }}
            <small>{{ i.status === 'HOLIDAY' ? t('schedule.holiday') : weekdayLabel(i.weekday) }}</small>
          </button>
        </div>
        <div v-if="focusedConflict" class="focus-detail">
          <b>{{ focusedConflict.date }}</b>
          <el-button v-if="canEditAll" type="warning" plain :disabled="checking || saving" @click="toggleForce(focusedConflict)">{{ t(focusedConflict.included ? 'schedule.undoForce' : 'schedule.forceOne') }}</el-button>
          <ConflictList :items="focusedConflict.conflicts" :timezone="result.timezone" compact />
        </div>
      </template>
      <div v-else-if="result.remaining != null && result.remaining < 0" class="text-danger">{{ t('schedule.insufficientHoursHAvailable', { p0: Math.round((result.remaining + result.hours) * 100) / 100 }) }}</div>
      <div v-else-if="!conflicts.length && checkChanged && (form.roomId || form.teacherId || form.vipPackageId)" class="ok">{{ t('schedule.roomTeacherStudentAreAllAvailableIn') }}</div>
      <div v-if="!rebuild && hasChanges && form.scope !== 'one'">{{ t('schedule.changes', result.changes!) }}</div>
      <details v-if="result.retained?.length">
        <summary>{{ t('schedule.retained', { n: result.retained.length }) }}</summary>
        <div v-for="(item, i) in result.retained" :key="i">{{ item.date }} · {{ t('schedule.keepReason.' + item.reason) }}</div>
      </details>
      <div v-if="conflicts.length && !(rebuild && focusedConflict)" class="clashes"><ConflictList :items="conflicts" :timezone="result.timezone" compact /></div>
    </div>
    </main>
    <DayTimeline :date="focus" :timezone="timezone" :busy="result?.day.date === focus ? result.day.busy : undefined"
      :start="form.startTime" :end="form.endTime" :checking="checking" :disabled="timeDisabled || !visible" @pick="pickTime" />
    </div>
    <template #footer>
      <el-checkbox v-if="canNotify" v-model="notify" class="notify">{{ t(form.kind === 'OTHER' ? 'schedule.notifyTeacher' : 'schedule.notifyPeople') }}</el-checkbox>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button v-if="!rebuild && conflicts.length && canEditAll" type="warning" :loading="saving" :disabled="disabled" @click="save(true)">{{ t('schedule.saveAnyway') }}</el-button>
      <el-button type="primary" :loading="saving || checking" :disabled="disabled || (!rebuild && !!conflicts.length)" @click="save()">{{ rebuild && !editing ? t('schedule.generateCount', { n: result?.count ?? 0 }) : !editing && form.kind === 'VIP' ? t('schedule.bookOne') + ' · ' + form.hours + 'h' : t('common.save') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.notify { float:left }
.layout { display:flex; gap:18px; align-items:flex-start }
main { flex:1; min-width:0 }
.identity { overflow-wrap:anywhere }
.pair { display:grid; grid-template-columns:3fr 2fr; gap:0 16px }
.pair > * { min-width:0 }
.mb,.rule,.el-form-item { margin-bottom:12px }
.el-form-item :deep(.el-form-item__label) { margin-bottom:4px; line-height:20px }
.kinds { align-items:stretch; flex-wrap:nowrap; width:100% }
.kinds :deep(.el-radio-button) { flex:auto; min-width:0 }
.kinds :deep(.el-radio-button__inner) { display:flex; align-items:center; justify-content:center; height:100%; width:100%; padding-inline:6px; white-space:normal; overflow-wrap:anywhere; line-height:16px; padding-block:7px }
.scopes { gap:4px 16px }
.scopes :deep(.el-radio) { margin:0; height:auto; min-height:28px; white-space:normal }
.scopes :deep(.el-radio__label) { line-height:1.4 }
.pkg-line { width:100%; line-height:1.6 }
.hours-row :deep(.el-form-item__content) { gap:4px 8px }
.duration { flex:1 1 140px; line-height:1.5 }
.when,.rule,.rule label,.days { display:flex; align-items:center; gap:6px; flex-wrap:wrap }
.when { width:100% }
.when :deep(.el-date-editor) { width:150px; flex:1.5 0 140px }
.when .el-select { flex:1 0 104px; min-width:0 }
.rule { padding:6px 4px; gap:4px; background:var(--el-fill-color-light); border-radius:8px; font-size:13px }
.rule .el-select { width:108px }
.rule:lang(zh-CN) .el-select:not(.hours) { width:78px }
.rule .el-select.hours { width:155px }
.rule label { gap:3px; min-width:0 }
.rule .el-input-number { width:56px }
.rule :deep(.el-date-editor) { width:128px }
.days { gap:2px }
button { font:inherit; border-radius:5px; cursor:pointer; border:1px solid transparent }
.days button { min-width:23px; height:24px; padding:2px; background:white; color:var(--el-text-color-regular) }
.days button[aria-pressed=true] { background:var(--el-color-primary); color:white }
.summary { width:100%; color:var(--el-color-primary) }
.grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(72px,1fr)); gap:5px; padding:4px; margin-top:6px; max-height:155px; overflow:auto }
.grid button { background:#f1f5f9; color:#64748b; padding:4px 1px; font-size:12px }
.focus-detail { margin-top:8px; overflow-wrap:anywhere }
.focus-detail .el-button { margin:4px; min-height:44px }
.grid button { min-height:44px }
.grid small { display:block }
.grid .OK:not(.included) { text-decoration:line-through }
.grid .included,.ok { color:#047857; background:#dcfce7 }
.grid .CONFLICT { color:#b91c1c; background:#fee2e2 }
.grid .CONFLICT.included { color:#92400e; background:#fef3c7 }
.grid .focused { outline:2px solid var(--el-color-primary) }
.ok { padding:8px; border-radius:6px }
.clashes { margin-top:6px; max-height:108px; overflow:auto }
.checking { opacity:.75; transition:opacity .15s }
@media(max-width:767px) { .when,.rule { gap:8px } .rule { padding:10px } .days { width:100%; justify-content:space-between } .days button { flex:1; min-width:0; height:38px } .rule label { flex-wrap:wrap } }
@media(max-width:600px) { .when :deep(.el-date-editor) { flex-basis:100%; height:auto } .pair { grid-template-columns:1fr } }
</style>
