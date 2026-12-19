import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: 'service/surveys', component: () => import('./Manage.vue'), meta: { title: 'survey.menu.manage', group: 'service', perm: 'survey.manage', order: 6.7 } },
  { path: 'teacher/evaluations', component: () => import('./Evaluations.vue'), meta: { title: 'survey.menu.mine', group: 'teacher', perm: 'survey.own', order: 3.2 } },
] satisfies RouteRecordRaw[]
