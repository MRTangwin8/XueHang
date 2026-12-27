<script setup lang="ts">
import { HOME_SECTIONS, PORTAL_MODULES, PRINT_TYPE_LABEL } from '@/utils/portal'
import { useVersion, versionText } from '@/utils/version'
import { groups, fieldLabel } from '../ruleGroups'
import { useRoute, useRouter } from 'vue-router'
import { currencyName, money } from '@/utils/format'
import { computed, nextTick, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useDict } from '@/stores/dict'
import { dayjs, timezoneOptions, TZ } from '@/utils/time'
import { rulesApi, type EditableDict, type ExtendedRules } from '../api'

const { t } = useI18n()
const dict = useDict()
const loading = ref(false)
const saving = ref(false)
const route = useRoute()
const router = useRouter()
const active = ref('vip')
const defaults = ref<ExtendedRules | null>(null)
const form = reactive<ExtendedRules>({} as ExtendedRules)
const timezones = timezoneOptions()
const baseline = shallowRef({ timezone: TZ } as ExtendedRules)
const changed = computed(() => defaults.value ? (Object.keys(form) as (keyof ExtendedRules)[])
  .filter(k => JSON.stringify(form[k]) !== JSON.stringify(baseline.value[k])) : [])
const dirtyFields = computed(() => new Set<string>(changed.value))
const failed = ref(false)
watch([() => route.query.tab, () => route.query.field, () => !!defaults.value], async () => {
  const group = groups.find(g => g.name === route.query.tab)
  active.value = group?.name ?? (route.query.tab === 'dicts' ? 'dicts' : 'vip')
  const field = group?.fields.find(k => k === route.query.field)
  if (!field || !defaults.value) return
  await nextTick()
  const item = document.getElementById(`rule-${field}`)
  item?.scrollIntoView({ block: 'center' })
  item?.animate([{ borderColor: 'var(--xh-primary)' }, { borderColor: 'var(--xh-border)' }], 2400)
}, { immediate: true })
function changeTab(tab: string | number) {
  router.replace({ query: { ...route.query, tab: String(tab), field: undefined } })
}
const dicts = ref<(EditableDict & { savedValues: string[]; newValue: string })[]>([])
const months = Array.from({ length: 12 }, (_, i) => i + 1)

