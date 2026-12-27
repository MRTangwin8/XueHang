<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import BrandLogo from '@/components/BrandLogo.vue'
import LangSwitcher from '@/components/LangSwitcher.vue'
import { fmtDateTime } from '@/utils/time'
import { surveys, type Form, type Answers, type Item } from './api'

const { t } = useI18n()
const props = defineProps<{ id?: string; token?: string }>()
const form = ref<Form>()
const answers = ref<Answers>({})
const guest = reactive({ name: '', phone: '', email: '', wechat: '', consent: false, website: '', challengeAnswer: '' })
const contact = computed(() => !!(guest.name.trim() || guest.phone.trim() || guest.email.trim() || guest.wechat.trim()))
const loading = ref(false)
const busy = ref(false)
const receipt = ref<string | null>(null)
const filled = (q: Item) => {
  const v = answers.value[q.id]
  return typeof v === 'number' || (typeof v === 'string' ? !!v.trim() : !!v?.length)
}
const done = computed(() => form.value?.questions.filter(filled).length ?? 0)
let revision = 0
async function load() {
  const current = ++revision
  loading.value = true
  form.value = undefined
  answers.value = {}
  receipt.value = null
  Object.assign(guest, { name: '', phone: '', email: '', wechat: '', consent: false, website: '', challengeAnswer: '' })
  try {
    const data = await surveys.form(Number(props.id ?? 0), props.token)
    if (current !== revision) return
    form.value = data
    for (const q of data.questions) if (q.type === 'MULTI') answers.value[q.id] = []
  } catch {
    // 请求错误由全局拦截器提示；本页保留重新加载入口。
  } finally { if (current === revision) loading.value = false }
}
watch([() => props.id, () => props.token], load, { immediate: true })
async function submit() {
  const f = form.value
  if (!f || busy.value) return
  const first = f.questions.find(q => q.required && !filled(q))
  if (first) {
    document.getElementById('item-' + first.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return ElMessage.warning(t('students.messages.completeTheRequiredFields'))
  }
  if (contact.value && !guest.consent) return ElMessage.warning(t('quiz.public.needConsent'))
  if (f.challenge && !guest.challengeAnswer.trim()) return ElMessage.warning(t('quiz.public.needCheck'))
  const current = revision
  busy.value = true
  try {
    const confirmed = await ElMessageBox.confirm(t('survey.portal.confirm'), t('common.confirmTitle')).catch(() => false)
    if (!confirmed || current !== revision) return
    const r = await surveys.submit(Number(props.id ?? 0), answers.value, props.token, f.challenge && { ...guest, challengeToken: f.challenge.token })
    if (current === revision) receipt.value = r.thanksText ?? ''
  } catch (err: any) {
    if (current !== revision || !props.token) return
    if (err.response?.data?.code !== 'CHALLENGE_EXPIRED') return ElMessage.error(err.response?.data?.message || err.message)
    const data = await surveys.form(0, props.token)
    if (current !== revision) return
    f.challenge = data.challenge
    guest.challengeAnswer = ''
    ElMessage.warning(t('survey.portal.renewed'))
  } finally { busy.value = false }
}
</script>

<template>
  <main class="fill" :class="{ guest: token }" v-loading="loading">
    <header v-if="token"><BrandLogo :size="28" /><LangSwitcher /></header>
    <router-link v-else to="/portal/survey"><el-button link icon="ArrowLeft">{{ t('survey.menu.portal') }}</el-button></router-link>
    <section v-if="receipt !== null" class="page-card">
      <el-result icon="success" :title="t('survey.status.DONE')" :sub-title="receipt || t('survey.portal.thanks')" />
    </section>
    <form v-else-if="form" @submit.prevent="submit">
      <section class="page-card intro">
        <el-tag v-if="form.className">{{ form.className }} · {{ form.teacherName }}</el-tag>
        <h2>{{ form.title }}</h2>
        <p v-if="form.description">{{ form.description }}</p>
        <p v-if="form.anonymous" class="privacy"><el-icon><Lock /></el-icon> {{ t('survey.portal.privacy') }}</p>
        <p v-if="form.closeAt">{{ t('quiz.portal.closeAt', { time: fmtDateTime(form.closeAt) }) }}</p>
        <div class="progress"><span>{{ t('quiz.player.progress', { done, total: form.questions.length }) }}</span><el-progress :percentage="Math.round(100 * done / form.questions.length)" :show-text="false" /></div>
      </section>
      <section v-for="(q, i) in form.questions" :id="'item-' + q.id" :key="q.id" class="page-card">
        <h3><small>{{ i + 1 }}</small>{{ q.title }} <em v-if="q.required">*</em></h3>
        <p v-if="q.help">{{ q.help }}</p>
        <el-input v-if="q.type === 'TEXT'" :model-value="answers[q.id] as string" @update:model-value="answers[q.id] = $event" :aria-label="q.title" type="textarea" :rows="3" maxlength="2000" show-word-limit />
        <el-checkbox-group v-else-if="q.type === 'MULTI'" :model-value="answers[q.id] as number[]" @update:model-value="answers[q.id] = $event.map(Number)" :aria-label="q.title" class="choices">
          <el-checkbox v-for="(v, j) in q.options" :key="j" :value="j">{{ v }}</el-checkbox>
        </el-checkbox-group>
        <el-radio-group v-else-if="q.type === 'SINGLE'" :model-value="answers[q.id] as number" @update:model-value="answers[q.id] = Number($event)" :aria-label="q.title" class="choices">
          <el-radio v-for="(v, j) in q.options" :key="j" :value="j">{{ v }}</el-radio>
        </el-radio-group>
        <div v-else class="scale" :class="{ ten: q.scale === 10 }">
          <button v-for="n in q.scale" :key="n" type="button" :aria-pressed="answers[q.id] === n" @click="answers[q.id] = n">{{ n }}</button>
        </div>
        <el-button v-if="!q.required && filled(q)" link @click="q.type === 'MULTI' ? answers[q.id] = [] : delete answers[q.id]">{{ t('common.reset') }}</el-button>
      </section>
      <section v-if="form.challenge" class="page-card">
        <input v-model="guest.website" tabindex="-1" aria-hidden="true" autocomplete="off" class="trap" />
        <template v-if="form.publicToLead">
          <h3>{{ t('quiz.public.contact') }} · {{ t('quiz.detail.contactOptional') }}</h3>
          <p>{{ t('survey.portal.contact') }}</p>
          <div class="contacts">
            <el-input v-model="guest.name" :placeholder="t('quiz.public.name')" maxlength="100" />
            <el-input v-model="guest.phone" :placeholder="t('crm.messages.phone')" type="tel" maxlength="40" />
            <el-input v-model="guest.email" :placeholder="t('crm.messages.email')" type="email" maxlength="180" />
            <el-input v-model="guest.wechat" :placeholder="t('crm.messages.wechat')" maxlength="80" />
          </div>
          <el-checkbox v-if="contact" v-model="guest.consent">{{ t('survey.portal.consent') }}</el-checkbox>
        </template>
        <p>{{ t('quiz.public.check', { q: form.challenge.question }) }}</p>
        <el-input v-model="guest.challengeAnswer" inputmode="numeric" maxlength="4" style="width: 130px" />
      </section>
      <el-button type="primary" size="large" native-type="submit" :loading="busy">{{ t('common.submit') }}</el-button>
    </form>
    <el-empty v-else-if="!loading" :description="t('survey.portal.unavailable')"><el-button @click="load">{{ t('common.refresh') }}</el-button></el-empty>
  </main>
</template>

<style scoped>
.fill { max-width: 720px; margin: 0 auto; padding-bottom: 36px; overflow-wrap: anywhere; min-height: 160px; }
.guest { padding: 18px 14px 48px; }
header, .progress { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
.page-card { margin: 14px 0; }
.intro { border-top: 4px solid var(--xh-primary); }
h2 { margin: 10px 0; }
h3 { margin: 0 0 12px; font-size: 16px; line-height: 1.65; }
small { display: inline-block; min-width: 26px; text-align: center; margin-right: 8px; border-radius: 7px; color: var(--xh-primary); background: var(--xh-primary-soft); }
em { color: var(--el-color-danger); }
p { white-space: pre-wrap; color: var(--xh-text-2); line-height: 1.75; }
.privacy { color: var(--xh-primary); }
.progress { font-size: 13px; margin-top: 18px; }
.el-progress { flex: 1; }
.choices { display: grid; grid-template-columns: minmax(0, 1fr); }
.fill :deep(.el-checkbox), .fill :deep(.el-radio) { margin-right: 0; height: auto; min-height: 42px; white-space: normal; }
.fill :deep(.el-radio__label), .fill :deep(.el-checkbox__label) { line-height: 1.6; overflow-wrap: anywhere; }
.scale { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.scale.ten { grid-template-columns: repeat(10, minmax(0, 1fr)); }
@media (max-width: 520px) { .scale.ten { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
.scale button { height: 44px; border-radius: 8px; border: 1px solid var(--xh-border); background: var(--xh-bg); color: var(--xh-text); cursor: pointer; }
.scale button[aria-pressed=true] { color: white; background: var(--xh-primary); }
.contacts { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); }
.trap { position: absolute; left: -10000px; }
form > .el-button { width: 100%; }
</style>
