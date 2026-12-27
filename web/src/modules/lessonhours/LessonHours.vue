<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { downloadFile, useIsMobile } from '@/utils/format'
import { dayjs, TZ } from '@/utils/time'
import type { Group, Issue, Lesson, Report, Week } from './api'
import LessonList from './LessonList.vue'

const { t } = useI18n(), auth = useAuth(), route = useRoute(), router = useRouter(), mobile = useIsMobile()
const query = route.query
const campuses = ref<{ id: number; name: string; timezone: string }[]>([])
const campusId = ref(Number(query.campusId) || undefined)
const mode = ref(query.mode === '10' ? '10' : query.mode === 'custom' ? 'custom' : '4')
const dates = ref([String(query.from ?? ''), String(query.to ?? '')])
const ids = ref([...new Set(String(query.classIds ?? '').split(',').map(Number).filter(n => n > 0))].slice(0, 30))
const groups = shallowRef<Group[]>([]), report = shallowRef<Report>(), busy = ref(false), exporting = ref(false)
const week = ref<Week>(), issue = ref<Issue>('missing')
const issues: Issue[] = ['missing', 'short', 'outside', 'overlap']
const ready = ref(false)
function preset() {
  if (mode.value === 'custom') return
  const zone = campuses.value.find(c => c.id === (campusId.value ?? auth.me?.campusId))?.timezone ?? TZ
  const now = dayjs().tz(zone), start = Number(mode.value)
  const year = now.year() - Number(now.month() + 1 < start)
  dates.value = start === 4 ? [`${year}-04-01`, `${year + 1}-03-31`] : [`${year}-10-01`, `${year + 1}-09-30`]
}
onMounted(async () => {
  campuses.value = await api.get('/common/campuses')
  preset()
  ready.value = true
})
watch(campusId, () => { ids.value = []; preset() })
watch(mode, preset)
const range = computed(() => ({ from: dates.value[0], to: dates.value[1] }))
const params = computed(() => ({ ...range.value, ...(campusId.value ? { campusId: String(campusId.value) } : {}), classIds: ids.value.join(',') }))
const valid = computed(() => {
  const diff = Date.parse(range.value.to) - Date.parse(range.value.from)
  return diff >= 0 && diff < 400 * 86400000
})
watch([ready, campusId, range], async (_, __, cleanup) => {
  groups.value = []
  busy.value = false
  if (!ready.value || !valid.value) return
  let stale = false
  cleanup(() => { stale = true })
  busy.value = true
  try {
    const rows = await api.get<Group[]>('/lessonhours/classes', { ...range.value, campusId: campusId.value })
    if (!stale) groups.value = rows
  } finally { if (!stale) busy.value = false }
})
const loading = ref(false)
watch([ready, params, campusId, mode], async (_, __, cleanup) => {
  report.value = undefined
  week.value = undefined
  loading.value = false
  if (!ready.value) return
  void router.replace({ query: { ...params.value, mode: mode.value, campusId: campusId.value } })
  if (!ids.value.length || !valid.value) return
  let stale = false
  cleanup(() => { stale = true })
  loading.value = true
  try {
    const result = await api.get<Report>('/lessonhours/summary', params.value)
    if (stale) return
    report.value = result
    issue.value = issues.find(k => result.counts[k]) ?? 'missing'
  } finally { if (!stale) loading.value = false }
})
const metrics = computed(() => {
  const r = report.value
  return r ? [
    { label: 'total', value: r.total, target: r.target, gap: r.gap },
    { label: 'weekCount', value: r.weekCount, target: r.weekTarget, gap: r.weekGap },
    { label: 'average', value: r.average, target: r.weekly, gap: r.averageGap },
  ] : []
})
const max = computed(() => Math.max(report.value?.weekly ?? 1, ...(report.value?.weeks.map(w => w.total) ?? [])))
const flags = (w: Week) => [w.partial && t('lh.partial'), w.empty && t('lh.empty'), w.low && t('lh.low')].filter(Boolean).join(' · ')
const shortages = computed(() => report.value?.weeks.filter(w => w.low) ?? [])
const label = (w: Week) => `${t('lh.week', { from: w.from, to: w.to })} · ${t('lh.days', { n: w.days })} · ${w.total} ${t('lh.total')} ${flags(w)}`
const weeklyRows = computed(() => report.value?.sessions.filter(s => week.value && s.start.slice(0, 10) >= week.value.from && s.start.slice(0, 10) <= week.value.to) ?? [])
const exceptions = computed(() => {
  const key = issue.value
  const outside = new Set(report.value?.outsideIds)
  return report.value?.sessions.filter((s: Lesson) => key === 'short' ? !s.units : key === 'outside' ? outside.has(s.id) : s[key]) ?? []
})
async function save() {
  exporting.value = true
  try { await downloadFile('/api/lessonhours/export?' + new URLSearchParams(params.value), `${t('lh.title')}-${range.value.from}.xlsx`) }
  catch { ElMessage.error(t('lh.failed')) }
  finally { exporting.value = false }
}
</script>

