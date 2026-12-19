<script setup lang="ts">
/**
 * 作业文件列表：图片显示缩略图（点开大图），录音可直接播放，其他文件显示文件名和大小。
 *   <HwFiles :files="sub.files" />
 */
import { computed } from 'vue'
import { fmtSize, isAudio, isImage, type FileRef } from '../api'

const props = defineProps<{ files: FileRef[]; removable?: boolean }>()
const emit = defineEmits<{ remove: [index: number] }>()
const images = computed(() => props.files.filter((f) => isImage(f.name)))
const previews = computed(() => images.value.map((f) => f.url))
</script>

<template>
  <div v-if="files.length" class="hw-files">
    <div v-if="images.length" class="thumbs">
      <div v-for="(f, i) in images" :key="f.url" class="thumb">
        <el-image :src="f.url" :preview-src-list="previews" :initial-index="i" fit="cover" preview-teleported loading="lazy" />
        <el-button v-if="removable" class="rm" circle size="small" icon="Close" @click="emit('remove', files.indexOf(f))" />
      </div>
    </div>
    <div v-for="f in files.filter((x) => !isImage(x.name))" :key="f.url" class="file-row">
      <audio v-if="isAudio(f.name)" :src="f.url" controls preload="none" />
      <a v-else :href="f.url" target="_blank" rel="noopener"><el-icon><Document /></el-icon> {{ f.name }}</a>
      <span class="muted">{{ fmtSize(f.size) }}</span>
      <el-button v-if="removable" link type="danger" icon="Delete" @click="emit('remove', files.indexOf(f))" />
    </div>
  </div>
</template>

<style scoped>
.hw-files { display: flex; flex-direction: column; gap: 6px; }
.thumbs { display: flex; flex-wrap: wrap; gap: 8px; }
.thumb { position: relative; width: 96px; height: 96px; border-radius: 6px; overflow: hidden; border: 1px solid var(--el-border-color-lighter); }
.thumb .el-image { width: 100%; height: 100%; }
.thumb .rm { position: absolute; top: 2px; right: 2px; }
.file-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.file-row a { display: inline-flex; align-items: center; gap: 4px; word-break: break-all; }
.file-row audio { height: 32px; max-width: 100%; }
</style>
