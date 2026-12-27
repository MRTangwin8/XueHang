import { createHash, randomBytes } from 'node:crypto'
import { RULES } from '../../dict'
import { translate, pickLang } from '../../i18n'
import { prisma, type Tx } from '../../lib/prisma'
import { badRequest, notFound } from '../../lib/errors'
import { getSmtp, sendMail } from '../../lib/mail'
import { dayjs, fmtZoned, zonedDateTime } from '../../lib/time'
import { dateOnly, offsetMonth, remaining } from '../learning/residence'
import { confirmedMonths } from '../residence/month'
import { caseRows, decision, failedKey, retryWindow } from '../rollcall/cases'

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
export async function deliver(contactId: number, kind: Kind, now = new Date(), mail = sendMail, expectedExpiry?: Date, caseMonth?: string) {
  if (!RULES.guardianEnabled) return false
  const smtp = await getSmtp()
  const checkSmtp = () => {
    if (!smtp.enabled || !smtp.host || !smtp.fromAddress) throw badRequest('请先启用并保存 SMTP 配置')
    if (!/^https?:\/\//i.test(smtp.siteUrl) || !URL.canParse(smtp.siteUrl) || /[?#]/.test(smtp.siteUrl) || new URL(smtp.siteUrl).username) throw badRequest('请先在「邮件（SMTP）设置」中填写系统访问地址')
  }
  if (kind !== 'low') checkSmtp()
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
    let pending: string | null = null
    let failureKey: string | null = null
    let lowFailure: string | null = null
    if (kind === 'low' || kind === 'expiry') {
      let lowCase: { id: number; month: string; releasedById: number | null } | null = null
      // 与在留任务使用相同的事件日期。发送中和已成功占用唯一键；失败释放键供后续任务补发。
      if (kind === 'expiry') {
        const info = await tx.residenceInfo.findUnique({ where: { studentId: s.id }, select: { expiresAt: true } })
        if (!expectedExpiry || dateOnly(info?.expiresAt) !== dateOnly(expectedExpiry)) return
        const days = remaining(expectedExpiry, now, tz)!
        if (days < 0 || Math.min(...RULES.residenceRemindDays.filter(n => n >= days)) !== 60) return
        month = 'expiry:' + dateOnly(expectedExpiry)
      } else {
        const period = caseMonth ?? offsetMonth(fmtZoned(now, 'YYYY-MM', tz), -1)
        const row = await tx.residenceCase.findUnique({ where: { studentId_month: { studentId: s.id, month: period } } })
        if ((caseMonth && !row) || (row && !retryWindow(row, now))) return
        if (row?.status === 'CLOSED' && !await tx.setting.findUnique({ where: { key: failedKey(row.id) + contactId } })) return
        lowCase = row
        month = 'low:' + period
        lines.push(period)
      }
      if (await tx.setting.findUnique({ where: { key: legacyEvent(s.id, month) } })) return
      if (await tx.guardianLink.count({ where: { contactId, month } })) return
      if (lowCase) {
        const state = decision(await caseRows(tx, s, tz, lowCase.month, now, lowCase.id))
        if (state !== 'low' && !(state === 'hold' && lowCase.releasedById)) return
        lowFailure = failedKey(lowCase.id) + contactId
      }
    }
    if (kind === 'monthly') {
      const today = fmtZoned(now, 'YYYY-MM-DD', tz)
      if (today.slice(-2) > '07' || (!v.attendance && !v.reports && !v.grades && !v.residence)) return
      month = offsetMonth(today.slice(0, 7), -1)
      pending = `guardian.monthly.${contactId}.${month}`
      // 裸月份占用发送中/成功的唯一键；失败改为带序号的键，每月首次加两次重试。
      const attempts = await tx.guardianLink.findMany({ where: { contactId, month: { startsWith: month } }, select: { month: true } })
      if (attempts.some(a => a.month === month) || attempts.length >= 3) return
      failureKey = `${month}:failed:${attempts.length + 1}`
      lines.push(month)
      if (v.attendance) {
        const { months, live } = await confirmedMonths(s, tz, month, 1, now, tx)
        const report = months[0]!, missing = !('version' in report) && live[0]!.missing
        const { rate } = report
        if (missing && !today.endsWith('-07')) {
          await tx.setting.upsert({ where: { key: pending }, create: { key: pending, value: '1' }, update: {} })
          return
        }
        if (missing) lines.push(tr('点名核对中'))
        lines.push(tr('月度出席率') + ': ' + (rate == null ? '—' : rate.toFixed(2) + '%'))
      }
      if (v.reports) {
        const count = await tx.learningReport.count({ where: { studentId: s.id, deletedAt: null, status: 'PUBLISHED', publishedAt: { gte: zonedDateTime(month + '-01', '00:00', tz), lt: zonedDateTime(today.slice(0, 7) + '-01', '00:00', tz) } } })
        lines.push(tr('已发布报告数') + ': ' + count)
      }
    }
    if (!RULES.guardianEnabled) return
    const link = await tx.guardianLink.create({ data: { contactId, month, tokenHash: digest(token), expiresAt: new Date(+now + RULES.guardianLinkDays * 86400000) } })
    await tx.operationLog.create({ data: { action: 'issue', entity: 'GuardianLink', entityId: String(link.id), detail: JSON.stringify({ contactId, kind }) } })
    return { to: c.email, subject, text: [...lines, '', url].join('\n'), id: link.id, failureKey, pending, lowFailure }
  })
  if (!message) return false
  let sent = false
  try {
    if (kind === 'low') checkSmtp()
    sent = RULES.guardianEnabled && await mail(message.to, message.subject, message.text)
  } catch { /* 不记录 SMTP 正文或令牌 */ }
  if (sent) {
    if (message.lowFailure) await prisma.setting.deleteMany({ where: { key: message.lowFailure } })
    if (message.pending) await prisma.setting.deleteMany({ where: { key: message.pending } })
    // 并发发信可能乱序完成，旧邮件不能撤销随后签发的链接。
    await prisma.guardianLink.updateMany({ where: { contactId, id: { lt: message.id }, revokedAt: null }, data: { revokedAt: new Date() } })
    return true
  }
  await prisma.$transaction(async tx => {
    await tx.guardianLink.updateMany({ where: { id: message.id }, data: { revokedAt: new Date(), month: message.failureKey } })
    const key = message.lowFailure
    if (key) await tx.setting.upsert({ where: { key }, create: { key, value: now.toISOString() }, update: { value: now.toISOString() } })
  })
  console.error('[guardian] mail failed', contactId)
  throw badRequest('邮件发送失败')
}

