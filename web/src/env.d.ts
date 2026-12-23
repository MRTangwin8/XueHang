/// <reference types="vite/client" />
import 'vue-router'
import type { MenuGroupKey, MenuTabKey } from './menu'

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}

declare module 'vue-router' {
  interface RouteMeta {
    /** 页面标题，同时作为菜单名 */
    title?: string
    /** 所属菜单分组（见 src/menu.ts）；不填则不进菜单 */
    group?: MenuGroupKey
    /** 需要的权限点，数组表示任一即可；不填 = 登录即可 */
    perm?: string | string[]
    /** 菜单内排序，越小越靠前 */
    order?: number
    /** 同一业务的多个页面合成一个菜单项，页面上方显示标签栏（见 src/menu.ts 的 MENU_TABS） */
    tab?: MenuTabKey
    /** 标签栏里的短名称，不填用 title */
    tabTitle?: string
    /** 不在菜单显示（如详情页） */
    hidden?: boolean
    /** 无需登录 */
    public?: boolean
    /** 学生端底部导航显示 */
    portalNav?: boolean
    /** 此页面复用的学生端模块开关，未指定时按路径首段判断 */
    needs?: (typeof import('./utils/portal').PORTAL_MODULES)[number]
    /** 学生端导航图标（Element Plus 图标组件名） */
    icon?: string
    /** 只在这个业务规则（布尔值，如 academicEnabled）开启时显示和可访问 */
    rule?: string
  }
}
