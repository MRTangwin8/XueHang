import type { RouteRecordRaw } from 'vue-router'
export default [
  { path: 'line', component: () => import('./LineCard.vue'), meta: { title: 'line.title', rule: 'lineEnabled', portalNav: true, icon: 'ChatDotRound', order: 91 } },
] satisfies RouteRecordRaw[]
