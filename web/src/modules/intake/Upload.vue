<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { setLocale } from '@/i18n'
import LangSwitcher from '@/components/LangSwitcher.vue'
const { t } = useI18n(), data = ref<any>(), failed = ref(false), busy = ref(false), error = ref(false)
const token = new URLSearchParams(location.hash.slice(1)).get('t') || ''
history.replaceState({ ...history.state, current: location.pathname }, '', location.pathname)
const tags = ['referrer', 'robots'].map((name, i) => { const tag = document.createElement('meta'); tag.name = name; tag.content = i ? 'noindex, nofollow' : 'no-referrer'; document.head.append(tag); return tag; })
onBeforeUnmount(() => tags.forEach(tag => tag.remove()))

async function post(path: string, body?: FormData) {
  const r = await fetch('/api/intake-public/' + path, { method: 'POST', headers: { 'X-Intake-Token': token }, body, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' })
  if (!r.ok)
    throw Error()
  return r.json()
}

async function upload(id: number, file: File) {

  if (!file || busy.value)
    return
  const body = new FormData()
  body.append('file', file)
  busy.value = true
  error.value = false
  try {
    await post(`docs/${id}/files`, body)
    data.value = await post('session')
  }
  catch {
    error.value = true
  }
  finally {

    busy.value = false
  }
}
post('session').then(async r => { await setLocale(r.language); data.value = r }).catch(() => { failed.value = true; })
</script>
<template><main><header><h2>{{t('intake.upload')}}</h2><LangSwitcher/></header>
  <el-result v-if="failed" icon="warning" :title="t('res.invalid')"/>
  <template v-else-if="data"><h3>{{data.name}} · {{data.term}}</h3>
    <el-alert v-if="error" type="error" :title="t('intake.uploadError')"/>
    <section v-for="d in data.docs" :key="d.id"><header><strong>{{d.name}}</strong><el-tag :type="d.status==='NEEDS_FIX'?'warning':'info'">{{t('intake.'+d.status)}} · {{d.count}}</el-tag></header>
      <p>{{t('intake.'+d.category)}} <b v-if="d.required"> · {{t('intake.required')}}</b><span v-if="d.translation"> · {{t('intake.translation')}}</span></p>
      <p v-if="d.feedback">{{d.feedback}}</p>
      <el-upload v-if="['MISSING','NEEDS_FIX'].includes(d.status) && d.count < 5"
        :disabled="busy" :show-file-list="false" accept="application/pdf,image/jpeg,image/png"
        :http-request="({ file }: any) => upload(d.id, file)">
        <el-button type="primary" :loading="busy">{{ t('common.upload') }} · PDF / JPG / PNG</el-button>
      </el-upload>
    </section>
  </template><p v-else>{{t('common.loading')}}</p>
</main></template>
<style scoped>main{max-width:720px;margin:auto;padding:16px;overflow-wrap:anywhere}header{display:flex;align-items:center;justify-content:space-between;gap:10px}section{background:white;padding:18px;margin:14px 0;border-radius:12px;box-shadow:var(--xh-shadow)}p{white-space:pre-line;color:var(--xh-text-2)}</style>
