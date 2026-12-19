import type { RouteRecordRaw } from 'vue-router'
export default [
  { path: 'residence', component: () => import('./Detail.vue'), meta: { title: 'res.title', rule: 'residencePortal', portalNav: true, icon: 'Postcard', order: 7 } },
  { path: 'settings', component: () => import('./Privacy.vue'), meta: { title: 'res.privacy', rule: 'guardianEnabled', order: 92 } },
] satisfies RouteRecordRaw[]
