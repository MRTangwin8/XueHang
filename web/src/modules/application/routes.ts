import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: 'service/applications', component: () => import('./views/Requests.vue'),
    meta: { title: 'application.menu.manage', group: 'service', order: 6.8 } },
  { path: 'system/application-types', component: () => import('./views/Types.vue'),
    meta: { title: 'application.menu.types', group: 'system', perm: 'application.manage', order: 6.9 } },
] satisfies RouteRecordRaw[]
