<script setup lang="ts">
/**
 * 复制课程内容到其他班课（如 4 月生 → 10 月生）：选目标班和单元 → 预览课次对应 → 复制。
 * 复制出的单元都是草稿；文件共享；测验在目标班公开单元时才指派；作业可选复制为草稿。
 *   <CopyDialog v-model="show" :class-id="id" :units="units" @copied="(targetId) => …" />
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { fmtDate, fmtMonthDay, fmtTime } from '@/utils/time'
import { courseApi, type CopyPreview, type Unit } from '../api'

const { t } = useI18n()
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ classId: number; units: Unit[]; selected?: number[] }>()
const emit = defineEmits<{ copied: [targetId: number] }>()

const step = ref<1 | 2>(1)
const targets = ref<{ id: number; name: string; status: string; startDate: string | null }[]>([])
const targetId = ref<number | null>(null)
const unitIds = ref<number[]>([])
const copyHomework = ref(true)
const startSessionId = ref<number | null>(null)
const preview = ref<CopyPreview | null>(null)
const loading = ref(false)

watch(visible, async (v) => {
  if (!v) return
  step.value = 1
  preview.value = null
  startSessionId.value = null
  unitIds.value = props.selected?.length ? [...props.selected] : props.units.map((u) => u.id)
  targets.value = await courseApi.copyTargets(props.classId)
})
const allChecked = computed({
  get: () => unitIds.value.length === props.units.length,
  set: (v: boolean) => (unitIds.value = v ? props.units.map((u) => u.id) : []),
})
const sessionLabel = (s: { startAt: string }) => `${fmtMonthDay(s.startAt)} ${fmtTime(s.startAt)}`

async function loadPreview() {
  if (!targetId.value) return ElMessage.warning(t('course.copy.targetRequired'))
  if (!unitIds.value.length) return ElMessage.warning(t('course.copy.unitsRequired'))
  loading.value = true
  try {
    preview.value = await courseApi.copyPreview(props.classId, { targetId: targetId.value, unitIds: unitIds.value, startSessionId: startSessionId.value })
    startSessionId.value = preview.value.startSessionId
    step.value = 2
  } catch (err) {
    startSessionId.value = preview.value?.startSessionId ?? null
    throw err
  } finally {
    loading.value = false
  }
}

async function run() {
  if (!preview.value || loading.value) return
  loading.value = true
  try {
    const r = await courseApi.copy(props.classId, { targetId: targetId.value!, unitIds: unitIds.value, startSessionId: startSessionId.value, copyHomework: copyHomework.value, mapping: preview.value.mapping })
    let msg = t('course.copy.done', { units: r.units, homework: r.homework })
    if (r.homeworkSkipped || r.skippedQuizzes) msg += ' ' + t('course.copy.doneSkipped', { hw: r.homeworkSkipped, quiz: r.skippedQuizzes })
    ElMessage.success({ message: msg, duration: 5000 })
    visible.value = false
    emit('copied', targetId.value!)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" :title="t('course.copy.title')" width="680px" append-to-body>
    <template v-if="step === 1">
      <el-form label-position="top" @submit.prevent>
        <el-form-item :label="t('course.copy.target')" required>
          <el-select v-model="targetId" :disabled="loading" filterable @change="startSessionId = null" style="width: 100%" :placeholder="t('course.copy.targetPh')">
            <el-option v-for="g in targets" :key="g.id" :value="g.id" :label="g.name">
              <span>{{ g.name }}</span>
              <span class="muted opt-note">{{ g.status === 'FINISHED' ? t('course.list.finished') : fmtDate(g.startDate) }}</span>
            </el-option>
          </el-select>
        </el-form-item>
        <el-form-item :label="t('course.copy.units')" required>
          <div class="units">
            <el-checkbox v-model="allChecked" class="all">{{ t('common.all') }}（{{ unitIds.length }} / {{ units.length }}）</el-checkbox>
            <el-checkbox-group v-model="unitIds" class="unit-list">
              <el-checkbox v-for="u in units" :key="u.id" :value="u.id">
                {{ u.title }}<span v-if="u.session" class="muted small"> · {{ sessionLabel(u.session) }}</span>
              </el-checkbox>
            </el-checkbox-group>
          </div>
        </el-form-item>
        <el-form-item>
          <el-checkbox v-model="copyHomework">{{ t('course.copy.copyHomework') }}</el-checkbox>
          <div class="muted tip">{{ t('course.copy.rules') }}</div>
        </el-form-item>
      </el-form>
    </template>

    <template v-else-if="preview">
      <div class="start">
        <span>{{ t('course.copy.startFrom') }}</span>
        <el-select v-model="startSessionId" :disabled="loading" style="width: 220px" @change="loadPreview">
          <el-option v-for="s in preview.targetSessions" :key="s.id" :value="s.id" :label="sessionLabel(s)" :disabled="s.hasUnit" />
        </el-select>
        <span class="muted small">{{ t('course.copy.startTip') }}</span>
      </div>
      <el-table :data="preview.mapping" max-height="320" size="small">
        <el-table-column :label="t('course.copy.unit')" prop="title" min-width="180" />
        <el-table-column :label="t('course.copy.from')" width="150">
          <template #default="{ row }: any">{{ row.from ? sessionLabel({ startAt: row.from }) : '—' }}</template>
        </el-table-column>
        <el-table-column width="30"><template #default>→</template></el-table-column>
        <el-table-column :label="t('course.copy.to')" width="170">
          <template #default="{ row }: any">
            <template v-if="row.to">{{ sessionLabel(row.to) }}</template>
            <span v-else-if="row.from" class="warn">{{ t('course.copy.noSession') }}</span>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>
      </el-table>
      <div class="summary">{{ t('course.copy.summary', preview.counts) }}</div>
      <el-alert v-if="preview.closedQuizzes.length" type="warning" :closable="false" class="mt" :title="t('course.copy.closedQuizzes', { list: preview.closedQuizzes.join('、') })" />
      <el-alert v-if="preview.skippedQuizzes" type="info" :closable="false" class="mt" :title="t('course.copy.skippedQuizzes', { n: preview.skippedQuizzes })" />
      <div class="muted tip mt">{{ t('course.copy.afterTip') }}</div>
    </template>

    <template #footer>
      <template v-if="step === 1">
        <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="loading" @click="loadPreview">{{ t('course.copy.next') }}</el-button>
      </template>
      <template v-else>
        <el-button :disabled="loading" @click="step = 1; startSessionId = null">{{ t('common.back') }}</el-button>
        <el-button type="primary" :loading="loading" @click="run">{{ t('course.copy.submit') }}</el-button>
      </template>
    </template>
  </el-dialog>
</template>

<style scoped>
.units { width: 100%; border: 1px solid var(--el-border-color-lighter); border-radius: 8px; padding: 6px 12px; max-height: 260px; overflow: auto; }
.unit-list { display: flex; flex-direction: column; }
.all { font-weight: 600; }
.small { font-size: 12px; }
.tip { font-size: 12px; line-height: 1.6; width: 100%; }
.opt-note { float: right; font-size: 12px; margin-left: 12px; }
.start { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
.summary { margin-top: 10px; font-weight: 500; }
.mt { margin-top: 10px; }
.warn { color: var(--el-color-warning-dark-2); }
</style>
