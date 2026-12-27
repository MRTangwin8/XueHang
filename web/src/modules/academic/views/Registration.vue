<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useAuth } from '@/stores/auth'
import StudentSelect from '@/components/StudentSelect.vue'
import { useDialogWidth } from '@/utils/format'
import { dropKey, current, full, registration, type Overview, type Roster, type SectionItem, type Summary } from '../registration'
import { local, useTerms } from '../useAcademic'
import TermSelect from '../components/TermSelect.vue'
import ChoiceStatus from '../components/ChoiceStatus.vue'
import ChoiceList from '../components/ChoiceList.vue'
import PhaseInfo from '../components/PhaseInfo.vue'
import RegistrationBatch from '../components/RegistrationBatch.vue'

const { t } = useI18n(), auth = useAuth(), width = useDialogWidth('940px')
const { term, termId, terms, termsReady, termsFailed, route, query } = useTerms()
const customName = (row: SectionItem) => row.name !== row.course.name && row.name !== `${row.course.name}（${term.value?.name}）`
const writable = computed(() => auth.can('academic.register') && !auth.me?.readOnly)
const info = ref<Overview>(), roster = ref<Roster>(), summary = ref<Summary>()
const promotion = ref<string[]>([])
const busy = ref(false), loading = ref(false), batch = ref(false), priority = ref('RANDOM'), programId = ref<number>()
const studentId = computed(() => Number(route.query.student) || undefined)
const sectionId = computed(() => Number(route.query.section) || undefined)
const section = computed(() => info.value?.sections.find(s => s.id === sectionId.value))
const search = ref(String(route.query.q || ''))
const filtered = computed(() => info.value?.sections.filter(r => [r.name, r.course.code, r.course.name].some(s => s.toLowerCase().includes(String(route.query.q || '').toLowerCase()))) ?? [])
const zone = computed(() => term.value?.campus.timezone)
const names = computed(() => new Map(roster.value?.rows.map(r => [r.studentId, r.student.name])))
const programs = computed(() => new Map(info.value?.programs.map(p => [p.id, p.name])))
const failed = ref(false)
let revision = 0
async function load() {
  const id = termId.value, sid = studentId.value, section = sectionId.value
  const version = ++revision
  if (!id) return
  failed.value = false; loading.value = true
  try {
    const data = await registration.overview(id)
    if (version !== revision) return
    info.value = data
    const [list, student] = await Promise.all([
      section && data.sections.some(s => s.id === section) ? registration.roster(section) : undefined,
      sid ? registration.summary(id, sid) : undefined,
    ])
    if (version !== revision) return
    roster.value = list; summary.value = student
  } catch {
    // HTTP 拦截器已提示错误，避免在加载失败后继续显示旧的抽签或名单数据。
    if (version === revision) { failed.value = true; roster.value = undefined; summary.value = undefined }
  } finally { if (version === revision) loading.value = false }
}
watch([termId, sectionId, studentId], ([id], [previous]) => {
  promotion.value = []
  if (id !== previous) info.value = undefined
  roster.value = undefined; summary.value = undefined; priority.value = 'RANDOM'; programId.value = undefined; batch.value = false
  load()
})
function chooseTerm(value: number) { query({ termId: value, section: undefined, student: undefined }) }
function chooseStudent(value?: number | null | number[]) { query({ student: Number(value) || undefined, section: undefined }) }
async function action(message: string, fn: () => Promise<unknown>) {
  if (busy.value || !await ElMessageBox.confirm(message, t('common.confirmTitle'), { type: 'warning' }).catch(() => false)) return
  busy.value = true
  try { if (await fn() !== false) ElMessage.success(t('common.operationSuccess')) }
  finally { busy.value = false; await load() }
}
function draw() {
  const s = section.value!
  const params = { kind: priority.value, programId: priority.value === 'PROGRAM' ? programId.value : undefined }
  action(t('academic.reg.drawConfirm', { name: s.name }), () => registration.draw(s.id, params))
}
function promote() {
  const s = section.value!
  action(t('academic.reg.promoteConfirm', { name: s.name }), async () => {
    const result = await registration.promote(s.id)
    const name = (id: number) => {
      const pupil = roster.value?.rows.find(r => r.studentId === id)?.student
      return pupil ? pupil.name + ' (' + pupil.studentNo + ')' : '#' + id
    }
    const lines = result.skipped.map(r => name(r.studentId) + ' · ' + r.reason)
    lines.push(t('academic.reg.promotedStudent', { name: result.studentId ? name(result.studentId) : '—' }))
    promotion.value = lines
    return false
  })
}
function drop(id: number, pupil: number, name: string, row: { status: string; updatedAt: string }) {
  action(t(dropKey(row.status) + 'Confirm', { name }), () => registration.drop(id, row, pupil))
}
</script>

