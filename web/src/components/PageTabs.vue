<script setup lang="ts">
/** 页面标签栏：路由 meta.tab 相同的页面在这里切换，只有一页可看时不显示 */
import { computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { tt } from '@/i18n'
import { keptQuery, rememberTab, tabRoutes } from '@/utils/menu'

const route = useRoute()
const tab = computed(() => (route.meta.hidden ? undefined : route.meta.tab))
const pages = computed(() => {
  if (!tab.value) return []
  const query = keptQuery(tab.value, route.query)
  return tabRoutes(tab.value).map((r) => ({ path: '/' + r.path, title: tt(r.meta?.tabTitle ?? r.meta?.title), query }))
})
watch(() => route.path, (path) => tab.value && rememberTab(tab.value, path), { immediate: true })
</script>

<template>
  <nav v-if="pages.length > 1" class="page-tabs">
    <router-link
      v-for="p in pages"
      :key="p.path"
      :to="{ path: p.path, query: p.query }"
      class="tab"
      :class="{ active: route.path === p.path }"
      :aria-current="route.path === p.path ? 'page' : undefined"
    >{{ p.title }}</router-link>
  </nav>
</template>

<style scoped>
.page-tabs { display: flex; gap: 4px; padding: 0 20px; background: #fff; border-bottom: 1px solid var(--xh-border); overflow-x: auto; position: sticky; top: 0; z-index: 4; }
.tab { padding: 11px 14px 9px; font-size: 14px; color: #475569; text-decoration: none; white-space: nowrap; border-bottom: 2px solid transparent; }
.tab:hover { color: var(--xh-primary); }
.tab.active { color: var(--xh-primary); font-weight: 600; border-bottom-color: var(--xh-primary); }
@media (max-width: 767px) { .page-tabs { padding: 0 12px; } }
</style>
