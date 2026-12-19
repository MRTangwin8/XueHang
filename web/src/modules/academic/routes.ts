import type { RouteRecordRaw } from 'vue-router'

const base = { group: 'academic', rule: 'academicEnabled', perm: 'academic.manage' } as const
export default [
  { path: 'academic/terms', component: () => import('./views/Terms.vue'), meta: { ...base, title: 'academic.terms', order: 1 } },
  { path: 'academic/catalog', component: () => import('./views/Catalog.vue'), meta: { ...base, title: 'academic.catalog', order: 2 } },
  { path: 'academic/sections', component: () => import('./views/Sections.vue'), meta: { ...base, title: 'academic.sections', order: 3 } },
  { path: 'academic/timetable', component: () => import('./views/Timetable.vue'), meta: { ...base, title: 'academic.timetable', order: 4,
    perm: ['academic.manage', 'schedule.view', 'schedule.own'] } },
  { path: 'academic/registration', component: () => import('./views/Registration.vue'),
    meta: { ...base, title: 'academic.reg.manage', order: 5, perm: 'academic.register' } },
] satisfies RouteRecordRaw[]
