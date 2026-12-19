import type { RouteRecordRaw } from 'vue-router'

/** 学生端：我的课程 */
export default [
  { path: 'course', component: () => import('./portal/PortalCourses.vue'), meta: { title: 'course.menu.portal', portalNav: true, icon: 'Reading', order: 1.6 } },
  { path: 'course/:id(\\d+)', component: () => import('./portal/PortalCourse.vue'), meta: { title: 'course.menu.portalDetail', order: 94 } },
] satisfies RouteRecordRaw[]
