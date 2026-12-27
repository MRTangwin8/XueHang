<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useIsMobile } from '@/utils/format'
import { books, pct, type Book } from '../api'
import Settings from '../components/Settings.vue'
import Items from '../components/Items.vue'
import Mark from '../components/Mark.vue'
import Adjustment from '../components/Adjustment.vue'

const { t } = useI18n()
const route = useRoute(), router = useRouter(), mobile = useIsMobile()
const book = ref<Book>(), settings = ref<InstanceType<typeof Settings>>(), adjustment = ref<InstanceType<typeof Adjustment>>()
const loading = ref(false), exporting = ref(false), publishing = ref(false)
const panels = ref<string[]>([])
const groups = computed(() => book.value?.settings.categories.map(c => ({ ...c, columns: book.value!.items.filter(i => i.categoryId === c.id) })) ?? [])
const sum = computed(() => +groups.value.reduce((n, c) => n + c.weight, 0).toFixed(6))
const error = ref('')
let version = 0
async function load() {
  const id = Number(route.params.id), v = ++version
  if (book.value?.group.id !== id) book.value = undefined
  error.value = ''; loading.value = true
  try {
    const data = await books.get(id)
    if (v === version) {
      if (!book.value || !book.value.created) panels.value = data.items.length ? [] : ['items']
      book.value = data
    }
  } catch (e: any) {
    if (v !== version) return
    const status = e?.response?.status
    error.value = status === 403 ? 'gradebook.denied' : status === 404 ? 'gradebook.missingBook' : 'academic.loadFailed'
    if (status === 403 || status === 404) book.value = undefined
  } finally { if (v === version) loading.value = false }
}
watch(() => route.params.id, load, { immediate: true })
async function publish() {
  const b = book.value!
  publishing.value = true
  try { await books.publish(b.group.id, !b.published); await load() } finally { publishing.value = false }
}
async function download() {
  exporting.value = true
  try { await books.export(book.value!.group) } catch { ElMessage.error(t('gradebook.exportFailed')) } finally { exporting.value = false }
}
function back() {
  router.push({ path: route.query.from === 'service' ? '/service/gradebook' : '/teacher/gradebook', query: { q: route.query.q } })
}
</script>

<template>
  <div v-loading="loading" class="page">
    <div class="page-head">
      <el-button link icon="ArrowLeft" @click="back">{{ t('common.back') }}</el-button>
      <h2>{{ book?.group.name }}</h2><span class="spacer" />
      <template v-if="book">
        <el-switch :model-value="book.published" :disabled="!book.created" :loading="publishing" :active-text="t('gradebook.publish')" @change="publish" />
        <el-button icon="Download" :loading="exporting" @click="download">{{ t('common.export') }}</el-button>
        <el-button type="primary" icon="Setting" @click="settings?.show()">{{ t('gradebook.settings') }}</el-button>
      </template>
    </div>
    <el-alert v-if="error" type="error" :title="t(error)" :closable="false">
      <el-button v-if="error === 'academic.loadFailed'" @click="load">{{ t('common.refresh') }}</el-button>
      <el-button v-else @click="back">{{ t('common.back') }} · {{ t('gradebook.title') }}</el-button>
    </el-alert>
    <template v-if="book">
      <Settings ref="settings" :book="book" @saved="load" />
      <Adjustment ref="adjustment" :book="book" @saved="load" />
      <div v-if="!book.created" class="page-card">
        <el-empty :description="t('gradebook.start')"><el-button type="primary" @click="settings?.show()">{{ t('gradebook.setup') }}</el-button></el-empty>
      </div>
      <template v-else>
        <div class="page-card">
          <div class="toolbar">
            <el-tag v-for="c in groups" :key="c.id" effect="plain">{{ c.name }} · {{ c.weight }}%</el-tag>
            <b>{{ t('gradebook.weightSum', { n: sum }) }}</b>
            <el-text v-if="sum !== 100" type="warning">{{ t(sum ? 'gradebook.relative' : 'gradebook.noWeight') }}</el-text>
          </div>
          <div class="muted">{{ t('gradebook.policy') }}：{{ t('gradebook.' + book.settings.missingPolicy) }} · {{ t('gradebook.basis') }}：{{ t('gradebook.' + book.settings.quizBasis) }}</div>
          <el-collapse v-model="panels">
            <el-collapse-item name="items" :title="t('gradebook.manage', { n: book.items.length })">
              <Items :book="book" @saved="load" />
            </el-collapse-item>
          </el-collapse>
        </div>
        <el-alert v-if="book.warnings.unpublished.length" type="warning" show-icon :closable="false" :title="t('gradebook.unpublished', { names: book.warnings.unpublished.join(', ') })" />
        <el-alert v-for="(w, i) in book.warnings.duplicates" :key="i" type="warning" show-icon :closable="false" :title="t('gradebook.duplicate', w)" />
        <el-alert v-if="book.warnings.ungraded" type="warning" show-icon :closable="false" :title="t('gradebook.pending', { n: book.warnings.ungraded })" />
        <el-alert v-if="book.warnings.hidden" type="info" show-icon :closable="false" :title="t('gradebook.hiddenHint', { n: book.warnings.hidden })" />
        <div class="page-card grid">
          <div class="toolbar"><h3 class="page-title">{{ t('gradebook.grid') }}</h3><el-text type="info">{{ t('gradebook.gridHint') }}</el-text></div>
          <el-table :data="book.rows" row-key="studentId" max-height="70vh" scrollbar-always-on>
            <el-table-column fixed :label="t('gradebook.student')" :width="mobile ? 110 : 158">
              <template #default="{ row }: any"><b>{{ row.name }}</b><div class="muted">{{ row.studentNo }}</div>
                <el-button link size="small" :type="row.adjusted ? 'warning' : 'primary'" @click="adjustment?.show(row.studentId)">{{ t(row.adjusted ? 'gradebook.adjusted' : 'gradebook.adjust') }}</el-button>
              </template>
            </el-table-column>
            <el-table-column v-for="(g, n) in groups" :key="g.id" :label="g.name + ' · ' + g.weight + '%'" align="center">
              <el-table-column v-for="item in g.columns" :key="item.id" :label="item.name + (item.visible ? '' : ' · ' + t('gradebook.hidden'))" :min-width="item.source === 'MANUAL' ? 194 : 155">
                <template #default="{ row }: any"><Mark :item="item" :student-id="row.studentId" :cell="row.cells[item.id]" :dropped="row.categories[n].dropped.includes(item.id)" :zero="book.settings.missingPolicy === 'zero'" @saved="load" /></template>
              </el-table-column>
              <el-table-column :label="t('gradebook.average')" width="105">
                <template #default="{ row }: any"><b>{{ pct(row.categories[n].average) }}</b></template>
              </el-table-column>
            </el-table-column>
            <el-table-column :label="t(book.warnings.hidden ? 'gradebook.all' : 'gradebook.total')" width="124">
              <template #default="{ row }: any"><b class="total">{{ pct(row.total) }}</b> {{ row.letter }}</template>
            </el-table-column>
            <el-table-column v-if="book.warnings.hidden" :label="t('gradebook.visible')" width="125">
              <template #default="{ row }: any">{{ pct(row.visibleTotal) }} {{ row.visibleLetter }}</template>
            </el-table-column>
          </el-table>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.page, .grid { min-width: 0; }
.page-head { flex-wrap: wrap; }
.page-head h2 { overflow-wrap: anywhere; }
.muted { font-size: 12px; }
.el-collapse { margin-top: 14px; border-bottom: 0; }
.total { color: var(--xh-primary); }
.page-title { margin: 0; }
</style>
