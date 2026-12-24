/**
 * 国际化（vue-i18n，Composition API 模式）。
 *
 * 语言包组成（按语言下载、自动合并，新增模块无需改本文件）：
 *   src/i18n/locales/<locale>.ts            公共词条：common / menu / layout / auth / profile / validation …
 *   src/modules/<m>/locales/<locale>.ts     模块词条，默认导出 { <模块名>: { … } }
 *   src/i18n/dicts/<locale>.ts              业务字典标签翻译（DictSelect / DictTag 使用，见 stores/dict.ts）
 *   src/i18n/names/<locale>.ts              行业模板内置名称翻译（见 utils/edu.ts）
 *
 * 用法：
 *   const { t } = useI18n();  t('common.save')
 *   模板中 {{ $t('crm.customer.title') }}
 *   路由 meta.title 可写成词条 key（如 'crm.menu.customers'），菜单 / 面包屑 / 浏览器标题会自动翻译；
 *   写中文也可以（找不到词条时原样显示）。
 */
import { shallowReactive } from 'vue'
import { createI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { dayjs } from '@/utils/time'
import 'dayjs/locale/en'
import 'dayjs/locale/ja'
import 'dayjs/locale/fr'
import 'dayjs/locale/es'
import 'dayjs/locale/ru'
import 'dayjs/locale/pt-br'
import 'dayjs/locale/de'
import 'dayjs/locale/zh-cn'

export const LOCALES = [
  { code: 'zh-CN', name: '简体中文', dayjs: 'zh-cn' },
  { code: 'en', name: 'English', dayjs: 'en' },
  { code: 'ja', name: '日本語', dayjs: 'ja' },
  { code: 'fr', name: 'Français', dayjs: 'fr' },
  { code: 'es', name: 'Español', dayjs: 'es' },
  { code: 'ru', name: 'Русский', dayjs: 'ru' },
  { code: 'pt', name: 'Português', dayjs: 'pt-br' },
  { code: 'de', name: 'Deutsch', dayjs: 'de' },
] as const
export type LocaleCode = (typeof LOCALES)[number]['code']
export const DEFAULT_LOCALE: LocaleCode = 'zh-CN'
const STORAGE_KEY = 'yh_locale'

type Messages = Record<string, unknown>
type Loaders<T> = Record<string, () => Promise<{ default: T }>>
// 只下载用到的语言；构建时同一语言的文件合成一个（见 vite.config.ts）
const messageFiles: Loaders<Messages> = {
  ...import.meta.glob<{ default: Messages }>('./locales/*.ts'),
  ...import.meta.glob<{ default: Messages }>('../modules/*/locales/*.ts'),
}
const dictFiles = import.meta.glob<{ default: Record<string, Record<string, string>> }>('./dicts/*.ts')
const nameFiles = import.meta.glob<{ default: Record<string, string> }>('./names/*.ts')

/** 已加载语言的字典标签 { locale: { [dictKey]: { [value]: label } } }；中文没有文件，直接用服务端返回的标签 */
export const dictLabels: Record<string, Record<string, Record<string, string>>> = {}
/** 已加载语言的行业模板内置名称 { locale: { 中文名: 译名 } } */
export const presetNames: Record<string, Record<string, string>> = {}

function deepMerge(target: Messages, src: Messages): Messages {
  for (const [k, v] of Object.entries(src)) {
    const cur = target[k]
    if (v && typeof v === 'object' && !Array.isArray(v) && cur && typeof cur === 'object' && !Array.isArray(cur)) deepMerge(cur as Messages, v as Messages)
    else target[k] = v
  }
  return target
}

const load = <T>(files: Loaders<T>, code: string) =>
  Promise.all(Object.entries(files).filter(([path]) => path.endsWith(`/${code}.ts`)).map(async ([, file]) => (await file()).default))

/** 浏览器语言 → 支持的语言 */
function detect(): LocaleCode {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved && LOCALES.some((l) => l.code === saved)) return saved as LocaleCode
  } catch {
    /* ignore */
  }
  for (const lang of navigator.languages ?? [navigator.language]) {
    const l = lang.toLowerCase()
    if (l.startsWith('zh')) return 'zh-CN'
    const hit = LOCALES.find((x) => l === x.code.toLowerCase() || l.startsWith(x.code.toLowerCase() + '-'))
    if (hit) return hit.code
  }
  return DEFAULT_LOCALE
}

