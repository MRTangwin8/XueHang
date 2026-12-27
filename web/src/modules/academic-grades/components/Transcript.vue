<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useIsMobile } from '@/utils/format'
import { fmtDate } from '@/utils/time'
import type { Issue, Snapshot } from '../api'

const props = defineProps<{ data: Snapshot; issue?: Issue }>()
const { t, locale } = useI18n()
const mobile = useIsMobile()
const lang = computed(() => props.issue?.lang ?? locale.value)
const tr = (key: string) => t(key, {}, { locale: lang.value })
const title = (row: { name: string; nameEn?: string | null }) => (lang.value === 'en' && row.nameEn) || row.name
const terms = computed(() => {
  const groups = new Map<number | null, Snapshot['grades']>()
  for (const g of props.data.grades) {
    if (!groups.has(g.termId)) groups.set(g.termId, [])
    groups.get(g.termId)!.push(g)
  }
  return [...groups].map(([id, rows]) => ({ id, rows, name: rows[0]!.term?.name }))
})
const progress = computed(() => {
  const g = props.data.graduation
  return g ? [{ ...g, category: tr('transcript.earned') }, ...g.byCategory] : []
})
function repeated(category: string, credits: number) {
  return props.data.graduation?.byCategory.some(r => r.category === category && r.earned === credits)
}
const printPage = () => window.print()
</script>

<template>
  <div class="transcript-wrap" :class="{ compact: mobile && !issue }">
    <div class="toolbar">
      <el-button v-if="!issue?.voidedAt" icon="Printer" @click="printPage">{{ t(issue ? 'transcript.printOfficial' : 'transcript.printCopy') }}</el-button>
    </div>
    <article class="grade-sheet" :lang="lang">
      <header>
        <h2>{{ tr(issue ? 'transcript.official' : 'transcript.record') }}</h2>
        <strong v-if="!issue" class="stamp">{{ tr('transcript.unofficial') }}</strong>
        <strong v-else-if="issue.voidedAt" class="stamp">{{ tr('transcript.voided') }} · {{ issue.voidReason }}</strong>
      </header>
      <p v-if="issue" class="facts"><span>{{ tr('transcript.serial') }}: {{ issue.serial }}</span><span>{{ tr('transcript.issued') }}: {{ fmtDate(issue.issuedAt) }}</span></p>
      <p class="facts">
        <b>{{ (lang === 'en' && data.student.nameAlt) || data.student.name }}</b>
        <span>{{ tr('report.preview.studentNo') }}: {{ data.student.studentNo }}</span>
        <span>{{ data.student.campus.name }}</span><span v-if="data.student.program">{{ title(data.student.program) }}</span>
        <span v-if="data.student.academicYear">{{ tr('academic.reg.year') }}: {{ data.student.academicYear }}</span>
      </p>
      <div class="summary">
        <div>{{ tr('transcript.gpa') }}<b>{{ data.gpa?.toFixed(2) ?? '—' }}</b></div>
        <div>{{ tr('transcript.earned') }}<b>{{ data.earned }}</b></div>
        <div v-if="!issue">{{ tr('transcript.inProgress') }}<b>{{ data.inProgress }}</b></div>
      </div>
      <p v-if="!terms.length">{{ tr('transcript.empty') }}</p>
      <section v-for="term in terms" :key="term.id ?? 'transfer'">
        <h3>{{ term.name || tr('transcript.transfer') }} <small v-if="term.id">{{ tr('transcript.termGpa') }}: {{ data.termGpa[term.id]?.toFixed(2) ?? '—' }}</small></h3>
        <div v-if="mobile && !issue" class="phone">
          <div v-for="g in term.rows" :key="g.id" class="line">
            <div><b>{{ title(g.course) }}</b><br>{{ g.course.code }} · {{ g.course.category }} · {{ g.credits }} {{ tr('academic.credits') }}</div>
            <div><b>{{ g.kind === 'TRANSFER' ? tr('transcript.transfer') : g.mark ? tr('reg.'+g.mark) : g.letter }}</b><br>{{ tr('transcript.score') }} {{ g.score ?? '—' }} · GP {{ g.countsInGpa ? g.gp ?? '—' : '—' }}</div>
          </div>
        </div>
        <div class="scroll"><table>
          <thead><tr>
            <th>{{ tr('academic.code') }}</th><th>{{ tr('academic.name') }}</th><th>{{ tr('academic.category') }}</th>
            <th>{{ tr('academic.credits') }}</th><th>{{ tr('transcript.score') }}</th><th>{{ tr('transcript.letter') }}</th><th>GP</th>
          </tr></thead>
          <tbody><tr v-for="g in term.rows" :key="g.id">
            <td>{{ g.course.code }}</td><td>{{ title(g.course) }}</td><td>{{ g.course.category }}</td><td>{{ g.credits }}</td>
            <td>{{ g.score ?? '—' }}</td><td>{{ g.kind === 'TRANSFER' ? tr('transcript.transfer') : g.mark ? tr('reg.'+g.mark) : g.letter }}</td><td>{{ g.countsInGpa ? g.gp ?? '—' : '—' }}</td>
          </tr></tbody>
        </table></div>
      </section>
      <section v-if="progress.length && !issue">
        <h3>{{ tr('transcript.requirements') }}</h3>
        <div v-if="mobile" class="phone">
          <div v-for="(r,i) in progress" :key="i" class="line"><span>{{ r.category }} · {{ r.earned }} / {{ r.required }}</span><b>{{ tr('transcript.remaining') }} {{ r.remaining }}</b></div>
        </div>
        <div class="scroll"><table>
          <thead><tr><th>{{ tr('academic.category') }}</th><th>{{ tr('transcript.earned') }}</th><th>{{ tr('transcript.required') }}</th><th>{{ tr('transcript.remaining') }}</th></tr></thead>
          <tbody><tr v-for="(r, i) in progress" :key="i"><td>{{ r.category }}</td><td>{{ r.earned }}</td><td>{{ r.required }}</td><td>{{ r.remaining }}</td></tr></tbody>
        </table></div>
      </section>
      <p v-if="!issue && data.byCategory.length" class="facts"><span v-for="c in data.byCategory" :class="{ duplicate: repeated(c.category, c.credits) }" :key="c.category">{{ c.category }}: {{ c.credits }} {{ tr('academic.credits') }}</span></p>
    </article>
  </div>
