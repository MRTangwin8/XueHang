import type { RouteRecordRaw } from 'vue-router'
export default [{ path: 'students/worktime', component: () => import('./Manage.vue'), meta: { tab: 'residence', group: 'students', rule: 'workHoursEnabled', perm: ['residence.view', 'residence.manage'], title: 'pt.title', order: 6 } }] satisfies RouteRecordRaw[]
