<script setup lang="ts">
/** 条目图标：文件（按扩展名）/ 链接（视频、文档、会议）/ 文字 / 测验 / 作业 */
import { computed } from 'vue'
import { linkKind, type ItemKind } from '../api'

const props = defineProps<{ kind: ItemKind; url?: string | null; name?: string | null }>()
const icon = computed(() => {
  switch (props.kind) {
    case 'FILE':
      if (/\.(jpe?g|png|webp|gif)$/i.test(props.name ?? '')) return 'Picture'
      if (/\.(mp3|m4a|wav)$/i.test(props.name ?? '')) return 'Headset'
      return 'Document'
    case 'LINK':
      return { video: 'VideoPlay', doc: 'Files', meeting: 'VideoCamera', link: 'Link' }[linkKind(props.url)]
    case 'TEXT':
      return 'Memo'
    case 'QUIZ':
      return 'Notebook'
    default:
      return 'EditPen'
  }
})
</script>

<template>
  <span class="item-icon" :class="kind.toLowerCase()"><el-icon><component :is="icon" /></el-icon></span>
</template>

<style scoped>
.item-icon { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0; font-size: 15px; }
.file { background: var(--el-color-primary-light-9); color: var(--el-color-primary); }
.link { background: var(--el-color-danger-light-9); color: var(--el-color-danger); }
.text { background: var(--el-fill-color); color: var(--el-text-color-regular); }
.quiz { background: var(--el-color-warning-light-9); color: var(--el-color-warning-dark-2); }
.homework { background: var(--el-color-success-light-9); color: var(--el-color-success); }
</style>
