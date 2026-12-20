import type { RouteRecordRaw } from 'vue-router'
const base={group:'academic',rule:'academicEnabled',perm:'academic.grade'} as const
export default [
  {path:'academic/changes',component:()=>import('./Changes.vue'),meta:{...base,title:'reg.changes',order:9}},
  {path:'academic/reviews',component:()=>import('./Reviews.vue'),meta:{...base,title:'reg.reviews',order:10}},
  {path:'academic/certificates',component:()=>import('./Certificates.vue'),meta:{...base,title:'reg.certificates',order:11}},
  {path:'academic/eligibility',component:()=>import('./Exams.vue'),meta:{group:'academic',rule:'academicEnabled',title:'reg.exams',order:12}},
  {path:'academic/filings',component:()=>import('./Filings.vue'),meta:{...base,rule:'registrarResidence',perm:'residence.manage',title:'reg.filings',order:13}},
] satisfies RouteRecordRaw[]
