<script setup lang="ts">
/**
 * 工资规则：上课（课次确认）后自动生成工资申报的计算方式。
 * 基础规则从上到下匹配，第一条命中的生效；都没命中按老师个人时薪 × 小时。
 * 加价规则（周末、节假日、夜间等）在基础金额上叠加，命中的都生效。
 * 「试算」用当前页面上（尚未保存）的规则计算一节已确认的课，确认无误再保存。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@/api/http'
import { clone, useDialogWidth, wageMoney } from '@/utils/format'
import { fmtDateTime, tz } from '@/utils/time'
import { useDict } from '@/stores/dict'

type Kind = 'CLASS' | 'VIP' | 'OTHER'
interface Rule {
  id: string
  name: string
  enabled: boolean
  kinds: Kind[]
  campusIds: number[]
  teacherIds: number[]
  classGroupIds: number[]
  minStudents: number | null
  maxStudents: number | null
  mode: 'hour' | 'lesson' | 'studentHour'
  rateType: 'fixed' | 'teacher'
  rate: number
  effectiveFrom: string | null
  effectiveTo: string | null
  days: 'any' | 'weekday' | 'weekend' | 'holiday' | 'offday'
  timeFrom: string | null
  timeTo: string | null
  role: 'base' | 'bonus'
  bonusType: 'percent' | 'amount'
}
interface Config {
  autoEnabled: boolean; studentBasis: 'enrolled' | 'present'; transportEnabled: boolean; rounding: 1 | 10 | 100; rules: Rule[]
  holidays: string[]; hoursBasis: 'scheduled' | 'actual'; actualRoundMin: 1 | 5 | 10 | 15 | 30
}
interface Preview { ruleName: string | null; hours: number; students: number; unitRate: number; amount: number; bonuses: { name: string; amount: number }[]; note: string; session: { title: string; startAt: string; teacher: string | null } }
interface Ref { id: number; name: string }

const { t } = useI18n()
const width = useDialogWidth('680px')
const cfg = reactive<Config>({ autoEnabled: false, studentBasis: 'enrolled', transportEnabled: true, rounding: 1, rules: [], holidays: [], hoursBasis: 'scheduled', actualRoundMin: 1 })
const checkInOn = computed(() => !!useDict().rules?.teacherCheckIn)
const baseRules = computed(() => cfg.rules.map((r, i) => ({ r, i })).filter((x) => x.r.role !== 'bonus'))
const bonusRules = computed(() => cfg.rules.map((r, i) => ({ r, i })).filter((x) => x.r.role === 'bonus'))
const sortedHolidays = computed(() => [...cfg.holidays].sort())
function removeHoliday(d: string) {
  cfg.holidays = cfg.holidays.filter((x) => x !== d)
}
const saved = ref('')
const dirty = computed(() => JSON.stringify(cfg) !== saved.value)
const loading = ref(false)
const campuses = ref<Ref[]>([])
const teachers = ref<Ref[]>([])
const classes = ref<Ref[]>([])

async function load() {
  loading.value = true
  try {
    const c = await api.get<Config>('/service/wage/rules')
    Object.assign(cfg, c)
    saved.value = JSON.stringify(cfg)
  } finally {
    loading.value = false
  }
}
async function save() {
  if (!saved.value) return
  const old: Config = JSON.parse(saved.value)
  function diff(before: object, after: object) {
    const values = Object.entries(after).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(Reflect.get(before, key)))
    return { changes: Object.fromEntries(values), before: Object.fromEntries(values.map(([key]) => [key, Reflect.get(before, key)])) }
  }
  const fields = ({ rules, ...rest }: Config) => ({ ...rest, order: rules.map(r => r.id) })
  const edits = []
  for (const rule of cfg.rules) {
    const prev = old.rules.find(r => r.id === rule.id)
    const edit = diff(prev ?? {}, rule)
    if (Object.keys(edit.changes).length) edits.push({ id: rule.id, ...edit })
  }
  for (const rule of old.rules) {
    if (!cfg.rules.some(r => r.id === rule.id)) edits.push({ id: rule.id, before: rule, changes: {} })
  }
  const c = await api.put<Config>('/service/wage/rules', { ...diff(fields(old), fields(cfg)), edits })
  Object.assign(cfg, c)
  saved.value = JSON.stringify(cfg)
  ElMessage.success(t('wage.saved'))
}

// ---------------- 规则 ----------------
const nameOf = (list: Ref[], ids: number[]) => ids.map((i) => list.find((x) => x.id === i)?.name ?? `#${i}`).join('、')
function conditionText(r: Rule) {
  const parts: string[] = []
  parts.push(r.kinds.length ? r.kinds.map((k) => t(`wage.kinds.${k}`)).join(' / ') : t('wage.anyKind'))
  if (r.campusIds.length) parts.push(nameOf(campuses.value, r.campusIds))
  if (r.teacherIds.length) parts.push(nameOf(teachers.value, r.teacherIds))
  if (r.classGroupIds.length) parts.push(nameOf(classes.value, r.classGroupIds))
  if (r.minStudents != null || r.maxStudents != null) parts.push(t('wage.studentsRange', { min: r.minStudents ?? 0, max: r.maxStudents ?? '∞' }))
  if (r.days && r.days !== 'any') parts.push(t(`wage.days.${r.days}`))
  if (r.timeFrom || r.timeTo) parts.push(t('wage.timeText', { from: r.timeFrom ?? '00:00', to: r.timeTo ?? '24:00' }))
  if (r.effectiveFrom || r.effectiveTo) parts.push(`${r.effectiveFrom ?? '…'} ~ ${r.effectiveTo ?? '…'}`)
  return parts.join(' · ')
}
function calcText(r: Rule) {
  if (r.role === 'bonus' && r.bonusType === 'percent') return t('wage.bonusPercentText', { n: r.rate })
  const unit = r.rateType === 'teacher' ? t('wage.teacherRateTimes', { n: r.rate }) : wageMoney(r.rate)
  return t(`wage.modeText.${r.mode}`, { unit })
}
/** 在同类（基础 / 加价）规则中上移、下移 */
function move(i: number, step: number) {
  const role = cfg.rules[i].role
  let j = i + step
  while (j >= 0 && j < cfg.rules.length && cfg.rules[j].role !== role) j += step
  if (j < 0 || j >= cfg.rules.length) return
  ;[cfg.rules[i], cfg.rules[j]] = [cfg.rules[j], cfg.rules[i]]
}
async function removeRule(i: number) {
  await ElMessageBox.confirm(t('wage.deleteConfirm', { name: cfg.rules[i].name }), t('common.confirmTitle'), { type: 'warning' })
  cfg.rules.splice(i, 1)
}

