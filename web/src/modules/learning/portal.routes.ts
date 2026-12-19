import type { RouteRecordRaw } from 'vue-router'

/** 学生端：课堂签到（从首页「今天的课」或扫老师屏幕上的二维码进入，不放在导航里） */
export default [
  { path: 'checkin', component: () => import('./portal/PortalCheckin.vue'), meta: { title: 'learning.menu.checkin', order: 95 } },
] satisfies RouteRecordRaw[]
