<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { useRoute, useRouter, onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { useDialogWidth, useIsMobile } from '@/utils/format'
import { fmtDateTime } from '@/utils/time'
import StudentForm from '@/modules/students/components/StudentForm.vue'
import { emptyStudentForm, studentPayload } from '@/modules/students/api'
import Documents from './Documents.vue'
import Fields from './Fields.vue'
import { acceptsUploads, stageTab, basic, clean, normalize, nodes, sponsor, stages, newItem, phaseColor, stepFields, sections } from './model'
const { t, te } = useI18n()
const auth = useAuth(), dict = useDict(), route = useRoute(), router = useRouter()
const width = useDialogWidth('940px')
const admin = computed(() => auth.can('intake.manage') && !auth.me?.readOnly)
const full = computed(() => auth.can(['intake.manage', 'intake.view']))
const a = ref<any>(), form = ref<any>(), dialog = ref(''), draft = ref<any>({}), options = ref<any[]>([])
const student = ref(emptyStudentForm()), studentRef = ref<InstanceType<typeof StudentForm>>()
const url = computed(() => '/intake/applicants/' + route.params.id)
const rank = computed(() => stages.indexOf(a.value?.status))
const tr = (s: string) => te('intake.' + s) ? t('intake.' + s) : s
const labels: Record<string, string> = { EDIT: 'edit', CREATE: 'create', DELETE: 'delete', UPLOAD: 'upload', REMOVE: 'delete', ADD: 'add', DELETE_FILE: 'delete' }
const action = (s: string) => labels[s] ? t('common.' + labels[s]) : tr(s)
const endings = computed(() => ['WITHDRAWN', ...({ 2: ['REJECTED'], 4: ['COE_DENIED'], 6: ['VISA_DENIED'] } as Record<number, string[]>)[rank.value] || []])

const mobile = useIsMobile(), tab = ref('docs'), busy = ref(false), uploading = ref(false)
const next = computed(() => rank.value >= 0 ? stages[rank.value + 1] : undefined)
const current = computed(() => stages.indexOf(a.value?.closedFrom ?? a.value?.status))
const missing = computed<any[]>(() => a.value.docs.filter((d: any) => d.required && !['CONFIRMED', 'NOT_NEEDED'].includes(d.status)))
const groups = computed(() => {
  const keys = acceptsUploads(a.value.status) ? ['SUBMITTED', 'NEEDS_FIX', 'MISSING'] : ['checkDocs']
  return keys.map(key => ({ key: key === 'SUBMITTED' ? 'reviewDocs' : key,
    docs: missing.value.filter(d => key === 'checkDocs' || d.status === key) })).filter(g => g.docs.length)
})
const fields = computed(() => stepFields[next.value ?? ''] ?? [])
const editable = [...basic, ...nodes, ...sponsor, 'note', 'exams']
const changed = computed(() => !a.value || !form.value || !admin.value ? [] : editable.filter(k =>
  JSON.stringify(form.value[k] ?? null) !== JSON.stringify(a.value[k] ?? null)))
const dirty = computed(() => changed.value.length > 0)
const listRoute = computed(() => ({ path: '/intake', query: { ...route.query, termId: a.value?.termId } }))
const clone = (value: any) => JSON.parse(JSON.stringify(value))
const discard = () => { form.value = clone(a.value) }
let sequence = 0
async function load(preserve = false) {
  const path = url.value, n = ++sequence
  const data = await api.get<any>(path)
  if (path !== url.value || n !== sequence) return
  // 材料操作后只保留个人草稿，不能用其他人的版本覆盖尚未保存的输入。
  if (preserve && dirty.value && data.version > a.value.version + 1) {
    ElMessage.warning(tr('conflict'))
    return
  }
  const edits = preserve ? Object.fromEntries(changed.value.map(k => [k, form.value[k]])) : {}
  const initial = !a.value
  const transition = a.value?.status !== data.status
  a.value = normalize(data)
  form.value = { ...clone(a.value), ...edits }
  if (transition && !dirty.value) {
    const docs = initial && route.hash === '#docs'
    tab.value = docs ? 'docs' : stageTab(data.status, full.value)
    if (docs && groups.value.length) await jump(groups.value[0]!.docs[0].id)
  }
}
watch(url, () => {
  a.value = null
  tab.value = 'docs'
  dialog.value = ''
  void load()
}, { immediate: true })
async function allowLeave() {
  if (uploading.value || busy.value) return false
  if (!dirty.value) return true
  return ElMessageBox.confirm(tr('leave'), tr('unsaved'), {
    confirmButtonText: tr('discard'), cancelButtonText: tr('keep'), type: 'warning',
  }).then(() => true).catch(() => false)
}
async function switchTab() {
  if (busy.value && !dirty.value) return true
  if (!await allowLeave()) return false
  if (dirty.value) discard()
  return true
}
onBeforeRouteLeave(allowLeave)
onBeforeRouteUpdate((to, from) => to.params.id === from.params.id || allowLeave())
function unload(e: BeforeUnloadEvent) {
  if (dirty.value || uploading.value) { e.preventDefault(); e.returnValue = '' }
}
window.addEventListener('beforeunload', unload)
onBeforeUnmount(() => window.removeEventListener('beforeunload', unload))
async function jump(id: number) {
  if (tab.value !== 'docs') {
    if (!await switchTab()) return
    tab.value = 'docs'
  }
  await nextTick()
  const node = document.getElementById('intake-doc-' + id)
  node?.focus({ preventScroll: true })
  node?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
async function post(path: string, body: any = {}) {
  const res = await api.post<any>(url.value + '/' + path, { ...body, version: a.value.version })
  dialog.value = ''
  await load(true)
  return res
}
function payload(keys: string[]) {
  const data = clean(Object.fromEntries(keys.map(k => [k, form.value[k] ?? null])))
  if (data.issuedAt && data.issuedAt !== a.value.issuedAt && !changed.value.includes('expiresAt')) data.expiresAt = null
  return { ...data, version: a.value.version }
}
async function save() {
  busy.value = true
  try {
    await api.put(url.value, payload(changed.value))
    await load()
    ElMessage.success(t('common.saved'))
  } finally { busy.value = false }
}
async function status(target: string, why = false) {
  if (busy.value || uploading.value) return
  if (changed.value.some(k => why || !fields.value.includes(k))) return ElMessage.warning(tr('saveFirst'))
  const required = fields.value[0]
  if (!why && required && !form.value[required]) return ElMessage.warning(tr(required) + '：' + tr('requiredHint'))
  const count = missing.value.length
  const exception = !why && rank.value === 3 && count > 0
  const confirmMissing = !why && rank.value === 1 && count > 0
  let reason = ''
  const title = why ? tr(target) : tr('actions.' + target)
  if (why || exception) {
    const message = exception ? t('intake.exception', { n: count }) : tr('reason')
    const result = await ElMessageBox.prompt(message, title, { inputPattern: /\S/, inputErrorMessage: tr('requiredHint') }).catch(() => null)
    if (!result) return
    reason = result.value
  } else {
    const message = confirmMissing ? t('intake.missingPrompt', { n: count }) : title
    if (!await ElMessageBox.confirm(message, t('common.confirmTitle'), { type: confirmMissing ? 'warning' : 'info' }).catch(() => false)) return
  }
  busy.value = true
  try {
    await api.put(url.value + '/status', { ...payload(changed.value), status: target, reason, confirmMissing })
    await load()
    ElMessage.success([tr(target), next.value && tr('next') + ': ' + tr('actions.' + next.value)].filter(Boolean).join(' · '))
  } finally { busy.value = false }
}
async function link(email: boolean) {
  if (dirty.value) return ElMessage.warning(tr('saveFirst'))
  const recipient = a.value.email
  const r = await post('link', { email }).catch(async error => {
    // 邮件发送前已提交链接和新版本，失败后也要能直接重试。
    if (email && !dirty.value && error.response?.status === 400) await load(true)
    throw error
  })
  if (email) return ElMessage.success(t('intake.linkSent', { email: recipient }))
  try {
    await navigator.clipboard.writeText(r.url)
    ElMessage.success(t('intake.copied'))
  } catch {
    await ElMessageBox.alert(r.url, t('intake.COPY'))
  }
}

async function open(kind: string) {
  const x = a.value
  draft.value = kind === 'docs' ? newItem() : {}
  if (kind === 'APPLY_TEMPLATE') options.value = await api.get('/intake/templates')
  if (['ENROLL', 'REAPPLY', 'CHANGE_TERM'].includes(kind) && dirty.value) return ElMessage.warning(tr('saveFirst'))
  if (kind === 'CHANGE_TERM') {
    const terms = await api.get<any[]>('/intake/terms')
    options.value = terms.filter(r => r.campusId === x.campusId && r.id !== x.termId && r.status === 'OPEN')
  }
  if (kind === 'REAPPLY')
    options.value = (await api.get<any[]>('/intake/terms')).filter(r => r.campusId === x.campusId && r.startsAt > x.term.startsAt && r.status === 'OPEN')
  if (kind === 'ENROLL') {
    options.value = (await api.get<any[]>('/intake/classes')).filter(r => r.campusId === x.campusId)
    student.value = emptyStudentForm()
    for (const k of [
      'gender', 'birthday', 'nationality', 'phone', 'email', 'education', 'graduatedSchool', 'graduatedAt', 'languageSchool', 'campusId', 'channelId', 'organizationId', 'arrivedAt'
    ])
      if (x[k] != null)
        Object.assign(student.value, { [k]: x[k] })
    Object.assign(student.value, { name: x.nativeName || x.name, nameAlt: x.name, enrollTerm: x.term.name, salesId: x.ownerId })
  }
  dialog.value = kind
}

async function submit() {
  if (dialog.value === 'docs')
    return post('docs', { action: 'ADD', item: draft.value })
  if (dialog.value === 'APPLY_TEMPLATE')
    return post('docs', { action: 'APPLY_TEMPLATE', templateId: draft.value.templateId })
  if (dialog.value === 'SCREENING')
    return post('screenings', draft.value)
  if (dialog.value === 'CHANGE_TERM') {
    if (!draft.value.termId || !draft.value.reason?.trim()) return ElMessage.warning(tr('requiredHint'))
    await api.put(url.value + '/term', { ...draft.value, version: a.value.version })
    dialog.value = ''
    return load()
  }
  if (dialog.value === 'REAPPLY') {
    const r = await post('reapply', draft.value)
    return router.push('/intake/' + r.id)
  }
  if (!await studentRef.value?.validate())
    return
  const r = await api.post<any>(url.value + '/enroll', { version: a.value.version, ...clean(draft.value), student: studentPayload(student.value) })
  dialog.value = ''
  await ElMessageBox.alert(`${r.studentNo} · ${r.initialPassword} ${r.customerConflict ? t('intake.customerConflict') : ''}`, t('intake.password')).finally(() => load(true))
}


async function remove() {
  if (dirty.value) return ElMessage.warning(tr('saveFirst'))
  if (!await ElMessageBox.confirm(t('common.confirmDelete', { name: a.value.name })).catch(() => false)) return
  await api.delete(url.value, { version: a.value.version })
  await router.replace(listRoute.value)
}
</script>
<template>
  <div v-if="a" class="page">
    <div class="page-head">
      <router-link :to="listRoute">← {{ tr('back') }}</router-link>
      <h2>{{ a.name }}</h2><el-tag :type="phaseColor(a.status)">{{ tr(a.status) }}</el-tag>
      <span v-if="a.nationality">{{ a.nationality }}</span><span>{{ a.term.name }}</span>
      <span>{{ tr('ownerId') }}：{{ a.owner.name }}</span>
      <span class="spacer" />
      <router-link v-if="a.studentId && auth.can(['student.view','student.all','teacher.students'])" :to="'/students/' + a.studentId">
        {{ t('crm.messages.viewStudent') }}
      </router-link>
      <router-link v-if="admin && a.studentId && dict.rules?.guardianEnabled && auth.can(['student.edit','student.all'])"
        :to="`/students/${a.studentId}?tab=guardian`">{{ t('res.guardian') }}</router-link>
    </div>
    <div class="page-card work" v-loading="busy">
      <div v-if="mobile && current >= 0" class="step">{{ t('intake.step', { n: current + 1 }) }}</div>
      <ol v-else-if="current >= 0" class="steps">
        <li v-for="(s,i) in stages" :key="s" :class="{ done: i < current, current: i === current }">
          <span>{{ i < current ? '✓' : i + 1 }}</span>{{ tr(s) }}
        </li>
      </ol>
      <div class="task">
        <div class="content">
          <h3 class="page-title">{{ next ? tr('now') : tr(a.status) }}</h3>
          <p v-if="rank === 8 && (!admin || !auth.can('student.enroll'))">{{ tr('handoff') }}</p>
          <p v-else-if="rank >= 0">{{ tr('guide.' + a.status) }}</p>
          <p v-if="a.reason">{{ a.reason }}</p>
          <template v-if="next">
            <div v-for="g in groups" :key="g.key" class="missing" :class="g.key">
              <strong>{{ tr(g.key) }} ({{ g.docs.length }})</strong>
              <button v-for="d in g.docs" :key="d.id" @click="jump(d.id)">{{ d.name }}</button>
            </div>
          </template>
          <el-alert v-if="form.expiresAt && form.expectedAt > form.expiresAt && rank < 8" type="warning" :closable="false" :title="tr('lateEntry')" />
          <Fields v-if="fields.length && full" v-model="form" :keys="fields" :required-keys="fields.slice(0,1)" :disabled="!admin" />
        </div>
        <div v-if="admin && rank !== 9" class="buttons">
          <el-button v-if="next && rank < 8" type="primary" size="large" :disabled="uploading" @click="status(next)">
            {{ tr('actions.' + next) }}
          </el-button>
          <el-button v-if="rank === 8 && auth.can('student.enroll')" type="primary" size="large" @click="open('ENROLL')">
            {{ tr('actions.ENROLLED') }}
          </el-button>
          <el-button v-if="rank < 0 && a.status !== 'REJECTED'" @click="open('REAPPLY')">{{ tr('REAPPLY') }}</el-button>
          <el-dropdown trigger="click" :disabled="uploading">
            <el-button>{{ tr('more') }} ▾</el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-if="rank >= 0 && rank < 4" @click="open('CHANGE_TERM')">{{ tr('CHANGE_TERM') }}</el-dropdown-item>
                <el-dropdown-item v-if="rank !== 0" @click="status(a.closedFrom || stages[rank-1], true)">
                  {{ rank < 0 ? t('common.restore') : tr('goBack') }}
                </el-dropdown-item>
                <el-dropdown-item v-for="s in rank >= 0 ? endings : []" :key="s" @click="status(s, true)">
                  {{ s === 'WITHDRAWN' ? tr('withdraw') : tr(s) }}
                </el-dropdown-item>
                <el-dropdown-item v-if="rank < 2" divided @click="remove">{{ t('common.delete') }}</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </div>
    </div>
    <div class="page-card" v-loading="busy">
      <el-tabs v-model="tab" :before-leave="switchTab">
        <el-tab-pane name="docs" :label="tr('docs')">
          <Documents :key="a.id" :applicant="a" :admin="admin" :rank="rank" :url="url" :post="post"
            @open="open" @link="link" @uploading="uploading = $event" />
        </el-tab-pane>
        <el-tab-pane name="profile" :label="tr('profile')" lazy>
          <h3 class="page-title">{{ tr('basic') }}</h3>
          <Fields v-model="form" :keys="basic" :required-keys="['name']" :disabled="!admin" />
          <h3 class="page-title">{{ tr('exams') }}</h3>
          <div v-for="(exam,i) in form.exams" :key="i" class="exam">
            <el-input v-model="exam.name" :disabled="!admin" :placeholder="tr('exams')" />
            <el-input v-model="exam.level" :disabled="!admin" :placeholder="tr('level')" />
            <el-input v-model="exam.score" :disabled="!admin" :placeholder="tr('score')" />
            <el-button v-if="admin" @click="form.exams.splice(i,1)">{{ t('common.delete') }}</el-button>
          </div>
          <el-button v-if="admin" @click="form.exams.push({ name: '' })">{{ t('common.add') }}</el-button>
          <Fields v-if="full" v-model="form" :keys="['note']" :disabled="!admin" />
          <template v-if="auth.can('intake.manage')">
            <h3 class="page-title">{{ tr('sponsor') }}</h3>
            <Fields v-model="form" :keys="sponsor" :disabled="!admin" />
          </template>
        </el-tab-pane>
        <el-tab-pane v-if="full" name="nodes" :label="tr('nodes')" lazy>
          <section v-for="(keys,key) in sections" :key="key">
            <h3 class="page-title">
              {{ tr(key) }}
              <el-tag v-if="key === 'coeInfo' && a.coeResult">{{ tr(a.coeResult) }}</el-tag>
              <el-tag v-if="key === 'visa' && a.visaResult">{{ tr(a.visaResult) }}</el-tag>
            </h3>
            <Fields v-model="form" :keys="keys.filter(k => k in a)" :disabled="!admin" />
          </section>
        </el-tab-pane>
        <el-tab-pane v-if="full" name="screening" :label="tr('SCREENING')">
          <el-button v-if="admin" @click="open('SCREENING')">{{ t('common.add') }}</el-button>
          <article v-for="r in a.screenings" :key="r.id">
            {{ [r.date.slice(0,10), tr(r.method), r.examiner, r.score, tr(r.result)].filter(v => v != null).join(' · ') }}
            <p v-if="r.note">{{ r.note }}</p>
          </article>
          <el-empty v-if="!a.screenings.length" />
        </el-tab-pane>
        <el-tab-pane v-if="full" name="history" :label="tr('history')">
          <el-timeline>
            <el-timeline-item v-for="e in a.events" :key="e.id" :timestamp="fmtDateTime(e.createdAt)">
              <strong>{{ action(e.action) }}</strong> {{ e.actor || e.actorId || tr('upload') }}
              <span v-if="e.before">{{ tr(e.before) }} → </span>{{ e.after ? tr(e.after) : '' }}
              <p v-if="e.reason">{{ e.reason }}</p>
              <small v-if="e.action === 'EDIT'">{{ e.fields.map(tr).join('、') }}</small>
            </el-timeline-item>
          </el-timeline>
        </el-tab-pane>
      </el-tabs>
    </div>
    <div v-if="dirty" class="save">
      <strong>{{ tr('unsaved') }}</strong>
      <el-button :disabled="busy || uploading" @click="discard">{{ tr('discard') }}</el-button>
      <el-button type="primary" :loading="busy" :disabled="uploading" @click="save">{{ t('common.save') }}</el-button>
    </div>
    <el-dialog :model-value="!!dialog" :width="width" destroy-on-close :title="dialog ? tr(dialog) : ''" @close="dialog = ''">
      <Fields v-if="dialog === 'docs'" v-model="draft" :keys="['name','category','required','translation']"
        :required-keys="['name','category']" :labels="{ name: 'itemName' }" />
      <Fields v-if="dialog === 'SCREENING'" v-model="draft" :keys="['date','method','examiner','score','result','note']"
        :required-keys="['date','method','examiner','result']" />
      <el-select v-if="['REAPPLY', 'CHANGE_TERM'].includes(dialog)" v-model="draft.termId" :placeholder="tr('terms')">
        <el-option v-for="o in options" :key="o.id" :value="o.id" :label="o.name" />
      </el-select>
      <template v-if="dialog === 'CHANGE_TERM'">
        <p>{{ tr('termWarning') }}</p>
        <Fields v-model="draft" :keys="['reason']" :required-keys="['reason']" />
      </template>
      <template v-if="dialog === 'APPLY_TEMPLATE'">
        <p>{{ tr('templateHint') }}</p>
        <el-select v-model="draft.templateId" :placeholder="tr('templates')">
          <el-option v-for="o in options" :key="o.id" :value="o.id" :label="o.name" />
        </el-select>
      </template>
      <template v-if="dialog === 'ENROLL'">
        <StudentForm ref="studentRef" v-model="student" :fixed-sales="a.owner.name + ' · ' + tr('fixedAdvisor')" from-intake />
        <el-select v-model="draft.classGroupId" clearable :placeholder="tr('class')">
          <el-option v-for="o in options" :key="o.id" :value="o.id" :label="o.name" />
        </el-select>
        <el-form v-if="dict.rules?.residenceEnabled" label-position="top">
          <el-form-item :label="t('res.expiresAt')"><el-date-picker v-model="draft.expiresAt" value-format="YYYY-MM-DD" /></el-form-item>
          <el-form-item :label="t('res.cardLast4')"><el-input v-model="draft.cardLast4" maxlength="4" /></el-form-item>
        </el-form>
      </template>
      <template #footer>
        <el-button @click="dialog = ''">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" @click="submit">{{ t('common.confirm') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>
<style scoped>
a { color:var(--xh-primary); font-weight:600 }
.page-head,.content,article { overflow-wrap:anywhere }
.work { border-top:3px solid var(--xh-primary) }
.steps { display:flex; list-style:none; margin:0 0 20px; padding:0 0 18px; border-bottom:1px solid var(--xh-border) }
.steps li { flex:1; position:relative; text-align:center; color:var(--xh-text-2); font-size:12px }
.steps li:not(:last-child)::after { content:''; position:absolute; top:13px; left:calc(50% + 16px); width:calc(100% - 32px); height:2px; background:var(--xh-border) }
.steps span { display:grid; place-items:center; margin:0 auto 6px; width:28px; height:28px; border-radius:50%; background:var(--el-fill-color) }
.steps .done span,.steps li.done::after { color:white; background:var(--xh-teal) }
.steps .current,.step { color:var(--xh-primary); font-weight:700 }
.steps .current span { background:var(--xh-primary); color:white }
.step { margin-bottom:14px }
.task,.buttons,.missing,.save { display:flex; align-items:center; gap:12px; flex-wrap:wrap }
.task { align-items:flex-start; gap:20px }
.content { flex:1 1 520px; min-width:0 }
.content p { margin:0 0 12px; color:var(--xh-text-2) }
.missing { gap:8px; margin:12px 0; font-size:13px; color:var(--el-color-warning-dark-2) }
.missing button { border:0; border-radius:6px; background:var(--el-color-warning-light-9); color:inherit; padding:6px 9px; cursor:pointer }
.missing.reviewDocs { color:var(--xh-primary) }
.missing.reviewDocs button { background:var(--el-color-primary-light-9) }
.missing.NEEDS_FIX { color:var(--el-color-danger) }
.missing.NEEDS_FIX button { background:var(--el-color-danger-light-9) }
.missing button:hover { text-decoration:underline }
.exam { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)) auto; gap:8px; margin-bottom:12px }
article { padding:16px 0; border-bottom:1px solid var(--xh-border) }
.save { position:sticky; bottom:8px; z-index:10; background:var(--xh-card); box-shadow:var(--xh-shadow); border:1px solid var(--xh-primary); padding:12px; border-radius:10px }
.save strong { margin-right:auto }
.save .el-button { margin:0 }
@media(max-width:767px) { .missing button { min-height:44px } .exam { grid-template-columns:1fr 1fr } .save { gap:6px; padding:8px; font-size:13px } }
</style>
