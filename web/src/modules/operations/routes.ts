import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: 'crm/pipeline', component: () => import('./Pipeline.vue'), meta: { tab: 'customers', title: 'ops.pipeline', group: 'crm', order: 1.1, perm: ['crm.customer.view','crm.customer.all'] } },
  { path: 'orders/renewals', component: () => import('./Renewals.vue'), meta: { title: 'ops.renewals', group: 'students', order: 10.1, perm: ['order.view','order.all'] } },
  { path: 'orders/debts', component: () => import('./Debts.vue'), meta: { tab: 'billing', title: 'ops.debts', group: 'students', order: 10.2, perm: ['order.view','order.all'] } },
] satisfies RouteRecordRaw[]
