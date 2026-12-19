<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useIsMobile } from '@/utils/format'
import { books, type ClassRow } from '../api'

const { t } = useI18n()
const route = useRoute(), router = useRouter(), mobile = useIsMobile()
const list = ref<ClassRow[]>([]), loading = ref(true)
const q = computed({ get: () => String(route.query.q ?? ''), set: q => { router.replace({ query: { q: q || undefined } }) } })
const filtered = computed(() => list.value.filter(r => [r.name, r.teacherName, r.campusName].some(s => s?.toLowerCase().includes(q.value.trim().toLowerCase()))))
const open = (r: ClassRow) => router.push({ path: '/teacher/gradebook/' + r.id, query: { ...route.query, from: route.path.startsWith('/service') ? 'service' : undefined } })
onMounted(async () => { try { list.value = await books.classes() } finally { loading.value = false } })
</script>

<template>
  <div class="page">
    <div class="page-card">
      <div class="toolbar"><el-input v-model="q" clearable prefix-icon="Search" :placeholder="t('gradebook.search')" style="max-width: 340px" /></div>
      <el-table v-loading="loading" :data="filtered" @row-click="open">
        <el-table-column :label="t('gradebook.group')" min-width="145">
          <template #default="{ row }: any">
            <el-button link type="primary" @click.stop="open(row)">{{ row.name }}</el-button>
            <el-tag v-if="row.status === 'FINISHED'" size="small" type="info">{{ t('gradebook.finished') }}</el-tag>
            <div class="muted">{{ row.campusName }} · {{ row.teacherName || '—' }}</div>
          </template>
        </el-table-column>
        <el-table-column v-if="!mobile" :label="t('gradebook.items')" prop="itemCount" width="120" />
        <el-table-column :label="t('common.status')" width="118">
          <template #default="{ row }: any"><el-tag :type="row.published ? 'success' : 'info'">{{ t('gradebook.' + (!row.created ? 'new' : row.published ? 'published' : 'draft')) }}</el-tag></template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<style scoped>
.muted { font-size: 12px; }
:deep(.el-table__row) { cursor: pointer; }
</style>
