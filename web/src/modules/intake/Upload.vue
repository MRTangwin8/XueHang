<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { setLocale } from '@/i18n'
import { fetchApi } from '@/api/http'
import { publicLink } from '@/utils/publicLink'
import { sortDocs } from './model'
import LangSwitcher from '@/components/LangSwitcher.vue'
const { t } = useI18n(), data = ref<any>(), failed = ref(false), busy = ref<number>(), error = ref(false)
const summary = computed(() => {
  const docs = data.value.docs.filter((d: any) => d.required && d.status !== 'NOT_NEEDED')
  const n = docs.filter((d: any) => ['MISSING','NEEDS_FIX'].includes(d.status)).length
  const review = docs.filter((d: any) => d.status === 'SUBMITTED').length
  return !docs.length ? '' : n ? t('intake.remainingDocs', { n, review }) : t(review ? 'intake.allSent' : 'intake.allChecked')
})
const { token, forget } = publicLink('xh.intake')
const unavailable = ref(false)
const tags = ['referrer', 'robots'].map((name, i) => { const tag = document.createElement('meta'); tag.name = name; tag.content = i ? 'noindex, nofollow' : 'no-referrer'; document.head.append(tag); return tag; })
onBeforeUnmount(() => tags.forEach(tag => tag.remove()))

async function post(path: string, body?: FormData) {
  const r = await fetchApi('/api/intake-public/' + path, { method: 'POST', headers: { 'X-Intake-Token': token }, body, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' })
  if (r.status === 404) {
    if (path === 'session') {
      forget()
      failed.value = true
    } else {
      // 文件不符合要求也会返回 404，单独核实链接是否有效。
      await post('session')
    }
  }
  if (!r.ok) throw Error()
  return r.json()
}

async function upload(id: number, file: File) {

  if (!file || busy.value)
    return
  const body = new FormData()
  body.append('file', file)
  busy.value = id
  error.value = false
  try {
    await post(`docs/${id}/files`, body)
    const doc = data.value.docs.find((d: any) => d.id === id)
    if (doc) Object.assign(doc, { status: 'SUBMITTED', count: doc.count + 1, feedback: '' })
    data.value = await post('session').catch(() => data.value)
  }
  catch {
    error.value = true
  }
  finally {

    busy.value = undefined
  }
}
async function read() {
  unavailable.value = false
  if (!token) { failed.value = true; return }
  try {
    const r = await post('session')
    await setLocale(r.language)
    data.value = r
  } catch { unavailable.value = !failed.value }
}
void read()
</script>
<template><main><header><h2>{{t('intake.upload')}}</h2><LangSwitcher/></header>
  <el-result v-if="failed" icon="warning" :title="t('res.invalid')" :sub-title="t('intake.latestLink')"/>
  <el-result v-else-if="unavailable" icon="warning" :title="t('orders.ux.failed')">
    <template #extra><el-button type="primary" @click="read">{{ t('res.retry') }}</el-button></template>
  </el-result>
  <template v-else-if="data"><h3>{{data.name}} · {{data.term}}</h3>
    <strong>{{summary}}</strong>
    <el-alert v-if="error" type="error" :title="t('intake.uploadError')"/>
    <section v-for="d in sortDocs(data.docs, true)" :key="d.id"><header><strong>{{d.name}}</strong><el-tag :type="d.status==='NEEDS_FIX'?'warning':'info'">{{t('intake.'+d.status)}} · {{d.count}}</el-tag></header>
      <p>{{t('intake.'+d.category)}} <b v-if="d.required"> · {{t('intake.required')}}</b><span v-if="d.translation"> · {{t('intake.translation')}}</span></p>
      <p v-if="d.status==='SUBMITTED'">{{t('intake.uploaded')}}</p>
      <p v-else-if="d.feedback" style="color:var(--el-color-warning-dark-2)">{{d.feedback}}</p>
      <el-upload v-if="['MISSING','NEEDS_FIX'].includes(d.status) && d.count < 5"
        :disabled="!!busy" :show-file-list="false" accept="application/pdf,image/jpeg,image/png"
        :http-request="({ file }: any) => upload(d.id, file)">
        <el-button type="primary" :disabled="!!busy" :loading="busy===d.id">{{ t('common.upload') }} · PDF / JPG / PNG</el-button>
      </el-upload>
    </section>
  </template><p v-else>{{t('common.loading')}}</p>
</main></template>
<style scoped>main{max-width:720px;margin:auto;padding:16px;overflow-wrap:anywhere}header{display:flex;align-items:center;justify-content:space-between;gap:10px}section{background:white;padding:18px;margin:14px 0;border-radius:12px;box-shadow:var(--xh-shadow)}p{white-space:pre-line;color:var(--xh-text-2)}header{flex-wrap:wrap}:deep(.el-upload),.el-button{width:100%;min-height:44px;white-space:normal}</style>
