import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: 'survey', component: () => import('./SurveyList.vue'), meta: { title: 'survey.menu.portal', portalNav: true, icon: 'Tickets', order: 2.6 } },
  { path: 'survey/:id(\\d+)', props: true, component: () => import('./Respond.vue'), meta: { title: 'survey.menu.portal', order: 93 } },
] satisfies RouteRecordRaw[]
