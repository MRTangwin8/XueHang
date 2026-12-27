import { createHash, randomBytes } from 'node:crypto'
import { RULES } from '../../dict'
import { translate, pickLang } from '../../i18n'
import { prisma, type Tx } from '../../lib/prisma'
import { badRequest, notFound } from '../../lib/errors'
import { getSmtp, sendMail } from '../../lib/mail'
import { dayjs, fmtZoned, zonedDateTime } from '../../lib/time'
import { attendance, dateOnly, offsetMonth, remaining } from '../learning/residence'

export const active = { deletedAt: null, status: { in: ['ENROLLED', 'SUSPENDED'] } }
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
export const defaults = { attendance: true, grades: true, reports: true, residence: true }
export const birthdayDay = (birthday: Date) => fmtZoned(birthday, 'YYYY-MM-DD')
export function canChoose(birthday: Date | null, tz: string, now = new Date()) {
  return RULES.guardianMinorCanOptOut || !birthday || fmtZoned(now, 'YYYY-MM-DD', tz) >= dayjs.utc(birthdayDay(birthday)).add(18, 'year').format('YYYY-MM-DD')
}
export function visibility(s: { privacy: typeof defaults | null; birthday: Date | null; campus: { timezone: string } }, now = new Date()) {
  const p = canChoose(s.birthday, s.campus.timezone, now) ? s.privacy ?? defaults : defaults
  return { attendance: p.attendance, grades: p.grades, reports: p.reports && p.grades && p.attendance, residence: p.residence && RULES.residenceEnabled }
}
export async function revoke(tx: Tx, contactId: number) {
  await tx.guardianLink.updateMany({ where: { contactId, revokedAt: null }, data: { revokedAt: new Date() } })
}
export type Kind = 'manual' | 'monthly' | 'low' | 'expiry'
export const legacyEvent = (studentId: number, event: string) => `guardian.legacy.${studentId}.${event}`
export async function deliver(contactId: number, kind: Kind, now = new Date(), mail = sendMail, expectedExpiry?: Date) {
  if (!RULES.guardianEnabled) return false
  const smtp = await getSmtp()
  if (!smtp.enabled || !smtp.host || !smtp.fromAddress) throw badRequest('请先启用并保存 SMTP 配置')
  if (!/^https?:\/\//i.test(smtp.siteUrl) || !URL.canParse(smtp.siteUrl) || /[?#]/.test(smtp.siteUrl) || new URL(smtp.siteUrl).username) throw badRequest('请先在「邮件（SMTP）设置」中填写系统访问地址')
  const token = randomBytes(32).toString('base64url')
  const url = smtp.siteUrl.replace(/\/+$/, '') + '/guardian/view#t=' + token
  const target = await prisma.guardianContact.findUnique({ where: { id: contactId }, select: { student: { select: { id: true, updatedAt: true } } } })
  if (!target) throw notFound()
  const message = await prisma.$transaction(async tx => {
    // 与联系人编辑、重发串行化，避免两封并发邮件同时持有有效链接。
    // 乐观校验学员版本并保留原更新时间；退学、结业和删除同样先更新学员，再撤销链接。
    const valid = await tx.student.updateMany({ where: { ...target.student, ...active, ...(RULES.academicEnabled && kind === 'monthly' && { status: 'ENROLLED' }) }, data: { updatedAt: target.student.updatedAt } })
    if (!valid.count) throw notFound()
    const locked = await tx.guardianContact.updateMany({ where: { id: contactId, status: 'ACTIVE', student: active }, data: { status: 'ACTIVE' } })
    if (!locked.count) throw notFound()
    const c = await tx.guardianContact.findUniqueOrThrow({ where: { id: contactId }, include: { student: { select: { id: true, name: true, enrolledAt: true, birthday: true, privacy: true, campus: { select: { timezone: true } } } } } })
    const s = c.student, tz = s.campus.timezone, v = visibility(s, now)
    if (kind !== 'manual' && !c[kind]) return
    if (kind === 'expiry' && !v.residence || kind === 'low' && (!v.attendance || !RULES.residenceEnabled)) return
    const tr = (text: string) => translate(text, pickLang(c.language))
    const subject = tr(kind === 'low' ? '出席率预警' : kind === 'expiry' ? '在留期限提醒' : '保护者简报')
    const lines = [s.name, subject]
    let month: string | null = null
    let failureKey: string | null = null
    if (kind === 'low' || kind === 'expiry') {
      // 与在留任务使用相同的事件日期。发送中和已成功占用唯一键；失败释放键供后续任务补发。
      if (kind === 'expiry') {
        const info = await tx.residenceInfo.findUnique({ where: { studentId: s.id }, select: { expiresAt: true } })
        if (!expectedExpiry || dateOnly(info?.expiresAt) !== dateOnly(expectedExpiry)) return
        const days = remaining(expectedExpiry, now, tz)!
        if (days < 0 || Math.min(...RULES.residenceRemindDays.filter(n => n >= days)) !== 60) return
        month = 'expiry:' + dateOnly(expectedExpiry)
      } else month = 'low:' + offsetMonth(fmtZoned(now, 'YYYY-MM', tz), -1)
      if (await tx.setting.findUnique({ where: { key: legacyEvent(s.id, month) } })) return
      if (await tx.guardianLink.count({ where: { contactId, month } })) return
    }
    if (kind === 'monthly') {
      const today = fmtZoned(now, 'YYYY-MM-DD', tz)
      if (!today.endsWith('-01') || (!v.attendance && !v.reports && !v.grades && !v.residence)) return
      month = offsetMonth(today.slice(0, 7), -1)
      // 裸月份占用发送中/成功的唯一键；失败改为带序号的键，每月首次加两次重试。
      const attempts = await tx.guardianLink.findMany({ where: { contactId, month: { startsWith: month } }, select: { month: true } })
      if (attempts.some(a => a.month === month) || attempts.length >= 3) return
      failureKey = `${month}:failed:${attempts.length + 1}`
      lines.push(month)
      if (v.attendance) {
        const rate = (await attendance([s], tz, month, 1, now, tx)).get(s.id)![0]!.rate
        lines.push(tr('月度出席率') + ': ' + (rate == null ? '—' : rate.toFixed(1) + '%'))
      }
      if (v.reports) {
        const count = await tx.learningReport.count({ where: { studentId: s.id, deletedAt: null, status: 'PUBLISHED', publishedAt: { gte: zonedDateTime(month + '-01', '00:00', tz), lt: zonedDateTime(today, '00:00', tz) } } })
        lines.push(tr('已发布报告数') + ': ' + count)
      }
    }
    if (!RULES.guardianEnabled) return
    const link = await tx.guardianLink.create({ data: { contactId, month, tokenHash: digest(token), expiresAt: new Date(+now + RULES.guardianLinkDays * 86400000) } })
    await tx.operationLog.create({ data: { action: 'issue', entity: 'GuardianLink', entityId: String(link.id), detail: JSON.stringify({ contactId, kind }) } })
    return { to: c.email, subject, text: [...lines, '', url].join('\n'), id: link.id, failureKey }
  })
  if (!message) return false
  let sent = false
  try {
    sent = RULES.guardianEnabled && await mail(message.to, message.subject, message.text)
  } catch { /* 不记录 SMTP 正文或令牌 */ }
  if (sent) {
    // 并发发信可能乱序完成，旧邮件不能撤销随后签发的链接。
    await prisma.guardianLink.updateMany({ where: { contactId, id: { lt: message.id }, revokedAt: null }, data: { revokedAt: new Date() } })
    return true
  }
  await prisma.guardianLink.updateMany({ where: { id: message.id }, data: { revokedAt: new Date(), month: message.failureKey } })
  console.error('[guardian] mail failed', contactId)
  throw badRequest('邮件发送失败')
}

export async function notifyGuardians(kind: Exclude<Kind, 'manual'>, now: Date, studentId?: number, mail = sendMail, expectedExpiry?: Date) {
  if (!RULES.guardianEnabled || !(await getSmtp()).enabled) return [] as number[]
  const failed: number[] = []
  const contacts = await prisma.guardianContact.findMany({ where: { studentId, status: 'ACTIVE', [kind]: true, student: RULES.academicEnabled && kind==='monthly' ? {deletedAt:null,status:'ENROLLED'} : active }, select: { id: true, student: { select: { campus: { select: { timezone: true } } } } } })
  for (const c of contacts) {
    if (kind === 'monthly' && fmtZoned(now, 'DD', c.student.campus.timezone) !== '01') continue
    try { await deliver(c.id, kind, now, mail, expectedExpiry) } catch { failed.push(c.id); console.error('[guardian] delivery skipped', kind, c.id) }
  }
  return failed
}
