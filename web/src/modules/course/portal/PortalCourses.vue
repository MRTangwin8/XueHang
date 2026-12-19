<script setup lang="ts">
/** 学生端 · 我的课程：本人所在、已有公开内容的班课；只有一个班课时直接进入 */
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { fmtDate } from '@/utils/time'
import PortalSurface from '@/modules/service/portal/components/PortalSurface.vue'
import { courseApi, type PortalClass } from '../api'

const { t } = useI18n()
const router = useRouter()
const rows = ref<PortalClass[]>([])
const loading = ref(false)
onMounted(async () => {
  loading.value = true
  try {
    rows.value = await courseApi.portalClasses()
  } finally {
    loading.value = false
  }
  if (rows.value.length === 1) router.replace({ path: `/portal/course/${rows.value[0]!.id}`, query: { only: '1' } })
})
</script>

<template>
  <div class="page">
    <PortalSurface>
      <div v-loading="loading" class="card-grid">
        <div v-for="c in rows" :key="c.id" class="page-card course-card" :style="{ '--c': c.color || 'var(--xh-primary)' }" @click="router.push(`/portal/course/${c.id}`)">
          <div class="row">
            <h4>{{ c.name }}</h4>
            <el-badge v-if="c.newCount" :value="t('course.portal.newCount', { n: c.newCount })" type="danger" class="badge" />
          </div>
          <div class="meta">
            <span v-if="c.teacherName">{{ c.teacherName }} · </span>{{ t('course.portal.units', { n: c.unitCount }) }}
            <el-tag v-if="c.status === 'FINISHED'" size="small" type="info" class="ml">{{ t('course.list.finished') }}</el-tag>
          </div>
          <div v-if="c.latest" class="meta latest">{{ t('course.portal.latest', { title: c.latest.title, date: fmtDate(c.latest.publishedAt) }) }}</div>
        </div>
      </div>
      <div v-if="!loading && !rows.length" class="page-card"><el-empty :description="t('course.portal.empty')" /></div>
    </PortalSurface>
  </div>
</template>

<style scoped>
.card-grid > .page-card { margin: 0; }
.course-card { cursor: pointer; border-left: 4px solid var(--c); }
.course-card:hover { border-color: var(--c); box-shadow: 0 2px 10px rgb(0 0 0 / 6%); }
.course-card h4 { margin: 0; font-size: 16px; }
.badge :deep(.el-badge__content) { position: static; transform: none; }
.latest { margin-top: 4px; }
.ml { margin-left: 6px; }
</style>
