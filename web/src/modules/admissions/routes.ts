import type { RouteRecordRaw } from 'vue-router'
export default [{ path: 'students/admissions', component: () => import('./Workspace.vue'),
  meta: { title: 'admission.title', group: 'students', perm: ['student.all','teacher.students'], order: 9.5 } }] satisfies RouteRecordRaw[]
