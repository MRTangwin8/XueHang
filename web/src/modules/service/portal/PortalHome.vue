<script setup lang="ts">
import { homeSections, portalOn, ruleOn } from '@/utils/portal'
import { useDict } from '@/stores/dict'
import { useI18n } from 'vue-i18n'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useAuth } from '@/stores/auth'
import { fmtDateTime, fmtMonthDay, fmtTime, tz } from '@/utils/time'
import { printMoney } from '@/utils/format'
import DictTag from '@/components/DictTag.vue'
import { portalApi } from '../api'
import { ElMessage, ElMessageBox } from 'element-plus'
import { portalApi as lessons, type PortalSession, type TimetableItem } from '@/modules/schedule/api'
import { timeRange } from '@/modules/schedule/utils'
import PortalSurface from './components/PortalSurface.vue'
import HomeToday from './components/HomeToday.vue'
import HomeTasks from './components/HomeTasks.vue'
import HomeGrade from './components/HomeGrade.vue'
import HomeVip from './components/HomeVip.vue'
import HomeDue from '@/modules/homework/portal/HomeDue.vue'
import HomeMakeup from '@/modules/makeup/portal/HomeMakeup.vue'
import SurveyList from '@/modules/survey/SurveyList.vue'

const { t: tr } = useI18n()
const auth = useAuth()
const data = ref<Awaited<ReturnType<typeof portalApi.home>>>()
const loading = ref(false)
const failed = ref(false)
const confirming = ref<number>()
const lessonRevision = ref(0)
async function confirmLesson(s: PortalSession | TimetableItem) {
  if (confirming.value || !s.canConfirm) return
  confirming.value = s.id
  try {
    try {
      await ElMessageBox.confirm(tr('schedule.confirmTheLessonOnHasBeenCompleted', { p0: fmtMonthDay(s.startAt), p1: timeRange(s), p2: s.hours }),
        tr('schedule.confirmHours'), { type: 'info', confirmButtonText: tr('common.confirmTitle') })
    } catch { return }
    await lessons.confirm(s.id, s.updatedAt).then(() => {
      ElMessage.success(tr('schedule.confirmedThankYou'))
    }).catch(() => { /* 接口已提示原因，重新获取两张卡片 */ })
    lessonRevision.value++
  } finally { confirming.value = undefined }
}
async function load() {
  loading.value = true
  failed.value = false
  try {
    data.value = await portalApi.home()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval>
function tick() { if (!document.hidden) now.value = Date.now() }
onMounted(() => {
  timer = setInterval(tick, 20_000)
  document.addEventListener('visibilitychange', tick)
  useDict().load().catch(() => undefined)
  load()
})
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', tick)
})

/** 欢迎语：后台可改，空 = 默认文案；{name} 替换为学生姓名 */
const dict = useDict()
const fill = (tpl: string) => tpl.replace(/\{name\}/g, auth.me?.name ?? '')
const welcomeTitle = computed(() => (dict.rules?.portalWelcomeTitle ? fill(dict.rules.portalWelcomeTitle) : tr('service.text.hello2', { name: auth.me?.name })))
const welcomeText = computed(() => fill(dict.rules?.portalWelcomeText ?? ''))
const showFiles = computed(() => dict.rules?.portalHomeShowFiles !== false)
const sections = computed(() => {
  const keys = homeSections()
  if (dict.rules && (portalOn('applications') || ruleOn('billingPortal'))) {
    const after = keys.includes('homework') ? 'homework' : 'today'
    keys.splice(keys.indexOf(after) + 1, 0, 'tasks')
  }
  return keys
})
</script>

