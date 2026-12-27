<script setup lang="ts">
/**
 * 学生端 · 课程内容：单元（一般一节课一个）按预习 / 课堂 / 复习列出资料、测验和作业。
 * 打开资料时记录阅览（老师能看到谁打开过）；视频只是外链，不判断是否看完。
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { fmtDateTime, fmtMonthDay, fmtTime } from '@/utils/time'
import PortalSurface from '@/modules/service/portal/components/PortalSurface.vue'
import PortalClassNotices from '@/modules/service/components/PortalClassNotices.vue'
import { portalOn } from '@/utils/portal'
import { fmtSize } from '@/modules/homework/api'
import StateTag from '@/modules/homework/components/StateTag.vue'
import DueText from '@/modules/homework/components/DueText.vue'
import { portalQuizApi } from '@/modules/quiz/api'
import { courseApi, hostOf, linkKind, SECTIONS, type PortalItem, type PortalUnit, type Section } from '../api'
import ItemIcon from '../components/ItemIcon.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const id = computed(() => Number(route.params.id))
const data = ref<Awaited<ReturnType<typeof courseApi.portalClass>> | null>(null)
const loading = ref(false)
const expanded = ref(new Set<number>())
const openText = ref(new Set<number>())
const starting = ref<number | null>(null)

let request = 0
watch([id, () => route.query.unit], async () => {
  const seq = ++request
  data.value = null
  openText.value.clear()
  loading.value = true
  try {
    const detail = await courseApi.portalClass(id.value)
    if (seq !== request) return
    data.value = detail
  } finally {
    if (seq === request) loading.value = false
  }
  const units = data.value.units
  // 默认展开：有新内容的、下一节课（或最近一节课）的单元
  const now = Date.now()
  const dated = units.filter((u) => u.session)
  const next = dated.find((u) => new Date(u.session!.endAt).getTime() >= now) ?? dated[dated.length - 1]
  const open = new Set(units.filter((u) => u.isNew).map((u) => u.id))
  if (next) open.add(next.id)
  if (!open.size && units[0]) open.add(units[units.length - 1]!.id)
  const focus = Number(route.query.unit)
  if (focus) open.add(focus)
  expanded.value = open
  if (focus) {
    await nextTick()
    document.getElementById(`unit-${focus}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}, { immediate: true })

const itemsOf = (u: PortalUnit, s: Section) => u.items.filter((i) => i.section === s)
const toggle = (uid: number) => (expanded.value.has(uid) ? expanded.value.delete(uid) : expanded.value.add(uid))
const sessionText = (u: PortalUnit) => (u.session ? `${fmtMonthDay(u.session.startAt)} ${fmtTime(u.session.startAt)}` : '')

/** 记录阅览（不等待结果，链接照常打开） */
function markOpen(i: PortalItem) {
  courseApi.open(i.id).catch(() => undefined)
  i.viewed = { count: (i.viewed?.count ?? 0) + 1, firstAt: i.viewed?.firstAt ?? new Date().toISOString(), lastAt: new Date().toISOString() }
  i.isNew = false
}
function toggleText(i: PortalItem) {
  if (openText.value.has(i.id)) return openText.value.delete(i.id)
  openText.value.add(i.id)
  markOpen(i)
}

async function startQuiz(i: PortalItem) {
  const q = i.quiz!
  if (q.inProgressId) return router.push(`/portal/quiz/attempt/${q.inProgressId}`)
  starting.value = i.id
  try {
    const { attemptId } = await portalQuizApi.start(q.id)
    router.push(`/portal/quiz/attempt/${attemptId}`)
  } finally {
    starting.value = null
  }
}
const quizLine = (i: PortalItem) => {
  const q = i.quiz!
  const parts: string[] = []
  if (q.attempts) parts.push(t('course.portal.quizDone', { n: q.attempts }) + (q.best != null ? ` · ${t('course.portal.quizBest', { s: q.best, m: q.maxScore ?? '' })}` : ''))
  else parts.push(t('course.portal.quizTodo'))
  if (q.timeLimitMin) parts.push(t('course.portal.quizLimit', { n: q.timeLimitMin }))
  if (q.closeAt) parts.push(t('course.item.closeAt', { time: fmtDateTime(q.closeAt) }))
  return parts.join(' · ')
}
</script>