const editOpen = ref(false)
const editIndex = ref(-1)
const form = reactive<Rule & { dates: [string, string] | null }>({} as Rule & { dates: [string, string] | null })
function openRule(i = -1, role: Rule['role'] = 'base') {
  editIndex.value = i
  const r: Rule = i >= 0 ? clone(cfg.rules[i]) : {
    id: `r${Date.now().toString(36)}`, name: '', enabled: true, kinds: [], campusIds: [], teacherIds: [], classGroupIds: [],
    minStudents: null, maxStudents: null, mode: 'hour', rateType: 'fixed', rate: role === 'bonus' ? 20 : 0, effectiveFrom: null, effectiveTo: null,
    days: role === 'bonus' ? 'offday' : 'any', timeFrom: null, timeTo: null, role, bonusType: 'percent',
  }
  Object.assign(form, r, { dates: r.effectiveFrom || r.effectiveTo ? [r.effectiveFrom ?? '2000-01-01', r.effectiveTo ?? '2099-12-31'] : null })
  editOpen.value = true
}
function saveRule() {
  if (!form.name.trim()) return ElMessage.warning(t('wage.needName'))
  if (form.minStudents != null && form.maxStudents != null && form.maxStudents < form.minStudents) return ElMessage.warning(t('wage.badRange'))
  const { dates, ...r } = form
  const rule: Rule = { ...clone(r), name: r.name.trim(), effectiveFrom: dates?.[0] ?? null, effectiveTo: dates?.[1] ?? null, timeFrom: r.timeFrom || null, timeTo: r.timeTo || null }
  if (editIndex.value >= 0) cfg.rules[editIndex.value] = rule
  else cfg.rules.push(rule)
  editOpen.value = false
}

