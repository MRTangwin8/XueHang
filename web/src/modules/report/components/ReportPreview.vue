<script setup lang="ts">
/**
 * 双语学习报告 · A4 纵向实时预览与浏览器打印组件。
 * 系统标题与标签按报告所选的 1–2 种语言分别用 vue-i18n（{ locale }）渲染；
 * 字典值（出勤状态、考试类别、学科分类、面谈类型）在快照中存原始代码，这里按语言翻译。
 */
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { LOCALES, type LocaleCode } from '@/i18n'
import { useDict } from '@/stores/dict'
import { fmtDate, fmtDateTime } from '@/utils/time'
import { hours } from '@/utils/format'
import { COMMENT_SECTIONS, type ReportComments, type ReportSnapshot } from '../api'

const props = defineProps<{
  title?: string | null
  langs: LocaleCode[]
  snapshot: ReportSnapshot | null
  comments: ReportComments
  status?: 'DRAFT' | 'PUBLISHED'
}>()

const { t } = useI18n()
const dict = useDict()

onMounted(() => {
  if (!dict.loaded) dict.load().catch(() => undefined)
})

const dictFiles = import.meta.glob<{ default: Record<string, Record<string, string>> }>('../../../i18n/dicts/*.ts', { eager: true })
const DICT_I18N: Record<string, Record<string, Record<string, string>>> = Object.fromEntries(
  Object.entries(dictFiles).map(([p, m]) => [p.split('/').pop()!.replace(/\.ts$/, ''), m.default]),
)

const activeLangs = computed<LocaleCode[]>(() => {
  const uniq = [...new Set(props.langs)].slice(0, 2)
  return uniq.length ? uniq : ['zh-CN']
})
const langName = (code: LocaleCode) => LOCALES.find((l) => l.code === code)?.name ?? code

/** 按指定 locale 翻译词条（收窄签名避免 TS2589） */
const tLoc = (key: string, locale: LocaleCode, named: Record<string, unknown> = {}) =>
  (t as unknown as (k: string, v: Record<string, unknown>, o: { locale: string }) => string)(key, named, { locale })

/** 按指定 locale 翻译字典原始代码 */
function dictAt(dictKey: string, value: string | null | undefined, locale: LocaleCode): string {
  if (!value) return '—'
  if (locale !== 'zh-CN') {
    const hit = DICT_I18N[locale]?.[dictKey]?.[value]
    if (hit) return hit
  }
  const opts = dict.raw[dictKey] ?? []
  for (const o of opts) {
    if (typeof o === 'string') {
      if (o === value) return o
    } else if (o.value === value) {
      return o.label
    }
  }
  return value
}

/** 双语文本行：每种语言各一行，主语言在前 */
const bi = (key: string, named?: Record<string, unknown>) =>
  activeLangs.value.map((loc) => ({ loc, text: tLoc(key, loc, named) }))

const biDict = (dictKey: string, value: string | null | undefined) =>
  activeLangs.value.map((loc) => ({ loc, text: dictAt(dictKey, value, loc) }))

const ATT_CODES = ['PRESENT', 'LATE', 'EARLY_LEAVE', 'ABSENT', 'LEAVE'] as const

const displayTitleLines = computed(() => {
  if (props.title?.trim()) return [{ loc: activeLangs.value[0]!, text: props.title.trim() }]
  return bi('report.preview.defaultTitle')
})

const rateText = (v: number | null | undefined) => (v == null ? '—' : `${v}%`)

const filledCommentSections = computed(() =>
  COMMENT_SECTIONS.map((sec) => {
    const entries = activeLangs.value
      .map((loc) => ({ loc, text: props.comments[sec]?.[loc]?.trim() ?? '' }))
      .filter((e) => e.text.length > 0)
    return { sec, entries }
  }).filter((s) => s.entries.length > 0),
)
</script>

