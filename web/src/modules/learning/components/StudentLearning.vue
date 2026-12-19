<script setup lang="ts">
/**
 * 学员详情「学习概况」：当前预警、出勤、作业、测验趋势与错题标签、课程资料、VIP 剩余课时、面谈与下一步行动。
 *   <StudentLearning :student-id="id" />
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuth } from '@/stores/auth'
import { hours } from '@/utils/format'
import { fmtDate, fmtDateTime, tz } from '@/utils/time'
import TrendChart from '@/modules/grades/components/TrendChart.vue'
import { learningApi, type LearningProfile } from '../api'
import AlertText from './AlertText.vue'

const { t } = useI18n()
const auth = useAuth()
const props = defineProps<{ studentId: number }>()

const days = ref(30)
const p = ref<LearningProfile | null>(null)
const loading = ref(false)
const denied = ref(false)
async function load() {
  loading.value = true
  try {
    p.value = await learningApi.profile(props.studentId, days.value)
    denied.value = false
  } catch (e) {
    if ((e as { response?: { status?: number } }).response?.status === 403) denied.value = true
  } finally {
    loading.value = false
  }
}
watch(() => [props.studentId, days.value], load, { immediate: true })

const att = computed(() => p.value?.attendance)
const recorded = computed(() => (att.value ? att.value.sessions - att.value.unrecorded : 0))
const rateColor = (r: number | null | undefined) => (r == null ? undefined : r >= 90 ? 'var(--el-color-success)' : r >= 75 ? 'var(--el-color-warning)' : 'var(--el-color-danger)')
const quizAvg = computed(() => {
  const pts = p.value?.quiz.points ?? []
  return pts.length ? Math.round((pts.reduce((s, x) => s + x.rate, 0) / pts.length) * 10) / 10 : null
})
const trend = computed(() => (p.value?.quiz.points ?? []).map((x) => ({ label: tz(x.at).format('M/D'), value: x.rate, avg: null, title: `${x.title}：${x.score} / ${x.max}（${x.rate}%）` })))
const vipRemain = computed(() => (p.value?.vip ?? []).reduce((s, v) => s + v.remaining, 0))
const canAck = computed(() => auth.can(['teacher.students', 'student.all']))
const overdueDue = computed(() => {
  const d = p.value?.interview.last?.nextActionDue
  return !!d && new Date(d).getTime() < Date.now()
})

async function ack(id: number) {
  let note = ''
  try {
    const r = await ElMessageBox.prompt(t('learning.alerts.ackHint'), t('learning.alerts.ackTitle'), {
      inputPlaceholder: t('learning.alerts.ackNote'),
      inputValidator: (v) => !v || v.length <= 200,
      confirmButtonText: t('learning.alerts.ack'),
    })
    note = r.value ?? ''
  } catch {
    return
  }
  await learningApi.ack(id, note.trim())
  ElMessage.success(t('learning.alerts.ackDone'))
  await load()
}
</script>

<template>
  <div v-loading="loading" class="learning">
    <el-empty v-if="denied" :description="t('learning.profile.noAccess')" />
    <template v-else-if="p && att">
      <div class="top">
        <el-radio-group v-model="days" size="small">
          <el-radio-button :value="30">{{ t('learning.profile.days', { n: 30 }) }}</el-radio-button>
          <el-radio-button :value="90">{{ t('learning.profile.days', { n: 90 }) }}</el-radio-button>
        </el-radio-group>
        <span class="muted small">{{ fmtDate(p.since) }} – {{ fmtDate(new Date().toISOString()) }}</span>
      </div>

      <!-- 当前预警 -->
      <div v-if="p.alerts.length" class="alerts">
        <div v-for="a in p.alerts" :key="a.id" class="alert" :class="{ snoozed: a.snoozed }">
          <el-icon class="ic"><WarningFilled /></el-icon>
          <div class="grow">
            <b>{{ t(`learning.kind.${a.kind}`) }}</b>
            <AlertText :alert="a" />
            <div v-if="a.ackAt" class="muted small">
              {{ t('learning.alerts.ackedBy', { name: a.ackBy ?? '—', time: fmtDateTime(a.ackAt) }) }}<template v-if="a.ackNote">：{{ a.ackNote }}</template>
            </div>
          </div>
          <el-button v-if="canAck && !a.snoozed" size="small" @click="ack(a.id)">{{ t('learning.alerts.ack') }}</el-button>
        </div>
      </div>
      <el-alert v-else-if="!p.alertEnabled" type="info" :closable="false" :title="t('learning.profile.alertsOff')" class="mb" />

      <!-- 概览 -->
      <div class="stat-grid">
        <div class="stat">
          <div class="stat-label">{{ t('learning.profile.rate') }}</div>
          <div class="stat-value" :style="{ color: rateColor(att.recordedRate) }">{{ att.recordedRate == null ? '—' : `${att.recordedRate}%` }}</div>
          <div class="muted small">{{ recorded ? t('learning.profile.rateHint', { n: recorded }) : t('learning.profile.noRecorded') }}</div>
        </div>
        <div class="stat">
          <div class="stat-label">{{ t('learning.profile.homework') }}</div>
          <div class="stat-value" :style="{ color: p.homework.overdue ? 'var(--el-color-danger)' : undefined }">{{ p.homework.submitted }} / {{ p.homework.due }}</div>
          <div class="muted small">{{ t('learning.profile.hwSummary', p.homework) }}</div>
        </div>
        <div class="stat">
          <div class="stat-label">{{ t('learning.profile.quiz') }}</div>
          <div class="stat-value" :style="{ color: rateColor(quizAvg) }">{{ quizAvg == null ? '—' : `${quizAvg}%` }}</div>
          <div class="muted small">{{ t('learning.profile.quizCount', { n: p.quiz.points.length }) }}</div>
        </div>
        <div v-if="p.course" class="stat">
          <div class="stat-label">{{ t('learning.profile.course') }}</div>
          <div class="stat-value">{{ Math.round((p.course.opened / p.course.total) * 100) }}%</div>
          <div class="muted small">{{ t('learning.profile.courseValue', p.course) }}</div>
        </div>
        <div v-if="p.vip.length" class="stat">
          <div class="stat-label">{{ t('learning.profile.vip') }}</div>
          <div class="stat-value" style="color: var(--xh-kind-vip)">{{ hours(vipRemain) }}</div>
          <div class="muted small">{{ t('learning.profile.vipDone', { n: att.vipDone }) }}</div>
        </div>
      </div>

      <div class="cols">
        <!-- 出勤 -->
        <section class="box">
          <h4>{{ t('learning.profile.attendance') }}</h4>
          <div>{{ t('learning.profile.breakdown', att) }}</div>
          <div class="muted small">
            <span v-if="att.unrecorded" class="warn">{{ t('learning.profile.unrecorded', { n: att.unrecorded }) }}</span>
            <span v-if="att.self"> · {{ t('learning.profile.selfCount', { n: att.self }) }}</span>
          </div>
          <template v-if="att.recentAbsences.length">
            <div class="sub">{{ t('learning.profile.recentAbsences') }}</div>
            <div v-for="(a, i) in att.recentAbsences" :key="i" class="line">
              <span>{{ tz(a.date).format('M/D ddd HH:mm') }}</span><span class="muted">{{ a.className }}</span>
            </div>
          </template>
        </section>

        <!-- 作业 -->
        <section class="box">
          <h4>{{ t('learning.profile.homework') }}</h4>
          <div class="muted small">{{ t('learning.profile.hwMore', { pending: p.homework.pendingGrade, returned: p.homework.returned, upcoming: p.homework.upcoming }) }}</div>
          <div v-if="p.homework.avgRate != null" class="small">{{ t('learning.profile.avgScore') }}：<b>{{ p.homework.avgRate }}%</b></div>
          <template v-if="p.homework.overdueList.length">
            <div class="sub danger">{{ t('learning.profile.overdueList') }}</div>
            <router-link v-for="h in p.homework.overdueList" :key="h.id" :to="`/teacher/homework/${h.id}`" class="line link">
              <span>{{ h.title }}</span><span class="muted">{{ tz(h.dueAt).format('M/D HH:mm') }}</span>
            </router-link>
            <div v-if="p.homework.overdueTotal > p.homework.overdueList.length" class="muted small">{{ t('learning.profile.overdueMore', { n: p.homework.overdueTotal }) }}</div>
          </template>
        </section>
      </div>

      <!-- 测验 -->
      <section class="box solo">
        <h4>{{ t('learning.profile.quizTrend') }}</h4>
        <template v-if="p.quiz.points.length">
          <TrendChart :points="trend" />
          <div v-if="p.quiz.pendingGrade" class="muted small">{{ t('learning.profile.quizPending', { n: p.quiz.pendingGrade }) }}</div>
        </template>
        <div v-else class="muted">{{ t('learning.profile.noQuiz') }}</div>
        <template v-if="p.quiz.tags.length">
          <div class="sub">{{ t('learning.profile.wrongTags') }} <span class="muted small">{{ t('learning.profile.wrongTagsHint') }}</span></div>
          <div class="tags">
            <el-tag v-for="g in p.quiz.tags" :key="g.tag" type="danger" effect="plain" round>{{ g.tag }} × {{ g.n }}</el-tag>
          </div>
        </template>
      </section>

      <div class="cols">
        <!-- VIP -->
        <section class="box">
          <h4>{{ t('learning.profile.vip') }}</h4>
          <div v-if="!p.vip.length" class="muted">{{ t('learning.profile.vipNone') }}</div>
          <div v-for="v in p.vip" :key="v.id" class="vip">
            <div class="line"><b>{{ v.name }}</b><b style="color: var(--xh-kind-vip)">{{ hours(v.remaining) }}</b></div>
            <el-progress :percentage="v.totalHours ? Math.min(100, Math.round(((v.usedHours + v.pendingHours) / v.totalHours) * 100)) : 0" :show-text="false" :stroke-width="6" />
            <div class="muted small">
              {{ hours(v.usedHours) }} + {{ hours(v.pendingHours) }} / {{ hours(v.totalHours) }}
              <template v-if="v.lastAt"> · {{ t('learning.profile.vipLast', { time: tz(v.lastAt).format('M/D') }) }}</template>
              <template v-if="v.nextAt"> · {{ t('learning.profile.vipNext', { time: tz(v.nextAt).format('M/D HH:mm') }) }}</template>
            </div>
          </div>
        </section>

        <!-- 面谈 -->
        <section class="box">
          <h4>{{ t('learning.profile.interview') }}</h4>
          <div v-if="!p.interview.last && !p.interview.next" class="muted">{{ t('learning.profile.noInterview') }}</div>
          <template v-if="p.interview.last">
            <div class="line">
              <span>{{ t('learning.profile.lastInterview') }}</span>
              <span class="muted">{{ fmtDate(p.interview.last.heldAt) }} · {{ p.interview.last.teacher?.name }}</span>
            </div>
            <p v-if="p.interview.last.guidance" class="pre small">{{ p.interview.last.guidance }}</p>
            <div v-if="p.interview.last.nextAction" class="next">
              <div class="sub">{{ t('learning.profile.nextAction') }}</div>
              <div>{{ p.interview.last.nextAction }}</div>
              <div v-if="p.interview.last.nextActionDue" class="small" :class="overdueDue ? 'danger' : 'muted'">
                {{ t('learning.profile.nextActionDue', { date: fmtDate(p.interview.last.nextActionDue) }) }}
              </div>
            </div>
          </template>
          <div v-if="p.interview.next" class="line mt">
            <span>{{ t('learning.profile.nextBooked') }}</span>
            <span class="muted">{{ tz(p.interview.next.startAt).format('M/D ddd HH:mm') }} · {{ p.interview.next.host?.name }}</span>
          </div>
        </section>
      </div>

      <div v-if="p.alertsUpdatedAt" class="muted small foot">{{ t('learning.profile.alertsUpdated', { time: fmtDateTime(p.alertsUpdatedAt) }) }}</div>
    </template>
  </div>
</template>

<style scoped>
.learning { min-height: 160px; }
.top { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
.alerts { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
.alert { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border-radius: 8px; background: var(--el-color-danger-light-9); border: 1px solid var(--el-color-danger-light-7); }
.alert.snoozed { background: var(--el-fill-color-light); border-color: var(--xh-border); }
.alert .ic { color: var(--el-color-danger); margin-top: 3px; }
.alert.snoozed .ic { color: var(--xh-text-2); }
.grow { flex: 1; min-width: 0; }
.mb { margin-bottom: 12px; }
.cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-bottom: 12px; }
@media (max-width: 767px) { .cols { grid-template-columns: 1fr; } }
.box { border: 1px solid var(--xh-border); border-radius: var(--xh-radius); padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; }
.cols > .box { margin: 0; }
.solo { margin-bottom: 12px; }
.box h4 { margin: 0 0 4px; font-size: 14px; }
.sub { margin-top: 8px; font-weight: 600; font-size: 13px; }
.line { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; }
.link { color: inherit; text-decoration: none; padding: 2px 0; }
.link:hover { color: var(--xh-primary); }
.tags { display: flex; flex-wrap: wrap; gap: 6px; }
.vip { display: flex; flex-direction: column; gap: 4px; padding: 6px 0; }
.next { background: var(--el-color-primary-light-9); border-radius: 6px; padding: 8px 10px; margin-top: 4px; }
.pre { white-space: pre-wrap; margin: 4px 0; color: var(--xh-text-2); }
.small { font-size: 12px; }
.warn { color: var(--el-color-warning); }
.danger { color: var(--el-color-danger); }
.mt { margin-top: 8px; }
.foot { text-align: right; margin-top: 4px; }
</style>
