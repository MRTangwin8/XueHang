<script setup lang="ts">
/** 学生端 · 练习测验：指派的测验 / 错题本 / 自由练习 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { fmtDateTime } from '@/utils/time'
import PortalSurface from '@/modules/service/portal/components/PortalSurface.vue'
import { portalQuizApi, richText, type PortalPaper, type PracticeRun, type WrongItem } from '../api'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
type Tab = 'papers' | 'wrong' | 'practice'
const tab = ref<Tab>((['papers', 'wrong', 'practice'] as Tab[]).includes(route.query.tab as Tab) ? (route.query.tab as Tab) : 'papers')

// ---- 测验 ----
const list = ref<PortalPaper[]>([])
const page = ref(Math.max(1, Math.trunc(Number(route.query.page)) || 1))
const total = ref(0)
watch([tab, page], ([v, p]) => {
  router.replace({ query: { tab: v === 'papers' ? undefined : v, page: p > 1 ? p : undefined } })
  load()
})
const loading = ref(false)
const starting = ref<number | null>(null)
async function start(p: PortalPaper) {
  starting.value = p.id
  try {
    const { attemptId } = await portalQuizApi.start(p.id)
    router.push(`/portal/quiz/attempt/${attemptId}`)
  } finally {
    starting.value = null
  }
}

// ---- 逐题核对偏好（自由练习、错题重练共用，记住上次选择） ----
const INSTANT_KEY = 'xh_quiz_instant'
function readInstantPref(): boolean {
  try {
    return localStorage.getItem(INSTANT_KEY) === '1'
  } catch {
    return false
  }
}
const instantMode = ref(readInstantPref())
watch(instantMode, (v) => {
  try {
    localStorage.setItem(INSTANT_KEY, v ? '1' : '0')
  } catch {
    /* ignore */
  }
})

// ---- 错题本 ----
const wrong = ref<WrongItem[]>([])
const picked = ref<number[]>([])
const retryable = computed(() => wrong.value.filter((w) => w.canRetry))
const retrying = ref(false)
async function retry(ids?: number[]) {
  retrying.value = true
  try {
    const { attemptId } = await portalQuizApi.review(ids, instantMode.value)
    router.push(`/portal/quiz/attempt/${attemptId}`)
  } finally {
    retrying.value = false
  }
}
const optText = (w: WrongItem, ids: string[] | null) => {
  if (!ids?.length) return t('quiz.player.noAnswer')
  if (w.type === 'fill') return ids.join(' / ')
  if (w.type === 'judge') return ids[0] === 'T' ? t('quiz.player.true') : t('quiz.player.false')
  // 测验里选项是打乱的，这里不显示字母，只显示选项内容
  return ids.map((id) => w.options.find((o) => o.id === id)?.text ?? '').join(w.type === 'order' ? ' → ' : '；')
}

// ---- 自由练习 ----
const meta = ref<{ enabled: boolean; total: number; subjects: string[]; levels: string[]; tags: string[] }>({ enabled: true, total: 0, subjects: [], levels: [], tags: [] })
const form = reactive({ subject: '', level: '', tag: '', type: '', count: 10 })
const history = ref<PracticeRun[]>([])
const practicing = ref(false)
async function practice() {
  practicing.value = true
  try {
    const { attemptId } = await portalQuizApi.practice({
      subject: form.subject || null,
      level: form.level || null,
      tag: form.tag || null,
      type: form.type || null,
      count: form.count,
      instant: instantMode.value,
    })
    router.push(`/portal/quiz/attempt/${attemptId}`)
  } finally {
    practicing.value = false
  }
}

const failed = ref(false)
let request = 0
async function load() {
  const seq = ++request
  failed.value = false
  loading.value = true
  try {
    if (tab.value === 'papers') {
      const result = await portalQuizApi.papers(page.value)
      if (seq !== request || result.page !== page.value) return
      if (!result.items.length && page.value > 1) {
        page.value = Math.max(1, Math.ceil(result.total / result.pageSize))
        return
      }
      list.value = result.items
      total.value = result.total
    } else if (tab.value === 'wrong') {
      const result = await portalQuizApi.wrong()
      if (seq !== request) return
      wrong.value = result
      picked.value = []
    } else {
      const [options, runs] = await Promise.all([portalQuizApi.practiceMeta(), portalQuizApi.history()])
      if (seq !== request) return
      meta.value = options
      history.value = runs
    }
  } catch {
    if (seq === request) failed.value = true
  } finally {
    if (seq === request) loading.value = false
  }
}
onMounted(async () => {
  await load()
  // 错题本仍可查看，只有自由练习页签受开关控制。
  if (tab.value !== 'practice') {
    const initial = meta.value
    const options = await portalQuizApi.practiceMeta().catch(() => null)
    if (meta.value === initial && options) meta.value = options
  }
})
</script>

