<script setup lang="ts">
/**
 * 作答与结果（学生端、公开链接共用）。
 * - 一次显示一题；共用材料（阅读文章 / 听力）显示在题目上方，可折叠。
 * - 每次作答先存本地，1.5 秒后批量保存到服务器；断网时显示「未保存」并自动重试。
 * - 倒计时以服务器时间为准，到点自动交卷。
 * - 排序题：点选项依次放入，点已放入的取回（手机上不用拖拽）。
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useIsMobile } from '@/utils/format'
import { staleDemo } from '@/utils/demo'
import AudioBox from './AudioBox.vue'
import { richText, type AttemptItem, type AttemptView, type CheckResult, type SaveAnswer, type SaveResult } from '../api'
import { restoreAnswer, type Cache, type LocalAnswers } from '../pending'

const props = defineProps<{
  load: () => Promise<AttemptView>
  save: (answers: SaveAnswer[]) => Promise<SaveResult>
  submit: (answers: SaveAnswer[]) => Promise<AttemptView>
  /** 本地暂存的键（每次作答唯一） */
  storageKey: string
  /** 即时反馈：逐题核对 */
  check?: (itemId: number, answer: string[] | null, base: string[] | null) => Promise<CheckResult>
  /** 测验限制音频播放次数时，每次播放前向服务器登记 */
  play?: (itemId: number, kind: 'audio' | 'gaudio') => Promise<{ used: number }>
}>()
const emit = defineEmits<{ submitted: [view: AttemptView] }>()
const { t } = useI18n()
const isMobile = useIsMobile()

const view = ref<AttemptView | null>(null)
const loading = ref(true)
const answers = reactive<Record<number, string[] | null>>({})
const dirty = new Set<number>()
const bases: LocalAnswers = {}
const conflicts = reactive(new Set<number>())
const disputed = computed(() => items.value.filter(it => conflicts.has(it.id)))
const flagged = reactive(new Set<number>())
const current = ref(0)
const saveState = ref<'idle' | 'saving' | 'saved' | 'offline'>('idle')
const submitting = ref(false)
const checking = ref<number | null>(null)
const showMaterial = ref(true)
const cardOpen = ref(false)
let autoAttempts = 0
let nextRetry = 0
let disposed = false
let clockOffset = 0
const remaining = ref<number | null>(null)
let timer: ReturnType<typeof setInterval> | undefined
let saveTimer: ReturnType<typeof setTimeout> | undefined

const items = computed(() => view.value?.items ?? [])
const audioLimit = computed(() => view.value?.audio?.limit ?? null)
const audioUsed = reactive<Record<string, number>>({})
const audioKey = (it: AttemptItem, kind: 'audio' | 'gaudio') => (kind === 'gaudio' && it.group ? `g${it.group.id}` : `i${it.id}`)
const registerPlay = (it: AttemptItem, kind: 'audio' | 'gaudio') => (props.play ? () => props.play!(it.id, kind) : undefined)
const item = computed<AttemptItem | undefined>(() => items.value[current.value])
const inProgress = computed(() => view.value?.status === 'IN_PROGRESS')
const instantMode = computed(() => !!view.value?.instantFeedback && !!props.check)
const itemById = (id: number) => items.value.find((x) => x.id === id)
const isChecked = (it: AttemptItem) => !!it.checkedAt
const answeredCount = computed(() => items.value.filter((i) => answered(i.id)).length)
const answered = (id: number) => !!answers[id]?.length && !!answers[id]![0]?.toString().trim()
const canCheckItem = (it: AttemptItem) => instantMode.value && inProgress.value && it.type !== 'essay' && !isChecked(it) && !conflicts.has(it.id) && answered(it.id)

function readLocal(): Cache {
  try {
    return JSON.parse(localStorage.getItem(props.storageKey) || '{}') ?? {}
  } catch {
    return {}
  }
}
const pendingAnswers = () => Object.fromEntries([...dirty].map(id => [id, answers[id] ?? null]))
function writeLocal() {
  if (disposed || staleDemo()) return
  try {
    // 只恢复尚未同步的修改，避免旧缓存覆盖其他设备已保存的答案。
    const pending = pendingAnswers()
    localStorage.setItem(props.storageKey, JSON.stringify({ pending, bases: Object.fromEntries([...dirty].map(id => [id, bases[id]])) }))
  } catch {
    /* 存储不可用时只依赖服务器 */
  }
}
function clearLocal() {
  if (disposed || staleDemo()) return
  try {
    localStorage.removeItem(props.storageKey)
  } catch {
    /* ignore */
  }
}

