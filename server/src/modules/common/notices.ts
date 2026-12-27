/** 站内通知的可见性与翻译：站内列表和 LINE 推送共用，功能关闭后相关通知两边都不再出现 */
import { RULES } from '../../dict'
import { translate, type Lang } from '../../i18n'
import { localizeNotice } from '../schedule/notices'

const RESIDENCE = ['在留期限提醒', '护照期限提醒', '入管届出']
const INTAKE = ['请删除到期入学材料', '入学材料即将截止', '请确认学费', 'COE 即将到期', '接机提醒']
const BILLING = ['学费缴纳提醒', '有新的请求书', '有新的领收书']
const WORK = ['打工时间超过上限', '请确认上个月的打工情况']
const ACADEMIC = ['入管届出', '复学后请重新选课']
/** 标题固定、按界面语言翻译的通知；其余通知的标题是具体内容，原样显示 */
const TRANSLATED = new Set([...RESIDENCE, ...INTAKE, ...BILLING, ...WORK, ...ACADEMIC])

/** 因功能关闭而隐藏的通知标题 */
export function hiddenNotices(type: 'staff' | 'student'): string[] {
  const student = type === 'student'
  return [
    ...(RULES.academicEnabled ? [] : ACADEMIC),
    ...(RULES.residenceEnabled && (!student || RULES.residencePortal) ? [] : RESIDENCE),
    ...(RULES.residenceEnabled && RULES.workHoursEnabled && (!student || RULES.residencePortal) ? [] : WORK),
    ...(RULES.billingEnabled && (!student || RULES.billingPortal) ? [] : BILLING),
    ...(RULES.intakeEnabled ? [] : INTAKE),
  ]
}

export const noticePrefix = '/portal/notices'
export function visibleNotifications(p: { type: 'staff' | 'student'; id: number }) {
  const hidden = hiddenNotices(p.type)
  return {
    ...(p.type === 'staff' ? { userId: p.id } : { studentId: p.id }),
    ...(hidden.length && { OR: [{ title: { notIn: hidden } }, { link: { startsWith: noticePrefix } }] }),
  }
}

export function noticeText<T extends { title: string; content: string | null; link?: string | null }>(n: T, lang: Lang): T {
  if (n.link?.startsWith(noticePrefix)) return n
  return TRANSLATED.has(n.title) ? { ...n, title: translate(n.title, lang) } : localizeNotice(n, lang)
}
