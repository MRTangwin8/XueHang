<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useDialogWidth } from '@/utils/format'
import { fmtDateTime } from '@/utils/time'
import { applications, title, stepName, states, colors, type RequestRow, type Detail, type Available } from '../api'
import Apply from '../components/Apply.vue'
import RequestDetail from '../components/Detail.vue'

const { t } = useI18n()
const props = withDefaults(defineProps<{ portal?: boolean }>(), { portal: false })
const route = useRoute()
const router = useRouter()
const width = useDialogWidth('620px')
const available = ref<Available[]>()
const selected = ref<Available>()
const current = ref<Detail>()
const loading = ref(false)
const failed = ref(false)
const loadingTypes = ref(false)
const list = ref<RequestRow[]>([])
const total = ref(0)
const todo = ref(0)
const creating = ref(false)
const search = ref('')
const status = ref<string>()
const pending = computed(() => !props.portal && route.query.pending === '1')
const page = computed(() => Math.max(1, Number(route.query.page) || 1))
const show = computed({ get: () => !!route.query.id, set: open => { if (!open) view() } })
const inPage = () => route.meta.title === (props.portal ? 'application.menu.portal' : 'application.menu.manage')
let revision = 0
let detailVersion = 0
let typeVersion = 0
async function load() {
  if (!inPage()) return
  const rev = ++revision
  loading.value = true
  failed.value = false
  search.value = String(route.query.q || '')
  status.value = String(route.query.status || '') || undefined
  try {
    const r = await applications.list(props.portal, { page: page.value, status: status.value, q: search.value || undefined, pending: pending.value ? 1 : undefined })
    if (rev !== revision) return
    if (!r.items.length && page.value > 1) return change(Math.max(1, Math.ceil(r.total / 20)), pending.value, route.query.id)
    list.value = r.items
    total.value = r.total
    todo.value = r.todo
  } catch {
    if (rev === revision) { failed.value = true; list.value = []; total.value = 0; todo.value = 0 }
  } finally { if (rev === revision) loading.value = false }
}
async function loadDetail() {
  const rev = ++detailVersion
  current.value = undefined
  if (!route.query.id || !inPage()) return
  try {
    const row = await applications.detail(props.portal, Number(route.query.id))
    if (rev === detailVersion) current.value = row
  } catch { if (rev === detailVersion && inPage()) view() }
}
function change(p = 1, onlyPending = pending.value, id?: typeof route.query.id) {
  router.replace({ query: { id, q: search.value.trim() || undefined, status: onlyPending ? undefined : status.value || undefined,
    pending: onlyPending ? '1' : undefined, page: p > 1 ? p : undefined } })
}
function filter(mode: string) {
  status.value = mode === 'approved' ? 'APPROVED' : undefined
  change(1, mode === 'pending')
}
function view(id?: number) { router.replace({ query: { ...route.query, id } }) }
function changed(id: number) {
  creating.value = false
  if (Number(route.query.id) === id) loadDetail()
  else view(id)
  load()
}
async function types() {
  const rev = ++typeVersion
  loadingTypes.value = true
  const result = await applications.available().catch(() => undefined)
  if (rev === typeVersion) { available.value = result; loadingTypes.value = false }
}
onMounted(() => { if (props.portal) types() })
watch([page, pending, () => route.query.status, () => route.query.q], load, { immediate: true })
watch(() => route.query.id, loadDetail, { immediate: true })
</script>

