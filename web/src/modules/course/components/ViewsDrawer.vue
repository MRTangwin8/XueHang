<script setup lang="ts">
/**
 * 资料的阅览名单：当前在班的学员，谁打开过（首次 / 最近 / 次数），可以提醒还没打开的学员。
 * 只记录「打开过」，外链视频不判断是否看完。
 *   <ViewsDrawer v-model="show" :item="item" :visible-to-students="unit.state === 'PUBLISHED'" />
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { fmtDateTime } from '@/utils/time'
import { courseApi, type Item, type ViewRow } from '../api'

const { t } = useI18n()
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ item: Item | null; published: boolean }>()

const rows = ref<ViewRow[]>([])
const filter = ref<'all' | 'opened' | 'not'>('all')
const loading = ref(false)
const reminding = ref(false)

watch(visible, async (v) => {
  if (!v || !props.item) return
  filter.value = 'all'
  loading.value = true
  try {
    rows.value = await courseApi.views(props.item.id)
  } finally {
    loading.value = false
  }
})
const opened = computed(() => rows.value.filter((r) => r.count > 0).length)
const shown = computed(() => rows.value.filter((r) => (filter.value === 'opened' ? r.count > 0 : filter.value === 'not' ? r.count === 0 : true)))

async function remind() {
  reminding.value = true
  try {
    const r = await courseApi.remind(props.item!.id)
    ElMessage.success(t('course.views.reminded', { n: r.sent }))
  } finally {
    reminding.value = false
  }
}
</script>

<template>
  <el-drawer v-model="visible" :title="t('course.views.title')" size="520px" append-to-body>
    <template v-if="item">
      <div class="head">
        <b>{{ item.title }}</b>
        <div class="muted small">{{ t('course.views.summary', { n: opened, total: rows.length }) }}</div>
      </div>
      <div class="toolbar">
        <el-segmented v-model="filter" :options="[
          { label: t('common.all'), value: 'all' },
          { label: t('course.views.opened'), value: 'opened' },
          { label: t('course.views.notOpened'), value: 'not' },
        ]" />
        <el-tooltip :disabled="published" :content="t('course.views.notPublished')" placement="top">
          <span><el-button icon="Bell" :loading="reminding" :disabled="!published || opened >= rows.length" @click="remind">{{ t('course.views.remind') }}</el-button></span>
        </el-tooltip>
      </div>
      <el-table v-loading="loading" :data="shown" size="small">
        <el-table-column :label="t('course.views.student')" min-width="120">
          <template #default="{ row }">{{ row.name }} <span class="muted small">{{ row.studentNo }}</span></template>
        </el-table-column>
        <el-table-column :label="t('course.views.count')" width="70" align="center">
          <template #default="{ row }"><span :class="{ muted: !row.count }">{{ row.count || '—' }}</span></template>
        </el-table-column>
        <el-table-column :label="t('course.views.first')" width="130">
          <template #default="{ row }">{{ fmtDateTime(row.firstAt) }}</template>
        </el-table-column>
        <el-table-column :label="t('course.views.last')" width="130">
          <template #default="{ row }">{{ fmtDateTime(row.lastAt) }}</template>
        </el-table-column>
      </el-table>
      <div class="muted tip">{{ t('course.views.tip') }}</div>
    </template>
  </el-drawer>
</template>

<style scoped>
.head { margin-bottom: 12px; }
.small { font-size: 12px; }
.toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; }
.tip { font-size: 12px; margin-top: 10px; line-height: 1.6; }
</style>