const missed = ref<number[]>([])
function reconcile(v: AttemptView, pending = readLocal().pending) {
  missed.value = v.items.filter(it => pending && Object.hasOwn(pending, it.id) && JSON.stringify(pending[it.id]) !== JSON.stringify(it.answer)).map(it => it.sort)
  if (!missed.value.length) clearLocal()
}

async function init(local?: Cache) {
  loading.value = true
  try {
    const v = await props.load()
    if (disposed) return
    apply(v)
    if (v.status === 'IN_PROGRESS') {
      local ??= readLocal()
      dirty.clear()
      conflicts.clear()
      for (const it of v.items) {
        const cached = restoreAnswer(local, it.id, it.answer)
        if (!cached) continue
        answers[it.id] = cached.answer
        dirty.add(it.id)
        if (cached.base === undefined) delete bases[it.id]
        else bases[it.id] = cached.base
        if (cached.conflict || it.checkedAt) conflicts.add(it.id)
      }
      writeLocal()
      if (changes().length) scheduleSave(200)
    } else reconcile(v)
    tick()
  } finally {
    loading.value = false
  }
}
function apply(v: AttemptView) {
  view.value = v
  clockOffset = new Date(v.serverNow).getTime() - Date.now()
  for (const it of v.items) answers[it.id] = it.answer
  Object.assign(audioUsed, v.audio?.used ?? {})
}

