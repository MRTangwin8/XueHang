<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { today, dayjs, TZ } from '@/utils/time'
import DictSelect from '@/components/DictSelect.vue'
import Targets from './Targets.vue'
import Guides from './Guides.vue'
import { admissions, label, milestones, type Student } from './api'
const { t, locale } = useI18n()
const weekdays = computed(() => {
  const fmt = new Intl.DateTimeFormat(locale.value,{weekday:'short',timeZone:'UTC'})
  return Array.from({length:7},(_,i)=>fmt.format(Date.UTC(2024,0,1+i)))
})
const tab = ref('plan'), students = ref<Student[]>([]), selected = ref<number>()
const year = ref<number>(), university = ref(''), faculty = ref(''), teacher = ref<number>()
const month = ref(today().slice(0,7)), day = ref('')
const status = ref('ENROLLED'), academicYear = ref<number>()
async function load() {
  students.value = await admissions.overview(status.value || 'ALL', academicYear.value)
  if (!students.value.some(s=>s.id===selected.value)) selected.value = undefined
}
onMounted(load)
function show(id:number) { selected.value = id; tab.value = 'plan' }
const plans = computed(() => students.value.flatMap(s => s.targets.map(r => ({...r, s}))))
const teachers = computed(() => new Map(students.value.flatMap(s => s.mainTeacher ? [[s.mainTeacher.id,s.mainTeacher.name] as const] : [])))
const filtered = computed(() => plans.value.filter(({s,guide:g}) => (!teacher.value || s.mainTeacher?.id === teacher.value)
  && (!year.value || year.value === g.year) && (!university.value || university.value === g.university) && (!faculty.value || faculty.value === g.faculty)))
const passed = computed(() => filtered.value.filter(r => r.status === 'PASSED'))
const events = computed(() => filtered.value.filter(r => r.status !== 'WITHDRAWN').flatMap(r => milestones.flatMap(key => {
  const date = r.guide[key]
  return date?.startsWith(month.value) ? [{...r,date,key}] : []
})).sort((a,b)=>a.date.localeCompare(b.date)))
const dates = computed(() => {
  const start = dayjs.tz(month.value+'-01',TZ)
  const counts = new Map<string,number>()
  for (const e of events.value) counts.set(e.date,(counts.get(e.date) ?? 0)+1)
  return Array.from({length:start.daysInMonth()},(_,i)=>{
    const date = start.add(i,'day').format('YYYY-MM-DD')
    return {date, count:counts.get(date)}
  })
})
</script>
<template>
  <div class="page"><div class="page-card">
    <el-tabs v-model="tab">
      <el-tab-pane v-for="k in ['plan','guides','calendar','stats']" :key="k" :name="k" :label="t('admission.'+k)" />
    </el-tabs>
    <div v-if="tab!=='guides'" class="toolbar">
      <DictSelect v-model="status" dict="studentStatuses" :placeholder="t('common.status')" @change="load" />
      <el-input-number v-model="academicYear" :min="1" :precision="0" :placeholder="t('academic.reg.year')" @change="load" />
      <span v-if="students.length===500">{{ t('admission.limit') }}</span>
    </div>
    <template v-if="tab==='plan'">
      <div class="toolbar"><el-select v-model="selected" filterable clearable :placeholder="t('admission.student')" style="max-width:420px">
        <el-option v-for="s in students" :key="s.id" :value="s.id" :label="`${s.studentNo} · ${s.name} (${s.targets.length})`" />
      </el-select></div>
      <Targets v-if="selected" :key="selected" :student-id="selected" @changed="load" />
      <el-empty v-else :description="t('admission.student')" />
    </template>
    <Guides v-else-if="tab==='guides'" @changed="load" />
    <template v-else>
      <div class="filters">
        <el-select v-model="year" clearable :placeholder="t('admission.year')"><el-option v-for="v in new Set(plans.map(p=>p.guide.year))" :key="v" :value="v" /></el-select>
        <el-select v-model="university" clearable filterable :placeholder="t('admission.university')" @change="faculty='' "><el-option v-for="v in new Set(plans.map(p=>p.guide.university))" :key="v" :value="v" /></el-select>
        <el-select v-model="faculty" clearable filterable :placeholder="t('admission.faculty')"><el-option v-for="v in new Set(plans.filter(p=>!university||p.guide.university===university).map(p=>p.guide.faculty))" :key="v" :value="v" /></el-select>
        <el-select v-model="teacher" clearable filterable :placeholder="t('admission.teacher')"><el-option v-for="[id,name] in teachers" :key="id" :value="id" :label="name" /></el-select>
      </div>
      <template v-if="tab==='calendar'">
        <el-date-picker v-model="month" type="month" value-format="YYYY-MM" :clearable="false" @change="day=''" />
        <div class="calendar">
          <small v-for="weekday in weekdays" :key="weekday">{{ weekday }}</small>
          <button v-for="({date,count},i) in dates" :key="date" :class="{active:day===date,now:date===today()}" :style="i?{}:{gridColumnStart:dayjs.tz(date,TZ).isoWeekday()}" @click="day=day===date?'':date">{{ i+1 }}<b>{{ count }}</b></button>
        </div>
      </template>
      <p v-else><b>{{ t('admission.people') }} · {{ new Set(passed.map(r=>r.s.id)).size }}　{{ t('admission.offers') }} · {{ passed.length }}</b></p>
      <el-table :data="tab==='calendar'?events.filter(e=>!day||day===e.date):passed" stripe>
        <el-table-column v-if="tab==='calendar'" prop="date" width="128" sortable />
        <el-table-column v-if="tab==='calendar'" width="128"><template #default="{row}">{{ t('admission.'+row.key) }}</template></el-table-column>
        <el-table-column min-width="175" :label="t('admission.student')"><template #default="{row}"><el-button link type="primary" @click="show(row.s.id)">{{ row.s.studentNo }} · {{ row.s.name }}</el-button></template></el-table-column>
        <el-table-column min-width="260" :label="t('admission.guides')"><template #default="{row}">{{ label(row.guide) }}</template></el-table-column>
        <el-table-column prop="s.mainTeacher.name" :label="t('admission.teacher')" min-width="120" />
        <el-table-column :label="t('admission.status')" min-width="120"><template #default="{row}">{{ t('admission.'+row.status) }}</template></el-table-column>
      </el-table>
    </template>
  </div></div>
</template>
<style scoped>
.filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:10px;margin-bottom:14px}
.calendar{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;margin:16px 0}
button{cursor:pointer;background:var(--el-fill-color-light);border:1px solid transparent;border-radius:6px;color:inherit;padding:7px 0}b{color:var(--el-color-primary)}button b{display:block;min-height:16px}.now{border-color:var(--el-color-primary)}.active,.active b{background:var(--el-color-primary);color:white}
</style>