// ---------------- 试算 ----------------
const sessions = ref<{ id: number; kind: string; title: string; startAt: string; teacher: Ref | null }[]>([])
const previewId = ref<number | null>(null)
const preview = ref<Preview | null>(null)
async function runPreview() {
  if (!previewId.value) return
  preview.value = await api.post<Preview>('/service/wage/rules/preview', { sessionId: previewId.value, config: cfg })
}

// ---------------- 补生成 ----------------
const month = ref(tz().format('YYYY-MM'))
async function backfill() {
  if (dirty.value) return ElMessage.warning(t('wage.saveFirst'))
  await ElMessageBox.confirm(t('wage.backfillConfirm', { month: month.value }), t('common.confirmTitle'), { type: 'info' })
  const r = await api.post<{ created: number; skipped: number; failed: number }>('/service/wage/rules/backfill', { month: month.value })
  ElMessage({ type: r.failed ? 'warning' : 'success', message: t('wage.backfillDone', r) })
}

onMounted(async () => {
  await load()
  const [c, u, g, s] = await Promise.all([
    api.get<Ref[]>('/common/campuses').catch(() => []),
    api.get<Ref[]>('/common/users', { identity: 'TEACHER' }).catch(() => []),
    api.get<Ref[]>('/common/class-groups').catch(() => []),
    api.get<typeof sessions.value>('/service/wage/rules/sessions').catch(() => []),
  ])
  campuses.value = c
  teachers.value = u
  classes.value = g
  sessions.value = s
})
</script>

