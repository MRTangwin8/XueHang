<script setup lang="ts">
/** 学生端 · 缺席补课详情：课程单元链接、课堂记录、作业链接、补课说明与录像链接、完成补课按钮 */
import { computed, watch, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import DictTag from '@/components/DictTag.vue'
import PortalSurface from '@/modules/service/portal/components/PortalSurface.vue'
import { fmtDateTime, fmtMonthDay, fmtTime } from '@/utils/time'
import { makeupApi, type PortalMakeupDetail } from '../api'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const sessionId = computed(() => Number(route.params.sessionId))

const data = ref<PortalMakeupDetail | null>(null)
const loading = ref(false)
const missing = ref(false)
const submitting = ref(false)

let sequence = 0
async function load(id: number) {
  const seq = ++sequence
  data.value = null
  loading.value = true
  missing.value = false
  try {
    const detail = await makeupApi.portalDetail(id)
    if (seq === sequence) data.value = detail
  } catch {
    if (seq !== sequence) return
    missing.value = true
  } finally {
    if (seq === sequence) loading.value = false
  }
}

async function markDone() {
  if (!data.value || data.value.sessionId !== sessionId.value || data.value.done || submitting.value) return
  submitting.value = true
  try {
    const detail = data.value
    const r = await makeupApi.markDone(detail.sessionId)
    if (data.value !== detail) return
    data.value.done = true
    data.value.doneAt = r.doneAt
    ElMessage.success(t('makeup.portal.doneSuccess'))
  } finally {
    submitting.value = false
  }
}

watch(sessionId, load, { immediate: true })
</script>

<template>
  <div class="page">
    <PortalSurface>
      <el-button link icon="ArrowLeft" class="back" @click="router.push({ path: '/portal/makeup', query: route.query.all === '1' ? { all: '1' } : {} })">{{ t('makeup.portal.back') }}</el-button>

      <div v-loading="loading" class="stack">
        <div v-if="missing && !loading" class="page-card">
          <div>{{ t('makeup.loadFailed') }} <el-button @click="load(sessionId)">{{ t('common.refresh') }}</el-button></div>
        </div>

        <template v-else-if="data">
          <!-- 头部信息 -->
          <div class="page-card head">
            <div class="row">
              <h2 class="title">{{ data.title }}</h2>
              <div class="tags">
                <DictTag dict="attendanceStatuses" :value="data.attendanceStatus" />
                <el-tag :type="data.done ? 'success' : 'warning'" disable-transitions>
                  {{ data.done ? t('makeup.portal.doneTag') : t('makeup.portal.todoTag') }}
                </el-tag>
              </div>
            </div>
            <div class="meta">
              <template v-if="data.className && data.className.trim() !== data.title.trim()">{{ data.className }} · </template>
              {{ fmtMonthDay(data.startAt) }} {{ fmtTime(data.startAt) }}–{{ fmtTime(data.endAt) }}
              <template v-if="data.teacherName"> · {{ data.teacherName }}</template>
            </div>
          </div>

          <!-- 老师补课说明 & 录像链接 -->
          <div v-if="data.note || data.links.length" class="page-card">
            <template v-if="data.note">
              <h3 class="page-title">{{ t('makeup.portal.noteTitle') }}</h3>
              <p class="preserve body-text">{{ data.note }}</p>
            </template>
            <template v-if="data.links.length">
              <h3 class="page-title" :class="{ mt: !!data.note }">{{ t('makeup.portal.linksTitle') }}</h3>
              <div class="link-cards">
                <a v-for="(l, i) in data.links" :key="i" :href="l.url" target="_blank" rel="noopener" class="ext-link">
                  <el-icon><Link /></el-icon>
                  <span class="grow">{{ l.title }}</span>
                  <el-icon><TopRight /></el-icon>
                </a>
              </div>
            </template>
          </div>

          <!-- 课程单元（仅跳转链接） -->
          <div v-if="data.units.length" class="page-card">
            <h3 class="page-title">{{ t('makeup.portal.unitsTitle') }}</h3>
            <router-link v-for="u in data.units" :key="u.id" :to="u.link" class="list-link row-item">
              <span class="grow">{{ u.title }}</span>
              <span class="accent">{{ t('makeup.portal.goCourse') }}</span>
            </router-link>
          </div>

          <!-- 课堂记录 -->
          <div v-if="data.record" class="page-card">
            <h3 class="page-title">{{ t('makeup.portal.recordTitle') }}</h3>
            <div v-if="data.record.content" class="rec-block">
              <div class="rec-label">{{ t('makeup.portal.lessonContent') }}</div>
              <p class="preserve body-text">{{ data.record.content }}</p>
            </div>
            <div v-if="data.record.homework" class="rec-block">
              <div class="rec-label">{{ t('makeup.portal.lessonHomework') }}</div>
              <p class="preserve body-text">{{ data.record.homework }}</p>
            </div>
          </div>

          <!-- 本节课作业 -->
          <div v-if="data.assignments.length" class="page-card">
            <h3 class="page-title">{{ t('makeup.portal.assignmentsTitle') }}</h3>
            <router-link v-for="a in data.assignments" :key="a.id" :to="a.link" class="list-link row-item">
              <div class="grow">
                <div class="asg-title">{{ a.title }}</div>
                <div class="meta">{{ t('makeup.portal.dueAt') }} {{ fmtDateTime(a.dueAt) }}</div>
              </div>
              <span class="accent">{{ t('makeup.portal.goHomework') }}</span>
            </router-link>
          </div>

          <!-- 完成补课 -->
          <div class="page-card done-box">
            <div v-if="data.done" class="done-info">
              <el-tag type="success" size="large" disable-transitions>{{ t('makeup.portal.doneTag') }}</el-tag>
              <el-button @click="router.push('/portal/makeup')">{{ t('makeup.backTodo') }}</el-button>
              <span v-if="data.doneAt" class="meta">{{ t('makeup.portal.doneAt', { time: fmtDateTime(data.doneAt) }) }}</span>
            </div>
            <el-button v-else type="primary" size="large" icon="Check" :loading="submitting" class="submit-button" @click="markDone">
              {{ t('makeup.portal.markDone') }}
            </el-button>
            <div class="meta hint">{{ t('makeup.portal.doneHint') }}</div>
          </div>
        </template>
      </div>
    </PortalSurface>
  </div>
</template>

<style scoped>
.back { margin-bottom: 8px; }
.stack > .page-card { margin: 0; }
.title { margin: 0; font-size: 20px; }
.tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.body-text { margin: 8px 0 0; line-height: 1.8; }
.mt { margin-top: 16px; }
.link-cards { display: grid; gap: 8px; margin-top: 8px; }
.ext-link { display: flex; align-items: center; gap: 8px; padding: 12px 14px; border: 1px solid var(--xh-border); border-radius: 10px; background: #f8fafc; color: var(--xh-primary); }
.ext-link:hover { border-color: var(--xh-primary); background: var(--xh-primary-soft); }
.grow { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.row-item { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.row-item:last-child { border-bottom: none; }
.rec-block { margin-top: 10px; }
.rec-label { font-size: 12px; color: var(--xh-text-2); font-weight: 600; }
.asg-title { font-weight: 600; color: var(--xh-text); }
.done-box { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }
.done-info { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.hint { font-size: 12px; }
</style>
