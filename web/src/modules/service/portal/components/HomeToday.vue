<script setup lang="ts">
/**
 * 学生端首页 · 今日课程：今天的课次（班课 + 一对一）和下一节课。
 * 开启了学生自助签到时：老师开启签到的课显示「去签到」，已签到的显示时间；上课前后每 20 秒刷新一次。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { dayjs, fmtTime, today, toApi } from '@/utils/time'
import { useDict } from '@/stores/dict'
import { portalApi, type TimetableItem } from '@/modules/schedule/api'
import { addDays, dateOf, kindStyle, timeRange, weekdayLabel } from '@/modules/schedule/utils'
import { learningApi, type PortalCheckinSession } from '@/modules/learning/api'

const { t } = useI18n()
const dict = useDict()
const items = ref<TimetableItem[]>([])
const loaded = ref(false)

// ---------------- 课堂签到 ----------------
const checkOn = computed(() => !!dict.rules?.studentCheckIn)
const checkins = ref(new Map<number, PortalCheckinSession>())
async function loadCheckins() {
  if (!checkOn.value) return
  try {
    const r = await learningApi.portalSessions()
    checkins.value = new Map(r.sessions.map((x) => [x.id, x]))
  } catch {
    /* 忽略 */
  }
}
/** 签到时间窗口内（课前 30 分钟到课后 15 分钟）且还没签到的班课 */
const watching = () =>
  [...checkins.value.values()].some((x) => !x.mine && Date.now() >= new Date(x.startAt).getTime() - 30 * 60_000 && Date.now() <= new Date(x.endAt).getTime() + 15 * 60_000)
let timer: ReturnType<typeof setInterval> | null = null
const onVisible = () => !document.hidden && loadCheckins()

onMounted(async () => {
  try {
    items.value = await portalApi.timetable(toApi(today()), toApi(addDays(today(), 8)))
  } catch {
    items.value = []
  } finally {
    loaded.value = true
  }
  await loadCheckins()
  timer = setInterval(() => !document.hidden && watching() && loadCheckins(), 20_000)
  document.addEventListener('visibilitychange', onVisible)
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisible)
})
const hasClassToday = computed(() => checkins.value.size > 0)

const live = computed(() => items.value.filter((s) => s.status !== 'CANCELLED'))
const todayList = computed(() => live.value.filter((s) => dateOf(s.startAt) === today()))
const next = computed(() => live.value.find((s) => new Date(s.endAt).getTime() > Date.now()) ?? null)
const where = (s: TimetableItem) => [s.room?.building, s.room?.name].filter(Boolean).join(' · ')
const nextLabel = (s: TimetableItem) => {
  const d = dateOf(s.startAt)
  const day = d === today() ? t('common.today') : d === addDays(today(), 1) ? t('schedule.tomorrow') : `${d.slice(5)} ${weekdayLabel(dayjs(d).isoWeekday())}`
  return `${day} ${fmtTime(s.startAt)}`
}
</script>

<template>
  <section class="page-card">
    <div class="section-head">
      <h3 class="page-title">{{ t('service.text.homeToday') }}</h3>
      <span class="links">
        <router-link v-if="checkOn && hasClassToday" to="/portal/checkin">{{ t('learning.menu.checkin') }}</router-link>
        <router-link to="/portal/timetable">{{ t('service.text.more') }}</router-link>
      </span>
    </div>
    <div v-if="todayList.length" class="today-list">
      <div v-for="s in todayList" :key="s.id" class="lesson" :style="kindStyle(s.kind)">
        <b class="time">{{ timeRange(s) }}</b>
        <span class="title">{{ s.title }}</span>
        <span class="meta">{{ [where(s), s.teacher?.name].filter(Boolean).join(' · ') }}</span>
        <template v-if="checkins.get(s.id)">
          <el-tag v-if="checkins.get(s.id)!.mine?.checkedInAt" size="small" type="success" round class="ck">
            {{ t('learning.portal.done', { time: fmtTime(checkins.get(s.id)!.mine!.checkedInAt) }) }}
          </el-tag>
          <el-tag v-else-if="checkins.get(s.id)!.mine" size="small" type="info" round class="ck">{{ t('learning.portal.byTeacher') }}</el-tag>
          <router-link v-else-if="checkins.get(s.id)!.open" :to="`/portal/checkin?s=${s.id}`" class="ck">
            <el-button size="small" type="primary" round icon="Iphone">{{ t('learning.portal.goCheckin') }}</el-button>
          </router-link>
        </template>
      </div>
    </div>
    <p v-else-if="loaded" class="meta empty">{{ t('service.text.homeNoLessonToday') }}</p>
    <p v-if="loaded && next" class="meta next">
      {{ t('service.text.homeNextLesson') }}：<b>{{ nextLabel(next) }}</b> {{ next.title }}<template v-if="where(next)"> · {{ where(next) }}</template>
    </p>
  </section>
</template>

<style scoped>
.today-list { display: grid; gap: 8px; }
.lesson { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; padding: 10px 12px; border-radius: 8px; border-left: 3px solid var(--c); background: var(--bg); }
.time { font-variant-numeric: tabular-nums; color: var(--c); }
.title { font-weight: 600; }
.empty { margin: 4px 0; }
.links { display: inline-flex; gap: 14px; }
.ck { margin-left: auto; }
.next { margin: 12px 0 0; }
</style>
