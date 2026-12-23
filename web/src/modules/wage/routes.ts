import type { RouteRecordRaw } from 'vue-router'

/** 工资规则（人事管理分组）：上课后自动生成工资的计算方式 */
export default [
  {
    path: 'hr/wage-rules',
    component: () => import('./views/WageRules.vue'),
    meta: { tab: 'wages', title: 'wage.menu.rules', group: 'hr', perm: 'wage.rules', order: 3 },
  },
] satisfies RouteRecordRaw[]