export const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: detect(),
  fallbackLocale: [DEFAULT_LOCALE, 'en'],
  messages: {},
  missingWarn: false,
  fallbackWarn: false,
})

export function currentLocale(): LocaleCode {
  return i18n.global.locale.value as LocaleCode
}

const loaded = shallowReactive(new Set<string>())
const loading = new Map<string, Promise<void>>()

/** 下载一种语言的词条、字典和模板名称；已下载过的直接返回，失败后可重试 */
export function loadLocale(code: LocaleCode): Promise<void> {
  if (loaded.has(code)) return Promise.resolve()
  let job = loading.get(code)
  if (!job) {
    job = Promise.all([load(messageFiles, code), load(dictFiles, code), load(nameFiles, code)])
      .then(([messages, [dict], [names]]) => {
        if (dict) dictLabels[code] = dict
        if (names) presetNames[code] = names
        i18n.global.setLocaleMessage(code, messages.reduce<Messages>((out, m) => deepMerge(out, structuredClone(m)), {}) as never)
        loaded.add(code)
      })
      .finally(() => loading.delete(code))
    loading.set(code, job)
  }
  return job
}

/** 这些语言是否都已可用（响应式） */
export const localesReady = (codes: readonly LocaleCode[]) => codes.every((c) => loaded.has(c))

/** 内容要用到界面语言以外的语言时（成绩单、证明书、双语报告），显示前先调用；失败时提示并返回 false */
export async function ensureLocales(codes: readonly LocaleCode[]): Promise<boolean> {
  try {
    await Promise.all(codes.map(loadLocale))
    return true
  } catch {
    ElMessage.error(t('layout.languageLoadFailed'))
    return false
  }
}

/** 首次打开页面：加载当前语言；失败时改用默认语言 */
export async function initLocale() {
  try {
    await loadLocale(currentLocale())
  } catch {
    await loadLocale(DEFAULT_LOCALE)
    i18n.global.locale.value = DEFAULT_LOCALE
  }
  applyLocaleSideEffects()
}

let wanted: LocaleCode | undefined
/** 切换语言：下载完成后，界面、日期、Element Plus、请求头（Accept-Language）同步切换 */
export async function setLocale(code: LocaleCode) {
  if (!LOCALES.some((l) => l.code === code)) code = DEFAULT_LOCALE
  wanted = code
  // 下载期间又选了别的语言时，以最后一次选择为准
  if (!(await ensureLocales([code])) || wanted !== code) return
  i18n.global.locale.value = code
  try {
    localStorage.setItem(STORAGE_KEY, code)
  } catch {
    /* ignore */
  }
  applyLocaleSideEffects(code)
}

export function applyLocaleSideEffects(code: LocaleCode = currentLocale()) {
  document.documentElement.lang = code
  dayjs.locale(LOCALES.find((l) => l.code === code)?.dayjs ?? 'zh-cn')
}

/**
 * 翻译「可能是词条 key，也可能是普通文字」的字符串：
 * 有该词条就翻译，否则原样返回（用于路由标题、菜单等渐进迁移的场景）。
 */
// vue-i18n 的泛型签名在 key 为任意字符串时会触发 TS2589，这里收窄为简单函数签名
const g = i18n.global as unknown as {
  t: (key: string, named?: Record<string, unknown>) => string
  te: (key: string, locale?: string) => boolean
  tm: (key: string) => unknown
  rt: (message: unknown) => string
}

export function tt(s: string | undefined | null): string {
  if (!s) return ''
  return g.te(s) || g.te(s, DEFAULT_LOCALE) ? g.t(s) : s
}

/** 在组件外（store、工具函数）使用的翻译函数 */
export const t = (key: string, named?: Record<string, unknown>): string => (named ? g.t(key, named) : g.t(key))

/** 取数组 / 对象词条（如 site.heroPoints），并解析为字符串数组 */
export function tList(key: string): string[] {
  const raw = g.tm(key)
  return Array.isArray(raw) ? raw.map((m) => g.rt(m)) : []
}
