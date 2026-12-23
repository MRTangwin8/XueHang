import type { RouteRecordRaw } from 'vue-router'

/** 题库与测验（教学服务分组） */
export default [
  {
    path: 'service/quiz/questions',
    component: () => import('./views/Questions.vue'),
    meta: { tab: 'quiz', title: 'quiz.menu.bank', group: 'service', perm: 'quiz.manage', order: 6.5 },
  },
  {
    path: 'service/quiz/papers',
    component: () => import('./views/Papers.vue'),
    meta: { tab: 'quiz', title: 'quiz.menu.papers', group: 'service', perm: ['quiz.manage', 'quiz.view'], order: 6.6 },
  },
  {
    path: 'service/quiz/papers/:id(\\d+)',
    component: () => import('./views/PaperDetail.vue'),
    meta: { title: 'quiz.menu.paperDetail', group: 'service', perm: ['quiz.manage', 'quiz.view'], hidden: true },
  },
] satisfies RouteRecordRaw[]