const specs: Record<string, { min?: number; max?: number; kind?: string }> = {
  timezone: { kind: 'timezone' },
  intakeEnabled:{kind:'switch'}, intakeLinkDays:{min:1,max:365}, intakeUploadMB:{min:1,max:100}, intakeDailyUploads:{min:1,max:1000}, intakeCoeMonths:{min:1,max:60},
  intakeDocRemindDays:{min:0,max:365}, intakeTuitionRemindDays:{min:0,max:365}, intakeCoeExpireRemindDays:{min:0,max:365}, intakeArrivalRemindDays:{min:0,max:365}, intakeRetentionMonths:{min:1,max:120},
  vipAutoConfirmEnabled: { kind: 'switch' }, vipAutoConfirmHours: { min: 1, max: 720 }, vipStudentConfirm: { kind: 'switch' },
  interviewCancelLockHours: { min: 0, max: 168 }, interviewConfirmText: { kind: 'text' }, documentEditHours: { min: 0, max: 720 },
  documentMaxEdits: { min: 0, max: 10 }, documentReturnDays: { min: 1, max: 60 }, documentRulesText: { kind: 'text' },
  printPriceBW: { min: 0, max: 100000 }, printPriceColor: { min: 0, max: 100000 }, printCutoff: { kind: 'time' },
  printReadyTime: { kind: 'time' }, printGuideText: { kind: 'text' }, maxAdmissions: { min: 1, max: 20 },
  boardStartHour: { min: 0, max: 23 }, boardEndHour: { min: 1, max: 24 },
  customerRecycleEnabled: { kind: 'switch' }, customerRecycleDays: { min: 1, max: 365 }, studentNoPrefix: { kind: 'prefix' },
  orderNoPrefix: { kind: 'prefix' }, uploadMaxMB: { min: 1, max: 100 },
  loginMaxFailures: { min: 3, max: 20 }, loginIpMaxFailures: { min: 5, max: 200 }, loginLockMinutes: { min: 1, max: 1440 },
  sessionDays: { min: 1, max: 30 },
  printCurrency: { kind: 'currency' }, wageCurrency: { kind: 'currency' }, readOnlyCanSchedule: { kind: 'switch' },
  portalHomeSections: { kind: 'sections' }, portalWelcomeTitle: { kind: 'line', max: 60 }, portalWelcomeText: { kind: 'line', max: 200 }, portalHomeShowFiles: { kind: 'switch' }, portalQuizPractice: { kind: 'switch' },
  portalModules: { kind: 'checks' }, printFileTypes: { kind: 'checks' }, portalGradeShowRank: { kind: 'switch' }, portalGradeShowAverage: { kind: 'switch' },
  portalGradeShowBest: { kind: 'switch' }, timetableExportTitle: { kind: 'line', max: 60 }, timetableExportFooter: { kind: 'line', max: 120 },
  timetableExportShowTeacher: { kind: 'switch' }, timetableExportShowRoom: { kind: 'switch' },
  classAutoExtendWeeks: { min: 0, max: 26 }, scheduleNotice: { kind: 'switch' }, lessonRemindHours: { min: 0, max: 72 }, calendarFeedEnabled: { kind: 'switch' },
  loginLockEnabled: { kind: 'switch' }, vipRecordRequired: { kind: 'switch' }, sessionRoomRequired: { kind: 'switch' }, teacherCheckIn: { kind: 'switch' },
  studentCheckIn: { kind: 'switch' }, studentCheckInLateMinutes: { min: 0, max: 120 }, studentCheckInIps: { kind: 'line', max: 1000 },
  makeupStatuses: { kind: 'checks' }, makeupDays: { min: 1, max: 90 },
  residenceEnabled:{kind:'switch'}, residencePortal:{kind:'switch'}, residenceRemindDays:{kind:'days'}, residenceUnitMinutes:{min:1,max:240},
  residenceLeaveCounts:{kind:'switch'}, residenceLateRule:{min:0,max:100}, residenceIncludeVip:{kind:'switch'}, residenceThreshold:{min:0,max:100}, residenceLowMonths:{min:1,max:36},
  workHoursEnabled:{kind:'switch'}, workHoursWeekly:{min:1,max:80}, workHoursDaily:{min:1,max:24}, workHoursReport:{kind:'switch'},
  lessonHoursYear:{min:1,max:5000}, lessonHoursWeeks:{min:1,max:53}, lessonHoursWeekly:{min:1,max:80}, lessonBreakMinutes:{min:0,max:60},
  billingEnabled:{kind:'switch'}, billingPortal:{kind:'switch'}, billingRemindBefore:{min:0,max:60}, billingRemindLate:{min:0,max:60},
  logKeepMonths:{min:0,max:120}, noticeKeepMonths:{min:0,max:120},
  guardianEnabled:{kind:'switch'}, guardianMinorCanOptOut:{kind:'switch'}, guardianLinkDays:{min:1,max:365},
  graduatePortal:{kind:'switch'}, examEligibilityRate:{min:0,max:100}, examLateRule:{min:0,max:100},
  diplomaLabel:{kind:'line',max:50}, diplomaNoFormat:{kind:'line',max:80}, certificateNoFormat:{kind:'line',max:80},
  academicEnabled: { kind: 'switch' }, academicCreditCap: { min: 0, max: 200 },
  alertEnabled: { kind: 'switch' }, alertAbsenceStreak: { min: 2, max: 10 }, alertOverdueCount: { min: 1, max: 20 }, alertLowRate: { min: 0, max: 100 },
  alertLowRateMin: { min: 1, max: 50 }, alertWindowDays: { min: 7, max: 120 },
}
/** 跟随开关禁用的字段 */
const disabledBy = (key: string) =>
  (key === 'vipAutoConfirmHours' && !form.vipAutoConfirmEnabled) || (key === 'customerRecycleDays' && !form.customerRecycleEnabled)
  || (['studentCheckInLateMinutes', 'studentCheckInIps'].includes(key) && !form.studentCheckIn)
  || (key.startsWith('alert') && key !== 'alertEnabled' && !form.alertEnabled)
  || (key === 'alertLowRateMin' && !form.alertLowRate)

