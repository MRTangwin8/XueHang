<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDialogWidth } from '@/utils/format'
import { academic, type Course, type Options, type Section, type Slot, type Term, type Syllabus } from '../api'
import { useManagement, weekday } from '../useAcademic'

const props = defineProps<{ term: Term; row?: Section; slot?: Slot }>()
const emit = defineEmits<{ close: []; courseCreated: []; saved: [id: number, preview: boolean] }>()
const { t } = useI18n()
const width = useDialogWidth('780px')
const { run, busy } = useManagement()
const options = ref<Options>({ rooms: [], teachers: [], periods: [] }), courses = ref<Course[]>([])
const row = props.row
const form = ref({ name: row?.name ?? '', courseId: row?.courseId, teacherId: row?.teacher?.id,
  capacity: row?.capacity ?? null, selectionMode: row?.selectionMode ?? 'FCFS',
  slots: row?.slots.map(p => ({ ...p })) ?? (props.slot ? [{ ...props.slot }] : [] as Slot[]),
  syllabus: row ? { ...row.syllabus, plan: row.syllabus.plan.map(p => ({ ...p })) }
    : { objectives: '', plan: [], evaluation: '', textbooks: '', notes: '' } as Syllabus })
const fields = ['evaluation', 'textbooks', 'notes'] as const
const ready = ref(false)
const valid = computed(() => ready.value && form.value.courseId && form.value.teacherId && form.value.slots.every(p => p.roomId && p.period && p.weekday)
  && form.value.syllabus.plan.every(p => p.week && p.topic.trim()))