<template>
  <div class="page" v-loading="loading || busy">
    <div class="page-card">
      <div class="toolbar">
        <TermSelect :model-value="termId" :terms="terms" @update:model-value="value => value && chooseTerm(value)" />
        <el-input v-model="search" clearable style="width:220px" :placeholder="t('academic.courseSearch')" @clear="query({ q: undefined })" @keyup.enter="query({ q: search.trim() || undefined })" />
        <el-button @click="query({ q: search.trim() || undefined })">{{ t('common.search') }}</el-button>
        <el-button icon="Refresh" :aria-label="t('common.refresh')" @click="load" />
        <span class="spacer" />
        <StudentSelect v-if="term" :key="term.campusId" :campus-id="term.campusId" :model-value="studentId" :placeholder="t('academic.reg.byStudent')" style="width:225px" @update:model-value="chooseStudent" />
      </div>
      <el-alert v-if="termsFailed || failed" type="error" :title="t('academic.loadFailed')" :closable="false" />
      <el-empty v-else-if="termsReady && !term" :description="t('academic.noTerm')" />
      <template v-else-if="term && info">
        <PhaseInfo :term="term" :phase="info.phase" />
        <template v-if="summary">
          <h3 class="page-title">{{ summary.student.name }} · {{ summary.student.studentNo }}</h3>
          <ChoiceList :term-name="term?.name" :data="summary" :can-drop="writable" @drop="r => drop(r.sectionId, summary!.student.id, r.name + ' · ' + summary!.student.name, r)" />
          <el-divider />
        </template>
        <el-table :data="filtered">
          <el-table-column :label="t('academic.sections')" min-width="175"><template #default="{ row }: any">
            <el-button type="primary" link @click="query({ section: row.id })">{{ customName(row) ? row.name : row.course.name }}</el-button><br />{{ row.course.code }}<template v-if="customName(row)"> · {{ row.course.name }}</template>
          </template></el-table-column>
          <el-table-column :label="t('academic.mode')" min-width="110"><template #default="{ row }: any">
            {{ t('academic.' + row.selectionMode) }} <el-tag v-if="row.lotteryAt" type="success">{{ t('academic.reg.drawn') }}</el-tag>
          </template></el-table-column>
          <el-table-column :label="t('academic.reg.seats')" min-width="120"><template #default="{ row }: any">{{ row.seatsTaken }} / {{ row.capacity ?? t('academic.unlimited') }}</template></el-table-column>
          <el-table-column prop="waiting" :label="t('academic.reg.status.WAITLIST')" min-width="90" />
          <el-table-column prop="applied" :label="t('academic.reg.status.APPLIED')" min-width="110" />
          <el-table-column :label="t('common.operation')" width="120" fixed="right"><template #default="{ row }: any">
            <el-button type="primary" link @click="query({ section: row.id })">{{ t('academic.reg.roster') }}</el-button>
          </template></el-table-column>
        </el-table>
      </template>
    </div>
    <el-dialog v-if="term && info && section" :model-value="true" :title="section.name + ' · ' + t('academic.reg.roster')" :width="width" @close="query({ section: undefined })">
      <div v-loading="busy || loading">
        <div class="toolbar">
          <router-link v-if="auth.can('academic.manage')" :to="{ path: '/academic/sections', query: { termId, view: section.id } }">{{ t('academic.sections') }} →</router-link>
          <strong>{{ t('academic.reg.seats') }} {{ section.seatsTaken }} / {{ section.capacity ?? t('academic.unlimited') }}</strong>
          <span>{{ t('academic.reg.status.WAITLIST') }} {{ section.waiting }}</span>
          <span class="spacer" />
          <el-button v-if="!roster && !loading" @click="load">{{ t('common.refresh') }}</el-button>
          <small v-if="roster && writable && section.waiting && full(section)">{{ t('academic.noSeat') }}</small>
          <el-button v-if="roster && writable && section.waiting" :disabled="full(section)" @click="promote">{{ t('academic.reg.promote') }}</el-button>
          <el-button v-if="roster && writable" type="primary" @click="batch = true">{{ t('academic.reg.batch') }}</el-button>
        </div>
        <div v-if="roster && writable && section.selectionMode === 'LOTTERY' && !section.lotteryAt" class="toolbar">
          <span>{{ t('academic.reg.priority') }}</span>
          <el-select v-model="priority" style="width:185px"><el-option v-for="k in ['RANDOM', 'YEAR', 'PROGRAM']" :key="k" :value="k" :label="t('academic.reg.' + k)" /></el-select>
          <el-select v-if="priority === 'PROGRAM'" v-model="programId" filterable style="width:185px" :placeholder="t('academic.reg.program')">
            <el-option v-for="p in info.programs" :key="p.id" :value="p.id" :label="p.name" />
          </el-select>
          <el-button type="warning" :disabled="!info.canDraw || (priority === 'PROGRAM' && !programId)" @click="draw">{{ t('academic.reg.draw') }}</el-button>
        </div>
        <el-alert v-if="promotion.length" type="info" @close="promotion = []">
          <div v-for="(line, i) in promotion" :key="i">{{ line }}</div>
        </el-alert>
        <el-tabs v-if="roster">
          <el-tab-pane :label="t('academic.reg.roster')">
            <el-table :data="roster.rows" max-height="440">
              <el-table-column :label="t('search.student')" min-width="160"><template #default="{ row }: any">
                <el-button link type="primary" @click="chooseStudent(row.studentId)">{{ row.student.name }} · {{ row.student.studentNo }}</el-button>
              </template></el-table-column>
              <el-table-column :label="t('academic.reg.program')" min-width="105"><template #default="{ row }: any">{{ programs.get(row.student.programId) || '—' }}</template></el-table-column>
              <el-table-column :label="t('academic.reg.year')" prop="student.academicYear" min-width="72" />
              <el-table-column :label="t('common.status')" min-width="130"><template #default="{ row }: any"><ChoiceStatus :status="row.status" :position="row.position" /></template></el-table-column>
              <el-table-column :label="t('academic.reg.action.APPLY')" min-width="148"><template #default="{ row }: any">{{ local(row.createdAt, zone) }}</template></el-table-column>
              <el-table-column v-if="writable" :label="t('common.operation')" width="110" fixed="right"><template #default="{ row }: any">
                <el-button v-if="current(row)" link type="danger" @click="drop(section!.id, row.studentId, section!.name + ' · ' + row.student.name, row)">{{ t(dropKey(row.status)) }}</el-button>
              </template></el-table-column>
            </el-table>
          </el-tab-pane>
          <el-tab-pane :label="t('academic.reg.log')">
            <el-table :data="roster.logs" max-height="440">
              <el-table-column :label="t('academic.reg.time')" width="155"><template #default="{ row }: any">{{ local(row.createdAt, zone) }}</template></el-table-column>
              <el-table-column :label="t('academic.reg.actor')" min-width="100"><template #default="{ row }: any">{{ row.actor || row.student || '—' }}</template></el-table-column>
              <el-table-column prop="student" :label="t('search.student')" min-width="110" />
              <el-table-column :label="t('common.operation')" min-width="130"><template #default="{ row }: any">
                {{ t('academic.reg.action.' + row.action) }} <ChoiceStatus v-if="row.detail.status" :status="row.detail.status" />
              </template></el-table-column>
              <el-table-column :label="t('academic.reason')" min-width="120"><template #default="{ row }: any">{{ row.detail.forceReason || row.detail.reason }}</template></el-table-column>
            </el-table>
          </el-tab-pane>
          <el-tab-pane v-if="roster.lottery" :label="t('academic.reg.drawLog')">
            <p>{{ t('academic.reg.priority') }}：{{ t('academic.reg.' + roster.lottery.priority.kind) }} {{ programs.get(roster.lottery.priority.programId || -1) }} · {{ roster.lottery.algorithm }}</p>
            <p>{{ t('academic.reg.seed') }}：{{ roster.lottery.seed }}</p>
            <el-table :data="roster.lottery.ranking" max-height="380">
              <el-table-column prop="rank" :label="t('academic.reg.ranking')" min-width="100" />
              <el-table-column :label="t('search.student')" min-width="120"><template #default="{ row }: any">{{ names.get(row.studentId) || '—' }}</template></el-table-column>
              <el-table-column :label="t('common.status')" min-width="110"><template #default="{ row }: any"><ChoiceStatus :status="row.status" /></template></el-table-column>
              <el-table-column prop="reason" :label="t('academic.reason')" min-width="100" />
            </el-table>
          </el-tab-pane>
        </el-tabs>
      </div>
      <RegistrationBatch v-if="batch" :row="section" :campus-id="term.campusId" :programs="info.programs" @close="batch = false" @saved="load" />
    </el-dialog>
  </div>
</template>
<style scoped>
p { overflow-wrap:anywhere; color:var(--xh-text-2) }
.el-button.is-link { white-space:normal; height:auto; text-align:left; line-height:1.6 }
</style>