const defaultText = (key: string) => {
  if (specs[key]?.kind === 'currency') return currencyName(String(defaults.value?.[key as keyof ExtendedRules] ?? 'JPY'))
  const value = defaults.value?.[key as keyof ExtendedRules]
  if (specs[key]?.kind === 'sections') return (value as unknown as string[] | undefined ?? []).map((v) => t(sectionTitle(v))).join(' → ')
  if (specs[key]?.kind === 'checks') return ((value as unknown as string[] | undefined) ?? []).map((v) => checkLabel(key, v)).join(' / ')
  if (key === 'residenceRemindDays' && Array.isArray(value)) return value.join(', ')
  if (Array.isArray(value)) return value.map((m) => t('system.rules.month', { n: m })).join(', ')
  if (typeof value === 'boolean') return t(value ? 'common.yes' : 'common.no')
  if (value === '' && key === 'studentCheckInIps') return t('system.rules.noIpLimit')
  if (value === '') return t('system.rules.useLocalizedDefault')
  return String(value ?? '')
}

/** 学生端首页板块：已开启的按顺序排在前面，可上下移动；关闭的排在后面 */
const sectionTitle = (k: string) => HOME_SECTIONS.find((s) => s.key === k)?.title ?? k
const homeOn = (k: string) => (form.portalHomeSections ?? []).includes(k)
const homeEnabledCount = computed(() => (form.portalHomeSections ?? []).length)
const homeOrder = computed(() => [...(form.portalHomeSections ?? []), ...HOME_SECTIONS.map((s) => s.key).filter((k) => !homeOn(k))])
function toggleHome(k: string, on: boolean) {
  const cur = [...(form.portalHomeSections ?? [])]
  form.portalHomeSections = on ? [...cur, k] : cur.filter((x) => x !== k)
}
function moveHome(k: string, step: number) {
  const list = [...(form.portalHomeSections ?? [])]
  const i = list.indexOf(k)
  const j = i + step
  if (i < 0 || j < 0 || j >= list.length) return
  ;[list[i], list[j]] = [list[j], list[i]]
  form.portalHomeSections = list
}

/** 多选项规则：学生端功能、打印文件类型 */
const PORTAL_TITLES: Record<string, string> = {
  admissions: 'admission.mine',
  timetable: 'schedule.menu.myTimetable', course: 'course.menu.portal', homework: 'homework.menu.portal', grades: 'grades.menu.myGrades', quiz: 'quiz.menu.portal', survey: 'survey.menu.portal', reports: 'report.menu.portal', vip: 'schedule.menu.myHours',
  interviews: 'service.text.consultationBookings', documents: 'service.text.documentRevision', prints: 'service.text.printing', applications: 'application.menu.portal',
}
const MAKEUP_STATUSES = ['ABSENT', 'LEAVE', 'LATE', 'EARLY_LEAVE'] as const
const checkOptions = (key: string): string[] =>
  key === 'portalModules' ? [...PORTAL_MODULES] : key === 'makeupStatuses' ? [...MAKEUP_STATUSES] : Object.keys(PRINT_TYPE_LABEL)
const checkLabel = (key: string, v: string) =>
  key === 'portalModules' ? t(PORTAL_TITLES[v] ?? v) : key === 'makeupStatuses' ? dict.label('attendanceStatuses', v) : PRINT_TYPE_LABEL[v] ?? v

/** 提示文字里要原样显示的占位符（否则会被 i18n 当成变量吃掉） */
const PLACEHOLDERS = { name: '{name}', studentNo: '{studentNo}', from: '{from}', to: '{to}', site: '{site}' }

const customDefault = (key: string) => {
  const map: Record<string, string> = {
    documentRulesText: 'system.rules.defaultDocumentText', printGuideText: 'system.rules.defaultPrintText',
    interviewConfirmText: 'system.rules.defaultInterviewText',
  }
  return t(map[key], ruleParams.value)
}

const ruleParams = computed(() => ({
  hours: form.documentEditHours, days: form.documentReturnDays, times: form.documentMaxEdits,
  bw: money(form.printPriceBW, form.printCurrency), color: money(form.printPriceColor, form.printCurrency), cutoff: form.printCutoff, ready: form.printReadyTime,
  cancelHours: form.interviewCancelLockHours,
}))

const currentYear = computed(() => dayjs().tz(form.timezone || TZ).year())
const numberPreview = (key: string) => key === 'studentNoPrefix'
  ? `${form.studentNoPrefix}${currentYear.value}001`
  : `${form.orderNoPrefix}${currentYear.value}000001`
