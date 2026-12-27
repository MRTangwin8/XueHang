<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { downloadFile, useIsMobile } from '@/utils/format'
import UserSelect from '@/components/UserSelect.vue'
import OrgSelect from '@/modules/crm/components/OrgSelect.vue'
import Create from './Create.vue'
import { acceptsUploads, phases, phaseColor, phaseOf } from './model'

const props = defineProps<{ stats?: boolean }>()
const route = useRoute(), router = useRouter(), auth = useAuth(), mobile = useIsMobile()
const { t } = useI18n()
const tr = (key: string) => t('intake.' + key)
const admin = computed(() => auth.can('intake.manage') && !auth.me?.readOnly)
const terms = ref<any[]>([]), rows = ref<any[]>([]), counts = ref<any>({}), totals = ref<any>({})
const total = ref(0), open = ref(false), ready = ref(false), loading = ref(false)
const query = route.query
const q = reactive({
  termId: Number(query.termId) || undefined, group: String(query.group || 'all'),
  phase: phaseOf(String(query.status)) ?? String(query.phase || 'active'), status: String(query.status || ''),
  page: Number(query.page) || 1, q: String(query.q || ''), nationality: String(query.nationality || ''),
  ownerId: Number(query.ownerId) || undefined, organizationId: Number(query.organizationId) || undefined,
  todo: query.todo === 'true',
})
const available = computed(() => terms.value.filter(r => r.status === 'OPEN'))
const canCreate = computed(() => admin.value && available.value.some(r => r.id === q.termId))
const statuses = computed(() => phases[q.phase]?.filter(s => counts.value[s]) ?? [])
const metrics = ['group', 'applied', 'accepted', 'submitted', 'issued', 'denied', 'takenBack', 'pending',
  'denialRate', 'refused', 'withdrawn', 'arrived', 'enrolled', 'fillRate']