<template>
  <div class="page">
    <PortalSurface>
      <el-segmented v-model="tab" :options="[
        { value: 'papers', label: t('quiz.portal.tabPapers') },
        { value: 'wrong', label: t('quiz.portal.tabWrong') },
        ...(meta.enabled ? [{ value: 'practice', label: t('quiz.portal.tabPractice') }] : []),
      ]" class="tabs" />

      <el-button v-if="failed" link type="primary" @click="load">{{ t('service.text.sectionRetry') }}</el-button>
      <div v-else v-loading="loading">
        <!-- 测验 -->
        <template v-if="tab === 'papers'">
          <div class="card-grid">
            <article v-for="p in list" :key="p.id" class="page-card item">
              <div class="row">
                <h3 class="title">{{ p.title }}</h3>
                <div class="tags">
                  <el-tag v-if="p.practiceMode" type="success" effect="plain" size="small" disable-transitions>{{ t('quiz.detail.practiceTag') }}</el-tag>
                  <el-tag v-if="p.closedReason" type="info" size="small" disable-transitions>{{ t('quiz.portal.closed') }}</el-tag>
                  <el-tag v-else-if="p.inProgressId" type="warning" size="small" disable-transitions>{{ t('quiz.portal.inProgress') }}</el-tag>
                  <el-tag v-else-if="p.attempts.length" type="success" size="small" disable-transitions>{{ t('quiz.portal.done') }}</el-tag>
                </div>
              </div>
              <p v-if="p.description" class="preserve meta">{{ p.description }}</p>
              <div class="meta">
                {{ t('quiz.portal.questions', { n: p.questionCount }) }}
                <template v-if="p.timeLimitMin"> · {{ t('quiz.detail.limit', { n: p.timeLimitMin }) }}</template>
                <template v-if="p.closeAt"> · {{ t('quiz.portal.closeAt', { time: fmtDateTime(p.closeAt) }) }}</template>
              </div>
              <div v-if="p.attempts.length" class="meta">
                {{ p.best == null ? t('quiz.results.grading') : t('quiz.portal.best', { n: `${p.best} / ${p.bestMaxScore}` }) }}
                <template v-if="p.attemptsLeft != null"> · {{ t('quiz.portal.left', { n: p.attemptsLeft }) }}</template>
              </div>
              <div class="actions">
                <el-button v-if="p.inProgressId" type="primary" @click="router.push(`/portal/quiz/attempt/${p.inProgressId}`)">{{ t('quiz.portal.continue') }}</el-button>
                <el-button v-else-if="p.canStart" type="primary" plain :loading="starting === p.id" @click="start(p)">
                  {{ p.attempts.length ? t('quiz.portal.retry') : t('quiz.portal.start') }}
                </el-button>
                <el-button v-for="a in p.attempts.slice(-3)" :key="a.id" @click="router.push(`/portal/quiz/attempt/${a.id}`)">
                  {{ a.needsGrading ? t('quiz.results.grading') : t('quiz.portal.result', { s: a.score, m: a.maxScore }) }}
                </el-button>
              </div>
            </article>
          </div>
          <el-empty v-if="!loading && !list.length" :description="t('quiz.portal.empty')" />
          <el-pagination v-if="total > 20" v-model:current-page="page" class="pager" layout="prev, pager, next" :total="total" :page-size="20" />
        </template>

        <!-- 错题本 -->
        <template v-else-if="tab === 'wrong'">
          <div v-if="wrong.length" class="bar">
            <span class="muted">{{ t('quiz.portal.wrongCount', { n: wrong.length }) }}</span>
            <span class="spacer" />
            <el-switch v-if="meta.enabled && retryable.length" v-model="instantMode" :active-text="t('quiz.portal.instant')" />
            <el-button v-if="meta.enabled && picked.length" :loading="retrying" @click="retry(picked)">{{ t('quiz.portal.retryPicked', { n: picked.length }) }}</el-button>
            <el-button v-if="meta.enabled && retryable.length" type="primary" :loading="retrying" @click="retry()">{{ t('quiz.portal.retryAll') }}</el-button>
          </div>
          <article v-for="w in wrong" :key="w.questionId" class="page-card wrong">
            <div class="w-head">
              <el-checkbox v-if="meta.enabled && w.canRetry" :model-value="picked.includes(w.questionId)"
                @update:model-value="(v) => (picked = v ? [...picked, w.questionId] : picked.filter((x) => x !== w.questionId))" />
              <el-tag size="small" disable-transitions>{{ t(`quiz.types.${w.type}`) }}</el-tag>
              <span class="muted small">{{ t('quiz.portal.wrongTimes', { n: w.wrongTimes }) }} · {{ fmtDateTime(w.lastAt) }}</span>
            </div>
            <details v-if="w.group" class="group">
              <summary class="muted small">{{ w.group.title }} · {{ t('quiz.portal.showMaterial') }}</summary>
              <!-- eslint-disable-next-line vue/no-v-html -->
              <div v-if="w.group.content" class="material" v-html="richText(w.group.content)" />
            </details>
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div class="stem" v-html="richText(w.stem)" />
            <div class="ans"><span class="muted">{{ t('quiz.player.yourAnswer') }}</span>{{ optText(w, w.yourAnswer) }}</div>
            <div class="ans ok"><span class="muted">{{ t('quiz.player.correctAnswer') }}</span>{{ optText(w, w.correctAnswer) }}</div>
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div v-if="w.explanation" class="explain" v-html="richText(w.explanation)" />
          </article>
          <el-empty v-if="!loading && !wrong.length" :description="t('quiz.portal.wrongEmpty')" />
        </template>

        <!-- 自由练习 -->
        <template v-else>
          <div class="page-card practice">
            <p class="muted">{{ t('quiz.portal.practiceIntro', { n: meta.total }) }}</p>
            <el-form label-position="top" class="pform">
              <el-form-item :label="t('quiz.fields.subject')">
                <el-select v-model="form.subject" clearable :placeholder="t('quiz.portal.any')"><el-option v-for="x in meta.subjects" :key="x" :value="x" :label="x" /></el-select>
              </el-form-item>
              <el-form-item :label="t('quiz.fields.level')">
                <el-select v-model="form.level" clearable :placeholder="t('quiz.portal.any')"><el-option v-for="x in meta.levels" :key="x" :value="x" :label="x" /></el-select>
              </el-form-item>
              <el-form-item :label="t('quiz.fields.tags')">
                <el-select v-model="form.tag" clearable filterable :placeholder="t('quiz.portal.any')"><el-option v-for="x in meta.tags" :key="x" :value="x" :label="x" /></el-select>
              </el-form-item>
              <el-form-item :label="t('quiz.portal.count')">
                <el-segmented v-model="form.count" :options="[5, 10, 20, 30]" />
              </el-form-item>
              <el-form-item :label="t('quiz.portal.instant')">
                <div>
                  <el-switch v-model="instantMode" />
                  <div class="muted small">{{ t('quiz.portal.instantHint') }}</div>
                </div>
              </el-form-item>
            </el-form>
            <el-button type="primary" size="large" :loading="practicing" :disabled="!meta.total" @click="practice">{{ t('quiz.portal.practiceGo') }}</el-button>
          </div>
          <h3 v-if="history.length" class="h">{{ t('quiz.portal.history') }}</h3>
          <div v-for="h in history" :key="h.id" class="page-card hist" @click="router.push(`/portal/quiz/attempt/${h.id}`)">
            <div class="grow">
              <div>{{ h.kind === 'REVIEW' ? t('quiz.portal.review') : t('quiz.portal.tabPractice') }}<template v-if="h.title"> · {{ h.title }}</template></div>
              <div class="muted small">{{ fmtDateTime(h.startedAt) }}</div>
            </div>
            <el-tag v-if="h.status !== 'SUBMITTED'" type="warning" size="small" disable-transitions>{{ t('quiz.portal.inProgress') }}</el-tag>
            <b v-else>{{ h.correctCount }} / {{ h.total }}</b>
          </div>
        </template>
      </div>
    </PortalSurface>
  </div>
