import type { RouteRecordRaw } from 'vue-router'

/** 学员预警（教师中心分组） */
export default [
  {
    path: 'teacher/alerts',
    component: () => import('./views/Alerts.vue'),
    meta: { title: 'learning.menu.alerts', group: 'teacher', perm: ['teacher.students', 'student.all'], order: 3.1 },
  },
] satisfies RouteRecordRaw[]
