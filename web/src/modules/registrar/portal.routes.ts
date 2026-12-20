import type { RouteRecordRaw } from 'vue-router'
export default [
  {path:'academic/exams',component:()=>import('./Portal.vue'),meta:{rule:'academicEnabled',title:'reg.exams',portalNav:true,icon:'Reading',order:3.1}},
  {path:'academic/certificates',component:()=>import('./Certificates.vue'),props:{portal:true},meta:{rule:'academicEnabled',title:'reg.mine',portalNav:true,icon:'Document',order:3.2}},
] satisfies RouteRecordRaw[]
