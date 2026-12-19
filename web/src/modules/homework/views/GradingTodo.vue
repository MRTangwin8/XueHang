<script setup lang="ts">
/** 待批改：本人的作业提交、测验主观题、分配给本人的文书，集中在一页 */
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { fmtDateTime } from '@/utils/time'
import { homeworkApi, type TodoData } from '../api'

const { t } = useI18n()
const data = ref<TodoData | null>(null)
const loading = ref(false)
async function load() {
  loading.value = true
  try {
    data.value = await homeworkApi.todo()
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>

<template>
  <div v-loading="loading" class="page">
    <div class="page-card head">
      <div>
        <h2>{{ t('homework.todo.title') }}</h2>
        <div class="muted">{{ data ? t('homework.todo.summary', { n: data.total }) : '' }}</div>
      </div>
      <el-button icon="Refresh" @click="load">{{ t('common.refresh') }}</el-button>
    </div>

    <el-empty v-if="data && !data.total" :description="t('homework.todo.empty')" />

    <section v-if="data?.homework.length" class="page-card">
      <h3 class="page-title">{{ t('homework.todo.homework') }}</h3>
      <router-link v-for="h in data.homework" :key="h.id" :to="`/teacher/homework/${h.id}?filter=toGrade`" class="item">
        <div>
          <b>{{ h.title }}</b>
          <div class="muted small">{{ h.classGroupName ?? h.vipName }} · {{ t('homework.dueAt') }} {{ fmtDateTime(h.dueAt) }}</div>
        </div>
        <div class="right">
          <el-badge :value="h.counts?.toGrade" type="warning" />
          <div v-if="h.oldestAt" class="muted small">{{ t('homework.todo.oldest', { time: fmtDateTime(h.oldestAt) }) }}</div>
        </div>
      </router-link>
    </section>

    <section v-if="data?.quiz.length" class="page-card">
      <h3 class="page-title">{{ t('homework.todo.quiz') }}</h3>
      <router-link v-for="p in data.quiz" :key="p.id" :to="`/service/quiz/papers/${p.id}?tab=results`" class="item">
        <b>{{ p.title }}</b>
        <el-badge :value="p.count" type="warning" />
      </router-link>
    </section>

    <section v-if="data?.documents.length" class="page-card">
      <h3 class="page-title">{{ t('homework.todo.documents') }}</h3>
      <router-link v-for="d in data.documents" :key="d.id" to="/service/documents" class="item">
        <div>
          <b>{{ d.title }}</b>
          <div class="muted small">{{ d.studentName }}</div>
        </div>
        <span :class="['small', new Date(d.dueAt).getTime() < Date.now() ? 'danger' : 'muted']">{{ t('homework.todo.docDue', { time: fmtDateTime(d.dueAt) }) }}</span>
      </router-link>
    </section>
  </div>
</template>

<style scoped>
.page { display: flex; flex-direction: column; gap: 12px; }
.head { display: flex; justify-content: space-between; align-items: center; }
.head h2 { margin: 0 0 4px; font-size: 20px; }
.item { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 4px; border-bottom: 1px solid var(--el-border-color-lighter); color: inherit; text-decoration: none; }
.item:last-child { border-bottom: none; }
.item:hover { background: var(--el-fill-color-light); }
.right { text-align: right; }
.small { font-size: 12px; }
.danger { color: var(--el-color-danger); }
</style>
