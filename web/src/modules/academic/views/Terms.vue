<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDialogWidth } from '@/utils/format'
import { dayjs } from '@/utils/time'
import { academic, type Term, type Campus } from '../api'
import { local, useManagement, useQuery } from '../useAcademic'
import Periods from '../components/Periods.vue'

const { t } = useI18n()
const width = useDialogWidth('620px')
const { writable, busy, run, remove } = useManagement()
const { route, query } = useQuery()
const campuses = ref<Campus[]>([]), rows = ref<Term[]>([])
const campus = computed(() => campuses.value.find(c => c.id === Number(route.query.campusId)) ?? campuses.value[0])
const visible = ref(false)
const stampKeys = ['regStart', 'regEnd', 'changeEnd'] as const
const form = ref({ id: 0, name: '', startDate: '', endDate: '', regStart: '', regEnd: '', changeEnd: '', creditCap: null as number | null, status: 'PLANNING', note: '' })
const savedId = ref<number>()
const failed = ref(false)
async function load() {
  failed.value = false
  try { rows.value = await academic.terms() } catch (e) { failed.value = true; throw e }
}
onMounted(async () => {
  try {
    campuses.value = (await academic.campuses()).items
    await load()
  } catch { failed.value = true; return }
  await nextTick()
  if (route.hash === '#periods') document.getElementById('periods')?.scrollIntoView()
})
function edit(row?: Term) {
  const zone = campus.value.timezone
  form.value = { id: row?.id ?? 0, name: row?.name ?? '', status: row?.status ?? 'PLANNING', note: row?.note ?? '', creditCap: row?.creditCap ?? null,
    startDate: local(row?.startDate ?? null, zone, 'YYYY-MM-DD'), endDate: local(row?.endDate ?? null, zone, 'YYYY-MM-DD'),
    regStart: local(row?.regStart ?? null, zone), regEnd: local(row?.regEnd ?? null, zone), changeEnd: local(row?.changeEnd ?? null, zone) }
  visible.value = true
}
function save() {
  run(async () => {
    const f = form.value
    const times = Object.fromEntries(stampKeys.map(k => [k, f[k] ? dayjs.tz(f[k], campus.value.timezone).toISOString() : null]))
    const result = await academic.save('terms', f.id, { ...f, campusId: campus.value.id, ...times })
    savedId.value = result.id
    visible.value = false
    await load()
  })
}
</script>
<template>
  <div class="page">
    <div class="page-head">
      <el-select :model-value="campus?.id" style="width:200px" :placeholder="t('common.campus')" @change="(campusId: number) => query({ campusId })">
        <el-option v-for="c in campuses" :key="c.id" :value="c.id" :label="c.name" />
      </el-select>
      <span class="spacer" />
      <el-button v-if="writable && campus" type="primary" @click="edit()">{{ t('academic.setupTerm') }}</el-button>
    </div>
    <el-alert v-if="failed" type="error" :title="t('academic.loadFailed')" :closable="false" />
    <div v-else-if="campus" class="layout">
      <div class="page-card">
        <el-table :data="rows.filter(r => r.campusId === campus.id)">
          <template v-if="writable" #empty>
            <el-button type="primary" link icon="Plus" @click="edit()">{{ t('academic.setupTerm') }}</el-button>
          </template>
          <el-table-column :label="t('academic.term')" min-width="168">
            <template #default="{ row }: any"><div><strong>{{ row.name }}</strong></div>
              <el-button v-if="writable && row.status !== 'CLOSED'" link :type="savedId === row.id ? 'primary' : 'default'" @click="$router.push({ path: '/academic/sections', query: { termId: row.id } })">{{ t('academic.openSection') }} →</el-button>
              <div v-if="row.creditCap != null">{{ t('academic.creditCap') }}: {{ row.creditCap }}</div><el-tag size="small">{{ t('academic.' + row.status) }}</el-tag></template>
          </el-table-column>
          <el-table-column :label="t('academic.dates')" width="108"><template #default="{ row }: any">{{ local(row.startDate, campus.timezone, 'YYYY-MM-DD') }}<br>{{ local(row.endDate, campus.timezone, 'YYYY-MM-DD') }}</template></el-table-column>
          <el-table-column :label="t('academic.registration')" min-width="146"><template #default="{ row }: any">{{ local(row.regStart, campus.timezone) || '—' }}<br>{{ local(row.regEnd, campus.timezone) }}</template></el-table-column>
          <el-table-column :label="t('academic.changeEnd')" min-width="146"><template #default="{ row }: any">{{ local(row.changeEnd, campus.timezone) || '—' }}</template></el-table-column>
          <el-table-column v-if="writable" :label="t('common.operation')" width="115" fixed="right"><template #default="{ row }: any">
            <el-button link type="primary" @click="edit(row)">{{ t('common.edit') }}</el-button>
            <el-button link type="danger" @click="remove('terms', row, load)">{{ t('common.delete') }}</el-button>
          </template></el-table-column>
        </el-table>
      </div>
      <div id="periods" class="page-card"><Periods :campus="campus" /></div>
    </div>
    <el-dialog v-if="campus" v-model="visible" :width="width" :title="campus.name + ' · ' + t('academic.term')">
      <el-form label-position="top">
        <el-form-item :label="t('academic.termName')" required><el-input v-model="form.name" maxlength="100" /></el-form-item>
        <div class="dates">
          <el-form-item :label="t('common.startDate')" required><el-date-picker v-model="form.startDate" value-format="YYYY-MM-DD" /></el-form-item>
          <el-form-item :label="t('common.endDate')" required><el-date-picker v-model="form.endDate" value-format="YYYY-MM-DD" /></el-form-item>
          <el-form-item v-for="key in stampKeys" :key="key" :label="t('academic.' + key)"><el-date-picker v-model="form[key]" type="datetime" format="YYYY-MM-DD HH:mm" value-format="YYYY-MM-DD HH:mm" /></el-form-item>
          <el-form-item :label="t('academic.creditCap')"><el-input-number v-model="form.creditCap" :min="0" :step="0.5" :controls="false" :placeholder="t('academic.defaultCap')" /></el-form-item>
        </div>
        <el-form-item :label="t('common.status')"><el-radio-group v-model="form.status"><el-radio-button v-for="s in ['PLANNING','ACTIVE','CLOSED']" :key="s" :value="s">{{ t('academic.' + s) }}</el-radio-button></el-radio-group></el-form-item>
        <el-form-item :label="t('common.remark')"><el-input v-model="form.note" type="textarea" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="visible = false">{{ t('common.cancel') }}</el-button><el-button type="primary" :loading="busy" :disabled="!form.name.trim() || !form.startDate || !form.endDate" @click="save">{{ t('common.save') }}</el-button></template>
    </el-dialog>
  </div>
</template>
<style scoped>
.layout { display:grid; grid-template-columns:minmax(0,1fr) minmax(340px, 30%); gap:16px; align-items:start }
.layout > div { min-width:0 }
.dates { display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:0 12px }
@media(max-width:1360px){ .layout { grid-template-columns: minmax(0,1fr) } }
</style>
