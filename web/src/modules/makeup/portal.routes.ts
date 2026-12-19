import type { RouteRecordRaw } from 'vue-router'

/** 学生端：缺席补课（归属「我的课程」模块开关） */
export default [
  { path: 'makeup', component: () => import('./portal/PortalMakeup.vue'), meta: { title: 'makeup.menu.portal', portalNav: true, icon: 'VideoPlay', order: 1.65, needs: 'course' } },
  { path: 'makeup/:sessionId(\\d+)', component: () => import('./portal/PortalMakeupDetail.vue'), meta: { title: 'makeup.menu.portalDetail', order: 95, needs: 'course' } },
] satisfies RouteRecordRaw[]