const core = ['applied', 'accepted', 'issued', 'denialRate', 'arrived', 'enrolled']
const columns = computed(() => q.group === 'all' ? metrics.filter(k => !core.includes(k)) : metrics)
const overview = ref<any>({})
const metric = (r: any, k: string) => r[k] == null ? tr('noResult') : r[k] + (k.endsWith('Rate') ? '%' : '')
const failed = ref(false)
let seq = 0, timer: ReturnType<typeof setTimeout>
function filters() {
  return props.stats ? { termId: q.termId, group: q.group } : {
    ...q, group: undefined, q: q.q.trim() || undefined, nationality: q.nationality.trim() || undefined,
    status: q.status || undefined, todo: q.todo ? 'true' : undefined,
  }
}
async function load(reset = true) {
  clearTimeout(timer)
  if (!q.termId) return
  const n = ++seq
  if (reset) q.page = 1
  const params = filters()
  loading.value = true
  failed.value = false
  try {
    await router.replace({ query: params })
    if (n !== seq) return
    if (props.stats) {
      const [result, overall] = await Promise.all([
        api.get<any[]>('/intake/stats', params),
        q.group === 'all' ? null : api.get<any[]>('/intake/stats', { termId: q.termId }),
      ])
      if (n !== seq) return
      rows.value = result
      overview.value = (overall ?? result)[0] ?? {}
    } else {
      const result = await api.get<any>('/intake/applicants', params)
      if (n !== seq) return
      if (!result.items.length && q.page > 1) return void load()
      rows.value = result.items
      counts.value = result.counts
      totals.value = result.phaseCounts
      total.value = result.total
    }
  } catch { if (n === seq) failed.value = true }
  finally { if (n === seq) loading.value = false }
}
function search() {
  ++seq
  clearTimeout(timer)
  timer = setTimeout(load, 300)
}
function select(phase: string, status = '') {
  q.phase = phase
  q.status = status
  void load()
}
watch(() => props.stats, () => { rows.value = []; open.value = false; void load() })
onBeforeUnmount(() => { ++seq; clearTimeout(timer) })
async function init() {
  failed.value = false
  try { terms.value = await api.get('/intake/terms') }
  catch { failed.value = true; return }
  if (!terms.value.some(r => r.id === q.termId)) q.termId = available.value[0]?.id ?? terms.value[0]?.id
  ready.value = true
  await load(false)
}
onMounted(init)
function download(filtered = false) {
  const kind = props.stats ? 'stats' : 'list'
  const params = new URLSearchParams({ termId: String(q.termId), group: q.group, kind })
  if (filtered) {
    params.set('filtered', '1')
    for (const [key, value] of Object.entries(filters())) if (value != null && key !== 'page') params.set(key, String(value))
  }
  return downloadFile(`/api/intake/export?${params}`, `intake-${kind}.xlsx`)
}
const detail = (id: number) => ({ path: '/intake/' + id, query: route.query })
</script>
<template>
  <div class="page">
    <el-button v-if="!ready && failed" @click="init">{{ t('service.text.couldNotLoadTheListPleaseTryAgain') }}</el-button>
    <el-empty v-else-if="ready && !terms.length" class="page-card" :description="tr('emptyTerm')">
      <el-button v-if="admin" type="primary" @click="router.push('/intake/terms?new=1')">{{ tr('createTerm') }}</el-button>
    </el-empty>
    <template v-else-if="ready">
      <div class="head">
        <strong>{{ tr('terms') }}</strong>
        <el-select v-model="q.termId" :placeholder="tr('terms')" @change="load()">
          <el-option v-for="r in terms" :key="r.id" :label="`${r.campus.name} · ${r.name}`" :value="r.id" />
        </el-select>
        <el-select v-if="stats" v-model="q.group" @change="load()">
          <el-option v-for="g in ['all','nationality','organization']" :key="g" :value="g" :label="tr(g)" />
        </el-select>
        <div v-if="admin" class="actions">
          <el-button v-if="!stats" @click="download(true)">{{ tr('exportFiltered') }}</el-button>
          <el-button @click="download()">{{ stats ? t('common.export') : tr('exportTerm') }}</el-button>
          <el-button v-if="!stats" type="primary" :disabled="!canCreate" @click="open = true">＋ {{ tr('addApplicant') }}</el-button>
        </div>
      </div>
      <el-button v-if="failed" @click="load(false)">{{ t('service.text.couldNotLoadTheListPleaseTryAgain') }}</el-button>
      <template v-else-if="stats">
        <div class="stat-grid">
          <div v-for="key in core" :key="key" class="stat">
            <div class="stat-label">{{ tr(key === 'applied' ? 'applicantCount' : 'core.' + key) }}</div>
            <div class="stat-value">{{ metric(overview, key) }}</div>
          </div>
        </div>
        <div class="page-card">
          <div v-if="mobile" v-loading="loading">
            <article v-for="r in rows" :key="r.group" class="summary">
              <strong>{{ q.group === 'all' ? tr('all') : r.group }}</strong>
              <div v-for="k in columns.slice(1)" :key="k">{{ tr(k === 'applied' ? 'applicantCount' : k) }} · {{ metric(r,k) }}</div>
            </article>
          </div>
          <el-table v-else v-loading="loading" :data="rows">
            <el-table-column v-for="k in columns" :key="k" :fixed="k === 'group'" :label="tr(k === 'applied' ? 'applicantCount' : k)" min-width="118">
              <template #default="{ row }: any">{{ k === 'group' && q.group === 'all' ? tr('all') : metric(row, k) }}</template>
            </el-table-column>
          </el-table>
          <el-collapse><el-collapse-item :title="tr('formulaTitle')">{{ tr('formula') }}</el-collapse-item></el-collapse>
        </div>
      </template>
      <template v-else>
        <div class="phases">
          <button v-for="p in Object.keys(phases)" :key="p" :aria-pressed="q.phase === p" @click="select(p)">
            <span>{{ tr(p) }}</span><strong>{{ totals[p] || 0 }}</strong>
          </button>
        </div>
        <div class="page-card">
          <div class="choices">
            <el-check-tag v-for="p in ['active','all']" :key="p" :checked="q.phase === p" @click="select(p)">
              {{ tr(p) }} {{ totals[p] || 0 }}
            </el-check-tag>
            <el-check-tag v-for="s in statuses" :key="s" :checked="q.status === s" @click="select(q.phase, q.status === s ? '' : s)">
              {{ tr(s) }} {{ counts[s] }}
            </el-check-tag>
            <el-tag v-if="q.status && !statuses.includes(q.status)" closable @close="select(q.phase)">{{ tr(q.status) }}</el-tag>
            <el-tooltip :content="tr('workHint')">
              <el-switch v-model="q.todo" :active-text="tr('todo')" @change="load()" />
            </el-tooltip>
          </div>
          <div class="filters">
            <label>{{ t('common.search') }}<el-input v-model="q.q" clearable :placeholder="tr('search')" @input="search" @keyup.enter="load()" /></label>
            <label>{{ tr('nationality') }}<el-input v-model="q.nationality" clearable :placeholder="tr('nationality')" @input="search" @keyup.enter="load()" /></label>
            <label>{{ tr('organization') }}<OrgSelect v-model="q.organizationId" intake :placeholder="tr('findOrg')" @update:model-value="load()" /></label>
            <label>{{ tr('ownerId') }}<UserSelect v-model="q.ownerId" :placeholder="tr('findOwner')" @update:model-value="load()" /></label>
          </div>
          <div v-loading="loading">
            <div v-if="!mobile" class="line labels">
              <span v-for="k in ['name','nationality','phase','progress','next','due','ownerId']" :key="k">{{ tr(k) }}</span>

            </div>
            <article v-for="r in rows" :key="r.id" class="line">
              <div class="person">
                <router-link :to="detail(r.id)">{{ r.name }}</router-link>
                <small v-if="r.nativeName">{{ r.nativeName }}</small><small v-if="r.organization">{{ r.organization.name }}</small>
              </div>
              <span>{{ r.nationality || '—' }}</span>
              <div><el-tag :type="phaseColor(r.status)">{{ tr(r.status) }}</el-tag></div>
              <div class="progress">
                <el-progress :percentage="r.requiredTotal ? Math.round(100 * (r.requiredTotal - r.missingRequired) / r.requiredTotal) : 100" :show-text="false" />
                <small>{{ tr('required') }} {{ t('intake.confirmed', { n: r.requiredTotal - r.missingRequired, total: r.requiredTotal }) }}
                  <span v-if="r.docTotal > r.requiredTotal">{{ tr('optional') }} {{ r.confirmed - r.requiredTotal + r.missingRequired }}/{{ r.docTotal - r.requiredTotal }}</span>
                  <router-link v-if="r.missingRequired" :to="{ ...detail(r.id), hash: '#docs' }" class="doc-status">
                    <template v-if="acceptsUploads(r.status)">
                      <span v-if="r.pendingReview">{{ tr('reviewDocs') }} {{ r.pendingReview }}</span>
                      <b v-if="r.notSubmitted">{{ tr('MISSING') }} {{ r.notSubmitted }}</b>
                      <span v-if="r.needsFix" class="late">{{ tr('NEEDS_FIX') }} {{ r.needsFix }}</span>
                    </template>
                    <span v-else>{{ tr('checkDocs') }} ({{ r.missingRequired }})</span>
                  </router-link>
                </small>
              </div>
              <router-link :to="detail(r.id)">{{ r.status === 'COE_SUBMITTED' ? tr('wait') : r.nextStatus ? tr('actions.' + r.nextStatus) : t('common.detail') }}</router-link>
              <div :class="{ late: r.overdueDays > 0, soon: r.due && r.overdueDays <= 0 && r.overdueDays >= -7 }">
                <template v-if="r.due">
                  <small>{{ tr('deadline.' + r.dueKind) }}</small>{{ r.due.slice(0, 10) }}
                  <div v-if="r.coeDue" class="late">{{ tr('lateEntry') }} ({{ r.coeDue.slice(0, 10) }})</div>
                  <div>{{ r.overdueDays === 0 ? tr('today') : t(r.overdueDays > 0 ? 'intake.late' : 'intake.remaining', { n: Math.abs(r.overdueDays) }) }}</div>
                </template>
                <template v-else>{{ r.waitingDays != null ? t('intake.waiting', { n: r.waitingDays }) : '—' }}</template>
              </div>
              <span>{{ mobile ? tr('ownerId') + '：' : '' }}{{ r.owner.name }}</span>
            </article>
            <el-empty v-if="!rows.length && !loading" :description="tr('empty')">
              <el-button v-if="canCreate && !totals.all && !q.q && !q.nationality && !q.ownerId && !q.organizationId && !q.todo"
                type="primary" @click="open = true">{{ tr('first') }}</el-button>
              <el-button v-else @click="Object.assign(q, { q: '', nationality: '', ownerId: undefined, organizationId: undefined, todo: false }); select('all')">{{ t('common.reset') }}</el-button>
            </el-empty>
          </div>
          <div v-if="total" class="pager">
            <el-pagination v-model:current-page="q.page" :page-size="20" :total="total" :pager-count="mobile ? 5 : 7"
              :layout="mobile ? 'prev, pager, next' : 'total, prev, pager, next'" @current-change="load(false)" />
          </div>
        </div>
        <Create v-if="canCreate && q.termId" v-model="open" :terms="available" :term-id="q.termId" />
      </template>
    </template>
  </div>
