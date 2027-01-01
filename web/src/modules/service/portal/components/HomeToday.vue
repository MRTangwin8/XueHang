<script setup lang="ts">
/**
 * 学生端首页 · 今日课程：今天的课次（班课 + 一对一）和下一节课。
 * 开启了学生自助签到时：老师开启签到的课显示「立即签到」，已签到的显示时间；上课前后每 20 秒刷新一次。
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { dayjs, fmtTime, tz, toApi } from '@/utils/time'
import { useDict } from '@/stores/dict'
import { portalApi, type TimetableItem } from '@/modules/schedule/api'
import { addDays, dateOf, kindStyle, timeRange, weekdayLabel } from '@/modules/schedule/utils'
import { learningApi, type PortalCheckinSession } from '@/modules/learning/api'

const { t } = useI18n()
const dict = useDict()
const items = ref<TimetableItem[]>([])
const props = defineProps<{ now: number; confirming?: number }>()
defineEmits<{ confirm: [session: TimetableItem] }>()
const day = computed(() => tz(props.now).format('YYYY-MM-DD'))
const loading = ref(false)
const failed = ref(false)
let revision = 0
async function load() {
  const rev = ++revision
  loading.value = true
  failed.value = false
  items.value = []
  try {
    const rows = await portalApi.timetable(toApi(day.value), toApi(addDays(day.value, 8)))
    if (rev === revision) items.value = rows
  } catch {
    if (rev === revision) failed.value = true
  } finally {
    if (rev === revision) loading.value = false
  }
}
watch(day, load, { immediate: true })

// ---------------- 课堂签到 ----------------
const checkOn = computed(() => !!dict.rules?.studentCheckIn)
const checkins = ref(new Map<number, PortalCheckinSession>())
const checkFailed = ref(false)
let checkRevision = 0
async function loadCheckins() {
  if (!checkOn.value) return
  const rev = ++checkRevision
  try {
    const r = await learningApi.portalSessions()
    if (rev !== checkRevision) return
    checkFailed.value = false
    checkins.value = new Map(r.sessions.map((x) => [x.id, x]))
  } catch {
    if (rev !== checkRevision) return
    checkins.value.clear()
    checkFailed.value = true
  }
}
const inWindow = (s: TimetableItem) => props.now >= Date.parse(s.startAt) - 30 * 60_000 && props.now <= Date.parse(s.endAt) + 15 * 60_000
watch([day, checkOn], () => {
  ++checkRevision
  checkins.value.clear()
  checkFailed.value = false
  loadCheckins()
}, { immediate: true })
const ended = (s: TimetableItem) => Date.parse(s.endAt) <= props.now
const live = computed(() => items.value.filter(s => s.status !== 'CANCELLED').sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt)))
const todayList = computed(() => live.value.filter(s => dateOf(s.startAt) === day.value).sort((a, b) => Number(ended(a)) - Number(ended(b))))
const next = computed(() => live.value.find(s => Date.parse(s.startAt) > props.now))
const unmatched = computed(() => [...checkins.value.values()].filter(s => s.open && !s.mine && !todayList.value.some(row => row.id === s.id)))
watch(() => props.now, (now, old) => {
  if (todayList.value.some(s => s.kind === 'VIP' && old < Date.parse(s.startAt) && Date.parse(s.startAt) <= now)) void load()
  if (!checkOn.value || tz(old).format('YYYY-MM-DD') !== day.value) return
  const watching = todayList.value.some(s => s.kind === 'CLASS' && !checkins.value.get(s.id)?.mine && (inWindow(s) || checkins.value.get(s.id)?.open))
  if (now - old > 25_000 || watching || unmatched.value.length) loadCheckins()
})
const where = (s: TimetableItem) => [s.room?.building, s.room?.name].filter(Boolean).join(' · ')
const nextLabel = (s: TimetableItem) => {
  const d = dateOf(s.startAt)
  const label = d === addDays(day.value, 1) ? t('schedule.tomorrow') : `${d.slice(5)} ${weekdayLabel(dayjs(d).isoWeekday())}`
  return `${label} ${timeRange(s)}`
}
</script>

<template>
  <section class="page-card">
    <div class="section-head">
      <h3 class="page-title">{{ t('service.text.homeToday') }}</h3>
      <router-link to="/portal/timetable">{{ t('service.text.viewTimetable') }}</router-link>
    </div>
    <p v-if="loading" class="meta">{{ t('common.loading') }}</p>
    <el-button v-else-if="failed" link type="primary" @click="load">{{ t('service.text.sectionRetry') }}</el-button>
    <div v-else-if="todayList.length" class="today-list">
      <div v-for="s in todayList" :key="s.id" class="lesson" :class="{ ended: ended(s) }" :style="kindStyle(s.kind)">
        <b v-if="!ended(s) && Date.parse(s.startAt) <= now">{{ t('service.text.inClass') }}</b>
        <b v-else-if="next?.id === s.id">{{ t('service.text.homeNextLesson') }}</b>
        <b class="time">{{ timeRange(s) }}</b>
        <span class="title">{{ s.title }}</span>
        <span class="meta">{{ [where(s), s.teacher?.name].filter(Boolean).join(' · ') }}</span>
        <el-button v-if="s.kind === 'VIP' && s.canConfirm" type="primary" class="ck" :loading="confirming === s.id" :disabled="!!confirming" @click="$emit('confirm', s)">{{ t('schedule.confirmHours') }}</el-button>
        <template v-if="checkins.get(s.id)">
          <el-tag v-if="checkins.get(s.id)!.mine?.checkedInAt" size="small" type="success" round class="ck">
            {{ t('learning.portal.done', { time: fmtTime(checkins.get(s.id)!.mine!.checkedInAt) }) }}
          </el-tag>
          <span v-else-if="checkins.get(s.id)!.mine" class="meta ck">{{ t('learning.portal.byTeacher') }} · {{ dict.label('attendanceStatuses', checkins.get(s.id)!.mine!.status) }}</span>
          <router-link v-else-if="checkins.get(s.id)!.open" :to="`/portal/checkin?s=${s.id}`" class="ck">
            <el-button type="primary" round icon="Iphone">{{ t('learning.portal.goCheckin') }}</el-button>
          </router-link>
          <span v-else-if="inWindow(s) && !ended(s)" class="meta ck">{{ t('learning.portal.waiting') }}</span>
        </template>
      </div>
    </div>
    <p v-else-if="!unmatched.length" class="meta empty">{{ t('service.text.homeNoLessonToday') }}</p>
    <template v-if="!loading">
      <router-link v-for="s in unmatched" :key="s.id" class="list-link" :to="`/portal/checkin?s=${s.id}`">
        {{ fmtTime(s.startAt) }} · {{ s.title }} · {{ t('learning.portal.goCheckin') }}
      </router-link>
    </template>
    <el-button v-if="checkFailed" type="primary" link @click="loadCheckins">{{ t('learning.menu.checkin') }} · {{ t('service.text.sectionRetry') }}</el-button>
    <p v-if="next && dateOf(next.startAt) !== day" class="meta next">
      {{ t('service.text.homeNextLesson') }}：<b>{{ nextLabel(next) }}</b> {{ next.title }}<template v-if="where(next)"> · {{ where(next) }}</template>
    </p>
  </section>
</template>

<style scoped>
.today-list { display: grid; gap: 8px; }
.lesson { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; padding: 10px 12px; border-radius: 8px; border-left: 3px solid var(--c); background: var(--bg); }
.time { font-variant-numeric: tabular-nums; color: var(--c); }
.title { font-weight: 600; overflow-wrap: anywhere; }
.empty { margin: 4px 0; }
.lesson.ended { background: transparent; color: var(--xh-text-2); border-color: var(--xh-border); }
.ended .time { color: inherit; }
.ck .el-button, .ck.el-button { min-height: 44px; white-space: normal; height: auto; max-width: 100%; }
.ck { margin-left: auto; }
.next { margin: 12px 0 0; }
</style>