</template>

<style scoped>
.phone { display:none }
@media screen {
  .compact { display:flex; flex-direction:column; overflow-wrap:anywhere }
  .compact .toolbar { order:1; margin-top:16px }
  .compact .grade-sheet { margin:0; min-width:0 }
  .compact .summary { gap:8px; padding:10px; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)) }
  .compact .scroll, .compact .duplicate { display:none }
  .compact .phone { display:block }
  .line { display:grid; grid-template-columns:3fr 2fr; gap:8px; padding:10px 0; border-bottom:1px solid var(--xh-border) }
  .line > :last-child { text-align:right }
}
.grade-sheet { color: var(--el-text-color-primary); margin: 0 auto; max-width: 960px; font-size: 14px; line-height: 1.55; }
header { display: flex; gap: 12px; justify-content: space-between; align-items: center; flex-wrap: wrap; border-bottom: 2px solid currentColor; padding-bottom: 10px; }
h2, h3 { margin: 0; } h3 { font-size: 16px; margin: 22px 0 9px; display: flex; gap: 10px; justify-content: space-between; flex-wrap: wrap; }
.stamp { border: 2px solid; padding: 4px 12px; color: var(--el-color-danger); overflow-wrap: anywhere; }
.facts { display: flex; gap: 5px 22px; flex-wrap: wrap; overflow-wrap: anywhere; }
.summary { display: flex; gap: 14px 38px; flex-wrap: wrap; background: var(--el-fill-color-light); padding: 14px 18px; }
.summary b { display: block; font-size: 21px; }
.scroll { overflow-x: auto; } table { border-collapse: collapse; width: 100%; min-width: 530px; text-align: left; }
th, td { padding: 8px; border-bottom: 1px solid var(--el-border-color); overflow-wrap: anywhere; }
th { font-size: 13px; background: var(--el-fill-color-light); }
</style>
<style>
@page transcript-a4 { size: A4 portrait; margin: 14mm; }
@media print {
  body:has(.grade-sheet) :is(.layout, .layout .main, .layout .content, .portal, .portal .body, .page, .page-card, .transcript-wrap) {
    display: block !important; height: auto !important; overflow: visible !important; padding: 0 !important; margin: 0 !important; border: none !important; box-shadow: none !important;
  }
  body:has(.grade-sheet) :is(.sidebar, .topbar, .portal .bar, .toolbar, .record-controls, .el-overlay) { display: none !important; }
  .grade-sheet { page: transcript-a4; color: #111 !important; font-size: 10pt !important; }
  .grade-sheet .scroll { overflow: visible !important; }
  .grade-sheet table { min-width: 0 !important; }
  .grade-sheet th, .grade-sheet td { border-color: #aaa !important; padding: 5px !important; }
  .grade-sheet h3 { break-after: avoid; } .grade-sheet tr { break-inside: avoid; }
}
</style>
