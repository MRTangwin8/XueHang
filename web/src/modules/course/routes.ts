import type { RouteRecordRaw } from 'vue-router'

/** 课程内容（教师中心分组） */
export default [
  {
    path: 'teacher/course',
    component: () => import('./views/CourseClasses.vue'),
    meta: { title: 'course.menu.list', group: 'teacher', perm: ['course.own', 'course.manage'], order: 2.25 },
  },
  {
    path: 'teacher/course/:id(\\d+)',
    component: () => import('./views/CourseSpace.vue'),
    meta: { title: 'course.menu.space', group: 'teacher', perm: ['course.own', 'course.manage'], hidden: true },
  },
] satisfies RouteRecordRaw[]
