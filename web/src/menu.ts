/**
 * 后台左侧菜单分组。各模块在 routes.ts 的 meta.group 里引用这些 key，
 * 菜单由路由自动生成（按 meta.order 排序，按权限过滤）。
 */
export const MENU_GROUPS = [
  { key: 'home', title: 'menu.home', icon: 'HomeFilled' },
  { key: 'teacher', title: 'menu.teacher', icon: 'Avatar' },
  { key: 'crm', title: 'menu.crm', icon: 'TrendCharts' },
  { key: 'students', title: 'menu.students', icon: 'UserFilled' },
  { key: 'schedule', title: 'menu.schedule', icon: 'Calendar' },
  { key: 'academic', title: 'menu.academic', icon: 'School' },
  { key: 'service', title: 'menu.service', icon: 'Reading' },
  { key: 'hr', title: 'menu.hr', icon: 'Briefcase' },
  { key: 'system', title: 'menu.system', icon: 'Setting' },
] as const

export type MenuGroupKey = (typeof MENU_GROUPS)[number]['key']

/**
 * 同一业务的多个页面合成一个菜单项：路由 meta.tab 填这里的 key，菜单只出现一项，
 * 页面上方由 PageTabs.vue 显示标签栏。各页面仍是独立路由，网址和权限都不变。
 *   keep      切换标签时带过去的筛选参数
 *   remember  菜单默认打开上次用的标签
 */
export const MENU_TABS = {
  daily: { keep: ['from', 'to'], remember: true },
  customers: { keep: ['from', 'to'], remember: true },
  crmStats: { keep: ['from', 'to', 'campusId'] },
  channels: {},
  intake: { keep: ['termId'] },
  students: { remember: true },
  residence: {},
  billing: { keep: ['from', 'to', 'allDates'] },
  products: {},
  timetable: { keep: ['campusId', 'teacherId', 'classGroupId', 'roomId', 'kind', 'date'], remember: true },
  sections: { keep: ['termId'], remember: true },
  termSetup: { keep: ['campusId'] },
  termGrades: { keep: ['termId'] },
  homework: {},
  interviews: { keep: ['from', 'to', 'unbounded'] },
  quiz: {},
  wages: {},
  accounts: {},
} as const satisfies Record<string, { keep?: readonly string[]; remember?: boolean }>

export type MenuTabKey = keyof typeof MENU_TABS
