<script setup lang="ts">
/**
 * 学生自助签到（老师端）：开启 / 延长 / 结束，显示滚动口令、二维码、已签到人数；可投屏（全屏，不显示学生姓名）。
 *   <CheckinDialog v-model="open" :session-id="id" @review="openRollCall" @changed="reload" />
 * 结束签到后询问是否核对点名（emit review）。
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessageBox } from 'element-plus'
import { fmtTime } from '@/utils/time'
import { useDialogWidth, useIsMobile } from '@/utils/format'
import { learningApi, type CheckinState } from '../api'
import QrCode from './QrCode.vue'

const { t } = useI18n()
const props = defineProps<{ sessionId: number | null }>()
const visible = defineModel<boolean>({ default: false })
const emit = defineEmits<{ review: []; changed: [] }>()
const isMobile = useIsMobile()
const dlgWidth = useDialogWidth('520px')

const st = ref<CheckinState | null>(null)
const loading = ref(false)
const busy = ref(false)
const projecting = ref(false)
const offset = ref(0) // 服务器时间 - 本机时间
const nowTick = ref(Date.now())
let poll: ReturnType<typeof setInterval> | null = null
let tick: ReturnType<typeof setInterval> | null = null

function apply(s: CheckinState) {
  st.value = s
  offset.value = new Date(s.now).getTime() - Date.now()
}
async function load(quiet = false) {
  if (!props.sessionId) return
  if (!quiet) loading.value = true
  try {
    apply(await learningApi.checkin(props.sessionId))
  } finally {
    loading.value = false
  }
}
function startTimers() {
  stopTimers()
  tick = setInterval(() => (nowTick.value = Date.now()), 500)
  // 签到进行中每 3 秒刷新口令和人数
  poll = setInterval(() => st.value?.open && !document.hidden && load(true).catch(() => undefined), 3000)
}
function stopTimers() {
  if (poll) clearInterval(poll)
  if (tick) clearInterval(tick)
  poll = tick = null
}
watch(
  () => [visible.value, props.sessionId] as const,
  ([v]) => {
    if (v) {
      st.value = null
      load()
      startTimers()
    } else {
      stopTimers()
      projecting.value = false
    }
  },
  { immediate: true },
)
onBeforeUnmount(stopTimers)

const serverNow = computed(() => nowTick.value + offset.value)
const remain = computed(() => {
  if (!st.value?.open || !st.value.expiresAt) return 0
  return Math.max(0, Math.round((new Date(st.value.expiresAt).getTime() - serverNow.value) / 1000))
})
const remainText = computed(() => `${Math.floor(remain.value / 60)}:${String(remain.value % 60).padStart(2, '0')}`)
const rotateIn = computed(() => (st.value?.nextRotateAt ? Math.max(0, Math.ceil((new Date(st.value.nextRotateAt).getTime() - serverNow.value) / 1000)) : 0))
// 过期后自动刷新一次（显示「已结束」）
watch(remain, (v, old) => {
  if (old > 0 && v === 0) load(true)
})
watch(rotateIn, (v, old) => {
  if (old > 0 && v === 0) load(true)
})

const qrValue = computed(() => (st.value?.code ? `${location.origin}/portal/checkin?s=${st.value.session.id}&c=${st.value.code}` : ''))

async function act(action: 'open' | 'extend' | 'close') {
  if (!props.sessionId) return
  busy.value = true
  try {
    apply(await learningApi.checkinAction(props.sessionId, action))
    emit('changed')
  } finally {
    busy.value = false
  }
  if (action === 'close') {
    projecting.value = false
    const s = st.value!
    try {
      await ElMessageBox.confirm(t('learning.checkin.reviewMsg', { n: s.selfCount, total: s.total }), t('learning.checkin.reviewTitle'), {
        confirmButtonText: t('learning.checkin.review'),
        cancelButtonText: t('learning.checkin.later'),
        type: 'info',
      })
      visible.value = false
      emit('review')
    } catch {
      /* 稍后 */
    }
  }
}

// ---------------- 投屏 ----------------
const stage = ref<HTMLElement>()
async function project() {
  projecting.value = true
  try {
    await stage.value?.requestFullscreen?.()
  } catch {
    /* 浏览器不支持全屏时用覆盖层 */
  }
}
function exitProject() {
  projecting.value = false
  if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined)
}
function onFs() {
  if (!document.fullscreenElement && projecting.value) projecting.value = false
}
document.addEventListener('fullscreenchange', onFs)
onBeforeUnmount(() => document.removeEventListener('fullscreenchange', onFs))
// 投屏时 Esc 只退出投屏（捕获阶段拦下，不让下面的对话框、抽屉一起关掉）
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !projecting.value) return
  e.stopPropagation()
  e.preventDefault()
  exitProject()
}
window.addEventListener('keydown', onKey, true)
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))
</script>

