import type { RouteRecordRaw } from 'vue-router'

export default [
  {
    path: 'teacher/reports',
    component: () => import('./views/ReportList.vue'),
    meta: { title: 'report.menu.list', group: 'teacher', perm: ['teacher.students', 'student.all'], order: 3.4 },
  },
  {
    path: 'teacher/reports/:id(\\d+)',
    component: () => import('./views/ReportEdit.vue'),
    meta: { title: 'report.menu.edit', group: 'teacher', perm: ['teacher.students', 'student.all'], hidden: true },
  },
] satisfies RouteRecordRaw[]
