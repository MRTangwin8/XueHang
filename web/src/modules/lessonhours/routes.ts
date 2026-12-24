import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: 'students/lesson-hours', component: () => import('./LessonHours.vue'), meta: {
    tab: 'residence', group: 'students', rule: 'residenceEnabled', perm: ['residence.view', 'residence.manage'], title: 'lh.title', order: 7,
  } },
] satisfies RouteRecordRaw[]
