import type { RouteRecordRaw } from 'vue-router'

export default [
  { path: 'academic/timetable', component: () => import('./views/Timetable.vue'), props: { portal: true },
    meta: { title: 'academic.mine', rule: 'academicEnabled', portalNav: true, icon: 'Calendar', order: 2.7 } },
  { path: 'academic/syllabus', component: () => import('./portal/Syllabus.vue'),
    meta: { title: 'academic.syllabus', rule: 'academicEnabled', portalNav: true, icon: 'Reading', order: 2.8 } },
  { path: 'academic/registration', component: () => import('./portal/Registration.vue'),
    meta: { title: 'academic.reg.mine', rule: 'academicEnabled', portalNav: true, icon: 'List', order: 2.9 } },
] satisfies RouteRecordRaw[]
