import type { RouteRecordRaw } from 'vue-router'
export default [{ path: 'admissions', component: () => import('./Targets.vue'), props: { portal: true },
  meta: { title: 'admission.mine', portalNav: true, icon: 'Reading', order: 2.9 } }] satisfies RouteRecordRaw[]
