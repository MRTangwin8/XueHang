<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { today, dayjs, TZ } from '@/utils/time'
import DictSelect from '@/components/DictSelect.vue'
import Targets from './Targets.vue'
import Guides from './Guides.vue'
import { admissions, label, type Report, type StudentChoice } from './api'
const { t, locale } = useI18n()
const weekdays = computed(() => {
  const fmt = new Intl.DateTimeFormat(locale.value,{weekday:'short',timeZone:'UTC'})
  return Array.from({length:7},(_,i)=>fmt.format(Date.UTC(2024,0,1+i)))
})
const tab = ref('plan'), students = ref<StudentChoice[]>([]), selected = ref<number>()
const year = ref<number>(), university = ref(''), faculty = ref(''), teacher = ref<number>()
const month = ref(today().slice(0,7)), day = ref('')
const order = ref<'asc' | 'desc'>('asc')
const status = ref('ENROLLED'), academicYear = ref<number>()
const report = ref<Report>(), page = ref(1), search = ref('')
const failed = ref(false)
let seq = 0
async function load() {
  const id = ++seq, params = { status: status.value || 'ALL', academicYear: academicYear.value }
  if (tab.value === 'plan') {
    failed.value = false
    const result = await admissions.choices({ ...params, q: search.value }).catch(() => undefined)
    if (id === seq) { failed.value = !result; students.value = result ?? [] }
  } else if (tab.value !== 'guides') {
    const calendar = tab.value === 'calendar'
    const result = await admissions.report({ ...params, year: year.value, teacher: teacher.value, page: page.value, pageSize: 50, order: calendar ? order.value : undefined,
      university: university.value || undefined, faculty: faculty.value || undefined, month: calendar ? month.value : undefined, day: calendar && day.value || undefined })
      .catch(() => undefined)
    if (id === seq) report.value = result
  }
}
watch([status, academicYear], () => { selected.value = undefined; students.value = []; search.value = '' })
watch(tab, () => { report.value = undefined; order.value = 'asc' })
watch([tab, status, academicYear, teacher, year, university, faculty, month, day, search, order], () => { page.value = 1; void load() }, { immediate: true })
function show(s: StudentChoice) { search.value = s.studentNo; students.value = [s]; selected.value = s.id; tab.value = 'plan' }
const dates = computed(() => {
  const start = dayjs.tz(month.value+'-01',TZ)
  return Array.from({length:start.daysInMonth()},(_,i)=>{
    const date = start.add(i,'day').format('YYYY-MM-DD')
    return {date, count:report.value?.counts[date]}
  })
})
</script>
<template>
  <div class="page"><div class="page-card">
    <el-tabs v-model="tab">
      <el-tab-pane v-for="k in ['plan','guides','calendar','stats']" :key="k" :name="k" :label="t('admission.'+k)" />
    </el-tabs>
    <div v-if="tab!=='guides'" class="toolbar">
      <label v-if="tab==='plan'" class="choose">{{ t('admission.selectStudent') }}
        <el-select v-model="selected" filterable remote :remote-method="(q: string) => search = q" clearable :placeholder="t('admission.student')">
          <el-option v-for="s in students" :key="s.id" :value="s.id" :label="[s.studentNo,s.name,t('admission.targetCount',{n:s._count.targets})].join(' · ')" />
          <template v-if="failed" #empty>{{ t('service.text.couldNotLoadTheListPleaseTryAgain') }}</template>
        </el-select>
      </label>
      <DictSelect v-model="status" dict="studentStatuses" :placeholder="t('common.status')" />
      <el-input-number v-model="academicYear" :min="1" :precision="0" :placeholder="t('academic.reg.year')" />
      <span v-if="tab==='plan' && students.length===500">{{ t('admission.limit') }}</span>
    </div>
    <template v-if="tab==='plan'">
      <Targets v-if="selected" :key="selected" :student-id="selected" @changed="load" />
      <p v-else>{{ t('admission.planHint') }}</p>
    </template>
    <Guides v-else-if="tab==='guides'" @changed="load" />
    <template v-else-if="report">
      <div class="filters">
        <el-select v-model="year" clearable :placeholder="t('admission.year')"><el-option v-for="v in report.years" :key="v" :value="v" /></el-select>
        <el-select v-model="university" clearable filterable :placeholder="t('admission.university')" @change="faculty='' "><el-option v-for="v in report.universities" :key="v" :value="v" /></el-select>
        <el-select v-model="faculty" clearable filterable :placeholder="t('admission.faculty')"><el-option v-for="v in report.faculties" :key="v" :value="v" /></el-select>
        <el-select v-model="teacher" clearable filterable :placeholder="t('admission.teacher')"><el-option v-for="[id,name] in report.teachers" :key="id" :value="id" :label="name" /></el-select>
      </div>
      <template v-if="tab==='calendar'">
        <el-date-picker v-model="month" type="month" value-format="YYYY-MM" :clearable="false" @change="day=''" />
        <div class="calendar">
          <small v-for="weekday in weekdays" :key="weekday">{{ weekday }}</small>
          <button v-for="({date,count},i) in dates" :key="date" :class="{active:day===date,now:date===today()}" :style="i?{}:{gridColumnStart:dayjs.tz(date,TZ).isoWeekday()}" @click="day=day===date?'':date">{{ i+1 }}<b>{{ count }}</b></button>
        </div>
      </template>
      <p v-else><b>{{ t('admission.people') }} · {{ report.people }}　{{ t('admission.offers') }} · {{ report.total }}</b></p>
      <el-table :data="report.items" stripe @sort-change="order = $event.order === 'descending' ? 'desc' : 'asc'">
        <el-table-column v-if="tab==='calendar'" prop="date" width="128" sortable="custom" />
        <el-table-column v-if="tab==='calendar'" width="128"><template #default="{ row }: any">{{ t('admission.'+row.key) }}</template></el-table-column>
        <el-table-column min-width="175" :label="t('admission.student')"><template #default="{ row }: any"><el-button link type="primary" @click="show({ ...row.s, _count: { targets: 0 } })">{{ row.s.studentNo }} · {{ row.s.name }}</el-button></template></el-table-column>
        <el-table-column min-width="260" :label="t('admission.guides')"><template #default="{ row }: any">{{ label(row.guide) }}</template></el-table-column>
        <el-table-column prop="s.mainTeacher.name" :label="t('admission.teacher')" min-width="120" />
        <el-table-column :label="t('admission.status')" min-width="120"><template #default="{ row }: any">{{ t('admission.'+row.status) }}</template></el-table-column>
      </el-table>
      <el-pagination v-if="report.total > 50" v-model:current-page="page" :total="report.total" :page-size="50" layout="prev, pager, next" @current-change="load" />
    </template>
  </div></div>
</template>
<style scoped>
.choose{display:flex;align-items:center;gap:10px;flex-wrap:wrap;max-width:100%}.choose .el-select{width:390px;max-width:100%}
@media(max-width:767px){.choose,.choose .el-select{width:100%}.toolbar>:deep(.el-input-number),.toolbar>:deep(.el-select){flex:1 1 42%;min-width:0}}
.filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:10px;margin-bottom:14px}
.calendar{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;margin:16px 0}
button{cursor:pointer;background:var(--el-fill-color-light);border:1px solid transparent;border-radius:6px;color:inherit;padding:7px 0}b{color:var(--el-color-primary)}button b{display:block;min-height:16px}.now{border-color:var(--el-color-primary)}.active,.active b{background:var(--el-color-primary);color:white}
</style>
