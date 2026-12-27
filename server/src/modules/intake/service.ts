import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { Applicant, Prisma } from '../../generated/prisma/client'
import { DICTS, RULES } from '../../dict'
import { badRequest, conflict, notFound } from '../../lib/errors'
import { parse } from './parse'
import { zId, zIdParam } from '../../lib/http'
import { prisma, type Tx } from '../../lib/prisma'
import { dayjs } from '../../lib/time'
import { campusLimit, hasPerm, staff, type StaffPrincipal } from '../../plugins/auth'
export const stages = ['APPLIED', 'DOCS', 'SCREENING', 'ACCEPTED', 'COE_SUBMITTED', 'COE_ISSUED', 'VISA_APPLIED', 'VISA_ISSUED', 'ARRIVED', 'ENROLLED']
export const linkStages = stages.slice(0, 4)
export const closed = ['WITHDRAWN', 'REJECTED', 'COE_DENIED', 'VISA_DENIED']
export const manage = (me: StaffPrincipal) => hasPerm(me, 'intake.manage')
export const view = (me: StaffPrincipal) => manage(me) || hasPerm(me, 'intake.view')

export function campuses(me: StaffPrincipal) {
  const ids = campusLimit(me)
  return ids ? { campusId: { in: ids } } : {}
}
export const scope = (me: StaffPrincipal) => ({ deletedAt: null, ...campuses(me), ...(!view(me) && { ownerId: me.id }) })

export async function load(req: FastifyRequest) {
  const { id } = parse(zIdParam, req.params)
  const a = await prisma.applicant.findFirst({ where: { id, ...scope(staff(req)) }, include: { term: true } })
  if (!a)
    throw notFound()
  return a
}
export const date = z.iso.date().transform(s => new Date(s + 'T00:00:00Z'))
export const name = z.string().trim().min(1).max(191)
const text = z.string().trim().max(191).nullish()
const amount = z.number().nonnegative().nullish()
const currency = z.string().regex(/^[A-Z]{3}$/).nullish()
const option = (values: readonly string[]) => name.refine(v => values.includes(v), '参数错误').nullish()
export const basic = z.object({
  name, nativeName: text, gender: z.enum(['M', 'F']).nullish(), birthday: date.nullish(), nationality: z.string().trim().max(100).nullish(),
  email: z.email().nullish(), phone: text, language: z.enum(['zh-CN', 'ja', 'en', 'es', 'fr', 'pt', 'ru', 'de']).optional(), education: option(DICTS.educations),
  graduatedSchool: text, graduatedAt: date.nullish(), languageSchool: text, hours: z.number().int().nonnegative().nullish(),
  exams: z.array(z.object({ name, level: text, score: z.union([z.number(), z.string().max(50)]).nullish() })).max(30).transform(v => JSON.stringify(v)).optional(),
  duration: option(DICTS.intakeDurations), course: text, organizationId: zId.nullish(), channelId: zId.nullish(), ownerId: zId.optional()
})
export const sponsor = z.object({
  sponsorName: text, relation: option(DICTS.intakeRelations), employer: text, occupation: text,
  income: amount, incomeCurrency: currency, deposit: amount, depositCurrency: currency
})
export const nodes = z.object({
  submittedAt: date.nullish(), receipt: text, bureau: option(DICTS.intakeBureaus), issuedAt: date.nullish(),
  delivery: z.enum(['PAPER', 'ELECTRONIC']).nullish(), expiresAt: date.nullish(), tuitionAt: date.nullish(), tuition: amount, tuitionNote: text,
  sentAt: date.nullish(), tracking: text, visaAppliedAt: date.nullish(), visaIssuedAt: date.nullish(), expectedAt: date.nullish(), flight: text,
  airport: text, pickup: z.boolean().optional(), arrivedAt: date.nullish()
})
export const version = z.number().int().nonnegative()
export const edit = basic.partial().extend({ ...sponsor.shape, ...nodes.shape, note: z.string().trim().max(500).nullish(), version })
export const item = z.object({ name, category: z.enum(['IDENTITY', 'EDUCATION', 'LANGUAGE', 'FINANCIAL', 'OTHER']), required: z.boolean(), translation: z.boolean() })
export const requiredDates = ['submittedAt', 'issuedAt', 'visaAppliedAt', 'visaIssuedAt', 'arrivedAt'] as const

export function validateNodes(a: Applicant) {
  const rank = stages.indexOf(a.closedFrom ?? a.status)
  let last: Date | undefined
  for (const [i, k] of requiredDates.entries()) {
    const d = a[k]
    if (rank >= i + 4 && !d || d && last && d < last)
      throw badRequest('请检查入学流程的必填日期和先后顺序')
    if (d)
      last = d
  }
  if (a.expiresAt && a.issuedAt && a.expiresAt < a.issuedAt)
    throw badRequest('请检查入学流程的必填日期和先后顺序')
}

