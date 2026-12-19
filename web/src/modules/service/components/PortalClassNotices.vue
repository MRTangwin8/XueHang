<script setup lang="ts">
/** 学生端「我的课程」嵌入组件：显示当前班课的课程公告（与公告列表/首页/详情统一口径） */
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { fmtDateTime } from '@/utils/time'
import { portalApi, type Notice } from '../api'

const props = defineProps<{ classGroupId: number }>()
const { t: tr } = useI18n()
const items = ref<Pick<Notice, 'id' | 'title' | 'pinned' | 'publishedAt' | 'audience' | 'classGroupId' | 'classGroup'>[]>([])

watch(() => props.classGroupId, async (cid) => {
  if (!cid) {
    items.value = []
    return
  }
  try {
    const r = await portalApi.notices({ classGroupId: cid, page: 1, pageSize: 5 })
    items.value = r.items
  } catch {
    items.value = []
  }
}, { immediate: true })
</script>

<template>
  <section v-if="items.length" class="page-card class-notices">
    <div class="section-head">
      <h4 class="cn-title">{{ tr('service.text.classNotice') }}</h4>
      <router-link :to="`/portal/notices?classGroupId=${classGroupId}`">{{ tr('service.text.more') }}</router-link>
    </div>
    <router-link v-for="n in items" :key="n.id" :to="`/portal/notices/${n.id}`" class="cn-row">
      <div class="cn-main">
        <el-tag v-if="n.pinned" size="small" type="danger" effect="plain">{{ tr('service.text.pinned') }}</el-tag>
        <span>{{ n.title }}</span>
      </div>
      <span class="meta nowrap">{{ fmtDateTime(n.publishedAt) }}</span>
    </router-link>
  </section>
</template>

<style scoped>
.class-notices { padding: 12px 16px; margin-bottom: 12px; }
.section-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
.cn-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--xh-primary); }
.cn-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 6px 0; border-top: 1px dashed var(--xh-border); color: inherit; text-decoration: none; }
.cn-row:hover { color: var(--xh-primary); }
.cn-main { display: flex; align-items: center; gap: 6px; min-width: 0; overflow-wrap: anywhere; }
</style>
