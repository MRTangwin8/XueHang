import type { RouteRecordRaw } from 'vue-router'
export default [
  {path:'billing',component:()=>import('./Portal.vue'),meta:{title:'billing.portal.title',rule:'billingPortal',portalNav:true,icon:'Wallet',order:8}},
  {path:'billing/print/:id',component:()=>import('./Print.vue'),meta:{title:'billing.printAction',rule:'billingPortal',hidden:true}},
] satisfies RouteRecordRaw[]