const updatePrefix = (key: 'studentNoPrefix' | 'orderNoPrefix', value: string) => {
  form[key] = value.replace(/[^A-Za-z0-9-]/g, '').slice(0, 10)
}

async function load() {
  loading.value = true
  failed.value = false
  try {
    const [rules, editable] = await Promise.all([rulesApi.get(), rulesApi.dicts()])
    Object.assign(form, structuredClone(rules.rules))
    baseline.value = rules.rules
    defaults.value = rules.defaults
    dicts.value = editable.map((item) => ({ ...item, savedValues: [...item.values], newValue: '' }))
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

async function confirmTimezone(to: string) {
  const from = baseline.value.timezone
  if (from === to) return true
  const message = `${t('system.rules.timezoneHint')} ${t('system.rules.timezoneConfirm', { from, to })}`
  return ElMessageBox.confirm(message, t('system.rules.confirmTitle'), { type: 'warning' })
    .then(() => true, () => false)
}

async function saveRules() {
  if (!changed.value.length || saving.value || active.value === 'dicts') return
  if (form.boardEndHour <= form.boardStartHour) return ElMessage.warning(t('system.rules.boardRangeError'))
  if (!(form as unknown as { makeupStatuses?: string[] }).makeupStatuses?.length) return ElMessage.warning(t('makeup.rules.makeupStatusesRequired'))
  if (!await confirmTimezone(form.timezone)) return
  saving.value = true
  try {
    const keys = changed.value
    const pick = (source: ExtendedRules) => Object.fromEntries(keys.map(k => [k, source[k]]))
    const result = await rulesApi.save(pick(form), pick(baseline.value))
    baseline.value = result.rules
    Object.assign(form, structuredClone(result.rules))
    defaults.value = result.defaults
    await dict.load(true)
    ElMessage.success(t('system.ux.rulesSaved', { n: keys.length }))
  } finally {
    saving.value = false
  }
}

async function resetRules() {
  if (!defaults.value) return
  await ElMessageBox.confirm(t('system.rules.resetAllConfirm'), t('system.rules.confirmTitle'), { type: 'warning' })
  if (!await confirmTimezone(defaults.value.timezone)) return
  saving.value = true
  try {
    const result = await rulesApi.reset(baseline.value)
    baseline.value = result.rules
    Object.assign(form, structuredClone(result.rules))
    defaults.value = result.defaults
    await dict.load(true)
    ElMessage.success(t('system.rules.resetDone'))
  } finally {
    saving.value = false
  }
}

function addValue(item: (typeof dicts.value)[number]) {
  const value = item.newValue.trim()
  if (!value) return
  if (item.values.includes(value)) return ElMessage.warning(t('system.rules.duplicateValue'))
  item.values.push(value)
  item.newValue = ''
}

function removeNew(item: (typeof dicts.value)[number], value: string) {
  item.values = item.values.filter((v) => v !== value)
}

function toggleHidden(item: (typeof dicts.value)[number], value: string) {
  item.hidden = item.hidden.includes(value) ? item.hidden.filter((v) => v !== value) : [...item.hidden, value]
}

async function saveDict(item: (typeof dicts.value)[number]) {
  if (item.hidden.length >= item.values.length) return ElMessage.warning(t('system.rules.keepOneVisible'))
  const saved = await rulesApi.saveDict(item.key, item.values, item.hidden, item.version)
  const current = saved.find(d => d.key === item.key)!
  Object.assign(item, current, { savedValues: [...current.values] })
  await dict.load(true)
  ElMessage.success(t('system.rules.dictSaved'))
}

async function resetDict(item: (typeof dicts.value)[number]) {
  await ElMessageBox.confirm(t('system.rules.resetDictConfirm'), t('system.rules.confirmTitle'), { type: 'warning' })
  const saved = await rulesApi.resetDict(item.key, item.version)
  const current = saved.find(d => d.key === item.key)!
  Object.assign(item, current, { savedValues: [...current.values], newValue: '' })
  await dict.load(true)
  ElMessage.success(t('system.rules.resetDone'))
}

onMounted(load)
const version = useVersion()
</script>

<template>
  <div v-loading="loading" class="page rules-page">
    <el-empty v-if="failed" :description="t('system.ux.failed')"><el-button @click="load">{{ t('common.refresh') }}</el-button></el-empty>
    <div v-if="defaults" class="page-card" :inert="saving">
      <el-alert :title="t('system.rules.immediateHint')" type="info" :closable="false" show-icon />
      <p v-if="version" class="ver-line">{{ t('system.rules.versionLabel') }}：{{ versionText(version) }}<template v-if="version.builtAt"> · {{ version.builtAt }}</template></p>
      <el-button v-if="active !== 'dicts'" link class="reset-rules" @click="resetRules">{{ t('system.ux.resetRules') }}</el-button>
      <el-tabs v-model="active" class="rules-tabs" @tab-change="changeTab">
          <el-tab-pane
            v-for="group in groups"
            :key="group.name"
            :name="group.name"
            :label="t(`system.rules.groups.${group.name}`)"
          >
          <template #label><span :class="{ dirty: group.fields.some(k => dirtyFields.has(k)) }">{{ t(`system.rules.groups.${group.name}`) }}</span></template>
          <el-alert v-if="group.name === 'intake'" :title="t('intake.hint')" :closable="false" show-icon />
          <el-alert v-if="group.name === 'login'" :title="t('system.rules.newLoginHint')" type="warning" :closable="false" show-icon />
          <el-alert v-if="group.name === 'guardian' || group.name === 'residence'" :title="t('res.' + group.name + 'Hint')" :closable="false" show-icon />
          <div class="rule-grid">
            <div v-for="key in group.fields" :id="`rule-${key}`" :key="key" class="rule-item">
              <div class="rule-label">{{ t(fieldLabel(key)) }}</div>
              <el-switch v-if="specs[key].kind === 'switch'" v-model="(form as any)[key]" />
              <el-select v-else-if="key === 'timezone'" v-model="form.timezone" filterable>
                <el-option v-for="zone in timezones" :key="zone" :label="zone" :value="zone" />
              </el-select>
              <el-select v-else-if="key === 'residenceRemindDays'" v-model="form.residenceRemindDays" multiple filterable allow-create default-first-option :multiple-limit="12">
                <el-option v-for="n in [7,14,30,60,90,120,180]" :key="n" :value="n" :label="String(n)" />
              </el-select>
              <el-input-number v-else-if="!specs[key].kind" v-model="(form as any)[key]" :min="specs[key].min" :max="specs[key].max"
                :disabled="disabledBy(key)" />
              <el-select v-else-if="specs[key].kind === 'currency'" v-model="(form as any)[key]" filterable allow-create default-first-option
                :placeholder="t('system.rules.currencyPh')" style="width: 220px">
                <el-option value="JPY" :label="currencyName('JPY')" />
                <el-option value="CNY" :label="currencyName('CNY')" />
              </el-select>
              <el-checkbox-group v-else-if="specs[key].kind === 'checks'" :model-value="(form as any)[key] ?? []" class="check-list"
                @update:model-value="(form as any)[key] = $event">
                <el-checkbox v-for="v in checkOptions(key)" :key="v" :value="v">{{ checkLabel(key, v) }}</el-checkbox>
              </el-checkbox-group>
              <div v-else-if="specs[key].kind === 'sections'" class="sec-list">
                <div v-for="(k, i) in homeOrder" :key="k" class="sec-row" :class="{ off: !homeOn(k) }">
                  <el-checkbox :model-value="homeOn(k)" @update:model-value="toggleHome(k, $event as boolean)">{{ t(sectionTitle(k)) }}</el-checkbox>
                  <span class="sec-move">
                    <el-button link icon="ArrowUp" :disabled="!homeOn(k) || i === 0" @click="moveHome(k, -1)" />
                    <el-button link icon="ArrowDown" :disabled="!homeOn(k) || i === homeEnabledCount - 1" @click="moveHome(k, 1)" />
                  </span>
                </div>
              </div>
              <el-input v-else-if="specs[key].kind === 'line'" v-model="(form as any)[key]" :maxlength="specs[key].max" show-word-limit clearable
                :disabled="disabledBy(key)" :placeholder="key === 'studentCheckInIps' ? t('system.rules.studentCheckInIpsPh') : t('system.rules.useLocalizedDefault')" />
              <el-time-select v-else-if="specs[key].kind === 'time'" v-model="(form as any)[key]" start="00:00" step="00:15" end="23:45" />
              <el-checkbox-group v-else-if="specs[key].kind === 'months'" v-model="(form as any)[key]" class="month-grid">
                <el-checkbox-button v-for="month in months" :key="month" :value="month">{{ t('system.rules.month', { n: month }) }}</el-checkbox-button>
              </el-checkbox-group>
              <div v-else-if="specs[key].kind === 'prefix'" class="prefix-setting">
                <el-input :model-value="(form as any)[key]" maxlength="10" :placeholder="t('system.rules.prefixPlaceholder')"
                  @update:model-value="updatePrefix(key as 'studentNoPrefix' | 'orderNoPrefix', $event)" />
                <span>{{ t('system.rules.preview', { value: numberPreview(key) }) }}</span>
              </div>
              <div v-else class="text-setting">
                <el-input v-model="(form as any)[key]" type="textarea" :rows="5" :maxlength="key === 'interviewConfirmText' ? 200 : 3000"
                  show-word-limit :placeholder="t('system.rules.customPlaceholder')" />
                <el-button @click="(form as any)[key] = customDefault(key)">{{ t('system.rules.fillCurrentDefault') }}</el-button>
              </div>
              <div class="default-value">{{ t('system.rules.defaultValue', { value: defaultText(key) }) }}</div>
              <div v-if="key === 'timezone'" class="field-hint">{{ t('system.rules.timezoneHint') }}</div>
              <div v-if="group.name === 'customer' && key === 'customerRecycleDays'" class="field-hint">{{ t('system.rules.customerRecycleHint') }}</div>
              <div v-if="specs[key].kind === 'currency'" class="field-hint">{{ t('system.rules.currencyHint', { sample: money(1000, (form as any)[key]) }) }}</div>
              <div v-if="key === 'readOnlyCanSchedule'" class="field-hint">{{ t('system.rules.readOnlyScheduleHint') }}</div>
              <div v-if="['portalModules', 'portalHomeSections', 'portalWelcomeTitle', 'portalWelcomeText', 'printFileTypes', 'timetableExportTitle', 'timetableExportFooter'].includes(key)" class="field-hint">{{ t(`system.rules.${key}Hint`, PLACEHOLDERS) }}</div>
              <div v-if="key === 'loginLockEnabled'" class="field-hint">{{ t('system.rules.loginLockEnabledHint') }}</div>
              <div v-if="key === 'vipRecordRequired'" class="field-hint">{{ t('system.rules.vipRecordRequiredHint') }}</div>
              <div v-if="key === 'classAutoExtendWeeks'" class="field-hint">{{ t('system.rules.classAutoExtendWeeksHint') }}</div>
              <div v-if="['scheduleNotice', 'lessonRemindHours', 'calendarFeedEnabled'].includes(key)" class="field-hint">{{ t(`system.rules.${key}Hint`) }}</div>
              <div v-if="['workHoursEnabled', 'workHoursWeekly', 'workHoursDaily', 'workHoursReport', 'lessonHoursYear', 'lessonBreakMinutes', 'billingEnabled', 'billingRemindBefore', 'logKeepMonths', 'noticeKeepMonths'].includes(key)" class="field-hint">{{ t(`system.rules.${key}Hint`) }}</div>
              <div v-if="key === 'teacherCheckIn'" class="field-hint">{{ t('system.rules.teacherCheckInHint') }}</div>
              <div v-if="['studentCheckIn', 'studentCheckInLateMinutes', 'studentCheckInIps', 'alertEnabled', 'alertLowRate'].includes(key)" class="field-hint">{{ t(`system.rules.${key}Hint`) }}</div>
              <div v-if="key === 'makeupStatuses' || key === 'makeupDays'" class="field-hint">{{ t(`makeup.rules.${key}Hint`) }}</div>
              <div v-if="key === 'sessionRoomRequired'" class="field-hint">{{ t('system.rules.sessionRoomRequiredHint') }}</div>
              <div v-if="key === 'academicEnabled' || key === 'academicCreditCap'" class="field-hint">{{ t(`system.rules.${key}Hint`) }}</div>
              <div v-if="group.name === 'numbering' && key === 'orderNoPrefix'" class="field-hint">{{ t('system.rules.numberingHint') }}</div>
            </div>
          </div>
        </el-tab-pane>

        <el-tab-pane name="dicts" :label="t('system.rules.groups.dicts')">
          <div class="dict-list">
            <section v-for="item in dicts" :key="item.key" class="dict-item">
              <div class="dict-head">
                <h3>{{ t(`system.dicts.${item.key}`) }}</h3>
                <div><el-button @click="resetDict(item)">{{ t('common.reset') }}</el-button><el-button type="primary" @click="saveDict(item)">{{ t('common.save') }} · {{ t(`system.dicts.${item.key}`) }}</el-button></div>
              </div>
              <div class="tags">
                <span v-for="value in item.values" :key="value" class="value-tag" :class="{ hidden: item.hidden.includes(value) }">
                  <span>{{ dict.label(item.key, value) }}</span>
                  <small v-if="item.hidden.includes(value)">{{ t('system.rules.hidden') }}</small>
                  <el-button v-if="item.savedValues.includes(value)" link type="primary" @click="toggleHidden(item, value)">
                    {{ item.hidden.includes(value) ? t('system.rules.restoreVisible') : t('system.rules.hide') }}
                  </el-button>
                  <el-button v-else link type="danger" @click="removeNew(item, value)">{{ t('common.delete') }}</el-button>
                </span>
              </div>
              <div class="add-value"><el-input v-model="item.newValue" :placeholder="t('system.rules.newValue')" maxlength="50" @keyup.enter="addValue(item)" />
                <el-button type="primary" plain @click="addValue(item)">{{ t('common.add') }}</el-button></div>
            </section>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>
    <div v-if="defaults && active !== 'dicts'" class="page-actions">
      <el-button type="primary" :disabled="!changed.length" :loading="saving" @click="saveRules">{{ t('system.ux.saveRules', { n: changed.length }) }}</el-button></div>
  </div>
</template>

<style scoped>
.rules-page { padding-bottom: 76px; }
.rules-tabs { margin-top: 16px; }
.reset-rules { margin-top: 8px; color: var(--xh-text-2); white-space: normal; }
.dirty::after { content: ''; display: inline-block; margin-left: 5px; width: 6px; height: 6px; border-radius: 50%; background: var(--xh-primary); }
.rule-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-top: 12px; }
.rule-item { padding: 16px; border: 1px solid var(--xh-border); border-radius: 8px; }
.rule-label { margin-bottom: 10px; font-weight: 600; }
.default-value { margin-top: 8px; color: var(--xh-text-2); font-size: 12px; white-space: pre-wrap; }
.text-setting { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
.prefix-setting { display: flex; align-items: center; gap: 10px; }
.prefix-setting .el-input { max-width: 220px; }
.prefix-setting span, .field-hint { color: var(--xh-text-2); font-size: 12px; }
.field-hint { margin-top: 8px; line-height: 1.6; }
.ver-line { margin: 10px 0 0; font-size: 12px; color: var(--xh-text-2); }
.sec-list { display: grid; gap: 4px; max-width: 360px; }
.sec-row { display: flex; align-items: center; justify-content: space-between; padding: 2px 8px; border: 1px solid var(--xh-border); border-radius: 8px; }
.sec-row.off { opacity: 0.6; }
.check-list { display: flex; flex-wrap: wrap; gap: 4px 18px; }
.month-grid { display: flex; flex-wrap: wrap; }
.dict-list { display: flex; flex-direction: column; gap: 16px; }
.dict-item { border-bottom: 1px solid var(--xh-border); padding-bottom: 16px; }
.dict-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.dict-head h3 { margin: 0; font-size: 16px; }
.tags { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
.value-tag { display: inline-flex; align-items: center; gap: 6px; padding: 5px 8px; border: 1px solid var(--xh-border); border-radius: 6px; }
.value-tag.hidden { color: var(--xh-text-2); background: #f3f4f6; }
.value-tag small { color: var(--xh-text-2); }
.add-value { display: flex; gap: 8px; max-width: 460px; }
.page-actions { position: fixed; z-index: 10; right: 24px; bottom: 20px; display: flex; gap: 8px; padding: 10px; background: #fff;
  border: 1px solid var(--xh-border); border-radius: 8px; box-shadow: var(--xh-shadow); }
@media (max-width: 700px) {
  .dict-head > div { display: flex; max-width: 100%; }
  .dict-head .el-button, .page-actions .el-button { min-height: 44px; height: auto; white-space: normal; }
  .rule-item :deep(.el-checkbox__label) { white-space: normal; }
  .rule-grid { grid-template-columns: 1fr; }
  .dict-head { align-items: flex-start; flex-direction: column; }
  .page-actions { right: 12px; bottom: 12px; }
}
</style>
