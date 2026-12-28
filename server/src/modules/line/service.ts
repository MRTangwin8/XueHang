import { prisma, type Tx } from '../../lib/prisma'
import { withLock } from '../../lib/lock'
import { openSecret } from '../../lib/secret'
import { translate, type Lang } from '../../i18n'
import { noticeText } from '../common/notices'
import type { Notification } from '../../generated/prisma/client'

export const kinds = ['schedule', 'notice', 'study', 'billing', 'residence', 'service', 'work'] as const
type Kind = typeof kinds[number]
const labels = { schedule: '课程变动与课前提醒', notice: '通知公告', study: '学习与成绩', billing: '学费', residence: '在留与打工', service: '面谈、文书、打印与申请', work: '教职工待办' }
export interface Settings {
  enabledSince?: string
  enabled: boolean; secretEnc?: string; tokenEnc?: string; basicId?: string; displayName?: string; kinds: Kind[]
  lastError?: { at: string; code: string }; quotaBlockedUntil?: string; authBlockedUntil?: string
  quota?: { value?: number; totalUsage?: number; unlimited: boolean }
}
export async function settings(db: Pick<Tx, 'setting'> = prisma): Promise<Settings> {
  const row = await db.setting.findUnique({ where: { key: 'line' } })
  return { enabled: false, kinds: ['schedule', 'notice', 'billing', 'residence'], ...JSON.parse(row?.value ?? '{}') }
}
// 先锁配置行再合并，避免后台错误状态覆盖管理员刚保存的配置。
export function change(edit: (s: Settings, tx: Tx) => void | Promise<void>) {
  return withLock('setting', async tx => {
    const where = { key: 'line' }
    const s = await settings(tx)
    await edit(s, tx)
    const value = JSON.stringify(s)
    await tx.setting.upsert({ where, create: { ...where, value }, update: { value } })
    return s
  })
}
export const tokenOf = (s: Settings) => openSecret('line.token', s.tokenEnc ?? '')
export const secretOf = (s: Settings) => openSecret('line.secret', s.secretEnc ?? '')
export const transport = { fetch: (url: string, init: RequestInit) => fetch(url, init) }
export async function request(s: Settings, path: string, body?: object, retryKey?: string) {
  if (process.env.DEMO_SANDBOX === '1') return { status: 403, data: {}, monthly: false }
  const token = tokenOf(s)
  if (!token) return { status: 401, data: {}, monthly: false }
  try {
    const response = await transport.fetch('https://api.line.me/v2/bot/' + path, {
      method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(10000), redirect: 'error',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(retryKey && { 'X-Line-Retry-Key': retryKey }) },
      body: body && JSON.stringify(body),
    })
    const data: Record<string, unknown> = await response.json().catch(() => null) ?? {}
    return { status: response.status, data, monthly: response.status === 429 && /monthly limit/i.test(String(data.message)) }
  } catch { return { status: 0, data: {}, monthly: false } }
}
export const push = (s: Settings, to: string, text: string, key: string) => request(s, 'message/push', { to, messages: [{ type: 'text', text }] }, key)

export function category(n: { link?: string | null; title: string }): Kind {
  const path = (n.link ?? '').split(/[?#]/)[0]
  if (/^\/(portal\/(academic\/)?timetable|portal\/vip|teacher\/schedule|schedule\/timetable)$/.test(path) ||
      (!path && /^(新排课程|课程取消|课程调整|课程不再由你授课|课程变动|课前提醒)：/.test(n.title))) return 'schedule'
  if (/^\/portal\/notices(\/|$)/.test(path)) return 'notice'
  if (/^\/(portal\/billing|orders\/|billing\/)/.test(path) || ['请确认学费', '学费缴纳提醒', '有新的请求书', '有新的领收书'].includes(n.title)) return 'billing'
  if (/^\/(academic\/filings|(portal|students)\/(residence|worktime))/.test(path) || n.link?.includes('tab=residence') ||
      ['在留期限提醒', '护照期限提醒', '入管届出', '打工时间超过上限', '请确认上个月的打工情况'].includes(n.title)) return 'residence'
  if (/^\/portal\/(course|homework|quiz|grades|reports|makeup|survey|academic\/(grades|registration))(\/|$)/.test(path)) return 'study'
  if (/^\/(service|portal)\/(applications|interviews|exams|documents|prints)(\/|$)/.test(path)) return 'service'
  return 'work'
}
export function textFor(n: Pick<Notification, 'link' | 'title' | 'content'>, lang: Lang, site: string) {
  const kind = category(n)
  const { title, content } = noticeText(n, lang)
  const body = kind === 'schedule' || kind === 'notice' ? [title, content].filter(Boolean).join('\n')
    : `${translate(labels[kind], lang)}\n${translate('有新消息，请登录查看', lang)}`
  const url = new URL(site.replace(/\/+$/, '') + '/' + (n.link ?? '').replace(/^\/+/, ''))
  url.searchParams.set('openExternalBrowser', '1')
  const suffix = '\n' + url.href
  return body.slice(0, Math.max(0, 1000 - suffix.length)).replace(/[\uD800-\uDBFF]$/, '') + suffix.slice(0, 1000)
}
