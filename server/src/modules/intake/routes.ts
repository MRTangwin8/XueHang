import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import { prisma, type Tx } from '../../lib/prisma'
import { customerVersion, lockCustomer } from '../crm/customerLock'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors'
import { parse } from './parse'
import { zId } from '../../lib/http'
import { maskIp } from '../../lib/ipmatch'
import { hasPerm, perm, staff, staffOnly } from '../../plugins/auth'
import { canViewCustomer } from '../crm/util'
import { basic, campuses, chainRoot, checkChain, closed, date, edit, event, expiry, item, linkStages, load, lock, manage, name, nodes, revoke, scope, sponsor, stages, transition, validateNodes, validateSource, version, view } from './service'
import { files } from './files'
import { config, upgrade } from './config'
import { getSmtp } from '../../lib/mail'
import { documents, retentionDue, validLinkSite } from './documents'
import { enrollment } from './enroll'
import { reports } from './reports'
import { applicants, summary } from './list'
const create = basic.partial().extend({ ...sponsor.shape, termId: zId, customerId: zId.optional(), note: z.string().max(500).nullish() })
const pick = (a: object, keys: object) => Object.fromEntries(Object.entries(a).filter(([k]) => Object.hasOwn(keys, k)))

async function lockOpenTerm(tx: Tx, id: number, campusId: number, after?: Date) {
  const where = { id, campusId, status: 'OPEN', ...(after && { startsAt: { gt: after } }) }
  if (!(await tx.intakeTerm.updateMany({ where, data: { capacity: { increment: 0 } } })).count) throw notFound()
}

