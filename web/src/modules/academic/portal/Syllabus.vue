<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { current, full, registration, type Summary } from '../registration'
import ChoiceStatus from '../components/ChoiceStatus.vue'
import PhaseInfo from '../components/PhaseInfo.vue'
import { academic, type Section, type Period } from '../api'
import { useTerms, weekday } from '../useAcademic'
import TermSelect from '../components/TermSelect.vue'
import SyllabusList from '../components/SyllabusList.vue'
import SyllabusDetail from '../components/SyllabusDetail.vue'
const { t } = useI18n()
const { term, termId, terms, termsReady, termsFailed, route, query } = useTerms(true)
const selected = ref<Section>(), rows = ref<Section[]>([]), categories = ref<string[]>([]), periods = ref<Period[]>([])
const failed = ref(false)
const search = ref(''), loading = ref(false)
const summary = ref<Summary>(), busy = ref(false)
const choice = (r: Section) => summary.value?.rows.find(c => c.sectionId === r.id)
const waiting = (r: Section) => r.selectionMode === 'LOTTERY' && !r.lotteryAt
const actionKey = (r: Section) => waiting(r) ? 'academic.applyLottery' : full(r) ? 'academic.reg.joinQueue' : 'academic.reg.apply'
function available(r: Section) {
  const d = summary.value
  return d && d.student.status === 'ENROLLED' && d.phase !== 'CLOSED' && !current(choice(r)) && r.selectionMode !== 'FIXED'
    && !(waiting(r) && d.phase !== 'OPEN')
}
let version = 0
async function load() {
  const id = termId.value, q = route.query
  if (!id) return
  const v = ++version
  failed.value = false; rows.value = []; summary.value = undefined
  selected.value = undefined; search.value = String(q.q ?? ''); loading.value = true
  try {
    const [data, info] = await Promise.all([academic.sections(id, true, { q: q.q, weekday: q.weekday, period: q.period, category: q.category }), registration.summary(id)])
    if (version !== v) return
    summary.value = info
    rows.value = data.sections; categories.value = data.categories; periods.value = data.periods
  } catch { if (v === version) failed.value = true } finally { if (v === version) loading.value = false }
}
watch([termId, () => route.query], load)
async function apply(r: Section) {
  if (busy.value || !await ElMessageBox.confirm(t('academic.reg.applyConfirm', { name: r.name }), t('common.confirmTitle')).catch(() => false)) return
  busy.value = true
  try {
    const result = await registration.apply(r.id)
    ElMessage.success(t('academic.reg.status.' + result.status))
  } finally { busy.value = false; await load() }
}
</script>
<template>
  <div class="page"><div v-loading="loading" class="page-card syllabus">
    <h3 class="page-title">{{ t('academic.syllabus') }}</h3>
    <div class="toolbar">
      <TermSelect v-model="termId" :terms="terms" />
      <el-select :model-value="Number(route.query.weekday) || undefined" clearable :placeholder="t('academic.weekday')" @change="(weekday?: number) => query({ weekday })">
        <el-option v-for="n in 7" :key="n" :value="n" :label="weekday(n)" />
      </el-select>
      <el-select :model-value="Number(route.query.period) || undefined" clearable :placeholder="t('academic.period')" @change="(period?: number) => query({ period })">
        <el-option v-for="p in periods" :key="p.no" :value="p.no" :label="t('academic.periodNo', { n: p.no })" />
      </el-select>
      <el-select :model-value="route.query.category || undefined" clearable :placeholder="t('academic.category')" @change="(category?: string) => query({ category })">
        <el-option v-for="c in categories" :key="c" :value="c" />
      </el-select>
      <el-input v-model="search" :placeholder="t('academic.keyword')" clearable @clear="query({ q: undefined })" @keyup.enter="query({ q: search })" />
      <el-button type="primary" @click="query({ q: search })">{{ t('common.search') }}</el-button>
      <el-button @click="query({ q: undefined, category: undefined, period: undefined, weekday: undefined })">{{ t('common.reset') }}</el-button>
    </div>
    <div v-if="term && summary" class="intro">
      <PhaseInfo :term="term" :phase="summary.phase" />
      <router-link :to="{ path: '/portal/academic/registration', query: { termId } }">{{ t('academic.reg.mine') }} →</router-link>
    </div>
    <el-alert v-if="termsFailed || failed" type="error" :closable="false" :title="t('academic.loadFailed')" />
    <el-empty v-else-if="termsReady && !term" :description="t('academic.noTerm')" />
    <SyllabusList v-else-if="termsReady && term && !loading" :rows="rows" @view="selected = $event">
      <template #actions="{ row }">
        <span class="actions">
          <small>{{ t('academic.' + row.selectionMode) }} · {{ row.seatsTaken }} / {{ row.capacity ?? t('academic.unlimited') }}</small>
          <ChoiceStatus v-if="choice(row)" :status="choice(row)!.status" :position="choice(row)?.position" />
          <el-tag v-else-if="waiting(row) && summary?.phase === 'CHANGE'">{{ t('academic.drawPending') }}</el-tag>
          <el-tag v-else-if="full(row) && !waiting(row)" type="info">{{ t('academic.reg.full') }}</el-tag>
          <el-button v-if="available(row)" type="primary" :disabled="busy" @click="apply(row)">{{ t(actionKey(row)) }}</el-button>
        </span>
      </template>
    </SyllabusList>
    <SyllabusDetail v-if="selected" :row="selected" :periods="periods" @close="selected = undefined">
      <template #actions="{ row }">
        <ChoiceStatus v-if="choice(row)" :status="choice(row)!.status" :position="choice(row)?.position" />
        <el-tag v-else-if="waiting(row) && summary?.phase === 'CHANGE'">{{ t('academic.drawPending') }}</el-tag>
        <el-button v-if="available(row)" type="primary" :disabled="busy" @click="apply(row)">{{ t(actionKey(row)) }}</el-button>
      </template>
    </SyllabusDetail>
  </div></div>
</template>
<style scoped>
.syllabus { max-width:1050px; margin:auto; width:100%; box-sizing:border-box }
.toolbar .el-select { flex:1 1 105px; max-width:180px }
.toolbar .el-input { flex:1 1 175px }
.intro, .actions { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap }
.actions { margin-top:8px; justify-content:flex-end }
.actions small { color:var(--xh-text-2) }
</style>