</template>

<style scoped>
.tabs { margin-bottom: 14px; }
.item { margin-bottom: 0; overflow-wrap: anywhere; }
.actions .el-button { margin: 0; height: auto; white-space: normal; }
.item .title { margin: 0; font-size: 17px; }
.tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
.bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
.spacer { flex: 1; }
.wrong { margin-bottom: 12px; }
.w-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wrong .group { margin-top: 8px; }
.wrong .group summary { cursor: pointer; }
.material { margin-top: 6px; padding: 10px 12px; border-radius: 6px; background: var(--el-fill-color-light); line-height: 1.8; white-space: pre-wrap; font-size: 14px; max-height: 320px; overflow: auto; }
.stem { margin: 8px 0; line-height: 1.8; white-space: pre-wrap; }
.ans { font-size: 14px; margin-top: 4px; }
.ans .muted { margin-right: 6px; }
.ans.ok { color: var(--el-color-success); }
.explain { margin-top: 8px; padding: 8px 10px; border-radius: 6px; background: var(--xh-primary-soft); font-size: 13px; white-space: pre-wrap; }
.small { font-size: 12px; }
.pform { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 0 16px; }
.pform .el-select { width: 100%; }
.h { margin: 20px 0 10px; font-size: 15px; }
.hist { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; cursor: pointer; padding: 12px 16px; }
.hist .grow { flex: 1; min-width: 0; }
</style>
