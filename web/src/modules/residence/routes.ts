import type { RouteRecordRaw } from 'vue-router'
const base = { group: 'students', rule: 'residenceEnabled' } as const
export default [
  { path: 'students/residence', component: () => import('./List.vue'), meta: { tab: 'residence', ...base, title: 'res.list', perm: ['residence.view', 'residence.manage'], order: 4 } },
  { path: 'students/residence-cases', component: () => import('./Cases.vue'), meta: { tab: 'residence', ...base, title: 'res.cases', perm: 'residence.manage', order: 5 } },
] satisfies RouteRecordRaw[]
