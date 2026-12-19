import type { RouteRecordRaw } from 'vue-router'

/** 学生端：练习测验 */
export default [
  { path: 'quiz', component: () => import('./portal/PortalQuiz.vue'), meta: { title: 'quiz.menu.portal', portalNav: true, icon: 'Notebook', order: 2.5 } },
  { path: 'quiz/attempt/:id(\\d+)', component: () => import('./portal/PortalAttempt.vue'), meta: { title: 'quiz.menu.attempt', order: 92 } },
] satisfies RouteRecordRaw[]
