<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { useDialogWidth } from '@/utils/format'
import { grades, type Options, type Program } from '../api'

const props = defineProps<{ options: Options; writable: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n(), width = useDialogWidth('620px')
const form = ref<Program>(), visible = ref(false), busy = ref(false)
function edit(p?: Program) {
  form.value = p ? { ...p, promotionRules:JSON.parse(JSON.stringify(p.promotionRules)), requirements: { ...p.requirements, byCategory: p.requirements.byCategory.map(c => ({ ...c })) } } : {
    id: 0, durationYears:4, leaveYears:2, countLeave:false, promotionRules:[], name: '', nameEn: '', active: true, campusId: props.options.all ? null : props.options.campuses[0]?.id ?? null,
    requirements: { totalCredits: 0, byCategory: [] },
  }
  visible.value = true
}
function add() {
  const rows = form.value!.requirements.byCategory
  const category = props.options.categories.find(c => !rows.some(r => r.category === c))
  if (category) rows.push({ category, minCredits: 0 })
}
async function save() {
  if (!form.value || busy.value) return
  busy.value = true
  try { await grades.program({...form.value,code:form.value.code || null}); visible.value = false; emit('saved'); ElMessage.success(t('common.saved')) }
  finally { busy.value = false }
}
</script>
<template>
  <div class="toolbar"><el-button v-if="writable" type="primary" @click="edit()">{{ t('common.add') }}</el-button></div>
  <el-table :data="options.programs">
    <el-table-column prop="name" :label="t('academic.reg.program')" min-width="145" />
    <el-table-column :label="t('common.campus')" min-width="140"><template #default="{ row }">{{ options.campuses.find(c => c.id === row.campusId)?.name || t('common.allCampuses') }}</template></el-table-column>
    <el-table-column :label="t('transcript.required')" min-width="120" prop="requirements.totalCredits" />
    <el-table-column :label="t('academic.category')" min-width="170"><template #default="{ row }"><div v-for="r in row.requirements.byCategory" :key="r.category">{{ r.category }} · {{ r.minCredits }}</div></template></el-table-column>
    <el-table-column :label="t('common.status')"><template #default="{ row }">{{ t(row.active ? 'academic.active' : 'academic.inactive') }}</template></el-table-column>
    <el-table-column v-if="writable" width="95" fixed="right"><template #default="{ row }"><el-button v-if="row.campusId || options.all" link type="primary" @click="edit(row as Program)">{{ t('common.edit') }}</el-button></template></el-table-column>
  </el-table>
  <el-dialog v-model="visible" :title="t('transcript.programs')" :width="width">
    <el-form v-if="form" label-position="top">
      <el-form-item :label="t('common.campus')"><el-select v-model="form.campusId" :disabled="!!form.id" :placeholder="t('common.allCampuses')" :clearable="options.all" :value-on-clear="() => null">
        <el-option v-for="c in options.campuses" :key="c.id" :label="c.name" :value="c.id" />
      </el-select></el-form-item>
      <el-form-item required :label="t('academic.reg.program')"><el-input v-model="form.name" maxlength="100" /></el-form-item>
      <el-form-item :label="t('academic.english')"><el-input v-model="form.nameEn" maxlength="180" /></el-form-item>
      <el-form-item :label="t('reg.code')"><el-input v-model="form.code" maxlength="10" /></el-form-item>
      <div class="toolbar"><el-form-item :label="t('reg.duration')"><el-input-number v-model="form.durationYears" :min="1" :max="6" /></el-form-item>
      <el-form-item :label="t('reg.max')"><el-input-number v-model="form.maxYears" :placeholder="String((form.durationYears || 4)*2)" :min="1" :max="50" /></el-form-item>
      <el-form-item :label="t('reg.leaveMax')"><el-input-number v-model="form.leaveYears" :min="0" :max="30" /></el-form-item>
      <el-form-item :label="t('reg.attendance')"><el-input-number v-model="form.minAttendance" :min="0" :max="100" /></el-form-item></div>
      <el-checkbox v-model="form.countLeave">{{t('reg.countLeave')}}</el-checkbox>
      <h3>{{t('reg.PROMOTION')}}</h3>
      <div v-for="(r,i) in form.promotionRules" :key="i" class="toolbar">
        <el-input-number v-model="r.year" :min="1" :max="6" :aria-label="t('academic.reg.year')" />
        <el-input-number v-model="r.minCredits" :min="0" :step="0.5" :aria-label="t('transcript.required')" />
        <el-select v-model="r.requiredCourseIds" multiple filterable :placeholder="t('reg.required')"><el-option v-for="c in options.courses.filter(c=>!c.campusId || c.campusId===form?.campusId)" :key="c.id" :value="c.id" :label="c.name" /></el-select>
        <el-button link @click="form.promotionRules.splice(i,1)">{{t('common.delete')}}</el-button>
      </div>
      <el-button :disabled="form.promotionRules.length>=6" @click="form.promotionRules.push({year:form.promotionRules.length+1,minCredits:0,requiredCourseIds:[]})">{{t('common.add')}} · {{t('academic.reg.year')}} / {{t('transcript.required')}}</el-button>
      <el-form-item :label="t('transcript.required')"><el-input-number v-model="form.requirements.totalCredits" :min="0" :max="1000" :step="0.5" /></el-form-item>
      <div v-for="(r, i) in form.requirements.byCategory" :key="i" class="toolbar">
        <el-select v-model="r.category" style="width:180px"><el-option v-for="c in options.categories" :key="c" :value="c" /></el-select>
        <el-input-number v-model="r.minCredits" :min="0" :max="1000" :step="0.5" />
        <el-button type="danger" link @click="form.requirements.byCategory.splice(i, 1)">{{ t('common.delete') }}</el-button>
      </div>
      <el-button :disabled="form.requirements.byCategory.length >= options.categories.length" @click="add">{{ t('gradebook.addCategory') }}</el-button>
      <el-form-item><el-checkbox v-model="form.active">{{ t('academic.active') }}</el-checkbox></el-form-item>
    </el-form>
    <template #footer><el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="busy" :disabled="!form?.name.trim()" @click="save">{{ t('common.save') }}</el-button></template>
  </el-dialog>
</template>
