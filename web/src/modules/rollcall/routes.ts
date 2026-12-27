import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: 'service/attendance/review', component: () => import('./Review.vue'),
    meta: { group: 'service', hidden: true, title: 'rollcall.title', perm: 'attendance.manage' } },
] satisfies RouteRecordRaw[]