<template>
  <div class="page">
    <PortalSurface>
      <div v-loading="loading && !data">
        <template v-if="data">
          <div class="section-head">
            <div>
              <el-button v-if="!route.query.only" link icon="ArrowLeft" @click="router.push('/portal/course')">{{ t('course.menu.portal') }}</el-button>
              <h3 class="page-title">{{ data.class.name }}</h3>
              <div class="meta">{{ data.class.teacherName }} · {{ t('course.portal.units', { n: data.units.length }) }}</div>
            </div>
          </div>

          <PortalClassNotices :class-group-id="id" />
          <div class="stack">
            <div v-for="u in data.units" :id="`unit-${u.id}`" :key="u.id" class="page-card unit">
              <div class="unit-head" @click="toggle(u.id)">
                <el-icon class="fold" :class="{ open: expanded.has(u.id) }"><ArrowRight /></el-icon>
                <div class="htext">
                  <div class="utitle">
                    {{ u.title }}
                    <span v-if="u.isNew" class="new">NEW</span>
                  </div>
                  <div v-if="u.session" class="meta"><el-icon class="ic"><Calendar /></el-icon>{{ sessionText(u) }}</div>
                </div>
                <span class="meta count">{{ t('course.space.itemCount', { n: u.items.length }) }}</span>
              </div>

              <div v-if="expanded.has(u.id)" class="unit-body">
                <div v-if="u.summary" class="summary preserve">{{ u.summary }}</div>
                <template v-for="s in SECTIONS" :key="s">
                  <div v-if="itemsOf(u, s).length" class="sec">
                    <div class="sec-label" :class="s.toLowerCase()">{{ t(`course.section.${s}`) }}</div>
                    <div v-for="i in itemsOf(u, s)" :key="i.id" class="item">
                      <!-- 文件 / 链接 -->
                      <a v-if="i.kind === 'FILE' || i.kind === 'LINK'" :href="i.url ?? '#'" target="_blank" rel="noopener" class="row-link" @click="markOpen(i)">
                        <ItemIcon :kind="i.kind" :url="i.url" :name="i.fileName" />
                        <div class="main">
                          <div class="ititle">{{ i.title }} <span v-if="i.isNew" class="new-dot" /></div>
                          <div v-if="i.body" class="note preserve">{{ i.body }}</div>
                          <div class="meta">
                            <template v-if="i.kind === 'FILE'">{{ fmtSize(i.fileSize ?? 0) }}</template>
                            <template v-else>{{ linkKind(i.url) === 'video' ? t('course.portal.video') : '' }}{{ hostOf(i.url) }}</template>
                          </div>
                        </div>
                        <span v-if="i.viewed" class="seen"><el-icon><Check /></el-icon>{{ t('course.portal.seen') }}</span>
                      </a>
                      <!-- 文字 -->
                      <div v-else-if="i.kind === 'TEXT'" class="text-item">
                        <button class="row-link" @click="toggleText(i)">
                          <ItemIcon kind="TEXT" />
                          <div class="main"><div class="ititle">{{ i.title }} <span v-if="i.isNew" class="new-dot" /></div></div>
                          <el-icon class="fold" :class="{ open: openText.has(i.id) }"><ArrowRight /></el-icon>
                        </button>
                        <div v-if="openText.has(i.id)" class="text-body preserve">{{ i.body }}</div>
                      </div>
                      <!-- 测验 -->
                      <div v-else-if="i.kind === 'QUIZ' && i.quiz" class="row-link static">
                        <ItemIcon kind="QUIZ" />
                        <div class="main">
                          <div class="ititle">{{ i.title }}</div>
                          <div v-if="i.body" class="note preserve">{{ i.body }}</div>
                          <div class="meta">{{ quizLine(i) }}<template v-if="i.quiz.closedReason"> · {{ t('quiz.portal.closed') }}</template></div>
                        </div>
                        <el-button v-if="i.quiz.inProgressId || i.quiz.canStart" type="primary" size="small" :loading="starting === i.id" :disabled="!portalOn('quiz')" @click="startQuiz(i)">
                          {{ i.quiz.inProgressId ? t('quiz.portal.continue') : t('course.portal.startQuiz') }}
                        </el-button>
                        <el-button v-else size="small" @click="router.push('/portal/quiz')">{{ t('common.view') }}</el-button>
                      </div>
                      <!-- 作业 -->
                      <div v-else-if="i.kind === 'HOMEWORK' && i.homework" class="row-link" @click="router.push(`/portal/homework/${i.homework.id}`)">
                        <ItemIcon kind="HOMEWORK" />
                        <div class="main">
                          <div class="ititle">{{ i.title }}</div>
                          <div v-if="i.body" class="note preserve">{{ i.body }}</div>
                          <div class="meta">
                            <DueText :due="i.homework.dueAt" :done="i.homework.state === 'SUBMITTED' || i.homework.state === 'GRADED' || i.homework.state === 'EXEMPT'" :returned="i.homework.state === 'RETURNED'" />
                            <b v-if="i.homework.score != null" class="accent"> · {{ t('homework.portal.score', { s: i.homework.score, m: i.homework.maxScore }) }}</b>
                          </div>
                        </div>
                        <StateTag :state="i.homework.state" portal />
                      </div>
                    </div>
                  </div>
                </template>
              </div>
            </div>
          </div>
          <div v-if="!data.units.length" class="page-card"><el-empty :description="t('course.portal.emptyClass')" /></div>
        </template>
      </div>
    </PortalSurface>
  </div>
