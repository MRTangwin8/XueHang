<script setup lang="ts">
/**
 * 课次详情里的「作业」：这节课布置的作业（提交情况、待批改数），以及「布置作业」。
 *   <SessionHomework :session-id="s.id" :start-at="s.startAt" />
 */
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { tz, fmtDateTime, toApi } from '@/utils/time'
import { homeworkApi, type Assignment } from '../api'
import AssignmentDialog from './AssignmentDialog.vue'

const { t } = useI18n()
const router = useRouter()
const props = defineProps<{ sessionId: number; startAt: string; primary?: boolean }>()
const emit = defineEmits<{ available: [value: boolean] }>()
const items = ref<Assignment[]>([])
const canCreate = ref(false)
const loading = ref(false)
const dialog = ref(false)

const failed = ref(false)
let request = 0
async function load() {
  const seq = ++request
  failed.value = false
  loading.value = true
  try {
    const r = await homeworkApi.ofSession(props.sessionId)
    if (seq !== request) return
    items.value = r.items
    canCreate.value = r.canCreate
    emit('available', r.canCreate && !r.items.length)
  } catch {
    if (seq !== request) return
    failed.value = true
    items.value = []
    canCreate.value = false
    emit('available', false)
  } finally {
    if (seq === request) loading.value = false
  }
}
watch(() => props.sessionId, load, { immediate: true })

/** 默认截止：下周同一时间（下节课前）；那时已经过了就一周后的 23:59 */
function defaultDue(): Date | null {
  const next = tz(props.startAt).add(7, 'day')
  const due = new Date(toApi(next.format('YYYY-MM-DD'), next.format('HH:mm')))
  return due > new Date() ? due : null
}
const go = (id: number) => router.push(`/teacher/homework/${id}`)
</script>

<template>
  <div v-if="failed || items.length || canCreate" v-loading="loading" class="hw">
    <div class="hw-head">
      <h4>{{ t('schedule.sessionTasks') }}</h4>
      <span class="spacer" />
      <el-button v-if="canCreate" :link="!primary" type="primary" icon="Plus" @click="dialog = true">{{ t('homework.form.newTitle') }}</el-button>
    </div>
    <div v-if="failed">{{ t('schedule.loadFailed') }} <el-button link @click="load">{{ t('common.refresh') }}</el-button></div>
    <div v-else-if="canCreate" class="muted small">{{ t('schedule.taskHint') }}</div>
    <div v-for="a in items" :key="a.id" class="hw-item" @click="go(a.id)">
      <div class="hw-title">
        <b>{{ a.title }}</b>
        <el-tag v-if="a.status !== 'PUBLISHED'" size="small" type="info">{{ t(`homework.status.${a.status}`) }}</el-tag>
      </div>
      <div class="muted small">
        {{ t('homework.dueAt') }} {{ fmtDateTime(a.dueAt) }}
        <template v-if="a.status !== 'DRAFT'"> · {{ t('homework.counts.submitted') }} {{ a.counts?.submitted ?? 0 }}/{{ a.counts?.total ?? 0 }}</template>
        <el-tag v-if="a.counts?.toGrade" size="small" type="warning" effect="dark" class="ml">{{ t('homework.counts.toGrade') }} {{ a.counts.toGrade }}</el-tag>
      </div>
    </div>
    <AssignmentDialog v-model="dialog" :session-id="sessionId" :default-due="defaultDue()" @saved="load" />
  </div>
</template>

<style scoped>
.hw { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--xh-border, var(--el-border-color-lighter)); }
.hw-head { display: flex; align-items: center; }
.hw-head .el-button { min-height: 44px; white-space: normal; }
.hw-head h4 { margin: 0; }
.spacer { flex: 1; }
.hw-item { padding: 8px 10px; margin-top: 8px; border-radius: 8px; border: 1px solid var(--el-border-color-lighter); cursor: pointer; }
.hw-item:hover { border-color: var(--el-color-primary-light-5); background: var(--el-fill-color-light); }
.hw-title { display: flex; align-items: center; gap: 6px; }
.small { font-size: 12px; margin-top: 2px; }
.ml { margin-left: 4px; }
</style>
