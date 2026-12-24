import type { RouteRecordRaw } from 'vue-router'
const meta = {tab:'billing' as const,group:'students' as const,rule:'billingEnabled',perm:['order.view','order.pay','order.all'],title:'billing.title'}
export default [
  {path:'orders/billing',component:()=>import('./Manage.vue'),meta:{...meta,order:12.5}},
  {path:'orders/billing/settings',component:()=>import('./Settings.vue'),meta:{...meta,hidden:true,perm:'order.billing',title:'billing.settings'}},
  {path:'orders/billing/print',component:()=>import('./Print.vue'),meta:{...meta,hidden:true,title:'billing.printAction'}},
] satisfies RouteRecordRaw[]