<template>
  <div v-if="snapshot" class="report-sheet" :class="{ bilingual: activeLangs.length === 2 }">
    <!-- 封面头部 -->
    <header class="report-cover">
      <div class="cover-top">
        <div class="cover-campus">{{ snapshot.campus.name }}</div>
        <span v-if="status === 'DRAFT'" class="draft-pill no-print">{{ t('report.preview.draftBadge') }}</span>
      </div>
      <div class="cover-title">
        <div v-for="(line, i) in displayTitleLines" :key="line.loc + i" :class="i === 0 ? 't-main' : 't-sub'">
          {{ line.text }}
        </div>
      </div>
      <div class="cover-meta">
        <div class="meta-cell">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.student')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="meta-val">
            {{ snapshot.student.name }}
            <span v-if="snapshot.student.nameAlt" class="meta-alt">（{{ snapshot.student.nameAlt }}）</span>
          </div>
        </div>
        <div class="meta-cell">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.studentNo')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="meta-val">{{ snapshot.student.studentNo }}</div>
        </div>
        <div class="meta-cell">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.period')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="meta-val">{{ snapshot.from }} – {{ snapshot.to }}</div>
        </div>
        <div class="meta-cell">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.generatedAt')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="meta-val">{{ fmtDate(snapshot.generatedAt) }}</div>
        </div>
        <div v-if="snapshot.student.subjectCategory" class="meta-cell">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.subjectCategory')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="meta-val">
            <span v-for="(l, i) in biDict('subjectCategories', snapshot.student.subjectCategory)" :key="l.loc" class="bi-inline">
              {{ i > 0 ? ' / ' : '' }}{{ l.text }}
            </span>
          </div>
        </div>
        <div v-if="snapshot.student.targetUniversity" class="meta-cell">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.targetUniversity')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="meta-val">{{ snapshot.student.targetUniversity }}</div>
        </div>
      </div>
    </header>

    <!-- 出勤 -->
    <section class="report-section">
      <h3 class="sec-title">
        <span v-for="(l, i) in bi('report.preview.attendance')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
      </h3>
      <div class="stat-row">
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.attendanceRate')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ rateText(snapshot.attendance.rate) }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.recordedRate')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ rateText(snapshot.attendance.recordedRate) }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.expectedSessions')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.attendance.sessions }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.recordedSessions')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.attendance.recorded }}</div>
        </div>
        <div v-if="snapshot.attendance.unrecorded > 0" class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.unrecordedSessions')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.attendance.unrecorded }}</div>
        </div>
      </div>
      <table class="r-table compact">
        <thead>
          <tr>
            <th v-for="code in ATT_CODES" :key="code">
              <div v-for="(l, i) in biDict('attendanceStatuses', code)" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td v-for="code in ATT_CODES" :key="code" class="num">{{ snapshot.attendance.counts[code] }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- 作业 -->
    <section class="report-section">
      <h3 class="sec-title">
        <span v-for="(l, i) in bi('report.preview.homework')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
      </h3>
      <div class="stat-row">
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.hwDue')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.homework.due }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.hwSubmitted')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.homework.submitted }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.hwOnTime')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.homework.onTime }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.hwLate')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.homework.late }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.hwMissing')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.homework.missing }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.hwAvgRate')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ rateText(snapshot.homework.avgRate) }}</div>
        </div>
      </div>
      <table v-if="snapshot.homework.items.length" class="r-table">
        <thead>
          <tr>
            <th><div v-for="(l, i) in bi('report.preview.hwTitle')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.hwDueAt')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.hwStatus')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.hwScore')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="hw in snapshot.homework.items" :key="hw.id">
            <td class="wrap">{{ hw.title }}</td>
            <td class="nowrap">{{ fmtDate(hw.dueAt) }}</td>
            <td>
              <div v-for="(l, i) in bi(`report.preview.hwState.${hw.status}`)" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div>
              <div v-if="hw.late" class="late-mark">
                <span v-for="(l, i) in bi('report.preview.hwLate')" :key="l.loc">{{ i > 0 ? ' / ' : '' }}{{ l.text }}</span>
              </div>
            </td>
            <td class="num nowrap">
              <template v-if="hw.score != null && hw.maxScore">{{ hw.score }} / {{ hw.maxScore }} ({{ rateText(hw.rate) }})</template>
              <template v-else>—</template>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-else class="empty-note">
        <span v-for="(l, i) in bi('report.preview.noData')" :key="l.loc">{{ i > 0 ? ' / ' : '' }}{{ l.text }}</span>
      </div>
    </section>

    <!-- 测验 -->
    <section class="report-section">
      <h3 class="sec-title">
        <span v-for="(l, i) in bi('report.preview.quiz')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
      </h3>
      <div class="stat-row">
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.quizCount')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.quiz.count }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.quizAvgRate')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ rateText(snapshot.quiz.avgRate) }}</div>
        </div>
        <div v-if="snapshot.quiz.pendingGrade > 0" class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.quizPending')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.quiz.pendingGrade }}</div>
        </div>
      </div>
      <div class="sec-hint">
        <span v-for="(l, i) in bi('report.preview.quizHint')" :key="l.loc">{{ i > 0 ? ' / ' : '' }}{{ l.text }}</span>
      </div>
      <table v-if="snapshot.quiz.items.length" class="r-table">
        <thead>
          <tr>
            <th><div v-for="(l, i) in bi('report.preview.quizTitle')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.quizSubmittedAt')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.quizScore')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.quizRate')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="qz in snapshot.quiz.items" :key="qz.id">
            <td class="wrap">{{ qz.title }}</td>
            <td class="nowrap">{{ fmtDateTime(qz.submittedAt) }}</td>
            <td class="num nowrap">{{ qz.score }} / {{ qz.maxScore }}</td>
            <td class="num nowrap">
              <template v-if="qz.needsGrading">
                <span v-for="(l, i) in bi('report.preview.quizPending')" :key="l.loc">{{ i > 0 ? ' / ' : '' }}{{ l.text }}</span>
              </template>
              <template v-else>{{ rateText(qz.rate) }}</template>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-else class="empty-note">
        <span v-for="(l, i) in bi('report.preview.noData')" :key="l.loc">{{ i > 0 ? ' / ' : '' }}{{ l.text }}</span>
      </div>
    </section>

    <!-- 考试成绩（成绩管理已发布） -->
    <section class="report-section">
      <h3 class="sec-title">
        <span v-for="(l, i) in bi('report.preview.exams')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
      </h3>
      <template v-if="snapshot.exams.length">
        <div v-for="ex in snapshot.exams" :key="ex.assessmentId" class="exam-card">
          <div class="exam-head">
            <div>
              <div class="exam-name">{{ ex.name }}</div>
              <div class="exam-sub">
                {{ ex.examDate }} ·
                <span v-for="(l, i) in biDict('assessmentKinds', ex.kind)" :key="l.loc">{{ i > 0 ? ' / ' : '' }}{{ l.text }}</span>
              </div>
            </div>
            <div class="exam-total">
              <template v-if="ex.absent">
                <span v-for="(l, i) in bi('report.preview.examAbsent')" :key="l.loc">{{ i > 0 ? ' / ' : '' }}{{ l.text }}</span>
              </template>
              <template v-else-if="ex.total != null">{{ ex.total }} / {{ ex.fullMark }}</template>
              <template v-else>—</template>
            </div>
          </div>
          <table v-if="!ex.absent && ex.subjects.length" class="r-table compact">
            <thead>
              <tr>
                <th v-for="sub in ex.subjects" :key="sub.key">{{ sub.name }}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td v-for="sub in ex.subjects" :key="sub.key" class="num">
                  {{ sub.score != null ? `${sub.score} / ${sub.max}` : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <div v-else class="empty-note">
        <span v-for="(l, i) in bi('report.preview.noData')" :key="l.loc">{{ i > 0 ? ' / ' : '' }}{{ l.text }}</span>
      </div>
    </section>

    <!-- VIP 课时 -->
    <section class="report-section">
      <h3 class="sec-title">
        <span v-for="(l, i) in bi('report.preview.vip')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
      </h3>
      <div class="stat-row">
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.vipPeriodUsed')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ hours(snapshot.vip.periodUsedHours) }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.vipSessions')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ snapshot.vip.periodSessionCount }}</div>
        </div>
        <div class="stat-box">
          <div class="bi-label">
            <span v-for="(l, i) in bi('report.preview.vipRemaining')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
          </div>
          <div class="stat-num">{{ hours(snapshot.vip.remainingHours) }}</div>
        </div>
      </div>
      <table v-if="snapshot.vip.packages.length" class="r-table">
        <thead>
          <tr>
            <th><div v-for="(l, i) in bi('report.preview.vipPackage')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.vipTotal')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.vipUsed')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.vipPending')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.vipRemaining')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.vipExpire')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="pk in snapshot.vip.packages" :key="pk.id">
            <td class="wrap">{{ pk.name }}</td>
            <td class="num">{{ hours(pk.totalHours) }}</td>
            <td class="num">{{ hours(pk.usedHours) }}</td>
            <td class="num">{{ hours(pk.pendingHours) }}</td>
            <td class="num">{{ hours(pk.remaining) }}</td>
            <td class="nowrap">{{ pk.expireAt ?? '—' }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- 面谈下一步行动（仅已勾选） -->
    <section v-if="snapshot.interviews.length" class="report-section">
      <h3 class="sec-title">
        <span v-for="(l, i) in bi('report.preview.interviews')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
      </h3>
      <table class="r-table">
        <thead>
          <tr>
            <th><div v-for="(l, i) in bi('report.preview.interviewDate')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.interviewKind')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.interviewAction')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
            <th><div v-for="(l, i) in bi('report.preview.interviewDue')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</div></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="iv in snapshot.interviews" :key="iv.id">
            <td class="nowrap">{{ fmtDate(iv.heldAt) }}</td>
            <td>
              <span v-for="(l, i) in biDict('interviewKinds', iv.kind)" :key="l.loc">{{ i > 0 ? ' / ' : '' }}{{ l.text }}</span>
            </td>
            <td class="wrap preserve">{{ iv.nextAction }}</td>
            <td class="nowrap">{{ iv.nextActionDue ? fmtDate(iv.nextActionDue) : '—' }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- 教师评语 -->
    <section v-if="filledCommentSections.length" class="report-section">
      <h3 class="sec-title">
        <span v-for="(l, i) in bi('report.preview.comments')" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
      </h3>
      <div v-for="block in filledCommentSections" :key="block.sec" class="comment-block">
        <div class="comment-heading">
          <span v-for="(l, i) in bi(`report.sections.${block.sec}`)" :key="l.loc" :class="i === 0 ? 'l-main' : 'l-sub'">{{ l.text }}</span>
        </div>
        <div class="comment-grid" :class="{ two: block.entries.length === 2 }">
          <div v-for="entry in block.entries" :key="entry.loc" class="comment-cell">
            <div v-if="activeLangs.length === 2" class="lang-tag">{{ langName(entry.loc) }}</div>
            <div class="comment-body">{{ entry.text }}</div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.report-sheet {
  background: #fff;
  color: #1f2937;
  border: 1px solid var(--xh-border);
  border-radius: 10px;
  padding: 28px 30px;
  max-width: 210mm;
  margin: 0 auto;
  font-size: 13px;
  line-height: 1.55;
}
.report-cover {
  border-bottom: 2px solid var(--xh-primary);
  padding-bottom: 16px;
  margin-bottom: 18px;
}
.cover-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.cover-campus { font-size: 13px; font-weight: 600; color: var(--xh-primary); }
.draft-pill {
  font-size: 11px;
  color: #b45309;
  background: #fef3c7;
  border: 1px solid #f59e0b;
  border-radius: 999px;
  padding: 2px 10px;
}
.cover-title { margin: 10px 0 14px; }
.cover-title .t-main { font-size: 22px; font-weight: 700; color: #111827; line-height: 1.3; }
.cover-title .t-sub { font-size: 14px; color: #64748b; margin-top: 2px; }
.cover-meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 18px; }
.meta-cell { display: flex; flex-direction: column; gap: 2px; }
.meta-val { font-weight: 600; color: #111827; overflow-wrap: anywhere; }
.meta-alt { font-weight: 400; color: #64748b; }
.bi-label { display: flex; flex-direction: column; line-height: 1.25; }
.l-main { font-weight: 600; color: #334155; }
.l-sub { font-size: 11px; font-weight: 400; color: #64748b; }
.report-section { margin-top: 18px; break-inside: avoid; page-break-inside: avoid; }
.sec-title {
  margin: 0 0 10px;
  padding: 4px 0 4px 10px;
  border-left: 4px solid var(--xh-primary);
  display: flex;
  flex-direction: column;
  font-size: 14px;
  line-height: 1.3;
}
.sec-title .l-main { font-size: 14px; color: #111827; }
.sec-title .l-sub { font-size: 11px; color: #64748b; }
.sec-hint { font-size: 11px; color: #64748b; margin-bottom: 6px; }
.stat-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(105px, 1fr)); gap: 8px; margin-bottom: 10px; }
.stat-box {
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 8px 10px;
  background: #f8fafc;
  break-inside: avoid;
}
.stat-num { font-size: 17px; font-weight: 700; color: #111827; margin-top: 4px; }
.r-table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 12px; }
.r-table th, .r-table td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }
.r-table th { background: #f1f5f9; font-weight: 600; }
.r-table.compact td, .r-table.compact th { text-align: center; }
.r-table tr { break-inside: avoid; page-break-inside: avoid; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.nowrap { white-space: nowrap; }
.wrap { overflow-wrap: anywhere; word-break: break-word; }
.preserve { white-space: pre-wrap; }
.late-mark { color: #b45309; font-size: 11px; font-weight: 600; margin-top: 2px; }
.empty-note { font-size: 12px; color: #64748b; padding: 8px 0; }
.exam-card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; break-inside: avoid; page-break-inside: avoid; }
.exam-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 6px; }
.exam-name { font-weight: 700; color: #111827; }
.exam-sub { font-size: 11px; color: #64748b; }
.exam-total { font-size: 16px; font-weight: 700; color: var(--xh-primary); white-space: nowrap; }
.comment-block {
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 10px;
  break-inside: avoid;
  page-break-inside: avoid;
}
.comment-heading { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; margin-bottom: 6px; border-bottom: 1px dashed #e2e8f0; padding-bottom: 4px; }
.comment-grid { display: grid; grid-template-columns: 1fr; gap: 8px; }
.comment-grid.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.lang-tag { font-size: 11px; font-weight: 600; color: var(--xh-primary); margin-bottom: 2px; }
.comment-body { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; color: #1f2937; }
@media (max-width: 640px) {
  .report-sheet { padding: 16px; }
  .cover-meta { grid-template-columns: 1fr; }
  .comment-grid.two { grid-template-columns: 1fr; }
}
</style>

<style>
@page report-a4 { size: A4 portrait; margin: 12mm; }
@media print {
  .layout .sidebar, .layout .topbar, .portal .bar { display: none !important; }
  .layout, .layout .main, .layout .content, .portal, .portal .body { display: block !important; height: auto !important; overflow: visible !important; padding: 0 !important; }
  .report-sheet {
    page: report-a4;
    border: none !important;
    box-shadow: none !important;
    border-radius: 0 !important;
    padding: 0 !important;
    max-width: none !important;
    width: 100% !important;
  }
  .report-section, .exam-card, .comment-block, .r-table tr, .stat-box {
    break-inside: avoid !important;
    page-break-inside: avoid !important;
  }
}
</style>
