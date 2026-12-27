<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '@/stores/auth'
import { academic, type Section } from '../api'
import { useManagement, useTerms, weekday } from '../useAcademic'
import SectionToolbar from '../components/SectionToolbar.vue'
import SyllabusDetail from '../components/SyllabusDetail.vue'

const { t } = useI18n()
const auth = useAuth()
const { term, termId, terms, termsReady, termsFailed, route, query } = useTerms()
const { writable, remove, run, busy } = useManagement()
const toolbar = ref<InstanceType<typeof SectionToolbar>>()
const hasPeriods = ref(false)
const loaded = ref(false)
const archived = ref<Awaited<ReturnType<typeof academic.archived>>>([])
async function recycle() {
  const id = termId.value
  if (!id) return
  const data = await academic.archived(id)
  if (id === termId.value) { archived.value = data; dialog.value = 'recycle' }
}
function restore(id: number) {
  run(async () => { await academic.restore(id); dialog.value = ''; await load() })
}
const rows = ref<Section[]>([]), selected = ref<Section>(), dialog = ref('')
const failed = ref(false)
let revision = 0
async function load() {
  const v = ++revision
  failed.value = false
  const id = termId.value
  if (!id) return
  const data = await academic.sections(id).catch(() => { if (v === revision) failed.value = true })
  if (data && v === revision && id === termId.value) {
    rows.value = data.sections
    hasPeriods.value = !!data.periods.length
    loaded.value = true
    if (route.query.view) {
      const row = rows.value.find(r => r.id === Number(route.query.view))
      if (row) detail(row)
      void query({ view: undefined })
    }
  }
}
watch(termId, () => {
  rows.value = []
  hasPeriods.value = false
  loaded.value = false
  dialog.value = ''
  void load()
})
function detail(row: Section) {
  selected.value = row
  dialog.value = 'detail'
}
</script>
<template>
  <div class="page"><div class="page-card">
    <SectionToolbar ref="toolbar" v-model="termId" :terms="terms" :term="term" :sections="rows"
      :ready="termsReady && (!term || loaded)" :has-periods="hasPeriods" :reload="load">
      <template #actions>
        <el-button @click="recycle">{{ t('common.recycleBin') }}</el-button>
      </template>
    </SectionToolbar>
    <el-alert v-if="termsFailed" type="error" :title="t('academic.loadFailed')" :closable="false" />
    <el-empty v-if="termsReady && !term && !writable" :description="t('academic.noTerm')" />
    <template v-if="term">
      <el-alert v-if="failed" type="error" :title="t('academic.loadFailed')" :closable="false" />
      <el-table v-else-if="loaded" :data="rows">
        <el-table-column :label="t('academic.sections')" min-width="190"><template #default="{ row }: any"><el-button link type="primary" @click="detail(row)">{{ row.name }}</el-button><br>{{ row.course.code }} · {{ row.course.category }}</template></el-table-column>
        <el-table-column prop="teacher.name" :label="t('academic.teacher')" min-width="100" />
        <el-table-column :label="t('academic.timetable')" min-width="185"><template #default="{ row }: any">
          <template v-if="!row.slots.length">
            <el-button v-if="writable && term.status !== 'CLOSED'" link type="primary" @click="toolbar?.edit(row)">{{ t('academic.noSlots') }}</el-button>
            <span v-else>{{ t('academic.noSlots') }}</span>
          </template>
          <div v-for="p in row.slots" :key="p.id">{{ weekday(p.weekday) }} · {{ t('academic.periodNo', { n: p.period }) }} · {{ p.roomName }}</div>
        </template></el-table-column>
        <el-table-column :label="t('academic.mode')" min-width="110"><template #default="{ row }: any">{{ t('academic.' + row.selectionMode) }}<br><router-link v-if="auth.can('academic.register')" :to="{ path: '/academic/registration', query: { termId, section: row.id } }">{{ row.seatsTaken }} / {{ row.capacity ?? t('academic.unlimited') }} · {{ t('academic.reg.roster') }}</router-link><span v-else>{{ row.seatsTaken }} / {{ row.capacity ?? t('academic.unlimited') }}</span></template></el-table-column>
        <el-table-column v-if="writable" :label="t('common.operation')" width="260" fixed="right"><template #default="{ row }: any">
          <el-button v-if="row.teacher?.id === auth.me?.id || auth.can('academic.grade')" type="primary" link @click="$router.push({ path: '/academic/grades', query: { section: row.id } })">{{ t('transcript.grades') }}</el-button>
          <template v-if="term.status !== 'CLOSED'">
            <el-button type="primary" link @click="toolbar?.preview(row)">{{ t('academic.preview') }}</el-button>
            <el-button type="primary" link @click="toolbar?.edit(row)">{{ t('common.edit') }}</el-button>
            <el-button type="danger" link @click="remove('sections', row, load)">{{ t('common.delete') }}</el-button>
          </template>
        </template></el-table-column>
      </el-table>
      <SyllabusDetail v-if="dialog === 'detail' && selected" :row="selected" @close="dialog = ''" />
      <el-dialog :model-value="dialog === 'recycle'" width="min(520px,94vw)" :title="t('common.recycleBin')" @close="dialog = ''">
        <el-table :data="archived">
          <el-table-column prop="course.code" :label="t('academic.code')" />
          <el-table-column prop="classGroup.name" :label="t('academic.className')" />
          <el-table-column width="106"><template #default="{ row }: any"><el-button type="primary" link :disabled="busy" @click="restore(row.id)">{{ t('common.restore') }}</el-button></template></el-table-column>
        </el-table>
      </el-dialog>
    </template>
  </div></div>
</template>
