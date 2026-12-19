import type { RouteRecordRaw } from 'vue-router'

export default [
  {
    path: 'gradebook', component: () => import('./portal/Grades.vue'),
    meta: { title: 'gradebook.portal', needs: 'grades', portalNav: true, icon: 'Notebook', order: 2.1 },
  },
] satisfies RouteRecordRaw[]