<template>
  <div class="page lh">
    <div class="page-card">
      <div class="page-head">
        <h2>{{ t('lh.title') }}</h2><span class="spacer" />
        <small v-if="!ids.length && auth.can('residence.manage')">{{ t('lh.exportHint') }}</small>
        <el-button v-if="auth.can('residence.manage')" :disabled="!report" :loading="exporting" @click="save">{{ t('common.export') }}</el-button>
      </div>
      <p>{{ t('lh.note') }}</p>
      <div class="toolbar">
        <el-radio-group v-model="mode">
          <el-radio-button v-for="(key, i) in ['april', 'october', 'custom']" :key="key" :value="['4', '10', 'custom'][i]">{{ t('lh.' + key) }}</el-radio-button>
        </el-radio-group>
        <div v-if="mobile" class="dates">
          <el-date-picker v-for="i in [0, 1]" :key="i" v-model="dates[i]" type="date" :clearable="false" value-format="YYYY-MM-DD" :aria-label="t(i ? 'lh.to' : 'lh.from')" @change="mode = 'custom'" />
        </div>
        <el-date-picker v-else v-model="dates" type="daterange" :clearable="false" value-format="YYYY-MM-DD" style="max-width: 300px; min-width: 0" @change="mode = 'custom'" />
        <el-select v-model="campusId" clearable :placeholder="t('common.allCampuses')" style="width: 175px">
          <el-option v-for="c in campuses" :key="c.id" :value="c.id" :label="c.name" />
        </el-select>
      </div>
      <div class="selection">
        <el-select v-model="ids" multiple filterable clearable collapse-tags collapse-tags-tooltip :max-collapse-tags="mobile ? 1 : 5"
          :multiple-limit="30" :loading="busy" :placeholder="t('lh.choose')">
          <el-option v-for="g in groups" :key="g.id" :value="g.id" :label="`${g.name} · ${g.campus}`" />
          <el-option v-for="g in report?.classes.filter(c => !groups.some(row => row.id === c.id))" :key="g.id" :value="g.id" :label="`${g.name} · ${g.campus}`" />
        </el-select>
        <el-button v-if="ids.length" @click="ids = []">{{ t('lh.all') }}</el-button>
      </div>
      <el-alert v-if="!valid" type="warning" :closable="false" :title="t('lh.range')" />
      <el-table v-else-if="!ids.length" v-loading="busy" :data="groups" highlight-current-row @row-click="(g: Group) => ids = [g.id]">
        <el-table-column :label="t('lh.group')" min-width="125"><template #default="{ row }: any"><el-button link type="primary">{{ row.name }}</el-button><small v-if="mobile">{{ row.campus }}</small></template></el-table-column>
        <el-table-column v-if="!mobile" prop="campus" :label="t('lh.campus')" />
        <el-table-column v-for="k in ['done', 'planned', 'total']" :key="k" :prop="k" :label="t('lh.' + k)" align="right" :min-width="k === 'total' ? 85 : 65" />
      </el-table>
      <el-skeleton v-if="loading" animated :rows="2" />
    </div>
    <template v-if="report">
      <div class="stat-grid">
        <div v-for="m in metrics" :key="m.label" class="stat">
          <div class="stat-label">{{ t('lh.' + m.label) }}</div><div class="stat-value">{{ m.value }}</div>
          <p>{{ t('lh.target', { n: m.target }) }} · {{ t('lh.gap', { n: m.gap }) }}</p>
          <small v-if="report.scaled && m.label !== 'average'">{{ t('lh.scaled') }}</small>
          <small v-if="m.label === 'total'">{{ t('lh.done') }} {{ report.done }} · {{ t('lh.planned') }} {{ report.planned }}</small>
        </div>
      </div>
      <div class="page-card">
        <h3 class="page-title">{{ t('lh.detail') }}</h3>
        <p>{{ t('lh.weekly', { n: report.weekly }) }} · <strong>{{ t('lh.low') }} {{ shortages.length }}</strong> · {{ t('lh.partial') }} {{ report.weeks.filter(w => w.partial).length }} · {{ t('lh.empty') }} {{ report.weeks.filter(w => w.empty).length }}</p>
        <el-select v-if="shortages.length" :model-value="week?.low ? week.from : undefined" :placeholder="t('lh.jump')" style="max-width: 320px" @change="(d: string) => week = shortages.find(w => w.from === d)">
          <el-option v-for="w in shortages" :key="w.from" :value="w.from" :label="`${w.from} – ${w.to} · ${t('lh.gap', { n: report.weekly - w.total })}`" />
        </el-select>
        <div class="chart">
          <button v-for="w in report.weeks" :key="w.from" :title="label(w)" :aria-label="label(w)" :aria-pressed="week?.from === w.from"
            :class="{ low: w.low, partial: w.partial, empty: w.empty }" @click="week = w">
            <span>{{ w.total }}</span><i :style="{ height: Math.max(3, 90 * w.total / max) + 'px' }" />{{ w.from.slice(5).replace('-', '/') }}
          </button>
        </div>
        <p>{{ t('lh.method') }}</p>
        <template v-if="week">
          <h4>{{ label(week) }}</h4>
          <LessonList :rows="weeklyRows" :groups="report.classes" />
        </template>
      </div>
      <div class="page-card">
        <h3 class="page-title">{{ t('lh.issues') }}</h3>
        <el-tabs v-model="issue"><el-tab-pane v-for="k in issues" :key="k" :name="k" :label="`${t('lh.' + k)} (${report.counts[k]})`" /></el-tabs>
        <p v-if="issue === 'outside' && report.counts.outside > 50">{{ t('lh.limit') }}</p>
        <LessonList :rows="exceptions" :groups="report.classes" />
      </div>
      <div class="page-card">
        <h3 class="page-title">{{ t('lh.months') }}</h3>
        <el-table :data="report.months"><el-table-column v-for="k in ['month', 'done', 'planned', 'total']" :key="k" :prop="k" :label="t('lh.' + k)" :align="k === 'month' ? 'left' : 'right'" /></el-table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.lh { min-width: 0; }