</template>
<style scoped>
.stat-grid { grid-template-columns:repeat(6,minmax(0,1fr)) }
.stat-value { overflow-wrap:anywhere }
.summary { display:grid; grid-template-columns:1fr 1fr; gap:10px; overflow-wrap:anywhere; margin:12px 0; padding-bottom:12px; border-bottom:1px solid var(--xh-border) }
.summary strong { grid-column:1/-1 }
.doc-status { display:flex; gap:4px 10px; flex-wrap:wrap; align-items:center }
.line .doc-status { text-decoration:none }
.line .doc-status:hover { text-decoration:underline }
@media(max-width:1450px) { .stat-grid { grid-template-columns:repeat(3,minmax(0,1fr)) } }
.head,.phases { margin-bottom:16px }
.head,.choices,.actions { display:flex; align-items:center; flex-wrap:wrap; gap:10px }
.head .el-select { width:min(100%,265px) }
.actions,.choices .el-switch { margin-left:auto }
.actions .el-button { margin:0 }
.phases,.filters { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:12px }
.phases button { display:flex; align-items:center; justify-content:space-between; padding:18px; cursor:pointer;
  border:1px solid var(--xh-border); background:var(--el-bg-color); border-radius:12px; color:inherit; font:inherit }
.phases strong { font-size:26px; line-height:1.2 }
.phases button:hover,.phases button[aria-pressed=true] { color:var(--xh-primary); border-color:currentColor; background:var(--el-color-primary-light-9) }
.filters { grid-template-columns:1.5fr .8fr 1fr 1fr; margin:16px 0 }
.filters label { display:grid; min-width:0; gap:6px; color:var(--xh-text-2); font-size:13px }
.line { display:grid; grid-template-columns:1.2fr .6fr .95fr 1.65fr 1fr 1.1fr .7fr; gap:10px;
  align-items:center; padding:14px 8px; border-bottom:1px solid var(--xh-border); overflow-wrap:anywhere; font-size:13px }
.line > * { min-width:0 }
.labels { background:var(--el-fill-color-light); padding-block:10px }
.labels,small { color:var(--xh-text-2) }
small { display:block; font-size:12px; margin:3px 0 }
a { color:var(--xh-primary); font-weight:600 }
.late { color:var(--el-color-danger) }
.soon,b { color:var(--el-color-warning-dark-2) }
@media(max-width:900px) {
  .filters,.phases { grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px }
  .phases button { padding:12px; flex-wrap:wrap }
}
@media(max-width:767px) {
  .stat-grid { grid-template-columns:repeat(2,minmax(0,1fr)) }
  .doc-status,.line > a,.person a { display:flex; align-items:center; min-height:44px }
  .head .el-select { width:100% }
  .line { grid-template-columns:1fr 1fr; border:1px solid var(--xh-border); border-radius:10px; padding:14px; margin-top:12px }
  .person,.progress { grid-column:1/-1 }
  .person { font-size:16px }
  .line > a { justify-self:end }
}
</style>
