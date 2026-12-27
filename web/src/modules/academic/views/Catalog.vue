<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDialogWidth } from '@/utils/format'
import { academic, type Campus, type Course } from '../api'
import { useManagement, useQuery } from '../useAcademic'

const { t } = useI18n()
const width = useDialogWidth('640px')
const { writable, busy, run, remove } = useManagement()
const { route, query } = useQuery()
const campuses = ref<Campus[]>([]), all = ref(false), rows = ref<Course[]>([])
const categories = ref<string[]>([]), draft = ref<string[]>([]), changing = ref(false)
const campusId = computed(() => Number(route.query.campusId) || undefined)
const search = ref(String(route.query.q ?? ''))
const visible = ref(false), form = ref<Course>()
const filtered = computed(() => rows.value.filter(r => (!campusId.value || !r.campusId || campusId.value === r.campusId)
  && (!route.query.category || r.category === route.query.category)
  && [r.name, r.nameEn, r.code].some(v => v?.toLowerCase().includes(String(route.query.q ?? '').toLowerCase()))))
const choices = computed(() => rows.value.filter(r => r.id !== form.value?.id && (!r.campusId || r.campusId === form.value?.campusId)))
async function load() { rows.value = await academic.courses() }
onMounted(async () => {
  const [c, cats] = await Promise.all([academic.campuses(), academic.categories(), load()])
  campuses.value = c.items; all.value = c.all; categories.value = cats
})
function edit(r?: Course) {
  form.value = r ? { ...r, prerequisiteIds: [...r.prerequisiteIds] } : {
    id: 0, campusId: campusId.value ?? (all.value ? null : campuses.value[0]?.id), code: '', name: '', nameEn: '', credits: 2,
    category: categories.value[0], description: '', prerequisiteIds: [], active: true, allowRetake: false,
  }
  visible.value = true
}
function save() {
  run(async () => {
    const row = form.value!
    await academic.save('courses', row.id, row)
    visible.value = false
    await load()
  })
}
function saveCategories() {
  run(async () => { categories.value = await academic.saveCategories(draft.value); changing.value = false; await query({ category: undefined }) })
}
</script>
<template>
  <div class="page"><div class="page-card">
    <div class="toolbar">
      <el-select :model-value="campusId" clearable :placeholder="t('common.allCampuses')" style="width:160px" @change="(campusId?: number) => query({ campusId })">
        <el-option v-for="c in campuses" :key="c.id" :label="c.name" :value="c.id" />
      </el-select>
      <el-select :model-value="route.query.category || undefined" clearable :placeholder="t('academic.category')" style="width:130px" @change="(category?: string) => query({ category })">
        <el-option v-for="c in categories" :key="c" :value="c" />
      </el-select>
      <el-input v-model="search" clearable :placeholder="t('academic.courseSearch')" style="width:200px" @clear="query({ q: undefined })" @keyup.enter="query({ q: search })" />
      <el-button @click="query({ q: search })">{{ t('common.search') }}</el-button><span class="spacer" />
      <el-button v-if="writable && all" @click="draft = [...categories]; changing = true">{{ t('academic.categories') }}</el-button>
      <el-button v-if="writable" type="primary" @click="edit()">{{ t('academic.addCourse') }}</el-button>
    </div>
    <el-table :data="filtered">
      <template v-if="writable && !rows.length" #empty>
        <el-button type="primary" link icon="Plus" @click="edit()">{{ t('academic.addCourse') }}</el-button>
      </template>
      <el-table-column prop="code" :label="t('academic.code')" min-width="110" />
      <el-table-column :label="t('academic.course')" min-width="165"><template #default="{ row }: any"><strong>{{ row.name }}</strong><br>{{ row.nameEn }}</template></el-table-column>
      <el-table-column :label="t('common.campus')" min-width="125"><template #default="{ row }: any">{{ campuses.find(c => c.id === row.campusId)?.name || t('academic.shared') }}</template></el-table-column>
      <el-table-column prop="credits" :label="t('academic.credits')" width="75" />
      <el-table-column prop="category" :label="t('academic.category')" />
      <el-table-column :label="t('academic.prerequisites')" min-width="130"><template #default="{ row }: any">{{ rows.filter(c => row.prerequisiteIds.includes(c.id)).map(c => c.name).join(' / ') || '—' }}</template></el-table-column>
      <el-table-column :label="t('common.status')" width="90"><template #default="{ row }: any"><el-tag :type="row.active ? 'success' : 'info'">{{ t(row.active ? 'academic.active' : 'academic.inactive') }}</el-tag></template></el-table-column>
      <el-table-column v-if="writable" :label="t('common.operation')" width="115" fixed="right"><template #default="{ row }: any">
        <template v-if="all || row.campusId">
          <el-button type="primary" link @click="edit(row)">{{ t('common.edit') }}</el-button>
          <el-button type="danger" link @click="remove('courses', row, load)">{{ t('common.delete') }}</el-button>
        </template>
      </template></el-table-column>
    </el-table>
    <el-dialog v-model="changing" :title="t('academic.categories')" :width="width">
      <p>{{ t('academic.categoryHint') }}</p>
      <el-select v-model="draft" multiple allow-create filterable default-first-option><el-option v-for="c in categories" :key="c" :value="c" /></el-select>
      <template #footer>
        <el-button @click="changing = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="busy" :disabled="!draft.length" @click="saveCategories">{{ t('common.save') }}</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="visible" :title="t('academic.course')" :width="width">
      <el-form v-if="form" label-position="top">
        <el-form-item :label="t('common.campus')"><el-select :model-value="form.campusId ?? 0" :disabled="!!form.id" @change="(id: number) => { if (form) { form.campusId = id || null; form.prerequisiteIds = [] } }">
          <el-option v-if="all" :value="0" :label="t('academic.shared')" />
          <el-option v-for="c in campuses" :key="c.id" :label="c.name" :value="c.id" />
        </el-select></el-form-item>
        <div class="cols">
          <el-form-item :label="t('academic.code')" required><el-input v-model="form.code" maxlength="60" /></el-form-item>
          <el-form-item :label="t('academic.name')" required><el-input v-model="form.name" maxlength="100" /></el-form-item>
          <el-form-item :label="t('academic.english')"><el-input v-model="form.nameEn" /></el-form-item>
          <el-form-item :label="t('academic.category')" required><el-select v-model="form.category"><el-option v-for="c in categories" :key="c" :value="c" /></el-select></el-form-item>
          <el-form-item :label="t('academic.credits')" required><el-input-number v-model="form.credits" :min="0" :max="20" :step="0.5" step-strictly /></el-form-item>
          <div><el-checkbox v-model="form.allowRetake">{{ t('academic.retake') }}</el-checkbox><el-checkbox v-model="form.active">{{ t('academic.active') }}</el-checkbox></div>
        </div>
        <el-form-item :label="t('academic.prerequisites')"><el-select v-model="form.prerequisiteIds" multiple filterable><el-option v-for="c in choices" :key="c.id" :label="c.code + ' · ' + c.name" :value="c.id" /></el-select></el-form-item>
        <el-form-item :label="t('academic.description')"><el-input v-model="form.description" type="textarea" :rows="3" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="visible = false">{{ t('common.cancel') }}</el-button><el-button type="primary" :loading="busy" :disabled="!form?.code.trim() || !form?.name.trim() || !form.category || form.credits == null" @click="save">{{ t('common.save') }}</el-button></template>
    </el-dialog>
  </div></div>
</template>
<style scoped>.cols { display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:0 16px; align-items:center }</style>
