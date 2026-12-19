<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuth } from '@/stores/auth'
import { useDialogWidth } from '@/utils/format'
import { fmtDateTime } from '@/utils/time'
import { surveys, type Action, type Detail, type Row } from './api'
import Editor from './Editor.vue'
import Report from './Report.vue'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuth()
const width = useDialogWidth('760px')
const writable = computed(() => !auth.me?.readOnly)
const loading = ref(false)
const busy = ref(false)
const rows = ref<Row[]>([])
const page = computed(() => Math.max(1, Number(route.query.page) || 1))
const search = ref('')
const total = ref(0)
const selected = ref<Detail>()
const editing = ref(false)
const report = ref(false)
const link = computed(() => selected.value?.publicToken ? `${location.origin}/s/${selected.value.publicToken}` : '')
let revision = 0
async function load() {
  const current = ++revision
  loading.value = true
  try {
    const r = await surveys.list(page.value, String(route.query.q || ''))
    if (current !== revision) return
    if (!r.items.length && page.value > 1) return changePage(Math.max(1, Math.ceil(r.total / 20)))
    rows.value = r.items
    total.value = r.total
  } finally { if (current === revision) loading.value = false }
}
watch(() => route.query, () => { search.value = String(route.query.q || ''); load() }, { immediate: true })
function changePage(p: number) { router.replace({ query: { q: search.value.trim() || undefined, page: p > 1 ? p : undefined } }) }
async function show(r?: Row) {
  selected.value = r && await surveys.detail(r.id)
  if (!r || (r.status === 'DRAFT' && writable.value)) editing.value = true
  else report.value = true
}
async function saved() {
  editing.value = false
  if (!selected.value && (page.value !== 1 || route.query.q)) await router.replace({ query: {} })
  else await load()
}
async function act(r: Row, action: Action | 'delete') {
  if (busy.value) return
  const message = action === 'delete' ? t('common.confirmDelete', { name: r.title }) : t('survey.confirm.' + action)
  if (!await ElMessageBox.confirm(message, r.title, { type: 'warning' }).catch(() => false)) return
  busy.value = true
  try {
    if (action === 'delete') {
      await surveys.remove(r.id)
      ElMessage.success(t('common.deleted'))
    } else {
      const { notified } = await surveys.act(r.id, action)
      ElMessage.success(notified || action === 'sync' ? t('survey.notified', { n: notified }) : t('common.operationSuccess'))
      if (action === 'publish' && r.kind === 'PUBLIC') {
        selected.value = await surveys.detail(r.id)
        report.value = true
      }
    }
    await load()
  } finally { busy.value = false }
}
async function copy() {
  try { await navigator.clipboard.writeText(link.value); ElMessage.success(t('quiz.detail.copied')) }
  catch { ElMessage.info(link.value) }
}
</script>

<template>
  <div class="page">
    <section class="page-card" v-loading="loading || busy">
      <div class="toolbar">
        <el-input v-model="search" clearable maxlength="120" :placeholder="t('survey.title')" @clear="changePage(1)" @keyup.enter="changePage(1)" />
        <el-button icon="Search" @click="changePage(1)">{{ t('common.search') }}</el-button>
        <span class="spacer" />
        <el-button v-if="writable" type="primary" icon="Plus" @click="show()">{{ t('survey.create') }}</el-button>
      </div>
      <el-empty v-if="!rows.length && !loading" :description="t('common.noData')" />
      <article v-for="r in rows" :key="r.id">
        <div class="info">
          <div class="badges">
            <el-tag size="small" :type="r.status === 'OPEN' ? 'success' : r.status === 'DRAFT' ? 'warning' : 'info'">{{ t('survey.status.' + r.status) }}</el-tag>
            <span>{{ t('survey.kind.' + r.kind) }}</span>
            <span v-if="r.anonymous">· {{ t('survey.anonymous') }}</span>
          </div>
          <h3>{{ r.title }}</h3>
          <div v-if="r.openAt || r.closeAt" class="meta">{{ fmtDateTime(r.openAt) || '—' }} – {{ fmtDateTime(r.closeAt) || '—' }}</div>
        </div>
        <div class="numbers" v-if="r.status !== 'DRAFT'">
          <span>{{ t('survey.responses', { n: r._count.responses }) }}<template v-if="r._count.recipients"> / {{ r._count.recipients }}</template></span>
          <el-progress v-if="r._count.recipients" :percentage="Math.round(100 * r._count.responses / r._count.recipients)" :show-text="false" />
        </div>
        <div class="actions">
          <el-button link type="primary" @click="show(r)">{{ t(r.status !== 'DRAFT' ? 'survey.report' : writable ? 'common.edit' : 'common.detail') }}</el-button>
          <template v-if="writable">
            <el-button v-if="r.status === 'DRAFT'" type="primary" plain @click="act(r, 'publish')">{{ t('quiz.detail.publish') }}</el-button>
            <template v-if="r.status === 'OPEN' && r.kind !== 'PUBLIC'">
              <el-button link type="primary" @click="act(r, 'sync')">{{ t('survey.sync') }}</el-button>
              <el-button link type="primary" @click="act(r, 'remind')">{{ t('survey.remind') }}</el-button>
            </template>
            <el-button v-if="r.status === 'OPEN' || r.status === 'WAITING'" link type="warning" @click="act(r, 'close')">{{ t('survey.close') }}</el-button>
            <el-button v-if="r.status === 'DRAFT' || r.status === 'CLOSED'" link type="danger" @click="act(r, 'delete')">{{ t('common.delete') }}</el-button>
          </template>
        </div>
      </article>
      <div class="pager"><el-pagination :current-page="page" layout="total, prev, pager, next" :total="total" :page-size="20" @current-change="changePage" /></div>
    </section>
    <el-dialog v-model="editing" :width="width" :title="selected ? t('common.edit') : t('survey.create')" destroy-on-close :close-on-click-modal="false" top="5vh">
      <Editor :existing="selected" @cancel="editing = false" @saved="saved" />
    </el-dialog>
    <el-dialog v-model="report" :width="width" :title="selected?.title" destroy-on-close top="5vh">
      <template v-if="selected">
        <p v-if="selected.description" class="description">{{ selected.description }}</p>
        <el-input v-if="link && selected.status !== 'CLOSED'" :model-value="link" readonly>
          <template #append><el-button icon="CopyDocument" @click="copy">{{ t('quiz.detail.copy') }}</el-button></template>
        </el-input>
        <Report :detail="selected" />
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
article { display: flex; gap: 14px 26px; flex-wrap: wrap; align-items: center; border-top: 1px solid var(--xh-border); padding: 18px 0; }
.info { flex: 1 1 235px; overflow-wrap: anywhere; }
.badges, .actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.badges, .meta { font-size: 13px; color: var(--xh-text-2); }
h3 { margin: 8px 0 4px; font-size: 16px; }
.numbers { min-width: 116px; color: var(--xh-primary); font-weight: 600; }
.el-progress { margin-top: 8px; }
.actions .el-button { margin: 0; min-height: 34px; }
.description { margin-top: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
