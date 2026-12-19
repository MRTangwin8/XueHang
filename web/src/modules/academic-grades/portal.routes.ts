import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: 'academic/grades', component: () => import('./portal/Grades.vue'),
    meta: { title: 'transcript.portal', rule: 'academicEnabled', portalNav: true, icon: 'Medal', order: 3 } },
] satisfies RouteRecordRaw[]