export async function notifyGuardians(kind: Exclude<Kind, 'manual'>, now: Date, studentId?: number, mail = sendMail, expectedExpiry?: Date, caseMonth?: string, retryIds?: number[]) {
  if (!RULES.guardianEnabled || (kind !== 'low' && !(await getSmtp()).enabled)) return [] as number[]
  const failed: number[] = []
  const contacts = await prisma.guardianContact.findMany({ where: { studentId, status: 'ACTIVE', [kind]: true, id: retryIds && { in: retryIds },
    ...(kind === 'low' && caseMonth && { links: { none: { month: 'low:' + caseMonth } } }),
    student: RULES.academicEnabled && kind==='monthly' ? {deletedAt:null,status:'ENROLLED'} : active }, select: { id: true, student: { select: { campus: { select: { timezone: true } } } } } })
  // 1 日停机也可补发；先批量跳过已成功或已用完三次机会的联系人。
  const attempts = new Map<string, number>()
  if (kind === 'monthly') {
    const months = new Set(contacts.map(c => fmtZoned(now, 'YYYY-MM-DD', c.student.campus.timezone)).filter(d => d.slice(-2) <= '07').map(d => offsetMonth(d.slice(0, 7), -1)))
    if (!months.size) return failed
    const links = await prisma.guardianLink.findMany({ where: { OR: [...months].map(month => ({ month: { startsWith: month } })), contact: { studentId } }, select: { contactId: true, month: true } })
    for (const l of links) {
      const key = l.contactId + ':' + l.month!.slice(0, 7)
      attempts.set(key, (attempts.get(key) ?? 0) + (l.month!.length === 7 ? 3 : 1))
    }
  }
  for (const c of contacts) {
    if (kind === 'monthly') {
      const today = fmtZoned(now, 'YYYY-MM-DD', c.student.campus.timezone)
      if (today.slice(-2) > '07' || (attempts.get(c.id + ':' + offsetMonth(today.slice(0, 7), -1)) ?? 0) >= 3) continue
    }
    try { await deliver(c.id, kind, now, mail, expectedExpiry, caseMonth) } catch { failed.push(c.id); console.error('[guardian] delivery skipped', kind, c.id) }
  }
  return failed
}
