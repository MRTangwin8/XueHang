<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '@/stores/auth'
import { academic, type Section } from '../api'
import { useManagement, useTerms, weekday } from '../useAcademic'
import TermSelect from '../components/TermSelect.vue'
import SectionEditor from '../components/SectionEditor.vue'
import Generate from '../components/Generate.vue'
import SyllabusDetail from '../components/SyllabusDetail.vue'

const { t } = useI18n()
const auth = useAuth()
const { term, termId, terms } = useTerms()
const { writable, remove, run, busy } = useManagement()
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
async function load() {
  const id = termId.value
  if (!id) return
  const data = await academic.sections(id)
  if (id === termId.value) rows.value = data.sections
}
watch(termId, () => { rows.value = []; dialog.value = ''; load() })
function open(kind: string, row?: Section) { selected.value = row; dialog.value = kind }
async function saved(id: number, changed: boolean) {
  dialog.value = ''
  await load()
  if (changed) open('generate', rows.value.find(r => r.id === id))
}
</script>
<template>
  <div class="page"><div class="page-card">
    <div class="toolbar"><TermSelect v-model="termId" :terms="terms" /><span class="spacer" />
      <el-button v-if="writable && term" @click="recycle">{{ t('common.recycleBin') }}</el-button>
      <el-button v-if="writable && term" type="primary" @click="open('edit')">{{ t('common.add') }}</el-button>
    </div>
    <el-empty v-if="!term" :description="t('academic.noTerm')" />
    <template v-else>
      <el-table :data="rows">
        <el-table-column :label="t('academic.sections')" min-width="190"><template #default="{ row }: any"><el-button link type="primary" @click="open('detail', row)">{{ row.name }}</el-button><br>{{ row.course.code }} · {{ row.course.category }}</template></el-table-column>
        <el-table-column prop="teacher.name" :label="t('academic.teacher')" min-width="100" />
        <el-table-column :label="t('academic.timetable')" min-width="185"><template #default="{ row }: any">
          <div v-for="p in row.slots" :key="p.id">{{ weekday(p.weekday) }} · {{ t('academic.periodNo', { n: p.period }) }} · {{ p.roomName }}</div>
        </template></el-table-column>
        <el-table-column :label="t('academic.mode')" min-width="110"><template #default="{ row }: any">{{ t('academic.' + row.selectionMode) }}<br>{{ row.seatsTaken }} / {{ row.capacity ?? t('academic.unlimited') }}</template></el-table-column>
        <el-table-column v-if="writable" :label="t('common.operation')" width="260" fixed="right"><template #default="{ row }: any">
          <el-button v-if="row.teacher?.id === auth.me?.id || auth.can('academic.grade')" type="primary" link @click="$router.push({ path: '/academic/grades', query: { section: row.id } })">{{ t('transcript.grades') }}</el-button>
          <el-button type="primary" link @click="open('generate', row)">{{ t('academic.preview') }}</el-button>
          <el-button type="primary" link @click="open('edit', row)">{{ t('common.edit') }}</el-button>
          <el-button type="danger" link @click="remove('sections', row, load)">{{ t('common.delete') }}</el-button>
        </template></el-table-column>
      </el-table>
      <SectionEditor v-if="dialog === 'edit'" :row="selected" :term="term" @close="dialog = ''" @saved="saved" />
      <Generate v-if="dialog === 'generate' && selected" :row="selected" :term="term" @close="dialog = ''" />
      <SyllabusDetail v-if="dialog === 'detail' && selected" :row="selected" @close="dialog = ''" />
      <el-dialog :model-value="dialog === 'recycle'" width="min(520px,94vw)" :title="t('common.recycleBin')" @close="dialog = ''">
        <el-table :data="archived">
          <el-table-column prop="course.code" :label="t('academic.code')" />
          <el-table-column prop="classGroup.name" :label="t('academic.className')" />
          <el-table-column width="106"><template #default="{ row }"><el-button type="primary" link :disabled="busy" @click="restore(row.id)">{{ t('common.restore') }}</el-button></template></el-table-column>
        </el-table>
      </el-dialog>
    </template>
  </div></div>
</template>
