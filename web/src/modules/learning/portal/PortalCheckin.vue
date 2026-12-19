<script setup lang="ts">
/**
 * 学生端 · 课堂签到：输入老师屏幕上的 4 位口令（输满 4 位自动提交），或扫码进入（?s=课次&c=口令，自动提交后从地址栏清除）。
 */
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useDict } from '@/stores/dict'
import { fmtTime } from '@/utils/time'
import { deviceId, learningApi, type CheckinResult, type PortalCheckinSession } from '../api'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const dict = useDict()

const enabled = ref(true)
const sessions = ref<PortalCheckinSession[]>([])
const loading = ref(false)
const submitting = ref(false)
const code = ref('')
const target = ref<number | null>(null)
const result = ref<CheckinResult | null>(null)
const input = ref<{ focus: () => void } | null>(null)

async function load() {
  loading.value = true
  try {
    const r = await learningApi.portalSessions()
    enabled.value = r.enabled
    sessions.value = r.sessions
  } finally {
    loading.value = false
  }
}

async function submit(c = code.value) {
  if (!/^\d{4}$/.test(c) || submitting.value) return
  submitting.value = true
  try {
    result.value = await learningApi.portalCheckin({ sessionId: target.value, code: c, device: deviceId() })
    await load()
  } catch {
    code.value = ''
    await nextTick()
    input.value?.focus()
  } finally {
    submitting.value = false
  }
}
function onInput(v: string) {
  code.value = v.replace(/\D/g, '').slice(0, 4)
  if (code.value.length === 4) submit()
}

onMounted(async () => {
  const s = Number(route.query.s)
  const c = typeof route.query.c === 'string' ? route.query.c : ''
  if (s > 0) target.value = s
  // 扫码带来的口令只用一次，马上从地址栏去掉
  if (route.query.c || route.query.s) router.replace({ path: route.path })
  await load()
  if (/^\d{4}$/.test(c)) await submit(c)
})

const openOnes = computed(() => sessions.value.filter((s) => s.open && !s.mine))
const statusLabel = (v: string) => dict.label('attendanceStatuses', v)
</script>

<template>
  <div v-loading="loading" class="page">
    <section class="page-card">
      <h3 class="page-title">{{ t('learning.portal.title') }}</h3>
      <el-empty v-if="!enabled" :description="t('learning.portal.disabled')" />
      <template v-else>
        <div v-if="result" class="result" :class="{ already: result.already }">
          <el-icon :size="40"><CircleCheckFilled /></el-icon>
          <div class="r-title">{{ result.already ? t('learning.portal.already') : t('learning.portal.success') }}</div>
          <div class="muted">
            {{ t('learning.portal.resultLine', { title: result.title, status: statusLabel(result.status), time: result.checkedInAt ? fmtTime(result.checkedInAt) : '—' }) }}
          </div>
        </div>

        <div v-if="!result || openOnes.length" class="entry">
          <div class="label">{{ t('learning.portal.enterCode') }}</div>
          <el-input
            ref="input"
            :model-value="code"
            class="code"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="4"
            autofocus
            :disabled="submitting"
            placeholder="····"
            @update:model-value="onInput"
            @keyup.enter="submit()"
          />
          <el-button type="primary" size="large" :loading="submitting" :disabled="code.length !== 4" @click="submit()">{{ t('learning.portal.submit') }}</el-button>
          <div class="muted small">{{ t('learning.portal.offline') }}</div>
        </div>
      </template>
    </section>

    <section v-if="enabled" class="page-card">
      <h3 class="page-title">{{ t('learning.portal.today') }}</h3>
      <el-empty v-if="!sessions.length" :description="t('learning.portal.noSessions')" :image-size="60" />
      <div v-for="s in sessions" :key="s.id" class="sess" :class="{ picked: target === s.id }">
        <div>
          <b>{{ fmtTime(s.startAt) }} – {{ fmtTime(s.endAt) }}</b>
          <span class="title">{{ s.title }}</span>
          <span v-if="s.room" class="muted"> · {{ s.room }}</span>
        </div>
        <el-tag v-if="s.mine?.checkedInAt" type="success" round size="small">{{ t('learning.portal.done', { time: fmtTime(s.mine.checkedInAt) }) }}</el-tag>
        <el-tag v-else-if="s.mine" type="info" round size="small">{{ t('learning.portal.byTeacher') }} · {{ statusLabel(s.mine.status) }}</el-tag>
        <el-tag v-else-if="s.open" type="warning" round size="small">{{ t('learning.portal.open') }}</el-tag>
        <span v-else class="muted small">{{ t('learning.portal.notOpen') }}</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 12px; max-width: 560px; margin: 0 auto; width: 100%; }
.entry { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 8px 0 4px; }
.label { font-size: 15px; }
.code { width: 200px; }
.code :deep(input) { text-align: center; font-size: 36px; letter-spacing: 12px; font-weight: 700; height: 60px; font-variant-numeric: tabular-nums; }
.result { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px 0 16px; color: var(--el-color-success); }
.result.already { color: var(--el-color-info); }
.r-title { font-size: 20px; font-weight: 700; }
.result .muted { color: var(--xh-text-2); }
.sess { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 4px; border-bottom: 1px solid var(--xh-border); }
.sess:last-child { border-bottom: none; }
.sess.picked { background: var(--el-color-primary-light-9); border-radius: 6px; padding: 10px 8px; }
.title { margin-left: 8px; font-weight: 600; }
.small { font-size: 12px; }
</style>