export function expiry(issued: Date) { return dayjs.utc(issued).add(RULES.intakeCoeMonths, 'month').toDate(); }

export function transition(a: Applicant, target: string, reason?: string | null): Prisma.ApplicantUncheckedUpdateManyInput {
  const from = a.status, rank = stages.indexOf(from), next = stages.indexOf(target)
  const closing = closed.includes(target)
  const back = rank < 0 ? target === a.closedFrom : next >= 0 && next === rank - 1
  const closeFrom: Record<string, string> = { REJECTED: 'SCREENING', COE_DENIED: 'COE_SUBMITTED', VISA_DENIED: 'VISA_APPLIED' }
  const forward = rank >= 0 && (next === rank + 1 || target === 'WITHDRAWN' || closeFrom[target] === from)
  if (from === 'ENROLLED' || target === 'ENROLLED' || from === target || !(back || forward))
    throw badRequest('不允许此状态变更')
  if ((closing || back) && !reason)
    throw badRequest('请填写原因')
  const data = {
    status: target, closedAt: closing ? new Date() : null, closedFrom: closing ? from : null, reason: closing ? reason! : null,
    coeResult: target === 'COE_DENIED' ? 'DENIED' : target === 'WITHDRAWN' && rank === 4 ? 'WITHDRAWN' : (closing ? rank : next) >= 5 ? 'ISSUED' : null,
    denial: target === 'COE_DENIED' ? reason! : null, visaResult: target === 'VISA_DENIED' ? 'DENIED' : (closing ? rank : next) >= 7 ? 'ISSUED' : null
  }
  validateNodes({ ...a, ...data })
  return data
}

// 重报来源创建后不变；事务外寻根，事务内先锁根再读整条链（含已删除的中间节点）。
export async function chainRoot(a: Applicant) {
  let root = a
  const seen = new Set<number>()
  while (root.reappliedFromId) {
    if (seen.has(root.id)) throw conflict('不允许此状态变更')
    seen.add(root.id)
    root = await prisma.applicant.findUniqueOrThrow({ where: { id: root.reappliedFromId } })
  }
  return root.id
}

export async function checkChain(tx: Tx, a: Applicant, root: number) {
  await tx.applicant.updateMany({ where: { id: root }, data: { version: { increment: 0 } } })
  if (a.customerId && await tx.applicant.count({ where: { customerId: a.customerId, id: { not: a.id }, deletedAt: null, closedAt: null } }))
    throw conflict('不允许此状态变更')
  let ids = [root], first = true
  while (ids.length) {
    const rows = await tx.applicant.findMany({
      where: first ? { id: root } : { reappliedFromId: { in: ids } }, select: { id: true, closedAt: true, deletedAt: true },
    })
    if (rows.some(r => r.id !== a.id && !r.deletedAt && !r.closedAt)) throw conflict('不允许此状态变更')
    first = false
    ids = rows.map(r => r.id)
  }
}

export async function lock(tx: Tx, a: Applicant, v: number, data: Prisma.ApplicantUncheckedUpdateManyInput = {}) {
  const r = await tx.applicant.updateMany({ where: { id: a.id, deletedAt: null, version: v, status: a.status, studentId: a.studentId }, data: { ...data, version: { increment: 1 } } })
  if (!r.count || v !== a.version)
    throw conflict('记录已变更，请刷新后重试')
}

export async function event(tx: Tx, req: FastifyRequest, applicantId: number, action: string, fields: string[] = [], before?: string, after?: string, reason?: string | null) {
  const actorId = req.user?.type === 'staff' ? req.user.id : null
  await tx.applicantEvent.create({ data: { applicantId, actorId, action, before, after, reason, fields: JSON.stringify(fields) } })
  await tx.operationLog.create({
    data: { userId: actorId, ip: req.ip, action, entity: 'Applicant', entityId: String(applicantId), detail: JSON.stringify({ before, after, fields }) }
  })
}

export async function revoke(tx: Tx, applicantId: number) {
  await tx.intakeLink.updateMany({ where: { applicantId, revokedAt: null }, data: { revokedAt: new Date() } })
}

export async function validateSource(campusId: number, data: {
  organizationId?: number | null
  ownerId?: number | null
  channelId?: number | null
}) {
  if (data.organizationId && !await prisma.organization.count({ where: { id: data.organizationId, deletedAt: null, OR: [{ campusId }, { campusId: null }] } }))
    throw notFound()
  if (data.ownerId && !await prisma.user.count({
    where: {
      id: data.ownerId, deletedAt: null, status: 'ACTIVE', OR: [
        { campusId }, { manageCampuses: { some: { campusId } } }, { roles: { some: { role: { dataScope: 'ALL' } } } }, { roles: { some: { role: { permissions: { some: { code: '*' } } } } } }
      ]
    }
  }))
    throw notFound()
  if (data.channelId && !await prisma.channel.count({ where: { id: data.channelId } }))
    throw notFound()
}
