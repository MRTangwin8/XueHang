import type { FastifyInstance } from 'fastify'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { RULES } from '../../dict'
import { translate, pickLang } from '../../i18n'
import { prisma } from '../../lib/prisma'
import { getSmtp, sendMail } from '../../lib/mail'
import { badRequest, notFound, conflict } from '../../lib/errors'
import { parse } from './parse'
import { zId } from '../../lib/http'
import { dayjs, fmtZoned } from '../../lib/time'
import { perm, staff } from '../../plugins/auth'
import { digest } from '../guardian/service'
import { claim, cleanup, files, pattern, queueRemoval, stage } from './files'
import { event, item, linkStages, load, lock, revoke, version } from './service'
export const retentionDue = (closedAt: Date, tz: string, now: Date) => dayjs.utc(fmtZoned(closedAt, 'YYYY-MM-DD', tz)).add(RULES.intakeRetentionMonths, 'month').format('YYYY-MM-DD') <= fmtZoned(now, 'YYYY-MM-DD', tz)

export function validLinkSite(url: string) {
  return /^https?:\/\//i.test(url) && URL.canParse(url) && !/[?#]/.test(url) && !new URL(url).username
}

export function documents(app: FastifyInstance) {
  const guard = { preHandler: perm('intake.manage') }
  const base = '/applicants/:id'

  app.post(base + '/link', guard, async (req) => {
    const a = await load(req), me = staff(req)
    const { email, version: v } = parse(z.object({ email: z.boolean().default(false), version }), req.body)
    const smtp = await getSmtp()
    if (!validLinkSite(smtp.siteUrl))
      throw badRequest('请先在「邮件（SMTP）设置」中填写系统访问地址')
    if (!linkStages.includes(a.status))
      throw badRequest('不允许此状态变更')
    if (email && (!smtp.enabled || !smtp.host || !smtp.fromAddress))
      throw badRequest('请先启用并保存 SMTP 配置')
    if (email && !z.email().safeParse(a.email).success)
      throw badRequest('参数错误')
    const token = randomBytes(32).toString('base64url'), url = smtp.siteUrl.replace(/\/+$/, '') + '/intake/upload#t=' + token
    const expiresAt = dayjs().add(RULES.intakeLinkDays, 'day').toDate()
    const link = await prisma.$transaction(async (tx) => {
      await lock(tx, a, v)
      if (!email) {
        await revoke(tx, a.id)
        await event(tx, req, a.id, 'COPY')
      }
      return tx.intakeLink.create({ data: { applicantId: a.id, createdById: me.id, expiresAt, tokenHash: digest(token) }, select: { id: true } })
    })
    if (!email) return { url, expiresAt }
    const title = translate('提交入学材料', pickLang(a.language))
    if (!await sendMail(a.email!, title, title + '\n' + url).catch(() => false)) {
      await prisma.intakeLink.updateMany({ where: { id: link.id, revokedAt: null }, data: { revokedAt: new Date() } })
      throw badRequest('邮件发送失败')
    }
    // 较早发出的邮件可能更晚完成，不能撤销之后签发的链接。
    await prisma.$transaction(async (tx) => {
      await tx.intakeLink.updateMany({ where: { applicantId: a.id, id: { lt: link.id }, revokedAt: null }, data: { revokedAt: new Date() } })
      await event(tx, req, a.id, 'EMAIL')
    })
    return { expiresAt }
  })

  app.post(base + '/upload', guard, async (req) => {
    const a = await load(req), { docId } = parse(z.object({ docId: zId }), req.query)
    if (!await prisma.applicantDoc.count({ where: { id: docId, applicantId: a.id } }))
      throw notFound()
    const { ticket } = await stage(req, docId, 'staff')
    return { ticket }
  })
  const action = z.discriminatedUnion('action', [
    z.object({ action: z.literal('BATCH_CONFIRM'), docIds: z.array(zId).min(1).max(500) }),
    z.object({ action: z.literal('APPLY_TEMPLATE'), templateId: zId }),
    z.object({ action: z.literal('ADD'), item }), z.object({ action: z.literal('REMOVE'), docId: zId }),
    z.object({ action: z.literal('UPLOAD'), docId: zId, ticket: z.string().max(160) }),
    z.object({ action: z.literal('DELETE_FILE'), docId: zId, url: z.string().regex(pattern) }), z.object({ action: z.literal('PURGE') }),
    z.object({ action: z.enum(['NEEDS_FIX', 'CONFIRMED', 'NOT_NEEDED']), docId: zId, feedback: z.string().trim().max(1000).optional() })
  ])

  app.post(base + '/docs', guard, async (req) => {
    const a = await load(req), me = staff(req), applicantId = a.id
    const b = parse(z.intersection(action, z.object({ version })), req.body)
    await prisma.$transaction(async (tx) => {
      await lock(tx, a, b.version)
      if (b.action === 'BATCH_CONFIRM') {
        const ids = [...new Set(b.docIds)]
        const result = await tx.applicantDoc.updateMany({
          where: { applicantId, id: { in: ids }, status: { notIn: ['CONFIRMED', 'NOT_NEEDED'] } },
          data: { status: 'CONFIRMED', confirmedAt: new Date(), confirmedById: me.id, feedback: null },
        })
        if (result.count !== ids.length) throw notFound()
      }
      else if (b.action === 'APPLY_TEMPLATE') {
        const template = await tx.intakeChecklist.findUnique({ where: { id: b.templateId } })
        if (!template) throw notFound()
        const existing = await tx.applicantDoc.findMany({ where: { applicantId }, select: { name: true, sort: true } })
        const names = new Set(existing.map(d => d.name))
        let sort = Math.max(-1, ...existing.map(d => d.sort))
        const data = parse(z.array(item), JSON.parse(template.items)).filter(d => {
          if (names.has(d.name)) return false
          names.add(d.name)
          return true
        }).map(d => ({ ...d, applicantId, sort: ++sort }))
        if (!data.length) throw badRequest('清单已包含模板中的全部材料')
        await tx.applicantDoc.createMany({ data })
      }
      else if (b.action === 'ADD') {
        const last = await tx.applicantDoc.findFirst({ where: { applicantId }, orderBy: { sort: 'desc' } })
        await tx.applicantDoc.create({ data: { applicantId, ...b.item, sort: (last?.sort ?? 0) + 1 } })
      }
      else if (b.action === 'PURGE') {
        const c = await tx.campus.findUniqueOrThrow({ where: { id: a.campusId } })
        if (!a.closedAt || !retentionDue(a.closedAt, c.timezone, new Date()))
          throw badRequest('不允许此状态变更')
        for (const d of await tx.applicantDoc.findMany({ where: { applicantId } }))
          for (const f of files(d.files))
            await queueRemoval(tx, f.url)
        await tx.applicantDoc.updateMany({ where: { applicantId }, data: { files: '[]' } })
      }
      else {
        const d = await tx.applicantDoc.findFirst({ where: { id: b.docId, applicantId } })
        if (!d)
          throw notFound()
        const refs = files(d.files), where = { id: d.id }
        if (b.action === 'REMOVE') {
          if (refs.length)
            throw conflict('请先删除材料文件')
          await tx.applicantDoc.delete({ where })
        }
        else if (b.action === 'DELETE_FILE') {
          if (!refs.some(f => f.url === b.url))
            throw notFound()
          const remaining = refs.filter(f => f.url !== b.url)
          const missing = !remaining.length && d.status === 'SUBMITTED' && linkStages.includes(a.status)
          await tx.applicantDoc.update({ where, data: { files: JSON.stringify(remaining), ...(missing && { status: 'MISSING' }) } })
          await queueRemoval(tx, b.url)
        }
        else if (b.action === 'UPLOAD') {
          if (refs.length >= 5)
            throw badRequest('参数错误')
          refs.push(await claim(tx, b.ticket, me.id, d.id))
          await tx.applicantDoc.update({ where, data: { files: JSON.stringify(refs), status: 'SUBMITTED', confirmedAt: null, confirmedById: null } })
        }
        else {
          if (b.action === 'NEEDS_FIX' && refs.length >= 5) throw badRequest('材料已满五份，请先删除要替换的文件，再要求补正')
          if (b.action === 'NEEDS_FIX' && !b.feedback)
            throw badRequest('请填写原因')
          const confirmed = b.action === 'CONFIRMED'
          await tx.applicantDoc.update({ where, data: { status: b.action, feedback: b.feedback ?? null, confirmedAt: confirmed ? new Date() : null, confirmedById: confirmed ? me.id : null } })
        }
      }
      const fields = 'docIds' in b ? b.docIds.map(String) : 'docId' in b ? [String(b.docId)] : []
      await event(tx, req, a.id, b.action, fields, undefined, undefined, 'feedback' in b ? b.feedback : null)
    })
    if (b.action === 'DELETE_FILE' || b.action === 'PURGE')
      await cleanup()
    return { ok: true }
  })
}
