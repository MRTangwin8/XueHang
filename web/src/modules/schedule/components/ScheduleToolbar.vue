<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useIsMobile } from '@/utils/format'
import { dayjs, today } from '@/utils/time'
import CampusSelect from '@/components/CampusSelect.vue'
import UserSelect from '@/components/UserSelect.vue'
import RoomSelect from '@/components/RoomSelect.vue'
import ClassSelect from './ClassSelect.vue'
import AddSession from './AddSession.vue'
import type { SessionPreset } from '../api'
import type { ScheduleFilters, ScheduleView } from '../useScheduleFilters'

const props = defineProps<{
  page: ScheduleView
  q: ScheduleFilters
  buildings?: string[]
  canCreate: boolean
  empty: boolean
}>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const mobile = useIsMobile()
const drawer = ref(false)
const add = ref<InstanceType<typeof AddSession>>()
const unit = computed(() => props.page === 'board' ? props.q.view : props.page)
const label = computed(() => {
  if (unit.value === 'day') return t('common.today')
  return t(unit.value === 'week' ? 'schedule.thisWeek' : 'schedule.thisMonth')
})
function shift(n: number) {
  props.q.date = dayjs(props.q.date).add(n, unit.value).format('YYYY-MM-DD')
}
function campusChanged() {
  props.q.roomId = null
  props.q.classGroupId = null
  props.q.building = ''
}
function open(extra?: SessionPreset) { add.value?.open(extra) }
defineExpose({ open })
</script>

<template>
  <div class="schedule-tools">
    <div class="nav">
      <el-button-group>
        <el-button icon="ArrowLeft" @click="shift(-1)" />
        <el-button @click="q.date = today()">{{ label }}</el-button>
        <el-button icon="ArrowRight" @click="shift(1)" />
      </el-button-group>
      <el-date-picker v-model="q.date" :type="page === 'board' ? 'date' : page"
        :format="page === 'week' ? t('schedule.yyyyWeekWw') : page === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD'"
        value-format="YYYY-MM-DD" :clearable="false" />
    </div>
    <el-radio-group v-if="page === 'board'" v-model="q.view" size="small">
      <el-radio-button value="day">{{ t('schedule.day') }}</el-radio-button>
      <el-radio-button value="week">{{ t('schedule.week') }}</el-radio-button>
    </el-radio-group>
    <el-radio-group v-if="page === 'month'" v-model="q.mode" size="small">
      <el-radio-button value="calendar">{{ t('schedule.calendar') }}</el-radio-button>
      <el-radio-button value="room">{{ t('schedule.byRoom') }}</el-radio-button>
    </el-radio-group>
    <el-button v-if="mobile" class="filter" @click="drawer = true">{{ t('schedule.filters') }}</el-button>
    <component :is="mobile ? 'el-drawer' : 'div'" v-model="drawer" :title="mobile ? t('schedule.filters') : undefined"
      class="filter-wrap" size="min(88vw,350px)" append-to-body>
      <div class="filters">
        <CampusSelect v-model="q.campusId" @change="campusChanged" />
        <UserSelect v-model="q.teacherId" identity="TEACHER" :placeholder="t('schedule.allTeachers')" />
        <ClassSelect v-model="q.classGroupId" :campus-id="q.campusId" include-finished />
        <el-select v-if="page === 'board'" v-model="q.building" :placeholder="t('schedule.allBuildings')" clearable @change="q.roomId = null">
          <el-option v-for="b in buildings" :key="b" :value="b" />
        </el-select>
        <RoomSelect v-model="q.roomId" :campus-id="q.campusId" :placeholder="t('schedule.allRooms')" @change="q.building = ''" />
        <el-select v-model="q.kinds" multiple collapse-tags collapse-tags-tooltip clearable :placeholder="t('schedule.allTypes')">
          <el-option value="CLASS" :label="t('schedule.groupClass')" />
          <el-option value="VIP" label="VIP" />
          <el-option value="OTHER" :label="t('schedule.otherBooking')" />
        </el-select>
        <el-button v-if="mobile" type="primary" @click="drawer = false">{{ t('common.close') }}</el-button>
      </div>
    </component>
    <AddSession v-if="canCreate" ref="add" :q="q" @saved="emit('saved')" />
  </div>
  <div v-if="empty && unit !== 'day'" class="empty-guide">
    {{ t(unit === 'week' ? 'schedule.emptyWeek' : 'schedule.emptyMonth') }}
    <el-button v-if="canCreate" link type="primary" icon="Plus" @click="open()">{{ t('schedule.addSession') }}</el-button>
  </div>
</template>

<style scoped>
.schedule-tools, .nav, .filters, .empty-guide { display:flex; align-items:center; gap:6px }
.schedule-tools { margin-bottom:12px }
.nav, .schedule-tools > :deep(.el-radio-group), .schedule-tools > :deep(.el-dropdown) { flex:none; flex-wrap:nowrap }
.nav :deep(.el-button) { padding-inline:9px }
.nav :deep(.el-date-editor) { width:135px }
.filter-wrap { flex:1; min-width:0 }
.filters :deep(.el-select) { min-width:0; flex:1; width:100% }
.filters :deep(.el-select__wrapper) { padding-inline:7px; gap:3px }
.empty-guide { justify-content:center; flex-wrap:wrap; padding:10px; margin-bottom:10px; background:var(--xh-primary-soft); border-radius:8px }
@media (min-width:768px) and (max-width:1370px) {
  .schedule-tools { flex-wrap:wrap }
  .filter-wrap { flex-basis:calc(100% - 180px) }
}
@media (max-width:767px) {
  .schedule-tools { display:grid; grid-template-columns:1fr auto auto }
  .nav { grid-column:1 / -1; justify-content:space-between }
  .filter { grid-column:2 }
  .schedule-tools > :deep(.el-radio-group) { justify-self:start }
  .nav :deep(.el-date-editor) { flex:1; min-width:0 }
  .filters { flex-direction:column; gap:16px; align-items:stretch }
  .filters :deep(.el-select) { flex:auto }
  .filter { margin-left:auto; padding-inline:8px }
  .schedule-tools :deep(.el-radio-button__inner) { padding-inline:6px }
  .schedule-tools :deep(.el-dropdown .el-button) { padding-inline:8px }
}
@media (max-width:365px) {
  .schedule-tools > :deep(.el-radio-group) { grid-column:1 / -1 }
}
</style>