<template>
  <div class="page">
    <PortalSurface>
      <div class="welcome">
        <div class="row">
          <div><span class="meta">{{ tz(now).format(tr('service.text.mmmDDddd')) }}</span> · <b>{{ welcomeTitle }}</b></div>
          <router-link v-if="showFiles" to="/portal/files">{{ tr('service.text.resources') }}</router-link>
        </div>
        <p v-if="welcomeText" class="preserve">{{ welcomeText }}</p>
      </div>
      <el-alert v-if="failed" :title="tr('service.text.couldNotLoadTheHomePagePleaseTryAgain')" type="error" :closable="false">
        <el-button link @click="load">{{ tr('service.text.retry') }}</el-button>
      </el-alert>
      <div class="home-grid">
        <template v-for="key in sections" :key="key">
          <HomeToday v-if="key === 'today'" :key="lessonRevision" :now="now" :confirming="confirming" class="wide" @confirm="confirmLesson" />
          <HomeDue v-else-if="key === 'homework'" class="wide" />
          <HomeTasks v-else-if="key === 'tasks'" class="wide" />
          <HomeMakeup v-else-if="key === 'makeup'" class="half" />
          <SurveyList v-else-if="key === 'surveys'" class="half" home />
          <HomeGrade v-else-if="key === 'grade'" class="half" />
          <HomeVip v-else-if="key === 'vip'" :key="lessonRevision" :now="now" :confirming="confirming" class="half" @confirm="confirmLesson" />
        <section v-else-if="key === 'notices'" v-loading="loading" class="page-card wide">
          <div class="section-head">
            <h3 class="page-title">{{ tr('service.text.latestNotices') }}</h3>
            <router-link to="/portal/notices">{{ tr('service.text.more') }}</router-link>
          </div>
          <router-link v-for="n in data?.notices" :key="n.id" :to="`/portal/notices/${n.id}`" class="list-link">
            <el-tag v-if="n.pinned" size="small" style="margin-right: 6px">{{ tr('service.text.pinned') }}</el-tag>
            <el-tag v-if="n.classGroup" size="small" type="info" effect="plain" style="margin-right: 6px">{{ n.classGroup.name }}</el-tag>
            {{ n.title }}
            <div class="meta">{{ fmtDateTime(n.publishedAt) }}</div>
          </router-link>
          <el-empty v-if="data && !data.notices.length" :description="tr('service.text.noNotices')" :image-size="60" />
        </section>
        <section v-else-if="key === 'interviews'" v-loading="loading" class="page-card wide">
          <div class="section-head">
            <h3 class="page-title">{{ tr('service.text.myConsultationsInterviews') }}</h3>
            <router-link to="/portal/interviews">{{ tr(data && !data.bookings.length ? 'service.svc.bookConsult' : 'service.text.viewBookings') }}</router-link>
          </div>
          <div class="card-grid">
            <article v-for="b in data?.bookings" :key="b.id" class="item-card">
              <h4>{{ b.kind === 'EXAM' ? tr('service.text.interview') : tr('service.text.consultation') }}
                ·
                {{ b.title }}</h4>
              <p class="accent">{{ fmtDateTime(b.startAt) }}
                –
                {{ fmtTime(b.endAt) }}</p>
              <div class="meta">
                {{ b.host.name }}
                ·
                {{ b.online ? tr('service.text.online') : b.location || b.campus?.name || tr('service.text.locationToBeAnnounced') }}
              </div>
            </article>
          </div>
          <p v-if="data && !data.bookings.length" class="meta">{{ tr('service.text.noUpcomingBookings') }}</p>
        </section>
        <section v-else-if="key === 'documents'" v-loading="loading" class="page-card half">
          <div class="section-head">
            <h3 class="page-title">{{ tr('service.text.documentProgress') }}</h3>
            <router-link to="/portal/documents">{{ tr('service.text.more') }}</router-link>
          </div>
          <div v-for="d in data?.documents" :key="d.id" class="list-link">
            <div class="row">
              <span>{{ d.title }}</span>
              <DictTag dict="docStatuses" :value="d.status" />
            </div>
            <div class="meta">
              {{ d.returnedAt ? tr('service.text.returnedOn') + fmtDateTime(d.returnedAt) : tr('service.text.expectedReturn') + fmtDateTime(d.dueAt) }}
            </div>
          </div>
          <el-empty v-if="data && !data.documents.length" :description="tr('service.text.noDocumentRequests')" :image-size="60" />
        </section>
        <section v-else-if="key === 'prints'" v-loading="loading" class="page-card half">
          <div class="section-head">
            <h3 class="page-title">{{ tr('service.text.printProgress') }}</h3>
            <router-link to="/portal/prints">{{ tr('service.text.more') }}</router-link>
          </div>
          <div v-for="p in data?.prints" :key="p.id" class="list-link">
            <div class="row">
              <span>{{ p.fileName }}</span>
              <DictTag dict="printStatuses" :value="p.status" />
            </div>
            <div class="meta">{{ printMoney(p.fee) }} · {{ tr('service.text.collectAfter', { time: fmtDateTime(p.readyAt) }) }}</div>
          </div>
          <el-empty v-if="data && !data.prints.length" :description="tr('service.text.noPrintedMaterialsAwaitingCollection')" :image-size="60" />
        </section>
        </template>
      </div>
    </PortalSurface>
  </div>
</template>

<style scoped>
.home-grid { display: flex; flex-wrap: wrap; gap: 14px; overflow-wrap: anywhere; }
.home-grid > .page-card { margin: 0; min-width: 0; flex: 1 1 100%; }
@media (min-width: 768px) { .home-grid > .half { flex-basis: calc(50% - 7px); } }
.home-grid :deep(.list-link:last-child) { border-bottom: 0; padding-bottom: 4px; min-height: 44px; }
.welcome { margin-bottom: 8px; overflow-wrap: anywhere; }
.welcome .row { min-height: 44px; gap: 4px 12px; }
.welcome a, .home-grid :deep(.section-head a) { display: inline-flex; align-items: center; min-height: 44px; }
.welcome p { margin: 0 0 12px; max-height: 4.8em; overflow: auto; color: var(--xh-text-2); line-height: 1.6; }
</style>
