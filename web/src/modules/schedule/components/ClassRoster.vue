<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { useDialogWidth, useIsMobile } from '@/utils/format'
import { dayjs } from '@/utils/time'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import StudentSelect from '@/components/StudentSelect.vue'
import DictTag from '@/components/DictTag.vue'
import { attendanceApi, type ImportResult } from '@/modules/service/api'
import RosterImpact from './RosterImpact.vue'

const props = defineProps<{ group: number; attendance?: boolean }>()
const emit = defineEmits<{ changed: []; loaded: [name: string] }>()
const { t } = useI18n()
const auth = useAuth()
type Row = { id: number; periodId: number; updatedAt: string; name: string; studentNo: string; status: string; start: string; end: string | null; current: boolean; pending: 'incoming' | 'outgoing' | null; counterpart?: string; reason?: string; canCancel?: boolean }
type Roster = { name: string; today: string; locked: boolean; rows: Row[]; targets: { id: number; name: string; campus: { name: string } }[] }
const roster = ref<Roster>()
const date = ref(''), asOf = ref(''), reason = ref(''), text = ref('')
const target = ref<number>(), pick = ref<number[]>([]), selected = ref<Row[]>([])
const result = ref<ImportResult>()
const busy = ref(false), mode = ref('pick')
const mobile = useIsMobile(), search = ref(''), conflicts = ref<number[]>([])
const impact = ref<InstanceType<typeof RosterImpact>>()
const ready = computed(() => !!date.value && (date.value >= (roster.value?.today ?? '') || impact.value?.ready))
const picker = ref<HTMLElement>(), width = useDialogWidth('460px')
const dialog = ref(false), moving = ref(false), people = ref<Row[]>([]), when = ref('')
const changeImpact = ref<InstanceType<typeof RosterImpact>>()
const destination = computed(() => roster.value?.targets.find(g => g.id === target.value))
const canChange = computed(() => !!when.value && (when.value >= roster.value!.today || changeImpact.value?.ready))
function openChange(list: Row[], transfer: boolean) {
  moving.value = transfer; people.value = [...list]; when.value = roster.value!.today
  reason.value = ''; target.value = undefined; dialog.value = true
}
const canMove = computed(() => editable.value && !asOf.value && auth.can('class.manage'))
const editable = computed(() => roster.value && !roster.value.locked && !auth.me?.readOnly && auth.can(props.attendance ? 'attendance.manage' : 'class.manage'))
const rows = computed(() => roster.value?.rows.filter(r => r.current) ?? [])
const filtered = computed(() => rows.value.filter(r => `${r.name} ${r.studentNo}`.toLowerCase().includes(search.value.trim().toLowerCase())))
const pending = computed(() => roster.value?.rows.filter(r => r.pending) ?? [])
const path = computed(() => `/schedule/roster/${props.group}`)
const students = computed(() => props.attendance ? `/service/attendance/classes/${props.group}/students` : `/schedule/classes/${props.group}/students`)
let sequence = 0
async function load() {
  const n = ++sequence
  const requested = asOf.value
  const data = await api.get<Roster>(path.value, { date: requested || undefined }).catch(() => {
    if (n === sequence) asOf.value = loadedDate.value
  })
  if (!data || n !== sequence) return
  loadedDate.value = requested
  roster.value = data
  search.value = ''
  conflicts.value = []
  emit('loaded', data.name)
  date.value ||= data.today
  selected.value = []
}
const loadedDate = ref('')
watch(() => props.group, () => {
  dialog.value = false
  loadedDate.value = ''
  date.value = asOf.value = reason.value = text.value = ''
  pick.value = []; target.value = result.value = roster.value = undefined
  load()
}, { immediate: true })
async function save(action: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  try {
    await action()
    dialog.value = false
    target.value = undefined
    reason.value = ''
    date.value = asOf.value = ''
    await load()
    emit('changed')
  } catch (err: any) {
    const details = err.response?.data?.details
    conflicts.value = details?.studentIds ?? []
    if (details?.hits) { preview.value = details; force.value = false }
  } finally { busy.value = false }
}
function add() {
  return save(async () => {
    if (props.attendance) {
      result.value = await attendanceApi.addStudents(props.group, { date: date.value, ...(mode.value === 'pick' ? { studentIds: pick.value } : { importText: text.value }) })
      if (mode.value === 'import') text.value = result.value.unmatched.map(u => u.line).join('\n')
      ElMessage.success(t('schedule.addedStudents', { p0: result.value.added }))
    } else {
      const r = await api.post<{ added: number }>(students.value, { studentIds: pick.value, date: date.value })
      ElMessage.success(t('schedule.addedStudents', { p0: r.added }))
    }
    pick.value = []
  })
}
const version = (r: Row) => ({ periodId: r.periodId, updatedAt: r.updatedAt })
const depart = (r: Row, day: string) => api.delete(`${students.value}/${r.id}`, { date: day, ...version(r) })
function removeSelected() {
  return save(() => api.post(`${path.value}/remove`, { date: when.value, students: payload.value.students }))
}
const cancel = (r: Row) => save(() => api.post(`${path.value}/cancel`, version(r)))
type Preview = { hits: { id: number; dates: string[] }[]; force: string | null }
const preview = ref<Preview>(), checking = ref(false), force = ref(false)
const payload = computed(() => ({ targetId: dialog.value && moving.value ? target.value : undefined, date: when.value, students: people.value.map(r => ({ id: r.id, ...version(r) })) }))
watch(payload, async (body, _, cleanup) => {
  let active = true
  cleanup(() => { active = false })
  preview.value = undefined
  checking.value = force.value = false
  conflicts.value = []
  if (!body.targetId || !body.date || !body.students.length) return
  checking.value = true
  try {
    const data = await api.post<Preview>(`${path.value}/transfer`, { ...body, preview: true })
    if (active) { preview.value = data; conflicts.value = data.hits.map(h => h.id) }
  } catch (err: any) {
    if (active) conflicts.value = err.response?.data?.details?.studentIds ?? []
  } finally { if (active) checking.value = false }
})
const move = () => save(() => api.post(`${path.value}/transfer`, { ...payload.value, reason: reason.value, force: force.value ? preview.value?.force : undefined }))
function view(day: string) { asOf.value = day; load() }
function focusPicker() {
  picker.value?.scrollIntoView({ block: 'center' })
  picker.value?.querySelector<HTMLElement>('input,textarea')?.focus()
}
</script>

