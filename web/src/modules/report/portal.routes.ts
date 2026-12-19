import type { RouteRecordRaw } from 'vue-router'

export default [
  {
    path: 'reports',
    component: () => import('./portal/PortalReports.vue'),
    meta: { title: 'report.menu.portal', portalNav: true, icon: 'Document', order: 2.8 },
  },
  {
    path: 'reports/:id(\\d+)',
    component: () => import('./portal/PortalReportDetail.vue'),
    meta: { title: 'report.menu.portalDetail', order: 94 },
  },
] satisfies RouteRecordRaw[]
