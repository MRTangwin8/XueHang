<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { useDict } from '@/stores/dict'
import { useDialogWidth } from '@/utils/format'
import { fmtDateTime } from '@/utils/time'
import StudentForm from '@/modules/students/components/StudentForm.vue'
import { emptyStudentForm, studentPayload } from '@/modules/students/api'
import Fields from './Fields.vue'
import { basic, clean, normalize, nodes, sponsor, stages, newItem } from './model'
const { t, te } = useI18n(), auth = useAuth(), dict = useDict(), route = useRoute(), router = useRouter(), width = useDialogWidth('940px')
const admin = computed(() => auth.can('intake.manage') && !auth.me?.readOnly), full = computed(() => auth.can(['intake.manage', 'intake.view']))
const a = ref<any>(), form = ref<any>(), dialog = ref(''), draft = ref<any>({}), options = ref<any[]>([]), student = ref(emptyStudentForm()), studentRef = ref<InstanceType<typeof StudentForm>>()
const url = computed(() => '/intake/applicants/' + route.params.id), rank = computed(() => stages.indexOf(a.value?.status))
const tr = (s: string) => te('intake.' + s) ? t('intake.' + s) : s
const labels: Record<string, string> = { EDIT: 'edit', CREATE: 'create', DELETE: 'delete', UPLOAD: 'upload', REMOVE: 'delete', ADD: 'add', DELETE_FILE: 'delete' }
const action = (s: string) => labels[s] ? t('common.' + labels[s]) : tr(s)
const endings = computed(() => ['WITHDRAWN', ...({ 2: ['REJECTED'], 4: ['COE_DENIED'], 6: ['VISA_DENIED'] } as Record<number, string[]>)[rank.value] || []])

async function load() {
  const path = url.value
  const data = await api.get<any>(path)
  if (path !== url.value) return
  a.value = normalize(data)
  form.value = normalize(structuredClone(data))
}
watch(url, () => { a.value = null; dialog.value = ''; void load(); }, { immediate: true })

async function post(path: string, body: any = {}) {
  const res = await api.post<any>(url.value + '/' + path, { ...body, version: a.value.version })
  dialog.value = ''
  await load()
  return res
}

async function save() {
  const keys = [...basic, ...nodes, ...sponsor, 'note', 'exams', 'version']
  const data = clean(Object.fromEntries(keys.map(k => [k, form.value[k]])))
  if (data.issuedAt !== a.value.issuedAt && data.expiresAt === a.value.expiresAt) data.expiresAt = null
  await api.put(url.value, data)
  await load()
  ElMessage.success(t('common.saved'))
}

async function status(target: string, why = false) {
  let reason = ''
  if (why) reason = (await ElMessageBox.prompt(t('intake.reason'), tr(target), { inputPattern: /\S/ })).value
  else await ElMessageBox.confirm(tr(target), t('common.confirmTitle'))
  await post('status', { status: target, reason })
}

async function doc(action: string, d?: any, file?: any) {
  const body: any = { action, docId: d?.id, url: file?.url }
  if (action === 'NEEDS_FIX')
    body.feedback = (await ElMessageBox.prompt(t('intake.feedback'), tr(action), { inputPattern: /\S/ })).value
  if (['PURGE', 'REMOVE', 'DELETE_FILE'].includes(action))
    await ElMessageBox.confirm(t('common.confirmDelete', { name: file?.name || d?.name || t('intake.docs') }))
  if (action === 'ADD')
    body.item = draft.value
  await post('docs', body)
}

async function upload(d: any, e: Event) {
  const el = e.target as HTMLInputElement, file = el.files?.[0]
  if (!file) return
  const fd = new FormData()
  fd.append('file', file)
  el.value = ''
  const { ticket } = await api.post<any>(url.value + '/upload?docId=' + d.id, fd)
  await post('docs', { action: 'UPLOAD', docId: d.id, ticket })
}

