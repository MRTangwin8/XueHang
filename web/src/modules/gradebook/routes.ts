import type { RouteRecordRaw } from 'vue-router'

const roster = () => import('./views/Classes.vue')
const perm = ['gradebook.own', 'gradebook.manage']
export default [
  { path: 'teacher/gradebook', component: roster, meta: { title: 'gradebook.title', group: 'teacher', perm, order: 2.45 } },
  { path: 'service/gradebook', component: roster, meta: { title: 'gradebook.title', group: 'service', perm: 'gradebook.manage', order: 6.6 } },
  { path: 'teacher/gradebook/:id(\\d+)', component: () => import('./views/Book.vue'), meta: { title: 'gradebook.title', group: 'teacher', perm, hidden: true } },
] satisfies RouteRecordRaw[]
