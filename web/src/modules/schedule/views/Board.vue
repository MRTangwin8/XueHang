<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 教室预约：班课 / VIP / 其他占用 统一在「教室 × 时间」网格上显示与预约 */
import { computed, ref, watch } from 'vue'
import { dayjs } from '@/utils/time'
import { scheduleApi, type Room } from '../api'
import { weekdayLabel, addDays, mondayOf } from '../utils'
import RoomBoard from '../components/RoomBoard.vue'
import SessionDrawer from '../components/SessionDrawer.vue'
import { useScheduleFilters } from '../useScheduleFilters'
import ScheduleToolbar from '../components/ScheduleToolbar.vue'
import KindLegend from '../components/KindLegend.vue'

const { t } = useI18n()

const { q, canCreate, list, loading, failed, sessions } = useScheduleFilters('board')
const toolbar = ref<InstanceType<typeof ScheduleToolbar>>()
const rooms = ref<Room[]>([])

const range = computed(() => (q.view === 'day' ? { from: q.date, to: addDays(q.date, 1) } : { from: mondayOf(q.date), to: addDays(mondayOf(q.date), 7) }))
const buildings = computed(() => [...new Set(rooms.value.map((r) => r.building || t('schedule.other')))])
const shownRooms = computed(() => rooms.value.filter(r =>
  (!q.roomId || r.id === q.roomId) && (!q.building || (r.building || t('schedule.other')) === q.building)))
const shownSessions = computed(() => {
  const ids = new Set(shownRooms.value.map((r) => r.id))
  return list.value.filter((s) => (s.roomId ? ids.has(s.roomId) : !q.building))
})
const counts = computed(() => {
  const c = { CLASS: 0, VIP: 0, OTHER: 0 } as Record<string, number>
  shownSessions.value.forEach((s) => c[s.kind]++)
  return c
})

const load = sessions(() => range.value)
const roomFailed = ref(false)
const roomLoading = ref(false)
let roomRequest = 0
async function loadRooms() {
  const seq = ++roomRequest
  roomLoading.value = true
  roomFailed.value = false
  try {
    const result = await scheduleApi.rooms(q.campusId)
    if (seq !== roomRequest) return
    rooms.value = result
    if (q.building && !buildings.value.includes(q.building)) q.building = ''
  } catch {
    if (seq === roomRequest) roomFailed.value = true
  } finally {
    if (seq === roomRequest) roomLoading.value = false
  }
}
watch(() => q.campusId, loadRooms, { immediate: true })
const filtered = computed(() => !!(q.teacherId || q.classGroupId || q.kinds.length))
function clearFilters() {
  Object.assign(q, { campusId: null, building: '', roomId: null, teacherId: null, classGroupId: null, kinds: [] })
}
const dateLabel = computed(() => {
  if (q.view === 'day') return `${q.date} ${weekdayLabel(dayjs(q.date).isoWeekday())}`
  const m = mondayOf(q.date)
  return `${m} ~ ${addDays(m, 6).slice(5)}`
})

// ---------------- 对话框 ----------------
const drawer = ref(false)
const currentId = ref<number | null>(null)

function open(id: number) {
  currentId.value = id
  drawer.value = true
}
</script>

<template>
  <div class="page">
    <div class="page-card board-card">
      <ScheduleToolbar ref="toolbar" page="board" :q="q" :can-create="canCreate" :buildings="buildings"
        :empty="!failed && !roomFailed && !roomLoading && !loading && !shownSessions.length" @saved="load" />
      <div v-if="failed || roomFailed" class="summary">{{ t('schedule.loadFailed') }} <el-button @click="load(); loadRooms()">{{ t('common.refresh') }}</el-button></div>
      <template v-else>
      <div class="summary">
        <span class="date-label">{{ dateLabel }}</span>
        <span class="muted">{{ t('schedule.sessionsGroupVipOther', { p0: shownSessions.length, p1: counts.CLASS, p2: counts.VIP, p3: counts.OTHER }) }}</span>
        <span class="spacer" />
        <KindLegend />
        <span v-if="canCreate" class="muted hint">{{ t('schedule.clickAnEmptySlotToBook') }}</span>
      </div>

      <div v-loading="loading || roomLoading">
        <div v-if="filtered" class="muted">{{ t('schedule.filteredHint') }} <el-button link @click="clearFilters">{{ t('schedule.clearFilters') }}</el-button></div>
        <el-empty v-if="!roomLoading && !loading && !shownRooms.length && !shownSessions.length" :description="t('schedule.noRoomsAtThisCampus')">
          <el-button v-if="q.campusId || q.roomId || q.building" @click="clearFilters">{{ t('schedule.clearFilters') }}</el-button>
        </el-empty>
        <RoomBoard v-else :filtered="filtered" :pending="loading || roomLoading"
          :rooms="shownRooms"
          :sessions="shownSessions"
          :mode="q.view"
          :date="q.view === 'day' ? q.date : mondayOf(q.date)"
          :can-create="canCreate"
          @create="toolbar?.open($event)"
          @open="open"
        />
      </div>
      </template>
    </div>

    <SessionDrawer v-model="drawer" :session-id="currentId" @changed="load" />
  </div>
</template>

<style scoped>
.board-card { padding-bottom: 14px; }
.summary { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-bottom: 10px; }
.summary .spacer { flex: 1; }
.date-label { font-weight: 650; font-size: 15px; }
.hint { padding-left: 4px; }
@media (max-width: 767px) {
  .hint { display: none; }
}
</style>