async function link(email: boolean) {
  const r = await post('link', { email }).catch(async error => {
    // 邮件发送前已提交链接和新版本，失败后也要能直接重试。
    if (email) await load()
    throw error
  })
  if (email) return ElMessage.success(t('common.operationSuccess'))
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
    return doc('ADD')
  if (dialog.value === 'SCREENING')
    return post('screenings', draft.value)
  if (dialog.value === 'REAPPLY') {
    const r = await post('reapply', draft.value)
    return router.push('/intake/' + r.id)
  }
  if (!await studentRef.value?.validate())
    return
  const r = await post('enroll', { ...clean(draft.value), student: studentPayload(student.value) })
  await ElMessageBox.alert(`${r.studentNo} · ${r.initialPassword} ${r.customerConflict ? t('intake.customerConflict') : ''}`, t('intake.password'))
}

async function remove() { await ElMessageBox.confirm(t('common.confirmDelete', { name: a.value.name })); await api.delete(url.value, { version: a.value.version }); await router.replace('/intake'); }
</script>
<template><div v-if="a" class="page">
  <div class="page-head"><h2>{{a.name}}</h2><el-tag>{{tr(a.status)}}</el-tag>{{a.term.name}}<span class="spacer"/><router-link v-if="a.studentId" :to="'/students/'+a.studentId">{{t('crm.messages.viewStudent')}}</router-link></div>
  <div v-if="admin" class="page-card toolbar">
    <el-button v-if="rank>=0&&rank<8" type="primary" @click="status(stages[rank+1])">→ {{tr(stages[rank+1])}}</el-button>
    <el-button v-if="rank===8&&auth.can('student.enroll')" type="primary" @click="open('ENROLL')">{{tr('ENROLL')}}</el-button>
    <el-button v-if="rank!==0&&rank!==9" @click="status(a.closedFrom||stages[rank-1],true)">{{rank<0?t('common.restore'):tr('rollback')}}</el-button>
    <el-button v-for="s in rank>=0&&rank<9?endings:[]" :key="s" @click="status(s,true)">{{tr(s)}}</el-button>
    <el-button v-if="rank<0&&a.status!=='REJECTED'" @click="open('REAPPLY')">{{tr('REAPPLY')}}</el-button>
    <template v-if="rank>=0&&rank<4"><el-button @click="link(false)">{{tr('COPY')}}</el-button><el-button v-if="a.email" @click="link(true)">{{tr('EMAIL')}}</el-button></template>
    <el-button v-if="rank<2" type="danger" plain @click="remove">{{t('common.delete')}}</el-button>
  </div>
  <div class="page-card"><el-tabs>
    <el-tab-pane :label="t('students.messages.basicInformation')">
      <Fields v-model="form" :keys="basic" :disabled="!admin"/>
      <h3>{{tr('exams')}}</h3><div v-for="(e,i) in form.exams" :key="i" class="toolbar"><el-input v-model="e.name" :disabled="!admin" :placeholder="tr('exams')"/><el-input v-model="e.level" :disabled="!admin" :placeholder="tr('level')"/><el-input v-model="e.score" :disabled="!admin" :placeholder="tr('score')"/><el-button v-if="admin" @click="form.exams.splice(i,1)">{{t('common.delete')}}</el-button></div>
      <el-button v-if="admin" @click="form.exams.push({name:''})">{{t('common.add')}}</el-button>
      <Fields v-if="full" v-model="form" :keys="['note']" :disabled="!admin"/>
      <el-button v-if="admin" type="primary" @click="save">{{t('common.save')}}</el-button>
    </el-tab-pane>
    <el-tab-pane v-if="auth.can('intake.manage')" :label="tr('sponsor')"><Fields v-model="form" :keys="sponsor" :disabled="!admin"/><el-button v-if="admin" type="primary" @click="save">{{t('common.save')}}</el-button></el-tab-pane>
    <el-tab-pane :label="tr('docs')">
      <el-button v-if="admin" @click="open('docs')">{{t('common.add')}}</el-button><el-button v-if="admin&&a.canPurge" type="danger" @click="doc('PURGE')">{{tr('PURGE')}}</el-button>
      <article v-for="d in a.docs" :key="d.id"><strong>{{d.name}}</strong> · {{tr(d.category)}} {{d.required?' · '+tr('required'):''}} {{d.translation?' · '+tr('translation'):''}} <el-tag>{{tr(d.status)}} {{d.count}}</el-tag>
        <p v-if="d.feedback">{{d.feedback}}</p><div v-for="f in d.files" :key="f.url"><a :href="f.url" :download="f.name">{{f.name}}</a> · {{fmtDateTime(f.at)}} {{f.ip}} <el-button v-if="admin" link type="danger" @click="doc('DELETE_FILE',d,f)">{{t('common.delete')}}</el-button></div>
        <div v-if="admin" class="toolbar"><input v-if="d.count<5" type="file" accept=".pdf,.jpg,.jpeg,.png" @change="upload(d,$event)"/><el-button v-for="k in ['CONFIRMED','NEEDS_FIX','NOT_NEEDED']" :key="k" link type="primary" @click="doc(k,d)">{{tr(k)}}</el-button><el-button v-if="!d.count" link type="danger" @click="doc('REMOVE',d)">{{t('common.delete')}}</el-button></div>
      </article>
    </el-tab-pane>
    <el-tab-pane v-if="full" :label="tr('SCREENING')"><el-button v-if="admin" @click="open('SCREENING')">{{t('common.add')}}</el-button><article v-for="r in a.screenings" :key="r.id">{{r.date.slice(0,10)}} · {{tr(r.method)}} · {{r.examiner}} · {{r.score}} · {{tr(r.result)}} {{r.note}}</article></el-tab-pane>
    <el-tab-pane v-if="full" :label="tr('nodes')"><p>{{a.coeResult?tr(a.coeResult):''}} · {{a.visaResult?tr(a.visaResult):''}} {{a.reason}}</p><Fields v-model="form" :keys="nodes.filter(k=>k in a)" :disabled="!admin"/><el-button v-if="admin" type="primary" @click="save">{{t('common.save')}}</el-button></el-tab-pane>
    <el-tab-pane v-if="full" :label="t('res.history')"><el-timeline><el-timeline-item v-for="e in a.events" :key="e.id" :timestamp="fmtDateTime(e.createdAt)">{{action(e.action)}} · {{e.actorId||tr('upload')}} · {{e.before?tr(e.before)+' → ':''}}{{e.after?tr(e.after):''}} {{e.reason}} <small v-if="e.action==='EDIT'">{{e.fields.map(tr).join(', ')}}</small></el-timeline-item></el-timeline></el-tab-pane>
  </el-tabs></div>
  <el-dialog :model-value="!!dialog" :width="width" destroy-on-close :title="dialog?tr(dialog):''" @close="dialog=''">
    <Fields v-if="dialog==='docs'" v-model="draft" :keys="['name','category','required','translation']" :labels="{ name: 'itemName' }"/>
    <Fields v-if="dialog==='SCREENING'" v-model="draft" :keys="['date','method','examiner','score','result','note']"/>
    <el-select v-if="dialog==='REAPPLY'" v-model="draft.termId"><el-option v-for="o in options" :key="o.id" :value="o.id" :label="o.name"/></el-select>
    <template v-if="dialog==='ENROLL'"><StudentForm ref="studentRef" v-model="student" from-intake/><el-select v-model="draft.classGroupId" clearable :placeholder="t('res.class')"><el-option v-for="o in options" :key="o.id" :value="o.id" :label="o.name"/></el-select>
      <el-form v-if="dict.rules?.residenceEnabled" label-position="top"><el-form-item :label="t('res.expiresAt')"><el-date-picker v-model="draft.expiresAt" value-format="YYYY-MM-DD"/></el-form-item><el-form-item :label="t('res.cardLast4')"><el-input v-model="draft.cardLast4" maxlength="4"/></el-form-item></el-form>
    </template><template #footer><el-button type="primary" @click="submit">{{t('common.confirm')}}</el-button></template>
  </el-dialog>
</div></template>
<style scoped>.page-head,.toolbar{flex-wrap:wrap;gap:10px}.toolbar :deep(.el-input){width:175px}article{padding:16px 0;border-bottom:1px solid var(--xh-border);overflow-wrap:anywhere}article .toolbar{margin:10px 0 0}a{color:var(--xh-primary)}input{max-width:100%}</style>
