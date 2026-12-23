import type { RouteRecordRaw } from 'vue-router'

/** 作业（教师中心分组） */
export default [
  {
    path: 'teacher/homework',
    component: () => import('./views/HomeworkList.vue'),
    meta: { tab: 'homework', title: 'homework.menu.list', group: 'teacher', perm: ['homework.own', 'homework.manage'], order: 2.3 },
  },
  {
    path: 'teacher/grading',
    component: () => import('./views/GradingTodo.vue'),
    meta: { tab: 'homework', title: 'homework.menu.todo', group: 'teacher', perm: ['homework.own', 'homework.manage'], order: 2.4 },
  },
  {
    path: 'teacher/homework/:id(\\d+)',
    component: () => import('./views/HomeworkDetail.vue'),
    meta: { title: 'homework.menu.detail', group: 'teacher', perm: ['homework.own', 'homework.manage'], hidden: true },
  },
] satisfies RouteRecordRaw[]
