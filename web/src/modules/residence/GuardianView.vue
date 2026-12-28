<script setup lang="ts">
import { pct } from './rate'
import { onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { setLocale } from '@/i18n'
import { fetchApi } from '@/api/http'
import LangSwitcher from '@/components/LangSwitcher.vue'
const { t } = useI18n(), data = ref<any>(), failed = ref('')
const tags = ['referrer', 'robots'].map((name, i) => {
  const tag = document.createElement('meta'); tag.name = name; tag.content = i ? 'noindex, nofollow' : 'no-referrer'; document.head.append(tag); return tag
})
onBeforeUnmount(() => tags.forEach(tag => tag.remove()))
const token = new URLSearchParams(location.hash.slice(1)).get('t')
history.replaceState({ ...history.state, current: location.pathname }, '', location.pathname)
async function read() {
  failed.value = ''
  if (!token) { failed.value = 'invalid'; return }
  try {
    const res = await fetchApi('/api/guardian-view', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
    if (!res.ok) { failed.value = res.status === 403 ? 'disabled' : res.status === 404 ? 'invalid' : 'network'; return }
    const view = await res.json(); await setLocale(view.language); data.value = view
  } catch { failed.value = 'network' }
}
void read()
</script>
<template>
  <main>
    <header><h2>{{t('res.guardian')}}</h2><LangSwitcher /></header>
    <el-result v-if="failed" icon="warning" :title="t('res.'+failed)">
      <template v-if="failed==='network'" #extra><el-button type="primary" @click="read">{{t('res.retry')}}</el-button></template>
    </el-result>
    <p v-else-if="!data">{{t('common.loading')}}</p>
    <template v-else>
      <section><h2>{{data.name}}</h2>{{data.classes.join(' · ')}}<p v-if="data.expiresAt">{{t('res.expiresAt')}} · {{data.expiresAt}}</p></section>
      <section v-if="data.attendance"><h3>{{t('res.monthlyRate')}}</h3>

        <article v-for="m in data.attendance" :key="m.month"><strong>{{m.month}} · {{pct(m.rate)}} · {{m.version?t('res.confirmed',{v:m.version}):t('res.trial')}}</strong>
          <p>{{t('learning.profile.breakdown',{...m,leave:m.excused})}}</p>
          <el-tag v-if="m.missing" type="warning">{{t('learning.profile.unrecorded',{n:m.missing})}}</el-tag>
        </article>
        <small style="color:var(--xh-text-2)">{{t('res.internal')}}</small>
      </section>
      <section v-if="data.grades"><h3>{{t('report.preview.exams')}}</h3><p v-if="!data.grades.length">{{t('common.noData')}}</p>
        <article v-for="(g,i) in data.grades" :key="i"><strong>{{g.date}} · {{g.name}} · {{g.absent?t('res.absent'):g.total??'—'}}</strong><p v-for="s in g.subjects" :key="s.name">{{s.name}}: {{s.score??'—'}} / {{s.max}}</p></article>
      </section>
      <section v-if="data.reports"><h3>{{t('report.tab')}}</h3><p v-if="!data.reports.length">{{t('common.noData')}}</p>
        <article v-for="(r,i) in data.reports" :key="i"><strong>{{r.title}} · {{r.from}} — {{r.to}}</strong>
          <p v-if="r.rate!=null">{{t('learning.profile.rate')}}: {{pct(r.rate)}}</p>
          <p v-if="r.due!=null">{{t('report.preview.hwSubmitted')}}: {{r.submitted}} / {{r.due}}</p>
          <p v-if="r.quizRate!=null">{{t('report.preview.quizAvgRate')}}: {{pct(r.quizRate)}}</p>
          <p :lang="r.lang">{{r.summary}}</p><p :lang="r.lang">{{r.nextGoal}}</p>
        </article>
      </section>
    </template>
  </main>
</template>
<style scoped>
main{max-width:760px;margin:auto;padding:16px;overflow-wrap:anywhere;color:#233448}header{display:flex;justify-content:space-between;align-items:center;gap:12px}section{background:white;border-radius:14px;margin:14px 0;padding:18px;box-shadow:0 3px 16px #15344b0a}h3,h2{margin:4px 0 12px}article{border-top:1px solid #e1e9ef;padding:14px 0 4px}strong{color:#13645d}p{white-space:pre-line;line-height:1.6;margin:8px 0}
</style>
