<script setup lang="ts">
/**
 * 从课次生成单元：勾选还没有单元的课次，每节课一个单元（草稿）。课次上已布置的作业放进「复习」。
 *   <GenerateDialog v-model="show" :class-id="id" @saved="reload" />
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type TableInstance } from 'element-plus'
import { fmtMonthDay, fmtTime } from '@/utils/time'
import { courseApi, type SessionRow } from '../api'

const { t } = useI18n()
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ classId: number }>()
const emit = defineEmits<{ saved: [] }>()

const sessions = ref<SessionRow[]>([])
const picked = ref<SessionRow[]>([])
const tpl = ref('')
const loading = ref(false)
const saving = ref(false)
const table = ref<TableInstance>()

watch(visible, async (v) => {
  if (!v) return
  tpl.value = t('course.gen.titleTpl', { n: '{n}' })
  loading.value = true
  try {
    sessions.value = await courseApi.sessions(props.classId)
  } finally {
    loading.value = false
  }
  // 默认勾选今天以后还没有单元的课次
  const now = Date.now()
  setTimeout(() => {
    for (const s of sessions.value) if (!s.unit && new Date(s.endAt).getTime() >= now) table.value?.toggleRowSelection(s, true)
  })
})
const free = computed(() => sessions.value.filter((s) => !s.unit).length)
const titleOf = (s: SessionRow) => (tpl.value.trim() || '{n}').replaceAll('{n}', String(s.no))

async function save() {
  if (!picked.value.length) return ElMessage.warning(t('course.gen.pickRequired'))
  saving.value = true
  try {
    const r = await courseApi.generate(props.classId, picked.value.map((s) => ({ sessionId: s.id, title: titleOf(s).slice(0, 100) })))
    ElMessage.success(t('course.gen.done', { n: r.created }))
    visible.value = false
    emit('saved')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" :title="t('course.gen.title')" width="640px" append-to-body>
    <div class="muted tip">{{ t('course.gen.tip') }}</div>
    <div class="tpl">
      <span>{{ t('course.gen.titleLabel') }}</span>
      <el-input v-model="tpl" maxlength="60" style="width: 220px" />
      <span class="muted small">{{ t('course.gen.tplTip', { n: '{n}' }) }}</span>
    </div>
    <el-table ref="table" v-loading="loading" :data="sessions" max-height="400" row-key="id" @selection-change="(rows: SessionRow[]) => (picked = rows)">
      <el-table-column type="selection" width="40" :selectable="(row: SessionRow) => !row.unit" />
      <el-table-column :label="t('course.gen.lesson')" width="80">
        <template #default="{ row }">{{ t('course.gen.no', { n: row.no }) }}</template>
      </el-table-column>
      <el-table-column :label="t('course.gen.time')" width="160">
        <template #default="{ row }">{{ fmtMonthDay(row.startAt) }} {{ fmtTime(row.startAt) }}</template>
      </el-table-column>
      <el-table-column :label="t('course.gen.unitTitle')" min-width="160">
        <template #default="{ row }">
          <span v-if="row.unit" class="muted">{{ t('course.gen.hasUnit', { title: row.unit.title }) }}</span>
          <span v-else>{{ titleOf(row as SessionRow) }}</span>
        </template>
      </el-table-column>
      <el-table-column :label="t('course.gen.homework')" width="80" align="center">
        <template #default="{ row }">{{ row.homework || '' }}</template>
      </el-table-column>
    </el-table>
    <template #footer>
      <span class="muted small foot">{{ t('course.gen.summary', { n: picked.length, free }) }}</span>
      <el-button @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" @click="save">{{ t('course.gen.submit') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.tip { font-size: 13px; line-height: 1.6; margin-bottom: 10px; }
.tpl { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
.small { font-size: 12px; }
.foot { margin-right: 12px; }
</style>
