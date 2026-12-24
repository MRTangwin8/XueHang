import type { RouteRecordRaw } from 'vue-router'
export default [
  { path: 'system/line', component: () => import('./Settings.vue'), meta: { title: 'line.settings', group: 'system', perm: 'system.line', order: 2.1 } },
] satisfies RouteRecordRaw[]
