import type { RouteRecordRaw } from 'vue-router'
import { MENU_GROUPS, MENU_TABS, type MenuTabKey } from '@/menu'
import { tt } from '@/i18n'
import { adminChildren } from '@/router'
import { useAuth } from '@/stores/auth'
import { ruleOn } from '@/utils/portal'

const LAST = 'xh_tab_'
const options = (tab: MenuTabKey): { keep?: readonly string[]; remember?: boolean } => MENU_TABS[tab]
const byOrder = (a: RouteRecordRaw, b: RouteRecordRaw) => (a.meta?.order ?? 50) - (b.meta?.order ?? 50)

/** 当前账号能在菜单里看到的页面：未隐藏、有权限、对应功能已开启 */
function visibleRoutes() {
  const auth = useAuth()
  return adminChildren.filter((r) => !r.meta?.hidden && auth.can(r.meta?.perm) && ruleOn(r.meta?.rule)).sort(byOrder)
}

export const tabRoutes = (tab: MenuTabKey) => visibleRoutes().filter((r) => r.meta?.tab === tab)

export function rememberTab(tab: MenuTabKey, path: string) {
  if (options(tab).remember) localStorage.setItem(LAST + tab, path)
}

/** 切换标签时保留的筛选参数 */
export const keptQuery = (tab: MenuTabKey, query: Record<string, unknown>) =>
  Object.fromEntries((options(tab).keep ?? []).filter((k) => query[k]).map((k) => [k, String(query[k])]))

export interface MenuItem { path: string; title: string; paths: string[] }

/** 左侧菜单：按分组排列，同一 tab 的页面合成一项；只能看其中一页时直接显示那一页的名称 */
export function buildMenu() {
  const visible = visibleRoutes()
  return MENU_GROUPS.map((g) => {
    const items: MenuItem[] = []
    const seen = new Set<MenuTabKey>()
    for (const r of visible.filter((x) => x.meta?.group === g.key)) {
      const tab = r.meta?.tab
      if (tab && seen.has(tab)) continue
      const pages = tab ? visible.filter((x) => x.meta?.tab === tab) : [r]
      if (tab) seen.add(tab)
      const paths = pages.map((x) => '/' + x.path)
      const last = tab && options(tab).remember ? localStorage.getItem(LAST + tab) : null
      items.push({
        path: last && paths.includes(last) ? last : paths[0],
        title: tab && pages.length > 1 ? tt(`tabs.${tab}`) : tt(r.meta?.title) || r.path,
        paths,
      })
    }
    return { ...g, items }
  }).filter((g) => g.items.length)
}