<template>
  <el-dialog v-model="visible" :title="t('learning.checkin.title')" :width="dlgWidth" :fullscreen="isMobile" append-to-body :close-on-click-modal="false"
    :close-on-press-escape="!projecting">
    <div v-loading="loading" class="body">
      <template v-if="st">
        <div class="sess">
          <b>{{ st.session.title }}</b>
          <span class="muted">{{ fmtTime(st.session.startAt) }} – {{ fmtTime(st.session.endAt) }}</span>
        </div>

        <template v-if="!st.open">
          <p class="muted intro">{{ t('learning.checkin.intro') }}</p>
          <div v-if="st.openedAt" class="closed muted">{{ t('learning.checkin.closed') }}</div>
          <el-alert v-if="!st.canOpen" type="warning" :closable="false" show-icon
            :title="t('learning.checkin.notInWindow', { from: fmtTime(st.windowFrom), to: fmtTime(st.windowTo) })" />
          <div class="counts">
            <span>{{ t('learning.checkin.count', { n: st.selfCount, total: st.total }) }}</span>
            <span class="muted">{{ t('learning.checkin.recorded', { n: st.recordedCount }) }}</span>
          </div>
        </template>

        <template v-else>
          <div class="live">
            <QrCode :value="qrValue" :size="isMobile ? 180 : 200" />
            <div class="code-box">
              <div class="muted small">{{ t('learning.checkin.code') }}</div>
              <div class="code">{{ st.code }}</div>
              <div class="muted small">{{ t('learning.checkin.rotate', { n: rotateIn }) }}</div>
              <div class="remain">{{ t('learning.checkin.expires', { time: remainText }) }}</div>
            </div>
          </div>
          <div class="counts">
            <b class="ok">{{ t('learning.checkin.count', { n: st.selfCount, total: st.total }) }}</b>
            <span class="muted">{{ t('learning.checkin.recorded', { n: st.recordedCount }) }}</span>
          </div>
        </template>
      </template>
    </div>
    <template #footer>
      <template v-if="st?.open">
        <el-button icon="Monitor" @click="project">{{ t('learning.checkin.project') }}</el-button>
        <el-button icon="Timer" :loading="busy" @click="act('extend')">{{ t('learning.checkin.extend') }}</el-button>
        <el-button type="danger" plain :loading="busy" @click="act('close')">{{ t('learning.checkin.close') }}</el-button>
      </template>
      <template v-else>
        <el-button @click="visible = false">{{ t('common.close') }}</el-button>
        <el-button v-if="st && st.recordedCount" @click="visible = false; emit('review')">{{ t('learning.checkin.review') }}</el-button>
        <el-button type="primary" icon="Iphone" :disabled="!st?.canOpen" :loading="busy" @click="act('open')">{{ t('learning.checkin.start') }}</el-button>
      </template>
    </template>
  </el-dialog>

  <!-- 投屏：全屏显示口令、二维码、倒计时和人数（不显示学生姓名） -->
  <Teleport to="body">
    <div v-show="projecting" ref="stage" class="stage" @dblclick="exitProject">
      <template v-if="st">
        <div class="stage-title">{{ st.session.title }} · {{ fmtTime(st.session.startAt) }} – {{ fmtTime(st.session.endAt) }}</div>
        <div v-if="st.open" class="stage-main">
          <QrCode :value="qrValue" size="min(60vh, 42vw)" />
          <div class="stage-side">
            <div class="stage-label">{{ t('learning.checkin.code') }}</div>
            <div class="stage-code">{{ st.code }}</div>
            <div class="stage-sub">{{ t('learning.checkin.rotate', { n: rotateIn }) }}</div>
            <div class="stage-remain">{{ t('learning.checkin.expires', { time: remainText }) }}</div>
            <div class="stage-count">{{ t('learning.checkin.count', { n: st.selfCount, total: st.total }) }}</div>
          </div>
        </div>
        <div v-else class="stage-main"><div class="stage-code small">{{ t('learning.checkin.closed') }}</div></div>
        <div class="stage-foot">{{ t('learning.checkin.steps') }} · {{ t('learning.checkin.exitHint') }}</div>
        <el-button class="stage-x" circle icon="Close" @click="exitProject" />
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.body { min-height: 120px; }
.sess { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; margin-bottom: 12px; }
.intro { margin: 0 0 12px; line-height: 1.6; }
.closed { margin-bottom: 8px; }
.live { display: flex; gap: 24px; align-items: center; justify-content: center; flex-wrap: wrap; padding: 8px 0; }
.code-box { text-align: center; }
.code { font-size: 56px; font-weight: 800; letter-spacing: 10px; font-variant-numeric: tabular-nums; color: var(--xh-primary); line-height: 1.1; margin: 4px 0; }
.remain { margin-top: 10px; font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
.counts { display: flex; gap: 14px; justify-content: center; align-items: baseline; margin-top: 12px; font-size: 15px; }
.ok { color: var(--el-color-success); font-size: 18px; }
.small { font-size: 12px; }
.stage { position: fixed; inset: 0; z-index: 5000; background: #0f172a; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3vh; padding: 3vh 3vw; }
.stage-title { font-size: clamp(18px, 3vh, 34px); opacity: 0.85; text-align: center; }
.stage-main { display: flex; align-items: center; justify-content: center; gap: 6vw; flex-wrap: wrap; }
.stage-main :deep(.qr) { border-radius: 12px; }
.stage-side { text-align: center; }
.stage-label { font-size: clamp(16px, 2.6vh, 28px); opacity: 0.7; }
.stage-code { font-size: clamp(80px, 20vh, 220px); font-weight: 800; letter-spacing: 0.12em; font-variant-numeric: tabular-nums; line-height: 1.05; color: #fbbf24; }
.stage-code.small { font-size: clamp(36px, 8vh, 80px); color: #fff; letter-spacing: 0; }
.stage-sub { font-size: clamp(14px, 2.2vh, 24px); opacity: 0.6; }
.stage-remain { font-size: clamp(22px, 4vh, 44px); font-weight: 700; margin-top: 2vh; font-variant-numeric: tabular-nums; }
.stage-count { font-size: clamp(22px, 4vh, 44px); margin-top: 1vh; color: #4ade80; font-weight: 700; }
.stage-foot { font-size: clamp(14px, 2.2vh, 24px); opacity: 0.6; text-align: center; }
.stage-x { position: absolute; top: 16px; right: 16px; }
</style>
