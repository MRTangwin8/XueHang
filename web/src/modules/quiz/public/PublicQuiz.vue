<script setup lang="ts">
/**
 * 公开测验页 /q/:token：不登录，填姓名（联系方式按测验设置）后作答。
 * 作答凭证由服务器放在 HttpOnly Cookie 里，同时存一份在本标签页的 sessionStorage，刷新后可以接着做。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import BrandLogo from '@/components/BrandLogo.vue'
import LangSwitcher from '@/components/LangSwitcher.vue'
import { fmtDateTime } from '@/utils/time'
import QuizPlayer from '../components/QuizPlayer.vue'
import { publicQuizApi, type PublicInfo } from '../api'

const { t } = useI18n()
const route = useRoute()
const linkToken = String(route.params.token)
const KEY = `xh_qpub_${linkToken}`
const info = ref<PublicInfo | null>(null)
const failed = ref(false)
const loading = ref(true)
const session = ref<{ attemptId: number; token: string } | null>(null)
const form = reactive({ name: '', contact: '', consent: false, answer: '', website: '' })
const starting = ref(false)
const needConsent = computed(() => info.value?.contact !== 'none' && !!form.contact.trim())

function readSession() {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || 'null')
    return v && v.attemptId ? v : null
  } catch {
    return null
  }
}
function writeSession(v: { attemptId: number; token: string } | null) {
  try {
    if (v) sessionStorage.setItem(KEY, JSON.stringify(v))
    else sessionStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

onMounted(async () => {
  try {
    info.value = await publicQuizApi.info(linkToken)
    session.value = readSession()
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
})

async function start() {
  if (!form.name.trim()) return ElMessage.warning(t('quiz.public.needName'))
  if (info.value?.contact === 'required' && !form.contact.trim()) return ElMessage.warning(t('quiz.public.needContact'))
  if (needConsent.value && !form.consent) return ElMessage.warning(t('quiz.public.needConsent'))
  starting.value = true
  try {
    if (!form.answer.trim()) return ElMessage.warning(t('quiz.public.needCheck'))
    const r = await publicQuizApi.start(linkToken, {
      name: form.name.trim(), contact: form.contact.trim(), consent: form.consent,
      challengeToken: info.value!.challenge.token, challengeAnswer: form.answer.trim(), website: form.website,
    })
    session.value = { attemptId: r.attemptId, token: r.token }
    writeSession(session.value)
  } catch {
    // 验证题答错 / 过期：换一道新题
    try {
      info.value = await publicQuizApi.info(linkToken)
      form.answer = ''
    } catch {
      /* ignore */
    }
  } finally {
    starting.value = false
  }
}
function again() {
  writeSession(null)
  session.value = null
}
</script>

<template>
  <div class="pub">
    <header class="bar">
      <BrandLogo :size="28" />
      <span class="spacer" />
      <LangSwitcher />
    </header>
    <main v-loading="loading" class="body">
      <el-result v-if="failed" icon="warning" :title="t('quiz.public.invalid')" :sub-title="t('quiz.public.invalidHint')" />
      <template v-else-if="info">
        <template v-if="session">
          <QuizPlayer :key="session.attemptId" :storage-key="`xh_quiz_pub_${session.attemptId}`"
            :load="() => publicQuizApi.view(session!.attemptId, session!.token)"
            :save="(a) => publicQuizApi.save(session!.attemptId, a, session!.token)"
            :submit="(a) => publicQuizApi.submit(session!.attemptId, a, session!.token)"
            :play="(itemId, kind) => publicQuizApi.play(session!.attemptId, itemId, kind, session!.token)" />
          <div class="again"><el-button link type="primary" @click="again">{{ t('quiz.public.again') }}</el-button></div>
        </template>
        <div v-else class="page-card intro">
          <h1>{{ info.title }}</h1>
          <p v-if="info.description" class="preserve desc">{{ info.description }}</p>
          <div class="facts">
            <span><el-icon><Document /></el-icon>{{ t('quiz.portal.questions', { n: info.questionCount }) }}</span>
            <span><el-icon><Trophy /></el-icon>{{ t('quiz.public.maxScore', { n: info.maxScore }) }}</span>
            <span v-if="info.timeLimitMin"><el-icon><Timer /></el-icon>{{ t('quiz.detail.limit', { n: info.timeLimitMin }) }}</span>
            <span v-if="info.closeAt"><el-icon><Clock /></el-icon>{{ t('quiz.portal.closeAt', { time: fmtDateTime(info.closeAt) }) }}</span>
          </div>
          <el-alert v-if="info.closedReason" type="warning" :closable="false" show-icon :title="info.closedReason" />
          <el-form v-else label-position="top" class="form" @submit.prevent="start">
            <el-form-item :label="t('quiz.public.name')" required><el-input v-model="form.name" size="large" maxlength="30" /></el-form-item>
            <el-form-item v-if="info.contact !== 'none'" :label="t('quiz.public.contact')" :required="info.contact === 'required'">
              <el-input v-model="form.contact" size="large" maxlength="100" :placeholder="t('quiz.public.contactPh')" />
            </el-form-item>
            <!-- 蜜罐：用户看不见，机器人常会填写 -->
            <input v-model="form.website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
            <el-form-item :label="t('quiz.public.check', { q: info.challenge.question })" required>
              <el-input v-model="form.answer" size="large" inputmode="numeric" maxlength="4" style="width: 160px" />
            </el-form-item>
            <el-checkbox v-if="needConsent" v-model="form.consent" class="consent">
              <span class="preserve">{{ info.consent || t('quiz.public.consentDefault') }}</span>
            </el-checkbox>
            <el-button type="primary" size="large" native-type="submit" :loading="starting" class="go">{{ t('quiz.public.start') }}</el-button>
          </el-form>
        </div>
      </template>
    </main>
  </div>
</template>

<style scoped>
.pub { min-height: 100%; display: flex; flex-direction: column; background: var(--xh-bg, #f5f6fb); }
.bar { height: 56px; background: #fff; border-bottom: 1px solid var(--xh-border); display: flex; align-items: center; padding: 0 16px; gap: 12px; }
.spacer { flex: 1; }
.body { flex: 1; width: 100%; max-width: 1040px; margin: 0 auto; padding: 16px; box-sizing: border-box; }
.intro { max-width: 640px; margin: 24px auto; }
.intro h1 { margin: 0 0 8px; font-size: 24px; }
.desc { color: var(--xh-text-2); line-height: 1.8; }
.facts { display: flex; flex-wrap: wrap; gap: 8px 18px; margin: 12px 0 16px; color: var(--xh-text-2); }
.facts span { display: inline-flex; align-items: center; gap: 4px; }
.form { margin-top: 8px; }
.consent { white-space: normal; height: auto; align-items: flex-start; margin-bottom: 16px; }
.consent :deep(.el-checkbox__label) { white-space: normal; line-height: 1.6; }
.go { width: 100%; }
.hp { position: absolute; left: -9999px; width: 1px; height: 1px; opacity: 0; }
.again { text-align: center; margin: 8px 0 24px; }
.preserve { white-space: pre-wrap; }
</style>
