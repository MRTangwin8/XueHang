import type { RouteRecordRaw } from 'vue-router'
export default [{ path: 'worktime', component: () => import('./Worktime.vue'), meta: { title: 'pt.portal.title', rule: 'workHoursPortal', portalNav: true, icon: 'Timer', order: 9 } }] satisfies RouteRecordRaw[]