.selection, .chart { display: flex; gap: 8px; margin: 12px 0; }
.selection .el-select { flex: 1; min-width: 0; }
.stat-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 16px 0; }
.page-card + .page-card { margin-top: 16px; }
p, small { display: block; color: var(--xh-text-2); font-size: 13px; line-height: 1.6; margin: 6px 0; }
.chart { overflow-x: auto; gap: 3px; padding-bottom: 8px; }
.chart button { flex: 1 0 44px; max-width: 74px; height: 148px; display: flex; flex-direction: column; align-items: center; justify-content: end; gap: 5px; padding: 4px 2px; border: 0; border-radius: 6px; background: transparent; font-size: 12px; color: var(--xh-text-2); cursor: pointer; }
.chart button:hover, .chart button[aria-pressed=true] { background: var(--el-color-primary-light-9); }
i { width: 65%; border-radius: 4px 4px 0 0; background: var(--xh-teal); }
.partial i { background: var(--xh-primary); }
.empty i { background: var(--xh-border); }
.low i { background: var(--el-color-warning); }
strong { color: var(--el-color-warning-dark-2); }
@media (max-width: 650px) {
  .stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .stat:first-child { grid-column: 1 / -1; }
}
.dates { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; width: 100%; }
.dates :deep(.el-date-editor) { width: 100%; }
</style>