onMounted(async () => {
  const [o, c] = await Promise.all([academic.options(props.term.campusId), academic.courses(props.term.campusId)])
  options.value = o; courses.value = c.filter(c => c.active || c.id === row?.courseId); ready.value = true
})
const creating = ref(false)
const draft = ref({ code: '', name: '', credits: 2 })
const category = ref('')
const courseSelect = ref<{ blur: () => void }>()
async function newCourse() {
  courseSelect.value?.blur()
  draft.value = { code: '', name: '', credits: 2 }
  category.value = (await academic.categories())[0]
  creating.value = true
}
function saveCourse() {
  run(async () => {
    const campusId = props.term.campusId
    const result = await academic.save('courses', undefined, { ...draft.value, campusId, category: category.value })
    emit('courseCreated')
    creating.value = false
    courses.value = (await academic.courses(campusId)).filter(c => c.active)
    form.value.courseId = result.id
  })
}
const canPreview = computed(() => !!form.value.slots.length || !!row?.slots.length)
function save(preview: boolean) {
  run(async () => {
    const result = await academic.save('sections', row?.id, { ...form.value, termId: props.term.id })
    emit('saved', result.id, preview)
  })
}
</script>
<template>
  <el-dialog :model-value="true" :title="term.name + ' · ' + t('academic.sections')" :width="width" @close="emit('close')">
    <el-form v-loading="!ready" label-position="top">
      <div class="cols">
        <el-form-item :label="t('academic.course')" required><el-select ref="courseSelect" v-model="form.courseId" filterable :disabled="!!row">
          <template v-if="!row" #header>
            <el-button link type="primary" icon="Plus" @click="newCourse">{{ t('academic.newCourse') }}</el-button>
          </template>
          <el-option v-for="c in courses" :key="c.id" :label="c.code + ' · ' + c.name" :value="c.id" />
        </el-select></el-form-item>
        <el-form-item :label="t('academic.teacher')" required><el-select v-model="form.teacherId" filterable>
          <el-option v-for="u in options.teachers" :key="u.id" :value="u.id" :label="u.name" />
        </el-select></el-form-item>
        <el-form-item :label="t('academic.mode')"><el-select v-model="form.selectionMode">
          <el-option v-for="m in ['FCFS','LOTTERY','FIXED']" :key="m" :value="m" :label="t('academic.' + m)" />
        </el-select></el-form-item>
        <el-form-item :label="t('academic.capacity')"><el-input-number v-model="form.capacity" :min="1" :precision="0" :placeholder="t('academic.unlimited')" /></el-form-item>
      </div>
      <el-form-item :label="t('academic.className')"><el-input v-model="form.name" :placeholder="t('academic.defaultName')" /></el-form-item>
      <h3 class="page-title">{{ t('academic.weekly') }}（{{ t('academic.timetable') }}）</h3>
      <p>{{ t(options.periods.length ? 'academic.slotHint' : 'academic.noPeriod') }}</p>
      <div v-for="(p, i) in form.slots" :key="p.id ?? i" class="slot">
        <el-select v-model="p.weekday" :placeholder="t('academic.weekday')"><el-option v-for="n in 7" :key="n" :value="n" :label="weekday(n)" /></el-select>
        <el-select v-model="p.period" :placeholder="t('academic.period')"><el-option v-for="r in options.periods" :key="r.no" :value="r.no" :label="r.no + ' · ' + r.start + '–' + r.end" /></el-select>
        <el-select v-model="p.roomId" filterable :placeholder="t('academic.room')"><el-option v-for="r in options.rooms" :key="r.id" :value="r.id" :label="r.name" /></el-select>
        <el-button link type="danger" @click="form.slots.splice(i, 1)">{{ t('common.delete') }}</el-button>
      </div>
      <el-button :disabled="!options.periods.length" @click="form.slots.push({ weekday: 1, period: 1 })">+ {{ t('academic.slot') }}</el-button>
      <el-divider />
      <h3 class="page-title">{{ t('academic.syllabus') }}</h3>
      <el-form-item :label="t('academic.objectives')"><el-input v-model="form.syllabus.objectives" type="textarea" /></el-form-item>
      <p>{{ t('academic.plan') }}</p>
      <div v-for="(p, i) in form.syllabus.plan" :key="i" class="week">
        <el-input-number v-model="p.week" :min="1" :precision="0" :controls="false" style="width:65px" />
        <el-input v-model="p.topic" :placeholder="t('academic.topic')" type="textarea" autosize />
        <el-button link type="danger" @click="form.syllabus.plan.splice(i, 1)">{{ t('common.delete') }}</el-button>
      </div>
      <el-button style="margin-bottom:16px" @click="form.syllabus.plan.push({ week: (form.syllabus.plan.at(-1)?.week ?? 0) + 1, topic: '' })">+ {{ t('academic.addWeek') }}</el-button>
      <el-form-item v-for="k in fields" :key="k" :label="t('academic.' + k)"><el-input v-model="form.syllabus[k]" type="textarea" /></el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="emit('close')">{{ t('common.cancel') }}</el-button>
      <el-button :type="canPreview ? 'default' : 'primary'" :disabled="!valid" :loading="busy" @click="save(false)">
        {{ t(form.slots.length ? 'academic.weeklyOnly' : 'academic.scheduleLater') }}
      </el-button>
      <el-button v-if="canPreview" type="primary" :disabled="!valid" :loading="busy" @click="save(true)">
        {{ t('academic.savePreview') }}
      </el-button>
    </template>
    <el-dialog v-model="creating" append-to-body :title="t('academic.newCourse')" width="min(420px,94vw)">
      <el-form label-position="top" :disabled="busy">
        <el-form-item :label="t('academic.code')" required><el-input v-model="draft.code" maxlength="60" /></el-form-item>
        <el-form-item :label="t('academic.name')" required><el-input v-model="draft.name" maxlength="100" /></el-form-item>
        <el-form-item :label="t('academic.credits')" required>
          <el-input-number v-model="draft.credits" :min="0" :max="20" :step="0.5" step-strictly />
        </el-form-item>
        <p>{{ t('academic.defaultCategory', { category }) }}</p>
      </el-form>
      <template #footer>
        <el-button @click="creating = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="busy" @click="saveCourse"
          :disabled="!draft.code.trim() || !draft.name.trim() || draft.credits == null || !category">
          {{ t('common.save') }}
        </el-button>
      </template>
    </el-dialog>
  </el-dialog>
</template>
<style scoped>
.cols, .slot, .week { display:grid; gap:0 12px; align-items:center; grid-template-columns:repeat(2,minmax(0,1fr)) }
.slot { grid-template-columns:1fr 1.5fr 1.5fr auto; margin-bottom:10px }
.week { grid-template-columns:auto minmax(0,1fr) auto; margin-bottom:10px }
p { color:var(--xh-text-2); font-size:13px }
@media(max-width:600px){ .cols { grid-template-columns:1fr } .slot { grid-template-columns:1fr 1.5fr; gap:8px; padding-bottom:10px; border-bottom:1px solid var(--xh-border) } }
</style>
