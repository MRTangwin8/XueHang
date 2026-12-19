import type { RouteRecordRaw } from 'vue-router'

/** 学生端：我的作业 */
export default [
  { path: 'homework', component: () => import('./portal/PortalHomework.vue'), meta: { title: 'homework.menu.portal', portalNav: true, icon: 'EditPen', order: 1.7 } },
  { path: 'homework/:id(\\d+)', component: () => import('./portal/PortalHomeworkDetail.vue'), meta: { title: 'homework.menu.portalDetail', order: 93 } },
] satisfies RouteRecordRaw[]