<template>
  <div class="page requests">
    <section v-if="portal" v-loading="loadingTypes" class="page-card">
      <h3 class="page-title">{{ t('application.available') }}</h3>
      <p v-if="available?.some(r => r.preset === 'ABSENCE')" class="muted">{{ t('application.absenceHint') }}</p>
      <el-button v-if="!available" :disabled="loadingTypes" @click="types">{{ t(loadingTypes ? 'common.loading' : 'service.text.couldNotLoadTheListPleaseTryAgain') }}</el-button>
      <el-empty v-else-if="!available.length" :description="t('application.noTypes')" :image-size="54" />
      <div v-else class="cards">
        <div v-for="r in available" :key="r.id" class="option">
          <strong>{{ title(r) }}</strong>
          <p v-if="r.preset === 'CERTIFICATE'">{{ t('application.certKinds') }}</p>
          <p v-if="r.description">{{ r.description }}</p>
          <div class="actions">
            <span class="muted">{{ t('application.flow.' + r.flow) }}<template v-if="r.needFile"> · {{ t('application.needFile') }}</template></span>
            <el-button type="primary" plain @click="selected = r; creating = true">{{ t('application.apply') }}</el-button>
          </div>
        </div>
      </div>
    </section>
    <section v-loading="loading" class="page-card">
      <div class="toolbar" :class="{ 'my-filters': portal }">
        <h3 v-if="portal" class="page-title">{{ t('application.mine') }}</h3>
        <template v-else>
          <el-radio-group :model-value="pending ? 'pending' : status === 'APPROVED' ? 'approved' : !status ? 'all' : ''" @change="filter(String($event))">
            <el-radio-button value="all">{{ t('common.all') }}</el-radio-button>
            <el-radio-button value="pending">{{ t('application.pending') }} ({{ todo }})</el-radio-button>
            <el-radio-button value="approved">{{ t('application.status.APPROVED') }}</el-radio-button>
          </el-radio-group>
          <el-input v-model="search" clearable maxlength="100" :placeholder="t('application.search')" @keyup.enter="change()" @clear="change()" />
        </template>
        <el-select v-model="status" clearable :disabled="pending" :placeholder="t('common.status')" @change="change()">
          <el-option v-for="s in states" :key="s" :label="t('application.status.' + s)" :value="s" />
        </el-select>
        <el-button v-if="!portal" icon="Search" @click="change()">{{ t('common.search') }}</el-button>
        <el-button icon="Refresh" :aria-label="t('common.refresh')" @click="load(); if (portal) types()" />
      </div>
      <el-button v-if="failed" @click="load">{{ t('service.text.couldNotLoadRequestsRefreshToTryAgain') }}</el-button>
      <el-empty v-else-if="!list.length && !loading" :description="t('application.empty')" />
      <article v-for="r in list" :key="r.id">
        <div class="meta">
          <strong>{{ title(r) }}</strong>
          <b v-if="!portal">{{ r.student.name }} · {{ r.student.studentNo }}</b>
          <div class="muted">{{ t('application.submittedAt') }} · {{ fmtDateTime(r.submittedAt) }}</div>
        </div>
        <div class="actions">
          <el-tag :type="colors[r.status]">{{ t('application.status.' + r.status) }}</el-tag>
          <span v-if="r.status === 'SUBMITTED'">{{ stepName(r.step) }}</span>
          <el-button link type="primary" @click="view(r.id)">{{ t(r.canReview ? 'application.review' : 'common.detail') }}</el-button>
          <el-button v-if="r.canIssue" type="primary" @click="router.push({ path: '/academic/certificates', query: { applicationId: r.id } })">{{ t('application.issue') }}</el-button>
        </div>
      </article>
      <div class="pager"><el-pagination v-if="total > 20" layout="prev, pager, next" :pager-count="5" :current-page="page" :total="total" :page-size="20" @current-change="change($event)" /></div>
    </section>
    <el-dialog v-model="creating" :title="selected && title(selected)" :width="width" destroy-on-close :close-on-click-modal="false" top="5vh">
      <Apply v-if="selected" :type="selected" @cancel="creating = false" @saved="changed" />
    </el-dialog>
    <el-dialog v-model="show" :title="current && title(current)" :width="width" destroy-on-close :close-on-click-modal="false" top="5vh">
      <RequestDetail v-if="current" :row="current" :portal="portal" @changed="changed" />
      <p v-else>{{ t('common.loading') }}</p>
    </el-dialog>
  </div>
</template>

<style scoped>
.requests { overflow-wrap: anywhere; }
.page-card + .page-card { margin-top: 16px; }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 12px; margin-top: 14px; }
.option { display: flex; flex-direction: column; border: 1px solid var(--xh-border); padding: 14px; gap: 12px; border-radius: 10px; }
.option p { margin: 0; color: var(--xh-text-2); white-space: pre-wrap; max-height: 7em; overflow: auto; line-height: 1.7; }
article, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
article { padding: 15px 0; border-top: 1px solid var(--xh-border); }
.meta { flex: 1 1 230px; line-height: 1.9; }
.meta b { margin-left: 12px; font-weight: 400; }
.option .actions { justify-content: space-between; margin-top: auto; }
.actions, .muted { font-size: 13px; }
.toolbar .el-select, .toolbar .el-input { max-width: 200px; }
.my-filters .page-title { margin: 0; }
@media(max-width:767px) {
  .my-filters .el-select { flex: 1 1 0; min-width: 0; max-width: none; }
  .my-filters .el-button { flex: none; min-width: 44px; min-height: 44px; }
}
@media(max-width:767px) { .actions .el-button { margin:0; min-height:44px } .el-radio-group { gap:6px; flex-wrap:wrap } }
</style>