function fillExpiry(a: { issuedAt: Date | null; expiresAt: Date | null }, fields: { issuedAt?: Date | null; expiresAt?: Date | null }) {
  const issued = fields.issuedAt === undefined ? a.issuedAt : fields.issuedAt
  if (issued && !fields.expiresAt && (fields.expiresAt === null || !a.expiresAt || +issued !== Number(a.issuedAt)))
    fields.expiresAt = expiry(issued)
}
export default async function (app: FastifyInstance) {
  app.addHook('onReady', upgrade)
  app.addHook('onRequest', async (req, reply) => {
    if (!RULES.intakeEnabled)
      throw forbidden('该功能暂未开放')
    await staffOnly(req, reply)
    const me = staff(req)
    if (!view(me) && !hasPerm(me, 'crm.customer.view') && !hasPerm(me, 'crm.customer.all') && !req.routeOptions.url?.endsWith('/student/:id'))
      throw forbidden()
    reply.header('Cache-Control', 'no-store')
  })
  config(app)
  documents(app)
  enrollment(app)
  reports(app)
  const guard = { preHandler: perm('intake.manage') }
  const base = '/applicants/:id'

  app.get('/applicants', req => applicants(staff(req), req.query))

  app.get(base, async (req) => {
    const me = staff(req), admin = manage(me), full = view(me)
    const { id } = parse(z.object({ id: zId }), req.params)
    const a = await prisma.applicant.findFirst({
      where: { id, ...scope(me) }, include: {
        owner: summary.owner, organization: summary.organization, term: true, campus: { select: { timezone: true } },
        docs: { orderBy: [{ sort: 'asc' }, { id: 'asc' }] }, events: { orderBy: { id: 'desc' } }, screenings: { orderBy: { date: 'desc' } }
      }
    })
    if (!a)
      throw notFound()
    const docs = a.docs.map(d => {
      const refs = files(d.files)
      const status = linkStages.includes(a.status) && d.status === 'SUBMITTED' && d.files === '[]' ? 'MISSING' : d.status
      if (!full)
        return { id: d.id, name: d.name, status, required: d.required, translation: d.translation, category: d.category }
      return { ...d, status, count: refs.length, files: admin ? (me.readOnly ? refs.map(f => ({ ...f, ip: maskIp(f.ip) })) : refs) : d.category === 'FINANCIAL' ? undefined : refs.map(({ ip, ...f }) => f) }
    })
    const actorIds = [...new Set(a.events.map(e => e.actorId).filter((n): n is number => n != null))]
    const actors = new Map(full && actorIds.length
      ? (await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } })).map(u => [u.id, u.name]) : [])
    const info = admin ? a : full ? Object.fromEntries(Object.entries(a).filter(([k]) => !Object.hasOwn(sponsor.shape, k) && !['tuition', 'tuitionNote'].includes(k))) :
      { ...pick(a, basic.shape), ...pick(a, summary), term: { name: a.term.name }, closedFrom: a.closedFrom, studentId: a.studentId, termId: a.termId }
    return {
      ...info, docs, exams: JSON.parse(a.exams), ...(full && {
        events: a.events.map(e => ({
          ...e, actor: actors.get(e.actorId ?? 0) ?? null, fields: JSON.parse(e.fields ?? '[]').filter((k: string) => admin || !Object.hasOwn(sponsor.shape, k) && !['tuition', 'tuitionNote'].includes(k))
        }))
      }),
      ...(admin && { linkSiteReady: validLinkSite((await getSmtp()).siteUrl), canPurge: !!a.closedAt && retentionDue(a.closedAt, a.campus.timezone, new Date()) })
    }
  })

  app.post('/applicants', async (req) => {
    const me = staff(req), admin = manage(me)
    const b = parse(create, req.body)
    if (!admin && (!b.customerId || !hasPerm(me, 'crm.customer.view') && !hasPerm(me, 'crm.customer.all') || Object.keys(b).some(k => !['termId', 'customerId', 'name', 'nationality', 'language'].includes(k))))
      throw forbidden()
    const term = await prisma.intakeTerm.findFirst({ where: { id: b.termId, ...campuses(me), status: 'OPEN' } })
    if (!term)
      throw notFound()
    const campusId = term.campusId
    const c = b.customerId ? await prisma.customer.findFirst({ where: { id: b.customerId, deletedAt: null, campusId } }) : null
    if (b.customerId && (!c || !canViewCustomer(me, c) || !admin && c.ownerId !== me.id))
      throw notFound()
    const data = {
      ...(c && { nativeName: c.name, phone: c.phone, email: c.email, organizationId: c.organizationId, channelId: c.channelId, gender: c.gender, education: c.education }), ...b,
      campusId, name: parse(z.object({ name }), { name: b.name ?? c?.name }).name, ownerId: c?.ownerId ?? b.ownerId ?? me.id
    }
    await validateSource(campusId, data)
    return prisma.$transaction(async (tx) => {
      if (c) await lockCustomer(tx, c)
      await lockOpenTerm(tx, b.termId, campusId)
      if (c && await tx.applicant.count({ where: { customerId: c.id, deletedAt: null, closedAt: null } }))
        throw conflict('请先在入学流程中处理该客户')
      const templates = await tx.intakeChecklist.findMany()
      const template = templates.find(t => JSON.parse(t.countries).includes(data.nationality)) ?? templates.find(t => t.countries === '[]')
      if (!template)
        throw badRequest('材料模板国籍重复或缺少默认模板')
      const docs = z.array(item).parse(JSON.parse(template.items)).map((d, sort) => ({ ...d, sort }))
      const { id } = await tx.applicant.create({ data: { ...data, docs: { create: docs } } })
      await event(tx, req, id, 'CREATE', [], undefined, 'APPLIED')
      return { id }
    })
  })

  app.put(base, guard, async (req) => {
    const a = await load(req), { version: v, ...data } = parse(edit, req.body)
    fillExpiry(a, data)
    validateNodes({ ...a, ...data })
    await validateSource(a.campusId, data)
    const fields = Object.keys(data).filter(k => String(data[k as keyof typeof data]) !== String(a[k as keyof typeof a]))
    await prisma.$transaction(async (tx) => {
      await lock(tx, a, v, data)
      await event(tx, req, a.id, 'EDIT', fields)
    })
    return { ok: true }
  })

  async function changeStatus(req: FastifyRequest) {
    const a = await load(req), b = parse(nodes.extend({
      version, status: name, reason: z.string().trim().max(1000).nullish(), confirmMissing: z.boolean().optional(),
    }), req.body)
    if (a.version !== b.version)
      throw conflict('记录已变更，请刷新后重试')
    const { version: v, status, reason, confirmMissing, ...fields } = b
    const allowed: Record<string, string[]> = {
      COE_SUBMITTED: ['submittedAt', 'receipt', 'bureau'],
      COE_ISSUED: ['issuedAt', 'delivery', 'expiresAt', 'tuitionAt', 'tuition', 'tuitionNote'],
      VISA_APPLIED: ['visaAppliedAt', 'sentAt', 'tracking', 'tuitionAt', 'tuition', 'tuitionNote'],
      VISA_ISSUED: ['visaIssuedAt', 'expectedAt', 'flight', 'airport', 'pickup'],
      ARRIVED: ['arrivedAt', 'flight', 'airport', 'pickup'],
    }
    if (Object.keys(fields).some(k => !allowed[status]?.includes(k) || stages.indexOf(a.status) !== stages.indexOf(status) - 1))
      throw badRequest('请只填写当前步骤的资料')
    if (status === 'COE_ISSUED') fillExpiry(a, fields)
    const reopening = closed.includes(a.status)
    const root = reopening ? await chainRoot(a) : null
    const customer = reopening && a.customerId ? await customerVersion(a.customerId, a.campusId) : null
    await prisma.$transaction(async (tx) => {
      if (customer) await lockCustomer(tx, customer)
      if (root) await checkChain(tx, a, root)
      await lock(tx, a, v, fields)
      const screening = a.status === 'DOCS' && status === 'SCREENING'
      const submitting = a.status === 'ACCEPTED' && status === 'COE_SUBMITTED'
      if (screening || submitting) {
        const missing = await tx.applicantDoc.count({
          where: { applicantId: a.id, required: true, status: { notIn: ['CONFIRMED', 'NOT_NEEDED'] } },
        })
        if (missing && screening && !confirmMissing)
          throw badRequest(`还有 ${missing} 份必交材料未确认，是否继续提交审查？`, { missingRequired: missing, confirmMissing: true })
        if (missing && submitting && !reason)
          throw badRequest(`还有 ${missing} 份必交材料未确认，请先确认或填写原因`, { missingRequired: missing })
      }
      const data = transition({ ...a, ...fields }, status, reason)
      await tx.applicant.update({ where: { id: a.id }, data })
      if (b.status === 'COE_SUBMITTED' || closed.includes(b.status))
        await revoke(tx, a.id)
      await event(tx, req, a.id, 'STATUS', Object.keys({ ...data, ...fields }), a.status, b.status, b.reason)
    })
    return { ok: true }
  }
  app.put(base + '/status', guard, changeStatus)
  app.post(base + '/status', guard, changeStatus)

  app.post(base + '/screenings', guard, async (req) => {
    const a = await load(req), { version: v, ...data } = parse(z.object({
      version, date, method: z.enum(['INTERVIEW', 'WRITTEN', 'ONLINE']), examiner: name, score: z.number().nullish(), result: z.enum(['PASS', 'FAIL', 'HOLD']), note: z.string().max(500).nullish()
    }), req.body)
    await prisma.$transaction(async (tx) => {
      await lock(tx, a, v)
      await tx.applicantScreening.create({ data: { ...data, applicantId: a.id } })
      await event(tx, req, a.id, 'SCREENING', [data.result])
    })
    return { ok: true }
  })

  app.put(base + '/term', guard, async req => {
    const a = await load(req)
    const b = parse(z.object({ version, termId: zId, reason: name }), req.body)
    if (!stages.slice(0, 4).includes(a.status) || a.termId === b.termId)
      throw badRequest('仅可在提交入管前更换入学期')
    await prisma.$transaction(async tx => {
      await lockOpenTerm(tx, b.termId, a.campusId)
      await lock(tx, a, b.version)
      const term = await tx.intakeTerm.findUniqueOrThrow({ where: { id: b.termId } })
      await tx.applicant.update({ where: { id: a.id }, data: { termId: b.termId } })
      await revoke(tx, a.id)
      await event(tx, req, a.id, 'CHANGE_TERM', ['termId'], a.term.name, term.name, b.reason)
    })
    return { ok: true }
  })

  app.post(base + '/reapply', guard, async (req) => {
    const a = await load(req), { version: v, termId } = parse(z.object({ version, termId: zId }), req.body)
    if (!['WITHDRAWN', 'COE_DENIED', 'VISA_DENIED'].includes(a.status))
      throw badRequest('不允许此状态变更')
    const root = await chainRoot(a)
    const customer = a.customerId ? await customerVersion(a.customerId, a.campusId) : null
    return prisma.$transaction(async (tx) => {
      if (customer) await lockCustomer(tx, customer)
      await lockOpenTerm(tx, termId, a.campusId, a.term.startsAt)
      await checkChain(tx, a, root)
      await lock(tx, a, v)
      const old = await tx.applicantDoc.findMany({ where: { applicantId: a.id } })
      const docs = old.map(d => ({
        ...item.parse(d), sort: d.sort, ...(d.status === 'CONFIRMED' && { files: d.files, status: d.status, confirmedAt: d.confirmedAt, confirmedById: d.confirmedById })
      }))
      const { id } = await tx.applicant.create({
        data: {
          ...pick(a, basic.shape), ...pick(a, sponsor.shape), name: a.name, ownerId: a.ownerId, customerId: a.customerId, campusId: a.campusId, termId, reappliedFromId: a.id, docs: { create: docs }
        }
      })
      await event(tx, req, a.id, 'REAPPLY', [String(id)])
      await event(tx, req, id, 'REAPPLY', [String(a.id)], undefined, 'APPLIED')
      return { id }
    })
  })

  app.delete(base, guard, async (req) => {
    const a = await load(req), v = parse(z.coerce.number().int().nonnegative(), (req.query as {
      version: string
    }).version)
    if (!['APPLIED', 'DOCS', ...closed].includes(a.status))
      throw badRequest('不允许此状态变更')
    await prisma.$transaction(async (tx) => {
      await lock(tx, a, v, { deletedAt: new Date() })
      await revoke(tx, a.id)
      // Soft deletion must never silently destroy retained evidence.
      if (await tx.applicantDoc.count({ where: { applicantId: a.id, files: { not: '[]' } } }))
        throw conflict('请先删除材料文件')
      await event(tx, req, a.id, 'DELETE')
    })
    return { ok: true }
  })
}
