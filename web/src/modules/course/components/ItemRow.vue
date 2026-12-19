<script setup lang="ts">
/** 教职工端的一条课程内容：图标、标题、说明、阅览 / 作答 / 提交进度、操作 */
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { fmtDateTime } from '@/utils/time'
import { fmtSize } from '@/modules/homework/api'
import { hostOf, MATERIAL_KINDS, type Item } from '../api'
import ItemIcon from './ItemIcon.vue'

const { t } = useI18n()
const router = useRouter()
const props = defineProps<{ item: Item; first: boolean; last: boolean; readonly?: boolean }>()
const emit = defineEmits<{ edit: []; remove: []; move: [dir: -1 | 1]; views: [] }>()

const isMaterial = computed(() => MATERIAL_KINDS.includes(props.item.kind))
const href = computed(() => (props.item.kind === 'FILE' ? props.item.file?.url : props.item.kind === 'LINK' ? props.item.url : null) ?? null)
const meta = computed(() => {
  const i = props.item
  if (i.kind === 'FILE' && i.file) return fmtSize(i.file.size)
  if (i.kind === 'LINK') return hostOf(i.url)
  if (i.kind === 'QUIZ' && i.paper) {
    if (i.paper.deleted) return t('course.item.deleted')
    const parts = [t(`course.paperStatus.${i.paper.status}`)]
    if (i.paper.closeAt) parts.push(t('course.item.closeAt', { time: fmtDateTime(i.paper.closeAt) }))
    return parts.join(' · ')
  }
  if (i.kind === 'HOMEWORK' && i.assignment) {
    if (i.assignment.deleted) return t('course.item.deleted')
    return `${t(`homework.status.${i.assignment.status}`)} · ${t('course.item.due', { time: fmtDateTime(i.assignment.dueAt) })}`
  }
  return ''
})
const statLabel = computed(() => {
  const s = props.item.stat
  if (!s) return ''
  const key = isMaterial.value ? 'opened' : props.item.kind === 'QUIZ' ? 'answered' : 'submitted'
  return t(`course.stat.${key}`, { n: s.done, total: s.total })
})
function clickStat() {
  const i = props.item
  if (isMaterial.value) emit('views')
  else if (i.kind === 'HOMEWORK' && i.assignment && !i.assignment.deleted) router.push(`/teacher/homework/${i.assignment.id}`)
}
const statClickable = computed(() => isMaterial.value || (props.item.kind === 'HOMEWORK' && !!props.item.assignment && !props.item.assignment.deleted))
</script>

<template>
  <div class="item-row">
    <ItemIcon :kind="item.kind" :url="item.url" :name="item.file?.name" />
    <div class="main">
      <div class="title">
        <a v-if="href" :href="href" target="_blank" rel="noopener">{{ item.title }}</a>
        <span v-else>{{ item.title }}</span>
        <el-tag v-if="item.assignment?.status === 'DRAFT'" size="small" type="info">{{ t('homework.status.DRAFT') }}</el-tag>
        <el-tag v-if="item.paper?.status === 'DRAFT'" size="small" type="info">{{ t('course.paperStatus.DRAFT') }}</el-tag>
      </div>
      <div v-if="item.kind === 'TEXT'" class="text-body">{{ item.body }}</div>
      <div v-else-if="item.body" class="note">{{ item.body }}</div>
      <div v-if="meta" class="muted small">{{ meta }}</div>
    </div>
    <button v-if="item.stat && !readonly" class="stat" :class="{ link: statClickable, full: item.stat.total > 0 && item.stat.done >= item.stat.total }" :disabled="!statClickable" @click="clickStat">
      {{ statLabel }}
    </button>
    <div v-if="!readonly" class="ops">
      <el-tooltip :content="t('common.edit')" placement="top"><el-button link icon="Edit" @click="emit('edit')" /></el-tooltip>
      <el-dropdown trigger="click">
        <el-button link icon="MoreFilled" />
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item icon="Top" :disabled="first" @click="emit('move', -1)">{{ t('course.action.moveUp') }}</el-dropdown-item>
            <el-dropdown-item icon="Bottom" :disabled="last" @click="emit('move', 1)">{{ t('course.action.moveDown') }}</el-dropdown-item>
            <el-dropdown-item icon="Delete" divided @click="emit('remove')"><span class="danger">{{ t('course.action.removeItem') }}</span></el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </div>
</template>

<style scoped>
.item-row { display: flex; align-items: flex-start; gap: 10px; padding: 8px 6px; border-radius: 8px; }
.item-row:hover { background: var(--el-fill-color-light); }
.main { flex: 1; min-width: 0; }
.title { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-weight: 500; line-height: 28px; }
.title a { color: var(--el-text-color-primary); text-decoration: none; }
.title a:hover { color: var(--xh-primary); text-decoration: underline; }
.note { font-size: 13px; color: var(--el-text-color-regular); white-space: pre-wrap; }
.text-body { font-size: 13px; color: var(--el-text-color-regular); white-space: pre-wrap; max-height: 7.5em; overflow: hidden; }
.small { font-size: 12px; }
.stat { flex-shrink: 0; font-size: 12px; border: 1px solid var(--el-border-color); background: var(--el-bg-color); border-radius: 12px; padding: 2px 10px; margin-top: 4px; color: var(--el-text-color-regular); }
.stat.link { cursor: pointer; }
.stat.link:hover { border-color: var(--xh-primary); color: var(--xh-primary); }
.stat.full { border-color: var(--el-color-success-light-5); color: var(--el-color-success); }
.stat:disabled { cursor: default; }
.ops { display: flex; align-items: center; gap: 2px; flex-shrink: 0; margin-top: 2px; }
.ops .el-button { margin: 0; }
.danger { color: var(--el-color-danger); }
</style>