</template>

<style scoped>
.stack > .page-card { margin: 0; }
.unit { padding: 12px 16px; }
.unit-head { display: flex; align-items: center; gap: 10px; cursor: pointer; }
.fold { color: var(--xh-text-2); transition: transform 0.15s; flex-shrink: 0; }
.fold.open { transform: rotate(90deg); }
.htext { flex: 1; min-width: 0; }
.utitle { font-weight: 600; font-size: 15px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.new { font-size: 10px; font-weight: 700; color: #fff; background: var(--el-color-danger); border-radius: 4px; padding: 0 5px; line-height: 16px; }
.new-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--el-color-danger); vertical-align: 2px; margin-left: 2px; }
.ic { vertical-align: -2px; margin-right: 3px; }
.count { flex-shrink: 0; }
.unit-body { margin-top: 10px; }
.summary { font-size: 13px; color: var(--xh-text-2); margin-bottom: 8px; }
.sec { margin-bottom: 8px; }
.sec-label { display: inline-block; font-size: 12px; font-weight: 600; padding: 1px 8px; border-radius: 10px; margin: 4px 0; }
.sec-label.pre { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.sec-label.class { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.sec-label.review { background: var(--el-color-success-light-9); color: var(--el-color-success); }
.item { border-bottom: 1px solid var(--xh-border); }
.item:last-child { border-bottom: none; }
.row-link { display: flex; align-items: center; gap: 10px; padding: 10px 4px; width: 100%; color: inherit !important; text-align: left; background: none; border: none; cursor: pointer; font: inherit; }
.row-link.static { cursor: default; }
.row-link:not(.static):hover .ititle { color: var(--xh-primary); }
.main { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ititle { font-weight: 500; }
.note { font-size: 13px; color: var(--xh-text-2); }
.seen { flex-shrink: 0; font-size: 12px; color: var(--el-color-success); display: inline-flex; align-items: center; gap: 2px; }
.text-body { font-size: 14px; line-height: 1.8; padding: 4px 4px 12px 42px; }
</style>
