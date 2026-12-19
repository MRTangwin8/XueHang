import type { RouteRecordRaw } from 'vue-router'

const base = { group: 'academic', rule: 'academicEnabled' } as const
export default [
  { path: 'academic/grades', component: () => import('./views/Grades.vue'),
    meta: { ...base, title: 'transcript.grades', order: 6 } },
  { path: 'academic/records', component: () => import('./views/Records.vue'),
    meta: { ...base, title: 'transcript.records', order: 7, perm: 'academic.grade' } },
  { path: 'academic/grading', component: () => import('./views/Settings.vue'),
    meta: { ...base, title: 'transcript.settings', order: 8, perm: 'academic.grade' } },
] satisfies RouteRecordRaw[]
