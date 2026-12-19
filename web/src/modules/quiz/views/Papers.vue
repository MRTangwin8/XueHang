<script setup lang="ts">
/** 测验列表：新建、按状态筛选，点行进入详情（题目 / 设置 / 指派 / 公开链接 / 成绩） */
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuth } from '@/stores/auth'
import { useDialogWidth } from '@/utils/format'
import { fmtDateTime } from '@/utils/time'
import { quizApi, type PaperRow } from '../api'

const { t } = useI18n()
const router = useRouter()
const auth = useAuth()
const canManage = computed(() => auth.can('quiz.manage'))
const dlgWidth = useDialogWidth('420px')

const filters = reactive({ q: '', status: '' })
const rows = ref<PaperRow[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
async function load() {
  loading.value = true
  try {
    const r = await quizApi.papers({ q: filters.q || undefined, status: filters.status || undefined, page: page.value, pageSize: 20 })
    rows.value = r.items
    total.value = r.total
  } finally {
    loading.value = false
  }
}
function search() {
  page.value = 1
  load()
}
const statusType = (s: string) => (s === 'PUBLISHED' ? 'success' : s === 'CLOSED' ? 'info' : 'warning')

const createOpen = ref(false)
const newTitle = ref('')
async function create() {
  if (!newTitle.value.trim()) return ElMessage.warning(t('quiz.papers.needTitle'))
  const p = await quizApi.createPaper({ title: newTitle.value.trim() })
  createOpen.value = false
  router.push(`/service/quiz/papers/${p.id}`)
}
onMounted(load)
</script>

<template>
  <div class="page">
    <div class="page-card">
      <div class="toolbar">
        <el-input v-model="filters.q" :placeholder="t('quiz.papers.searchPh')" clearable style="width: 200px" @keyup.enter="search" />
        <el-select v-model="filters.status" clearable :placeholder="t('quiz.papers.status')" style="width: 120px" @change="search">
          <el-option v-for="s in ['DRAFT', 'PUBLISHED', 'CLOSED']" :key="s" :value="s" :label="t(`quiz.status.${s}`)" />
        </el-select>
        <el-button type="primary" icon="Search" @click="search">{{ t('common.search') }}</el-button>
        <span class="spacer" />
        <el-button v-if="canManage" type="primary" icon="Plus" @click="newTitle = ''; createOpen = true">{{ t('quiz.papers.create') }}</el-button>
      </div>
      <el-table v-loading="loading" :data="rows" class="click-rows" @row-click="(r: PaperRow) => router.push(`/service/quiz/papers/${r.id}`)">
        <el-table-column :label="t('quiz.papers.name')" min-width="200">
          <template #default="{ row }: any">
            <b>{{ row.title }}</b>
            <el-tag :type="statusType(row.status)" size="small" effect="plain" disable-transitions class="ml">{{ t(`quiz.status.${row.status}`) }}</el-tag>
            <el-tag v-if="row.hasPublicLink" size="small" type="primary" effect="plain" disable-transitions class="ml"><el-icon><Link /></el-icon> {{ t('quiz.papers.public') }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column :label="t('quiz.papers.items')" width="90" align="center" prop="itemCount" />
        <el-table-column :label="t('quiz.papers.assigned')" width="110" align="center">
          <template #default="{ row }: any">{{ row.assignAll ? t('quiz.papers.allStudents') : row.targetCount || '—' }}</template>
        </el-table-column>
        <el-table-column :label="t('quiz.papers.submitted')" width="100" align="center" prop="submittedCount" />
        <el-table-column :label="t('quiz.papers.window')" min-width="200">
          <template #default="{ row }: any">
            <span v-if="row.openAt || row.closeAt" class="muted">{{ row.openAt ? fmtDateTime(row.openAt) : '…' }} ~ {{ row.closeAt ? fmtDateTime(row.closeAt) : '…' }}</span>
            <span v-else class="muted">{{ t('quiz.papers.anytime') }}</span>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-if="!rows.length && !loading" :description="t('quiz.papers.empty')" />
      <el-pagination v-if="total > 20" v-model:current-page="page" :page-size="20" :total="total" layout="total, prev, pager, next" class="pager" @current-change="load" />
    </div>

    <el-dialog v-model="createOpen" :title="t('quiz.papers.create')" :width="dlgWidth">
      <el-input v-model="newTitle" maxlength="100" :placeholder="t('quiz.papers.namePh')" @keyup.enter="create" />
      <template #footer>
        <el-button @click="createOpen = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" @click="create">{{ t('quiz.papers.createGo') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.ml { margin-left: 6px; }
.pager { margin-top: 14px; justify-content: flex-end; }
</style>
