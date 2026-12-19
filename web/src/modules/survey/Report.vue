<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { fmtDateTime } from '@/utils/time'
import { surveys, type Detail, type Evaluation, type Recipient, type Report, type Item, type Answers } from './api'

const props = defineProps<{ detail?: Detail; evaluation?: Evaluation }>()
const { t } = useI18n()
const group = ref<number>()
const report = ref<Report>()
const members = ref<Recipient[]>([])
const page = ref(1)
const loading = ref(false)
let revision = 0
async function load() {
  const current = ++revision
  const s = props.detail
  loading.value = true
  report.value = undefined
  members.value = []
  try {
    const [summary, rows] = await Promise.all([
      s ? surveys.report(s.id, group.value) : surveys.evaluation(props.evaluation!),
      s && !s.anonymous && s.kind !== 'PUBLIC' ? surveys.recipients(s.id, page.value, group.value) : null,
    ])
    if (current !== revision) return
    report.value = summary
    members.value = rows?.items ?? []
  } catch {
    // 全局提示错误，保持汇总为空以免把旧班课的结果误当成新数据。
  } finally { if (current === revision) loading.value = false }
}
watch([group, () => props.detail, () => props.evaluation, page], load, { immediate: true })
function answer(q: Item, answers: Answers) {
  const value = answers[q.id]
  if (Array.isArray(value)) return value.map(i => q.options[i]).join(' / ')
  if (q.type === 'SINGLE' && typeof value === 'number') return q.options[value]
  return value ?? '—'
}
</script>

<template>
  <div v-loading="loading" class="report">
    <el-select v-if="detail?.groups.length" v-model="group" clearable :placeholder="t('common.all')" @change="page = 1">
      <el-option v-for="g in detail.groups" :key="g.classGroupId" :value="g.classGroupId" :label="[g.className, g.teacherName, g.done + '/' + g.total].join(' · ')" />
    </el-select>
    <template v-if="report">
      <div class="summary">{{ t('survey.responses', { n: report.count }) }}<span v-if="report.total"> / {{ report.total }}</span></div>
      <article v-for="(q, i) in report.questions" :key="q.id">
        <b>{{ i + 1 }}. {{ q.title }}</b>
        <p v-if="q.hidden" class="muted">{{ t('survey.hidden') }}</p>
        <template v-else>
          <p class="muted">{{ t('survey.responses', { n: q.answered }) }} <strong v-if="q.average != null"> · {{ t('quiz.results.avg') }} {{ q.average }} / {{ q.scale }}</strong></p>
          <div v-for="(label, j) in q.labels" :key="j" class="bar">
            <span>{{ label }}</span><el-progress :percentage="q.answered ? Math.round(q.counts[j] * 100 / q.answered) : 0" :show-text="false" /><b>{{ q.counts[j] }}</b>
          </div>
          <p v-for="(txt, j) in q.texts" :key="j" class="reply">{{ txt }}</p>
        </template>
      </article>
      <h3 v-if="members.length" class="page-title">{{ t('survey.roster') }}</h3>
      <el-collapse v-if="members.length" accordion>
        <el-collapse-item v-for="(r, i) in members" :key="i" :name="i" :disabled="!r.answers" :title="[r.name, r.studentNo, r.className, fmtDateTime(r.respondedAt) || t('survey.pending')].filter(Boolean).join(' · ')">
          <template v-if="r.answers">
            <div v-for="q in report.questions" :key="q.id"><b>{{ q.title }}</b><p class="reply">{{ answer(q, r.answers) }}</p></div>
          </template>
        </el-collapse-item>
      </el-collapse>
      <el-pagination v-if="members.length && (report.total || 0) > 20" v-model:current-page="page" layout="prev, pager, next" :total="report.total" :page-size="20" />
    </template>
    <el-button v-else-if="!loading" @click="load">{{ t('common.refresh') }}</el-button>
  </div>
</template>

<style scoped>
.report { min-height: 100px; line-height: 1.6; overflow-wrap: anywhere; }
.summary { color: var(--xh-primary); margin: 18px 0; font-weight: 600; }
article { margin: 12px 0; padding: 14px; border: 1px solid var(--xh-border); border-radius: 10px; }
.bar { display: grid; grid-template-columns: 36% 1fr 40px; align-items: center; gap: 10px; padding: 3px 0; }
.bar b { text-align: right; }
.reply { padding: 10px; background: var(--xh-bg); border-radius: 6px; white-space: pre-wrap; }
.muted strong { color: var(--xh-primary); }
</style>
