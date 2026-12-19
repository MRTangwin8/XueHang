import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: 'applications', component: () => import('./views/Requests.vue'), props: { portal: true },
    meta: { title: 'application.menu.portal', portalNav: true, icon: 'DocumentChecked', order: 6.8 } },
] satisfies RouteRecordRaw[]
