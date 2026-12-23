import type { RouteRecordRaw } from 'vue-router'
const base = { group: 'crm', rule: 'intakeEnabled' } as const
const view = ['intake.manage', 'intake.view']
export default [
  {
    path: 'intake', component: () => import('./List.vue'), meta: { tab: 'intake', ...base, title: 'intake.list', perm: [...view, 'crm.customer.view', 'crm.customer.all'], order: 7 }
  },
  { path: 'intake/:id(\\d+)', component: () => import('./Detail.vue'), meta: { ...base, title: 'intake.record', hidden: true } },
  {
    path: 'intake/terms', component: () => import('./Setup.vue'), props: { mode: 'terms' }, meta: { tab: 'intake', ...base, title: 'intake.terms', perm: 'intake.manage', order: 8 }
  },
  {
    path: 'intake/templates', component: () => import('./Setup.vue'), props: { mode: 'templates' }, meta: { tab: 'intake', ...base, title: 'intake.templates', perm: 'intake.manage', order: 9 }
  },
  { path: 'intake/stats', component: () => import('./List.vue'), props: { stats: true }, meta: { tab: 'intake', ...base, title: 'intake.stats', perm: view, order: 10 } },
] satisfies RouteRecordRaw[]