function tick() {
  const v = view.value
  if (!v?.deadlineAt || v.status !== 'IN_PROGRESS') return void (remaining.value = null)
  remaining.value = Math.max(0, Math.floor((new Date(v.deadlineAt).getTime() - (Date.now() + clockOffset)) / 1000))
  if (remaining.value === 0 && !submitting.value && autoAttempts < 4 && Date.now() >= nextRetry) doSubmit(true)
}
const clock = computed(() => {
  const s = remaining.value
  if (s == null) return ''
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  return (h ? `${h}:` : '') + `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
})

function setAnswer(id: number, value: string[] | null) {
  if (!inProgress.value || conflicts.has(id) || submitting.value || checking.value === id || remaining.value === 0 || itemById(id)?.checkedAt) return
  if (!dirty.has(id)) bases[id] = itemById(id)?.answer ?? null
  answers[id] = value && value.length ? value : null
  dirty.add(id)
  writeLocal()
  scheduleSave()
}
function choose(it: AttemptItem, local: boolean) {
  if (submitting.value) return
  conflicts.delete(it.id)
  bases[it.id] = it.answer
  if (local) scheduleSave(0)
  else {
    answers[it.id] = it.answer
    dirty.delete(it.id)
  }
  writeLocal()
}
const changes = () => [...dirty].filter(id => !conflicts.has(id) && !itemById(id)?.checkedAt)
  .map(itemId => ({ itemId, answer: answers[itemId] ?? null, base: bases[itemId] }))
function scheduleSave(ms = 1500) {
  if (disposed) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(flush, ms)
}
let saving: Promise<void> | undefined
function flush() {
  return saving ??= saveChanges().finally(() => { saving = undefined })
}
async function saveChanges() {
  if (!inProgress.value || submitting.value || checking.value) return
  const sent = changes()
  if (!sent.length) return
  saveState.value = 'saving'
  try {
    const { saved, accepted } = await props.save(sent)
    if (disposed || !inProgress.value) return
    for (const { itemId, answer } of sent) {
      if (!Object.hasOwn(accepted, itemId)) continue
      itemById(itemId)!.answer = bases[itemId] = accepted[itemId]
      if (answers[itemId] === answer) dirty.delete(itemId)
    }
    writeLocal()
    if (saved !== sent.length) {
      const latest = await props.load()
      if (disposed || !inProgress.value) return
      if (latest.status !== 'IN_PROGRESS') {
        reconcile(latest)
        apply(latest)
        return
      }
      for (const row of latest.items) if (dirty.has(row.id) && sent.some(x => x.itemId === row.id) && !Object.hasOwn(accepted, row.id)) {
        Object.assign(itemById(row.id)!, row)
        if (JSON.stringify(answers[row.id]) === JSON.stringify(row.answer)) dirty.delete(row.id)
        else conflicts.add(row.id)
      }
    }
    writeLocal()
    saveState.value = dirty.size ? 'idle' : 'saved'
    if (changes().length) scheduleSave(300)
  } catch {
    if (!inProgress.value) return
    saveState.value = 'offline'
    scheduleSave(10_000) // 断网：10 秒后重试
  }
}

async function doCheck(it: AttemptItem) {
  if (!canCheckItem(it) || checking.value) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    ElMessage.warning(t('quiz.player.checkOffline'))
    return
  }
  checking.value = it.id
  try {
    await saving
    if (!canCheckItem(it)) return
    const res = await props.check!(it.id, answers[it.id] ?? null, it.answer)
    if (!inProgress.value) return
    it.checkedAt = new Date().toISOString()
    it.correct = res.correct
    it.score = res.score
    it.correctAnswer = res.answer
    it.explanation = res.explanation
    it.answer = answers[it.id] ?? null
    dirty.delete(it.id)
    writeLocal()
  } catch (err: any) {
    if (!err?.response) {
      ElMessage.error(t('quiz.player.checkOffline'))
    } else {
      ElMessage.error(err.response?.data?.message || t('quiz.player.checkFailed'))
      if (err.response.status === 409 && !dirty.has(it.id)) {
        dirty.add(it.id)
        bases[it.id] = it.answer
        writeLocal()
      }
      if (err.response.status === 409 || err.response.status === 400) await init({ pending: pendingAnswers(), bases }).catch(() => undefined)
    }
  } finally {
    checking.value = null
    if (changes().length) scheduleSave()
  }
}

// ---- 各题型的交互 ----
const pick = (it: AttemptItem, id: string) => setAnswer(it.id, [id])
function toggle(it: AttemptItem, id: string) {
  const cur = answers[it.id] ?? []
  setAnswer(it.id, cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id])
}
const placed = (it: AttemptItem) => answers[it.id] ?? []
const optionText = (it: AttemptItem, id: string) => it.options.find((o) => o.id === id)?.text ?? ''
function place(it: AttemptItem, id: string) {
  const cur = placed(it)
  if (!cur.includes(id)) setAnswer(it.id, [...cur, id])
}
const unplace = (it: AttemptItem, id: string) => setAnswer(it.id, placed(it).filter((x) => x !== id))
const fillValue = (it: AttemptItem) => answers[it.id]?.[0] ?? ''
const letter = (i: number) => String.fromCharCode(65 + i)
const optionLabel = (it: AttemptItem, o: { id: string; text: string }) =>
  it.type === 'judge' ? (o.id === 'T' ? t('quiz.player.true') : t('quiz.player.false')) : o.text
const selected = (it: AttemptItem, id: string) => (answers[it.id] ?? []).includes(id)

function go(i: number) {
  if (i < 0 || i >= items.value.length) return
  current.value = i
  cardOpen.value = false
  // 切到新的材料时展开材料
  if (items.value[i].group && items.value[i].group?.id !== item.value?.group?.id) showMaterial.value = true
}
function toggleFlag(id: number) {
  if (flagged.has(id)) flagged.delete(id)
  else flagged.add(id)
}

async function doSubmit(auto = false) {
  if (!view.value || submitting.value || checking.value || !inProgress.value || (!auto && conflicts.size)) return
  if (!auto) {
    const left = items.value.length - answeredCount.value
    try {
      await ElMessageBox.confirm(left ? t('quiz.player.confirmUnanswered', { n: left }) : t('quiz.player.confirmSubmit'), t('quiz.player.submit'), {
        type: left ? 'warning' : 'info', confirmButtonText: t('quiz.player.submit'),
      })
    } catch {
      return
    }
  }
  if (submitting.value || !inProgress.value) return
  if (auto) autoAttempts++
  submitting.value = true
  clearTimeout(saveTimer)
  try {
    // 只提交还没同步的答案，其余以服务器为准，免得盖掉另一台设备上保存的
    await saving
    if (!inProgress.value || (!auto && conflicts.size)) return
    const pending = changes()
    const v = await props.submit(pending)
    if (v.answersAccepted === false || conflicts.size) reconcile(v, pendingAnswers())
    else clearLocal()
    dirty.clear()
    apply(v)
    if (auto && !missed.value.length) ElMessage.info(t('quiz.player.autoSubmitted'))
    window.scrollTo({ top: 0, behavior: 'smooth' })
    emit('submitted', v)
  } catch (err: any) {
    writeLocal()
    if (err?.response?.status === 409 && await init({ pending: pendingAnswers(), bases }).then(() => true, () => false)) return
    saveState.value = 'offline'
    if (auto) nextRetry = Date.now() + 2000
    if (!auto || autoAttempts >= 4) ElMessage.error(t('quiz.player.submitFailed'))
    if (dirty.size && remaining.value !== 0) scheduleSave()
  } finally {
    submitting.value = false
  }
}

const beforeUnload = (e: BeforeUnloadEvent) => {
  if (dirty.size && inProgress.value) {
    flush()
    e.preventDefault()
  }
}
onMounted(() => {
  init()
  timer = setInterval(tick, 1000)
  window.addEventListener('beforeunload', beforeUnload)
})
onBeforeUnmount(() => {
  disposed = true
  clearInterval(timer)
  clearTimeout(saveTimer)
  flush()
  window.removeEventListener('beforeunload', beforeUnload)
})

// ---- 结果 ----
const resultNote = computed(() => {
  const v = view.value
  if (!v?.result || v.reveal) return ''
  return v.paper.showAnswers === 'close' ? t('quiz.player.answersAfterClose') : t('quiz.player.answersHidden')
})
const displayTitle = computed(() => {
  const v = view.value!
  if (v.kind === 'PAPER') return v.paper.title
  const base = v.kind === 'REVIEW' ? t('quiz.portal.review') : t('quiz.portal.tabPractice')
  return v.paper.title ? `${base} · ${v.paper.title}` : base
})
const essays = computed(() => items.value.filter((i) => i.type === 'essay'))
const answerText = (it: AttemptItem, ids: string[] | null | undefined) => {
  if (!ids?.length) return t('quiz.player.noAnswer')
  if (it.type === 'essay') return ids[0]
  if (it.type === 'fill') return ids.join(' / ')
  return ids.map((id) => {
    const i = it.options.findIndex((o) => o.id === id)
    return it.type === 'judge' ? optionLabel(it, { id, text: '' }) : `${letter(i)}. ${optionText(it, id)}`
  }).join(it.type === 'order' ? ' → ' : '，')
}
defineExpose({ flush })
</script>

<template>
  <div v-loading="loading" class="player">
    <template v-if="view">
      <!-- 顶部：标题、进度、计时、保存状态 -->
      <div class="page-card head">
        <div class="head-main">
          <h2>
            {{ displayTitle }}
            <el-tag v-if="view.instantFeedback" size="small" type="success" effect="plain" disable-transitions class="mode-tag">{{ t('quiz.player.instantTag') }}</el-tag>
          </h2>
          <div v-if="inProgress" class="muted">
            {{ t('quiz.player.progress', { done: answeredCount, total: items.length }) }}
            <span class="save" :class="saveState">
              <template v-if="saveState === 'saving'">· {{ t('quiz.player.saving') }}</template>
              <template v-else-if="saveState === 'saved'">· {{ t('quiz.player.saved') }}</template>
              <template v-else-if="saveState === 'offline'">· {{ t('quiz.player.offline') }}</template>
            </span>
          </div>
        </div>
        <div v-if="inProgress && clock" class="clock" :class="{ urgent: (remaining ?? 999) < 60 }"><el-icon><Timer /></el-icon>{{ clock }}</div>
      </div>

      <template v-if="inProgress">
        <div v-for="it in disputed" :key="it.id" class="page-card dispute">
          <strong>{{ t('quiz.player.questionNo', { n: it.sort }) }} · {{ t('quiz.player.conflict') }}</strong>
          <p>{{ t('quiz.player.local') }}: {{ answerText(it, answers[it.id]) }}</p>
          <p>{{ t('quiz.player.remote') }}: {{ answerText(it, it.answer) }}</p>
          <el-button v-if="!it.checkedAt" :disabled="submitting" @click="choose(it, true)">{{ t('quiz.player.local') }}</el-button>
          <el-button :disabled="submitting" @click="choose(it, false)">{{ t('quiz.player.remote') }}</el-button>
        </div>
      </template>

      <!-- 结果 -->
      <div v-if="view.result" class="page-card result">
        <el-alert v-if="missed.length" type="warning" :closable="false" :title="t('quiz.player.missed', { items: missed.join(', ') })" />
        <div v-if="!view.result.needsGrading" class="score"><b>{{ view.result.score }}</b><span> / {{ view.result.maxScore }}</span></div>
        <div v-if="!view.result.needsGrading" class="muted">{{ t('quiz.player.correctOf', { n: view.result.correctCount, total: view.result.total }) }}</div>
        <el-tag v-if="view.result.passed === true" type="success" size="large" disable-transitions>{{ t('quiz.player.passed') }}</el-tag>
        <el-tag v-else-if="view.result.passed === false" type="danger" size="large" disable-transitions>{{ t('quiz.player.notPassed') }}</el-tag>
        <p v-if="view.result.needsGrading" class="note pending">{{ t('quiz.player.pendingGrading') }}</p>
        <p v-if="resultNote" class="muted note">{{ resultNote }}</p>
      </div>

      <!-- 不公布答案时，主观题的批改结果单独显示 -->
      <div v-if="view.result && !view.reveal && essays.length" class="review">
        <div v-for="it in essays" :key="it.id" class="page-card r-item essay">
          <div class="q-top"><span class="q-no">{{ t('quiz.player.questionNo', { n: it.sort }) }}</span>
            <el-tag size="small" :type="it.graded ? 'success' : 'warning'" disable-transitions>{{ it.graded ? `${it.score} / ${it.points}` : t('quiz.player.waitGrading') }}</el-tag>
          </div>
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div class="stem" v-html="richText(it.stem)" />
          <div class="r-ans"><span class="muted">{{ t('quiz.player.yourAnswer') }}</span><span class="preserve">{{ answerText(it, it.answer) }}</span></div>
          <div v-if="it.feedback" class="explain"><b>{{ t('quiz.player.feedback') }}</b> <span class="preserve">{{ it.feedback }}</span></div>
        </div>
      </div>

      <!-- 作答中：一次一题 -->
      <div v-if="inProgress && item" class="body" :class="{ mobile: isMobile }">
        <div class="main">
          <div v-if="item.group" class="page-card material">
            <div class="mat-head" @click="showMaterial = !showMaterial">
              <b>{{ item.group.title }}</b>
              <el-icon class="caret" :class="{ open: showMaterial }"><ArrowRight /></el-icon>
            </div>
            <div v-show="showMaterial">
              <AudioBox v-if="item.group.audioUrl" :key="`g${item.group.id}`" :src="item.group.audioUrl" :limit="audioLimit" :used="audioUsed[audioKey(item, 'gaudio')] ?? 0"
                :register="registerPlay(item, 'gaudio')" @played="(n) => (audioUsed[audioKey(item!, 'gaudio')] = n)" />
              <img v-if="item.group.imageUrl" :src="item.group.imageUrl" class="img" alt="">
              <!-- eslint-disable-next-line vue/no-v-html -->
              <div v-if="item.group.content" class="passage" v-html="richText(item.group.content)" />
            </div>
          </div>

          <div class="page-card q" :inert="conflicts.has(item.id)">
            <div class="q-top">
              <span class="q-no">{{ t('quiz.player.questionNo', { n: current + 1 }) }}</span>
              <el-tag size="small" effect="plain" disable-transitions>{{ t(`quiz.types.${item.type}`) }}</el-tag>
              <span class="muted">{{ t('quiz.player.points', { n: item.points }) }}</span>
              <span class="spacer" />
              <el-button link :type="flagged.has(item.id) ? 'warning' : undefined" icon="Flag" @click="toggleFlag(item.id)">
                {{ flagged.has(item.id) ? t('quiz.player.flagged') : t('quiz.player.flag') }}
              </el-button>
            </div>
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div class="stem" v-html="richText(item.stem)" />
            <img v-if="item.imageUrl" :src="item.imageUrl" class="img" alt="">
            <AudioBox v-if="item.audioUrl" :key="`i${item.id}`" :src="item.audioUrl" :limit="audioLimit" :used="audioUsed[audioKey(item, 'audio')] ?? 0"
              :register="registerPlay(item, 'audio')" @played="(n) => (audioUsed[audioKey(item!, 'audio')] = n)" />

            <!-- 单选 / 判断 / 多选 -->
            <div v-if="item.type === 'single' || item.type === 'judge' || item.type === 'multi'" class="opts">
              <button v-for="(o, i) in item.options" :key="o.id" type="button" class="opt" :disabled="isChecked(item)"
                :class="{
                  on: selected(item, o.id),
                  'opt-ok': isChecked(item) && item.correctAnswer?.includes(o.id),
                  'opt-ng': isChecked(item) && selected(item, o.id) && !item.correctAnswer?.includes(o.id),
                }"
                @click="item.type === 'multi' ? toggle(item, o.id) : pick(item, o.id)">
                <span class="opt-key">{{ item.type === 'judge' ? '' : letter(i) }}<el-icon v-if="item.type === 'judge'"><component :is="o.id === 'T' ? 'Check' : 'Close'" /></el-icon></span>
                <!-- eslint-disable-next-line vue/no-v-html -->
                <span class="opt-text" v-html="richText(optionLabel(item, o))" />
              </button>
              <div v-if="item.type === 'multi' && !isChecked(item)" class="muted hint">{{ t('quiz.player.multiHint') }}</div>
            </div>

            <!-- 排序 -->
            <div v-else-if="item.type === 'order'" class="order">
              <div class="slots">
                <button v-for="(id, i) in placed(item)" :key="id" type="button" class="slot" :disabled="isChecked(item)" @click="unplace(item, id)">
                  <span class="opt-key">{{ i + 1 }}</span>
                  <!-- eslint-disable-next-line vue/no-v-html -->
                  <span v-html="richText(optionText(item, id))" />
                  <el-icon v-if="!isChecked(item)" class="x"><Close /></el-icon>
                </button>
                <div v-if="!placed(item).length" class="muted slot-empty">{{ t('quiz.player.orderHint') }}</div>
              </div>
              <div v-if="!isChecked(item)" class="chips">
                <button v-for="o in item.options.filter((x) => !placed(item!).includes(x.id))" :key="o.id" type="button" class="chip" @click="place(item!, o.id)">
                  <!-- eslint-disable-next-line vue/no-v-html -->
                  <span v-html="richText(o.text)" />
                </button>
              </div>
            </div>

            <!-- 主观题 -->
            <div v-else-if="item.type === 'essay'" class="fill">
              <el-input :model-value="fillValue(item)" type="textarea" :autosize="{ minRows: 6, maxRows: 18 }" maxlength="5000" show-word-limit
                :placeholder="t('quiz.player.essayPh')" @update:model-value="(v: string) => setAnswer(item!.id, v ? [v] : null)" />
            </div>

            <!-- 填空 -->
            <div v-else-if="item.type === 'fill'" class="fill">
              <el-input :model-value="fillValue(item)" size="large" maxlength="200" :disabled="isChecked(item)" :placeholder="t('quiz.player.fillPh')"
                @update:model-value="(v: string) => setAnswer(item!.id, v ? [v] : null)" />
            </div>

            <!-- 即时反馈：核对按钮 / 核对结果 -->
            <div v-if="canCheckItem(item)" class="check-row">
              <el-button type="primary" :loading="checking === item.id" :disabled="!!checking" @click="doCheck(item)">{{ t('quiz.player.checkBtn') }}</el-button>
            </div>
            <div v-if="isChecked(item)" class="instant-fb" :class="item.correct ? 'ok' : 'ng'">
              <div class="fb-head">
                <el-tag :type="item.correct ? 'success' : 'danger'" size="small" disable-transitions>{{ item.correct ? t('quiz.player.right') : t('quiz.player.wrong') }}</el-tag>
                <span class="muted">{{ item.score ?? 0 }} / {{ item.points }}</span>
                <span class="muted small">{{ t('quiz.player.checkedLocked') }}</span>
              </div>
              <div class="r-ans ok-text">
                <span class="muted">{{ t('quiz.player.correctAnswer') }}</span>
                <span class="preserve">{{ answerText(item, item.correctAnswer) }}</span>
              </div>
              <div v-if="item.explanation" class="explain">
                <!-- eslint-disable-next-line vue/no-v-html -->
                <span v-html="richText(item.explanation)" />
              </div>
            </div>
          </div>

          <div class="nav">
            <el-button :disabled="current === 0" icon="ArrowLeft" @click="go(current - 1)">{{ t('quiz.player.prev') }}</el-button>
            <el-button v-if="isMobile" icon="Grid" @click="cardOpen = true">{{ t('quiz.player.card') }}</el-button>
            <span class="spacer" />
            <el-button v-if="current < items.length - 1" type="primary" plain @click="go(current + 1)">
              {{ t('quiz.player.next') }}<el-icon class="el-icon--right"><ArrowRight /></el-icon>
            </el-button>
            <el-button v-else type="primary" :disabled="!!conflicts.size || !!checking" :loading="submitting" @click="doSubmit()">{{ t('quiz.player.submit') }}</el-button>
          </div>
        </div>

        <!-- 答题卡 -->
        <aside v-if="!isMobile" class="page-card card">
          <div class="card-title">{{ t('quiz.player.card') }}</div>
          <div class="grid">
            <button v-for="(it, i) in items" :key="it.id" type="button" class="cell"
              :class="{
                ok: isChecked(it) && it.correct === true,
                ng: isChecked(it) && it.correct === false,
                done: !isChecked(it) && answered(it.id),
                cur: i === current,
                flag: flagged.has(it.id),
              }" @click="go(i)">{{ i + 1 }}</button>
          </div>
          <div class="legend muted">
            <template v-if="instantMode">
              <i class="lg ok" />{{ t('quiz.player.right') }} <i class="lg ng" />{{ t('quiz.player.wrong') }}
            </template>
            <i class="lg done" />{{ t('quiz.player.answered') }} <i class="lg flag" />{{ t('quiz.player.flagged') }}
          </div>
          <el-button type="primary" style="width: 100%" :disabled="!!conflicts.size || !!checking" :loading="submitting" @click="doSubmit()">{{ t('quiz.player.submit') }}</el-button>
        </aside>
        <el-drawer v-else v-model="cardOpen" direction="btt" size="auto" :title="t('quiz.player.card')">
          <div class="grid">
            <button v-for="(it, i) in items" :key="it.id" type="button" class="cell"
              :class="{
                ok: isChecked(it) && it.correct === true,
                ng: isChecked(it) && it.correct === false,
                done: !isChecked(it) && answered(it.id),
                cur: i === current,
                flag: flagged.has(it.id),
              }" @click="go(i)">{{ i + 1 }}</button>
          </div>
          <div v-if="instantMode" class="legend muted">
            <i class="lg ok" />{{ t('quiz.player.right') }} <i class="lg ng" />{{ t('quiz.player.wrong') }}
            <i class="lg done" />{{ t('quiz.player.answered') }} <i class="lg flag" />{{ t('quiz.player.flagged') }}
          </div>
          <el-button type="primary" style="width: 100%; margin-top: 12px" :disabled="!!conflicts.size || !!checking" :loading="submitting" @click="doSubmit()">{{ t('quiz.player.submit') }}</el-button>
        </el-drawer>
      </div>

      <!-- 交卷后：逐题回看 -->
      <div v-if="view.result && view.reveal" class="review">
        <div v-for="(it, i) in items" :key="it.id" class="page-card r-item" :class="it.correct ? 'ok' : 'ng'">
          <div v-if="it.group && it.group.id !== items[i - 1]?.group?.id" class="r-group">
            <b>{{ it.group.title }}</b>
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div v-if="it.group.content" class="passage small" v-html="richText(it.group.content)" />
          </div>
          <div class="q-top">
            <span class="q-no">{{ t('quiz.player.questionNo', { n: i + 1 }) }}</span>
            <el-tag v-if="it.type === 'essay' && !it.graded" type="warning" size="small" disable-transitions>{{ t('quiz.player.waitGrading') }}</el-tag>
            <el-tag v-else :type="it.correct ? 'success' : 'danger'" size="small" disable-transitions>{{ it.correct ? t('quiz.player.right') : t('quiz.player.wrong') }}</el-tag>
            <span class="muted">{{ it.type === 'essay' && !it.graded ? '—' : it.score }} / {{ it.points }}</span>
          </div>
          <!-- eslint-disable-next-line vue/no-v-html -->
          <div class="stem" v-html="richText(it.stem)" />
          <div class="r-ans"><span class="muted">{{ t('quiz.player.yourAnswer') }}</span><span class="preserve">{{ answerText(it, it.answer) }}</span></div>
          <div v-if="it.type !== 'essay' || it.correctAnswer?.length" class="r-ans ok-text">
            <span class="muted">{{ it.type === 'essay' ? t('quiz.player.reference') : t('quiz.player.correctAnswer') }}</span><span class="preserve">{{ answerText(it, it.correctAnswer) }}</span>
          </div>
          <div v-if="it.feedback" class="explain"><b>{{ t('quiz.player.feedback') }}</b> <span class="preserve">{{ it.feedback }}</span></div>
          <div v-if="it.explanation" class="explain">
            <!-- eslint-disable-next-line vue/no-v-html -->
            <span v-html="richText(it.explanation)" />
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.player { max-width: 1040px; margin: 0 auto; }
.dispute { overflow-wrap: anywhere; white-space: pre-wrap; }
.dispute .el-button { margin: 4px 8px 0 0; max-width: 100%; height: auto; white-space: normal; }
.head { display: flex; align-items: center; gap: 12px; }
.head h2 { margin: 0 0 4px; font-size: 20px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mode-tag { font-weight: 500; }
.head-main { flex: 1; min-width: 0; }
.save.offline { color: var(--el-color-danger); }
.save.saved { color: var(--el-color-success); }
.clock { display: flex; align-items: center; gap: 6px; font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--xh-primary); }
.clock.urgent { color: var(--el-color-danger); }
.result { text-align: center; }
.result .score { font-size: 44px; color: var(--xh-primary); line-height: 1.2; }
.result .score span { font-size: 20px; color: var(--xh-text-2); }
.result .note { margin: 10px 0 0; }
.body { display: grid; grid-template-columns: minmax(0, 1fr) 240px; gap: 14px; align-items: start; }
.body.mobile { grid-template-columns: minmax(0, 1fr); }
.main { min-width: 0; }
.material .mat-head { display: flex; align-items: center; justify-content: space-between; cursor: pointer; }
.caret { transition: transform 0.2s; }
.caret.open { transform: rotate(90deg); }
.passage { margin-top: 10px; line-height: 1.9; white-space: normal; max-height: 50vh; overflow: auto; }
.passage.small { max-height: 240px; font-size: 14px; }
.img { display: block; max-width: 100%; margin: 10px 0; border-radius: 8px; }
.audio { display: block; width: 100%; margin: 10px 0; }
.q-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.q-no { font-weight: 700; }
.stem { font-size: 17px; line-height: 1.8; margin-bottom: 14px; overflow-wrap: anywhere; }
.stem :deep(u), .passage :deep(u), .opt-text :deep(u) { text-decoration-thickness: 2px; text-underline-offset: 3px; }
.opts { display: grid; gap: 10px; }
.opt { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; padding: 12px 14px; min-height: 52px; border: 1.5px solid var(--xh-border);
  border-radius: 10px; background: var(--xh-card, #fff); cursor: pointer; font-size: 16px; color: inherit; }
.opt:hover:not(:disabled) { border-color: var(--xh-primary); }
.opt:disabled { cursor: default; }
.opt.on { border-color: var(--xh-primary); background: var(--xh-primary-soft); }
.opt.opt-ok { border-color: var(--el-color-success); background: #f0fdf4; }
.opt.opt-ng { border-color: var(--el-color-danger); background: #fef2f2; }
.opt-key { flex: none; width: 28px; height: 28px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: #f1f5f9; font-weight: 700; }
.opt.on .opt-key, .slot .opt-key { background: var(--xh-primary); color: #fff; }
.opt.opt-ok .opt-key { background: var(--el-color-success); color: #fff; }
.opt.opt-ng .opt-key { background: var(--el-color-danger); color: #fff; }
.slot:disabled { cursor: default; }
.check-row { margin-top: 16px; display: flex; justify-content: flex-end; }
.instant-fb { margin-top: 16px; padding: 12px 14px; border-radius: 10px; border-left: 4px solid var(--el-color-success); background: #f8fafc; }
.instant-fb.ng { border-left-color: var(--el-color-danger); }
.fb-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; }
.small { font-size: 12px; }
.hint { font-size: 13px; }
.order .slots { display: grid; gap: 8px; min-height: 52px; padding: 10px; border: 1.5px dashed var(--xh-border); border-radius: 10px; margin-bottom: 12px; }
.slot { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--xh-primary); background: var(--xh-primary-soft); cursor: pointer; text-align: left; font-size: 16px; color: inherit; }
.slot .x { margin-left: auto; opacity: 0.6; }
.slot-empty { padding: 6px; }
.chips { display: flex; flex-wrap: wrap; gap: 10px; }
.chip { padding: 10px 14px; border-radius: 20px; border: 1.5px solid var(--xh-border); background: var(--xh-card, #fff); cursor: pointer; font-size: 16px; color: inherit; }
.chip:hover { border-color: var(--xh-primary); }
.nav { display: flex; align-items: center; gap: 8px; margin: 4px 0 16px; }
.card { position: sticky; top: 72px; }
.card-title { font-weight: 700; margin-bottom: 10px; }
.grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-bottom: 12px; }
.cell { height: 36px; border-radius: 8px; border: 1px solid var(--xh-border); background: var(--xh-card, #fff); cursor: pointer; font-weight: 600; color: inherit; position: relative; }
.cell.done { background: var(--xh-primary-soft); border-color: var(--xh-primary); color: var(--xh-primary); }
.cell.ok { background: #f0fdf4; border-color: var(--el-color-success); color: var(--el-color-success); }
.cell.ng { background: #fef2f2; border-color: var(--el-color-danger); color: var(--el-color-danger); }
.cell.cur { outline: 2px solid var(--xh-primary); outline-offset: 1px; }
.cell.flag::after { content: ''; position: absolute; top: 3px; right: 3px; width: 7px; height: 7px; border-radius: 50%; background: var(--el-color-warning); }
.legend { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 12px; margin-bottom: 12px; }
.lg { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-left: 6px; }
.lg.done { background: var(--xh-primary-soft); border: 1px solid var(--xh-primary); }
.lg.ok { background: #f0fdf4; border: 1px solid var(--el-color-success); }
.lg.ng { background: #fef2f2; border: 1px solid var(--el-color-danger); }
.lg.flag { background: var(--el-color-warning); border-radius: 50%; }
.r-item { border-left: 4px solid var(--el-color-success); }
.r-item.ng { border-left-color: var(--el-color-danger); }
.r-group { margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px dashed var(--xh-border); }
.r-ans { margin: 6px 0; display: flex; gap: 8px; flex-wrap: wrap; }
.r-ans .muted { min-width: 72px; }
.ok-text { color: var(--el-color-success); }
.explain { margin-top: 10px; padding: 10px 12px; border-radius: 8px; background: #f8fafc; line-height: 1.8; }
.spacer { flex: 1; }
.preserve { white-space: pre-wrap; overflow-wrap: anywhere; }
.note.pending { color: var(--el-color-warning); margin: 10px 0 0; }
.r-item.essay { border-left-color: var(--el-color-warning); }
</style>