<template>
  <div v-loading="loading" class="page">
    <div class="page-card">
      <h3 class="page-title">{{ t('wage.autoTitle') }}</h3>
      <p class="muted intro">{{ t('wage.autoIntro') }}</p>
      <div class="switches">
        <div class="sw"><el-switch v-model="cfg.autoEnabled" /><span>{{ t('wage.autoEnabled') }}</span></div>
        <div class="sw"><el-switch v-model="cfg.transportEnabled" /><span>{{ t('wage.transport') }}</span></div>
        <div class="sw">
          <span>{{ t('wage.studentBasis') }}</span>
          <el-radio-group v-model="cfg.studentBasis" size="small">
            <el-radio-button value="enrolled">{{ t('wage.basisEnrolled') }}</el-radio-button>
            <el-radio-button value="present">{{ t('wage.basisPresent') }}</el-radio-button>
          </el-radio-group>
        </div>
        <div class="sw">
          <span>{{ t('wage.hoursBasis') }}</span>
          <el-radio-group v-model="cfg.hoursBasis" size="small">
            <el-radio-button value="scheduled">{{ t('wage.basisScheduled') }}</el-radio-button>
            <el-radio-button value="actual">{{ t('wage.basisActual') }}</el-radio-button>
          </el-radio-group>
          <el-select v-if="cfg.hoursBasis === 'actual'" v-model="cfg.actualRoundMin" size="small" style="width: 150px">
            <el-option v-for="m in [1, 5, 10, 15, 30]" :key="m" :value="m" :label="t('wage.roundMin', { n: m })" />
          </el-select>
        </div>
        <div class="sw">
          <span>{{ t('wage.rounding') }}</span>
          <el-radio-group v-model="cfg.rounding" size="small">
            <el-radio-button :value="1">1</el-radio-button>
            <el-radio-button :value="10">10</el-radio-button>
            <el-radio-button :value="100">100</el-radio-button>
          </el-radio-group>
        </div>
      </div>
      <el-alert v-if="cfg.hoursBasis === 'actual'" :type="checkInOn ? 'info' : 'warning'" :closable="false" show-icon class="basis-alert"
        :title="checkInOn ? t('wage.actualHint') : t('wage.actualNeedsRule')" />
    </div>

    <div class="page-card">
      <div class="toolbar">
        <h3 class="page-title flat">{{ t('wage.rulesTitle') }}</h3>
        <span class="spacer" />
        <el-button icon="Plus" @click="openRule()">{{ t('wage.addRule') }}</el-button>
      </div>
      <p class="muted intro">{{ t('wage.rulesIntro') }}</p>
      <div class="rules">
        <div v-for="({ r, i }, n) in baseRules" :key="r.id" class="rule" :class="{ off: !r.enabled }">
          <span class="no">{{ n + 1 }}</span>
          <div class="rule-main">
            <div class="rule-name"><b>{{ r.name }}</b><el-switch v-model="r.enabled" size="small" /></div>
            <div class="muted">{{ t('wage.when') }}{{ conditionText(r) }}</div>
            <div>{{ t('wage.pay') }}<b class="calc">{{ calcText(r) }}</b></div>
          </div>
          <div class="rule-ops">
            <el-button link icon="ArrowUp" :disabled="n === 0" @click="move(i, -1)" />
            <el-button link icon="ArrowDown" :disabled="n === baseRules.length - 1" @click="move(i, 1)" />
            <el-button link type="primary" icon="Edit" @click="openRule(i)" />
            <el-button link type="danger" icon="Delete" @click="removeRule(i)" />
          </div>
        </div>
        <div class="rule fallback">
          <span class="no">∞</span>
          <div class="rule-main">
            <b>{{ t('wage.fallback') }}</b>
            <div class="muted">{{ t('wage.fallbackText') }}</div>
          </div>
        </div>
      </div>

      <div class="toolbar bonus-head">
        <h3 class="page-title flat">{{ t('wage.bonusTitle') }}</h3>
        <span class="spacer" />
        <el-button icon="Plus" @click="openRule(-1, 'bonus')">{{ t('wage.addBonus') }}</el-button>
      </div>
      <p class="muted intro">{{ t('wage.bonusIntro') }}</p>
      <div class="rules">
        <div v-for="{ r, i } in bonusRules" :key="r.id" class="rule bonus" :class="{ off: !r.enabled }">
          <span class="no">+</span>
          <div class="rule-main">
            <div class="rule-name"><b>{{ r.name }}</b><el-switch v-model="r.enabled" size="small" /></div>
            <div class="muted">{{ t('wage.when') }}{{ conditionText(r) }}</div>
            <div>{{ t('wage.add') }}<b class="calc">{{ calcText(r) }}</b></div>
          </div>
          <div class="rule-ops">
            <el-button link type="primary" icon="Edit" @click="openRule(i)" />
            <el-button link type="danger" icon="Delete" @click="removeRule(i)" />
          </div>
        </div>
        <el-empty v-if="!bonusRules.length" :description="t('wage.noBonus')" :image-size="50" />
      </div>

      <div class="toolbar bonus-head">
        <h3 class="page-title flat">{{ t('wage.holidaysTitle') }}</h3>
      </div>
      <p class="muted intro">{{ t('wage.holidaysIntro') }}</p>
      <div class="holidays">
        <el-date-picker :model-value="cfg.holidays" @update:model-value="cfg.holidays = $event ?? []" type="dates" value-format="YYYY-MM-DD" :placeholder="t('wage.pickHolidays')" style="width: 260px" />
        <el-tag v-for="d in sortedHolidays" :key="d" closable disable-transitions @close="removeHoliday(d)">{{ d }}</el-tag>
      </div>
      <div class="save-bar">
        <el-button type="primary" :disabled="!dirty" @click="save">{{ t('common.save') }}</el-button>
        <span v-if="dirty" class="muted">{{ t('wage.unsaved') }}</span>
      </div>
    </div>

    <div class="page-card">
      <h3 class="page-title">{{ t('wage.previewTitle') }}</h3>
      <p class="muted intro">{{ t('wage.previewIntro') }}</p>
      <div class="toolbar">
        <el-select v-model="previewId" filterable :placeholder="t('wage.pickSession')" style="width: 420px; max-width: 100%">
          <el-option v-for="s in sessions" :key="s.id" :value="s.id" :label="`${fmtDateTime(s.startAt)} ${s.title} · ${s.teacher?.name ?? ''}`" />
        </el-select>
        <el-button :disabled="!previewId" @click="runPreview">{{ t('wage.runPreview') }}</el-button>
      </div>
      <el-alert v-if="preview" :type="preview.ruleName ? 'success' : 'warning'" :closable="false" show-icon
        :title="`${preview.session.title}（${preview.session.teacher ?? ''}）：${wageMoney(preview.amount)}`">
        <div class="pre">{{ preview.note.replaceAll('；', '\n') }}</div>
        <div class="muted">{{ t('wage.previewFacts', { h: preview.hours, n: preview.students }) }}</div>
      </el-alert>
    </div>

    <div class="page-card">
      <h3 class="page-title">{{ t('wage.backfillTitle') }}</h3>
      <p class="muted intro">{{ t('wage.backfillIntro') }}</p>
      <div class="toolbar">
        <el-date-picker v-model="month" type="month" value-format="YYYY-MM" :clearable="false" style="width: 160px" />
        <el-button :disabled="!cfg.autoEnabled" @click="backfill">{{ t('wage.backfill') }}</el-button>
      </div>
    </div>

    <el-dialog v-model="editOpen" :title="form.role === 'bonus' ? (editIndex >= 0 ? t('wage.editBonus') : t('wage.addBonus')) : (editIndex >= 0 ? t('wage.editRule') : t('wage.addRule'))" :width="width" top="6vh">
      <el-form label-position="top">
        <el-form-item :label="t('wage.ruleName')" required><el-input v-model="form.name" maxlength="50" :placeholder="t('wage.ruleNamePh')" /></el-form-item>
        <div class="section-label">{{ t('wage.conditions') }}<span class="muted">{{ t('wage.conditionsHint') }}</span></div>
        <el-form-item :label="t('wage.kind')">
          <el-checkbox-group v-model="form.kinds">
            <el-checkbox v-for="k in ['CLASS', 'VIP', 'OTHER']" :key="k" :value="k">{{ t(`wage.kinds.${k}`) }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
        <el-row :gutter="12">
          <el-col :xs="24" :sm="12">
            <el-form-item :label="t('wage.campuses')">
              <el-select v-model="form.campusIds" multiple filterable :placeholder="t('wage.any')" style="width: 100%">
                <el-option v-for="c in campuses" :key="c.id" :value="c.id" :label="c.name" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item :label="t('wage.teachers')">
              <el-select v-model="form.teacherIds" multiple filterable :placeholder="t('wage.any')" style="width: 100%">
                <el-option v-for="u in teachers" :key="u.id" :value="u.id" :label="u.name" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item :label="t('wage.classes')">
              <el-select v-model="form.classGroupIds" multiple filterable :placeholder="t('wage.any')" style="width: 100%">
                <el-option v-for="c in classes" :key="c.id" :value="c.id" :label="c.name" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item :label="t('wage.students')">
              <div class="range">
                <el-input-number v-model="form.minStudents" :min="0" :max="1000" :placeholder="t('wage.min')" controls-position="right" />
                <span>~</span>
                <el-input-number v-model="form.maxStudents" :min="0" :max="1000" :placeholder="t('wage.max')" controls-position="right" />
              </div>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item :label="t('wage.dayType')">
              <el-select v-model="form.days" style="width: 100%">
                <el-option v-for="d in ['any', 'weekday', 'weekend', 'holiday', 'offday']" :key="d" :value="d" :label="t(`wage.days.${d}`)" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item :label="t('wage.startTime')">
              <div class="range">
                <el-time-select v-model="form.timeFrom" start="00:00" end="23:30" step="00:30" :placeholder="t('wage.from')" clearable style="width: 120px" />
                <span>~</span>
                <el-time-select v-model="form.timeTo" start="00:00" end="23:30" step="00:30" :placeholder="t('wage.to')" clearable style="width: 120px" />
              </div>
              <div class="muted hint">{{ t('wage.startTimeHint') }}</div>
            </el-form-item>
          </el-col>
          <el-col :xs="24">
            <el-form-item :label="t('wage.effective')">
              <el-date-picker v-model="form.dates" type="daterange" value-format="YYYY-MM-DD" :start-placeholder="t('wage.from')" :end-placeholder="t('wage.to')" />
            </el-form-item>
          </el-col>
        </el-row>
        <div class="section-label">{{ t('wage.calc') }}</div>
        <el-form-item v-if="form.role === 'bonus'" :label="t('wage.bonusType')">
          <el-radio-group v-model="form.bonusType">
            <el-radio-button value="percent">{{ t('wage.bonusPercent') }}</el-radio-button>
            <el-radio-button value="amount">{{ t('wage.bonusAmount') }}</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="form.role === 'bonus' && form.bonusType === 'percent'" :label="t('wage.percent')">
          <el-input-number v-model="form.rate" :min="0" :max="1000" :step="5" style="width: 160px" /> <span class="pct">%</span>
          <div class="muted hint">{{ t('wage.percentHint') }}</div>
        </el-form-item>
        <template v-else>
        <el-form-item :label="t('wage.mode')">
          <el-radio-group v-model="form.mode">
            <el-radio-button value="hour">{{ t('wage.modes.hour') }}</el-radio-button>
            <el-radio-button value="lesson">{{ t('wage.modes.lesson') }}</el-radio-button>
            <el-radio-button value="studentHour">{{ t('wage.modes.studentHour') }}</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item :label="t('wage.rate')">
          <el-radio-group v-model="form.rateType" class="rate-type">
            <el-radio value="fixed">{{ t('wage.rateFixed') }}</el-radio>
            <el-radio value="teacher">{{ t('wage.rateTeacher') }}</el-radio>
          </el-radio-group>
          <el-input-number v-model="form.rate" :min="0" :max="10000000" :step="form.rateType === 'teacher' ? 0.1 : 100" :precision="form.rateType === 'teacher' ? 2 : 0" style="width: 200px" />
          <div class="muted hint">{{ form.rateType === 'teacher' ? t('wage.rateTeacherHint') : t(`wage.rateFixedHint.${form.mode}`) }}</div>
        </el-form-item>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="editOpen = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" @click="saveRule">{{ t('common.confirmTitle') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.intro { margin: 0 0 12px; font-size: 13px; line-height: 1.7; }
.switches { display: flex; flex-wrap: wrap; gap: 14px 28px; }
.sw { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.flat { margin: 0; }
.rules { display: grid; gap: 8px; }
.rule { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border: 1px solid var(--xh-border); border-radius: 10px; }
.rule.off { opacity: 0.55; }
.rule.fallback { border-style: dashed; }
.no { width: 26px; height: 26px; flex: none; border-radius: 50%; background: var(--xh-primary-soft); color: var(--xh-primary); display: inline-flex; align-items: center; justify-content: center; font-weight: 700; }
.rule-main { flex: 1; min-width: 0; display: grid; gap: 4px; line-height: 1.6; }
.rule-name { display: flex; align-items: center; gap: 10px; }
.calc { color: var(--xh-primary); }
.rule-ops { display: flex; gap: 2px; flex: none; }
.save-bar { display: flex; align-items: center; gap: 12px; margin-top: 14px; }
.section-label { font-weight: 700; margin: 6px 0 10px; display: flex; gap: 8px; align-items: baseline; }
.section-label .muted { font-weight: 400; font-size: 12px; }
.range { display: flex; align-items: center; gap: 6px; }
.rate-type { display: flex; width: 100%; margin-bottom: 6px; }
.hint { font-size: 12px; margin-top: 4px; width: 100%; line-height: 1.6; }
.bonus-head { margin-top: 22px; }
.rule.bonus .no { background: var(--el-color-warning-light-9); color: var(--el-color-warning); }
.holidays { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.holidays :deep(.el-input__inner) { text-overflow: ellipsis; }
@media (max-width: 767px) {
  .rules { grid-template-columns: minmax(0, 1fr); }
  .rule, .rule-name { flex-wrap: wrap; overflow-wrap: anywhere; }
  .rule-ops { flex-basis: 100%; justify-content: flex-end; }
  .rule-ops .el-button { margin: 0; width: 44px; min-height: 44px; }
  .sw :deep(.el-radio-button__inner) { white-space: normal; line-height: 1.4; padding: 12px; }
  .sw :deep(.el-radio-button) { max-width: 100%; }
}
.basis-alert { margin-top: 12px; }
.pct { margin-left: 6px; }
.pre { white-space: pre-line; }
</style>