<template>
  <div v-if="roster" v-loading="loadedDate !== asOf" class="roster">
    <el-alert v-if="roster.locked" :title="t('service.text.rosterLocked')" type="info" :closable="false" />
    <div class="toolbar"><strong>{{ t('schedule.member.total', { n: rows.length }) }}</strong>
      <el-input v-model="search" clearable :placeholder="t('schedule.member.search')" style="flex: 1; min-width: 130px" />
      <el-button v-if="!asOf" link type="primary" :disabled="busy" @click="view(roster.today)">{{ t('schedule.member.past') }}</el-button>
    </div>
    <div v-if="asOf" class="toolbar">
      {{ t('schedule.member.asOf') }}<el-date-picker v-model="asOf" value-format="YYYY-MM-DD" :clearable="false" @change="load" />
      <el-button link type="primary" @click="view('')">{{ t('schedule.member.today') }}</el-button>
    </div>
    <template v-if="editable && !asOf">
      <el-radio-group v-if="attendance" v-model="mode" size="small">
        <el-radio-button value="pick">{{ t('service.text.selectExistingStudents') }}</el-radio-button>
        <el-radio-button value="import">{{ t('service.text.bulkImport') }}</el-radio-button>
      </el-radio-group>
      <div ref="picker" class="toolbar add-row">
        <StudentSelect v-if="mode === 'pick'" v-model="pick" multiple status="ENROLLED" :placeholder="t('schedule.searchAndAddStudents')" style="flex: 1; min-width: 170px" />
        <el-input v-else v-model="text" type="textarea" :rows="5" :placeholder="t('service.text.pasteOneStudentIdOrNamePerLineE')" />
        <i18n-t keypath="schedule.member.since" tag="span" class="since" scope="global">
          <template #date><el-date-picker v-model="date" value-format="YYYY-MM-DD" :clearable="false" :aria-label="t('schedule.member.effective')" /></template>
        </i18n-t>
        <el-button type="primary" :loading="busy" :disabled="!ready || (mode === 'pick' ? !pick.length : !text.trim())" @click="add">{{ t('schedule.add') }}</el-button>
      </div>
      <RosterImpact v-if="date < roster.today" ref="impact" :group="group" :start="date" />
      <div v-if="result">
        {{ t('service.text.matchedStudentsNewlyAdded', { matched: result.matched.length, added: result.added }) }}
        <span v-if="result.existed">{{ t('service.text.alreadyInClass', { n: result.existed }) }}</span>
        <div v-for="u in result.unmatched" :key="u.line" class="text-danger">{{ u.line }} · {{ u.reason }}</div>
      </div>
    </template>
    <div v-if="!asOf && pending.length" class="pending">
      <div v-for="r in pending" :key="r.periodId" class="toolbar">
        {{ r.name }} · {{ t(`schedule.member.${r.pending}`, { date: r.pending === 'incoming' ? r.start : r.end }) }}
        <span v-if="r.counterpart">{{ r.pending === 'incoming' ? '←' : '→' }} {{ r.counterpart }}</span>
        <span v-if="r.reason">{{ r.reason }}</span>
        <el-button v-if="editable && r.canCancel !== false" link type="primary" :disabled="busy" @click="cancel(r)">{{ t('schedule.member.undo') }}</el-button>
      </div>
    </div>
    <el-dialog v-model="dialog" append-to-body :width="width" :title="t(moving ? 'schedule.member.move' : 'schedule.remove')"
      :show-close="!busy" :close-on-click-modal="false" :close-on-press-escape="!busy" destroy-on-close>
      <div class="transfer">
        <div class="pending"><div><span v-for="(r, i) in people" :key="r.id" :class="{ 'text-danger': conflicts.includes(r.id) }">{{ i ? ' · ' : '' }}{{ r.name }} ({{ r.studentNo }})</span></div></div>
        <el-select v-if="moving" v-model="target" filterable clearable :disabled="busy" :placeholder="t('schedule.member.target')">
          <el-option v-for="g in roster.targets" :key="g.id" :value="g.id" :label="g.name + ' · ' + g.campus.name" />
        </el-select>
        <label>{{ t(moving ? 'schedule.member.effective' : 'schedule.member.leave') }}
          <el-date-picker v-model="when" :disabled="busy" value-format="YYYY-MM-DD" :clearable="false" style="width: 100%" />
        </label>
        <el-input v-if="moving" v-model="reason" maxlength="500" :disabled="busy" :placeholder="t('schedule.member.moveReason')" />
        <RosterImpact v-if="when < roster.today" ref="changeImpact" :group="group" :start="when" :target="target" />
        <div v-if="preview?.hits.length" class="pending text-danger">
          <div v-for="hit in preview.hits" :key="hit.id">{{ people.find(r => r.id === hit.id)?.name }} · {{ t('schedule.studentConflict') }} ({{ hit.dates.length }}) · {{ hit.dates.join(', ') }}</div>
          <el-checkbox v-if="preview.force" v-model="force">{{ t('schedule.member.force') }}</el-checkbox>
        </div>
        <strong v-if="destination && when">{{ t('schedule.member.moveHint', { date: when, last: dayjs.utc(when).subtract(1, 'day').format('YYYY-MM-DD'), from: roster.name, to: destination.name }) }}</strong>
      </div>
      <template #footer>
        <el-button :disabled="busy" @click="dialog = false">{{ t('common.cancel') }}</el-button>
        <el-button v-if="moving" type="primary" :loading="busy || checking" :disabled="!canChange || !preview || (!!preview.hits.length && !force)" @click="move">{{ t('schedule.member.move') }} ({{ people.length }})</el-button>
        <el-button v-else type="danger" :loading="busy" :disabled="!canChange || !people.length" @click="removeSelected">{{ t('schedule.remove') }} ({{ people.length }})</el-button>
      </template>
    </el-dialog>
    <div v-if="editable && !asOf && selected.length" class="toolbar batch">
      <el-button v-if="canMove" type="primary" :disabled="busy" @click="openChange(selected, true)">{{ t('schedule.member.bulkMove') }} ({{ selected.length }})</el-button>
      <el-button type="danger" plain :disabled="busy" @click="openChange(selected, false)">{{ t('schedule.member.bulkRemove') }} ({{ selected.length }})</el-button>
    </div>
    <el-empty v-if="!rows.length" :description="t('common.noData')" :image-size="70">
      <el-button v-if="editable && !asOf" type="primary" @click="focusPicker">{{ t('schedule.member.add') }}</el-button>
    </el-empty>
    <el-table v-else :key="`${group}:${asOf}:${sequence}`" :data="filtered" row-key="periodId" size="small" @selection-change="selected = $event">
      <el-table-column v-if="editable && !asOf" type="selection" reserve-selection width="36" :selectable="(r: Row) => !r.end" />
      <el-table-column :label="t('profile.name')" min-width="85">
        <template #default="{ row }: any"><strong :class="{ 'text-danger': conflicts.includes(row.id) }">{{ row.name }}</strong><div class="muted">{{ row.studentNo }}</div><div v-if="mobile" class="muted">{{ t('schedule.joined') }} {{ row.start }}</div><DictTag v-if="attendance" dict="studentStatuses" :value="row.status" /></template>
      </el-table-column>
      <el-table-column v-if="!mobile" :label="t('schedule.joined')" prop="start" width="100" />
      <el-table-column v-if="editable && !asOf" :width="mobile ? 98 : 138">
        <template #default="{ row }: any">
          <div v-if="!row.end" class="actions">
            <el-button v-if="canMove" link type="primary" :disabled="busy" @click="openChange([row], true)">{{ t('schedule.member.move') }}</el-button>
            <el-button link type="danger" :disabled="busy" @click="save(() => depart(row, roster!.today))">{{ t('schedule.remove') }}</el-button>
          </div>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<style scoped>
.roster { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
.roster .toolbar { margin: 0; }
.transfer, .pending { display: grid; gap: 10px; overflow-wrap: anywhere; }
.pending { max-height: 180px; overflow: auto; }
.batch { position: sticky; top: 0; z-index: 4; background: var(--el-bg-color); padding-block: 6px; }
.since, .actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.since :deep(.el-date-editor.el-input) { width: 136px !important; }
.roster .el-button { white-space: normal; height: auto; min-height: 30px; margin: 0; max-width: 100%; overflow-wrap: anywhere; }
.transfer { grid-template-columns: minmax(0, 1fr); }
.transfer :deep(.el-checkbox) { white-space: normal; height: auto; }
@media (max-width: 600px) {
  .roster { gap: 16px; }
  .roster .toolbar { gap: 10px; }
  .add-row :deep(.el-select) { flex-basis: 100% !important; }
  .roster :deep(.el-date-editor) { max-width: 100%; }
  .roster :deep(.el-table__cell) { padding-block: 9px; }
}
</style>
