import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import { prisma, type Tx } from '../../lib/prisma'
import { customerVersion, lockCustomer } from '../crm/customerLock'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors'
import { parse, pageQuery, pageArgs, paged, zId } from '../../lib/http'
import { hasPerm, perm, staff, staffOnly } from '../../plugins/auth'
import { canViewCustomer } from '../crm/util'
import { basic, campuses, closed, date, edit, event, expiry, item, load, lock, manage, name, revoke, scope, sponsor, stages, transition, validateNodes, validateSource, version, view } from './service'
import { files } from './files'
import { config, upgrade } from './config'
import { documents, retentionDue } from './documents'
import { enrollment } from './enroll'
import { reports } from './reports'
const create = basic.partial().extend({ ...sponsor.shape, termId: zId, customerId: zId.optional(), note: z.string().max(500).nullish() })
const summary = {
  id: true, name: true, nativeName: true, nationality: true, status: true, owner: { select: { id: true, name: true } }, organization: { select: { id: true, name: true } }, term: { select: { name: true, docsDue: true } }
} as const
const pick = (a: object, keys: object) => Object.fromEntries(Object.entries(a).filter(([k]) => Object.hasOwn(keys, k)))

async function checkReactivation(tx: Tx, a: { id: number; customerId: number | null }) {
  const other = await tx.applicant.count({ where: {
    id: { not: a.id }, deletedAt: null, closedAt: null,
    OR: [{ reappliedFromId: a.id }, ...(a.customerId ? [{ customerId: a.customerId }] : [])],
  } })
  if (other) throw conflict('不允许此状态变更')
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

  app.get('/applicants', async (req) => {
    const me = staff(req)
    const q = parse(pageQuery.extend({
      termId: zId, ownerId: zId.optional(), organizationId: zId.optional(), nationality: name.optional(), status: name.optional(), q: name.optional()
    }), req.query)
    const filter = {
      termId: q.termId, ownerId: q.ownerId, organizationId: q.organizationId, nationality: q.nationality,
      ...(q.q && { OR: [{ name: { contains: q.q } }, { nativeName: { contains: q.q } }, { phone: { contains: q.q } }, { email: { contains: q.q } }] })
    }
    const where = { AND: [scope(me), filter] }
    const [counts, rows] = await Promise.all([
      prisma.applicant.groupBy({ by: ['status'], where, _count: { _all: true } }),
      prisma.applicant.findMany({
        where: { ...where, status: q.status }, ...pageArgs(q), orderBy: { id: 'desc' }, select: { ...summary, expiresAt: true, expectedAt: true, docs: { where: { required: true, status: { not: 'NOT_NEEDED' } }, select: { status: true } } }
      })
    ])
    const items = rows.map(({ docs, expiresAt, expectedAt, ...a }) => {
      const rank = stages.indexOf(a.status)
      const due = rank < 0 || rank >= 8 ? null : [rank < 2 ? a.term.docsDue : null, rank >= 5 ? expiresAt : null, expectedAt].filter((d): d is Date => !!d).sort((x, y) => +x - +y)[0] ?? null
      return { ...a, due, progress: `${docs.filter(d => d.status === 'CONFIRMED').length}/${docs.length}` }
    })
    const total = counts.reduce((n, c) => n + (!q.status || c.status === q.status ? c._count._all : 0), 0)
    return { ...paged(items, total, q), counts: Object.fromEntries(counts.map(c => [c.status, c._count._all])) }
  })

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
      if (!full)
        return { id: d.id, name: d.name, status: d.status, required: d.required, translation: d.translation, category: d.category }
      return { ...d, count: refs.length, files: admin ? refs : d.category === 'FINANCIAL' ? undefined : refs.map(({ ip, ...f }) => f) }
    })
    const info = admin ? a : full ? Object.fromEntries(Object.entries(a).filter(([k]) => !Object.hasOwn(sponsor.shape, k) && !['tuition', 'tuitionNote'].includes(k))) :
      { ...pick(a, basic.shape), ...pick(a, summary), term: { name: a.term.name }, studentId: a.studentId, termId: a.termId }
    return {
      ...info, docs, exams: JSON.parse(a.exams), ...(full && {
        events: a.events.map(e => ({
          ...e, fields: JSON.parse(e.fields ?? '[]').filter((k: string) => admin || !Object.hasOwn(sponsor.shape, k) && !['tuition', 'tuitionNote'].includes(k))
        }))
      }),
      ...(admin && { canPurge: !!a.closedAt && retentionDue(a.closedAt, a.campus.timezone, new Date()) })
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
      ...(c && { phone: c.phone, email: c.email, organizationId: c.organizationId, channelId: c.channelId, gender: c.gender, education: c.education }), ...b,
      campusId, name: parse(name, b.name ?? c?.name), ownerId: c?.ownerId ?? b.ownerId ?? me.id
    }
    await validateSource(campusId, data)
    return prisma.$transaction(async (tx) => {
      if (c) {
        await lockCustomer(tx, c)
        if (await tx.applicant.count({ where: { customerId: c.id, deletedAt: null, closedAt: null } }))
          throw conflict('请先在入学流程中处理该客户')
      }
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
    if (data.issuedAt && !data.expiresAt && (!a.expiresAt || +data.issuedAt !== Number(a.issuedAt) || data.expiresAt === null))
      data.expiresAt = expiry(data.issuedAt)
    if (data.issuedAt === undefined && data.expiresAt === null && a.issuedAt)
      data.expiresAt = expiry(a.issuedAt)
    validateNodes({ ...a, ...data })
    await validateSource(a.campusId, data)
    const fields = Object.keys(data).filter(k => String(data[k as keyof typeof data]) !== String(a[k as keyof typeof a]))
    await prisma.$transaction(async (tx) => {
      await lock(tx, a, v, data)
      await event(tx, req, a.id, 'EDIT', fields)
    })
    return { ok: true }
  })

  app.post(base + '/status', guard, async (req) => {
    const a = await load(req), b = parse(z.object({ version, status: name, reason: z.string().trim().max(1000).nullish() }), req.body)
    if (a.version !== b.version)
      throw conflict('记录已变更，请刷新后重试')
    const data = transition(a, b.status, b.reason)
    const reopening = closed.includes(a.status)
    const customer = reopening && a.customerId ? await customerVersion(a.customerId, a.campusId) : null
    await prisma.$transaction(async (tx) => {
      if (customer) await lockCustomer(tx, customer)
      await lock(tx, a, b.version, data)
      if (reopening) await checkReactivation(tx, a)
      if (b.status === 'COE_SUBMITTED' || closed.includes(b.status))
        await revoke(tx, a.id)
      await event(tx, req, a.id, 'STATUS', Object.keys(data), a.status, b.status, b.reason)
    })
    return { ok: true }
  })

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

  app.post(base + '/reapply', guard, async (req) => {
    const a = await load(req), { version: v, termId } = parse(z.object({ version, termId: zId }), req.body)
    if (!['WITHDRAWN', 'COE_DENIED', 'VISA_DENIED'].includes(a.status))
      throw badRequest('不允许此状态变更')
    const customer = a.customerId ? await customerVersion(a.customerId, a.campusId) : null
    return prisma.$transaction(async (tx) => {
      if (customer) await lockCustomer(tx, customer)
      await lock(tx, a, v)
      await checkReactivation(tx, a)
      if (!await tx.intakeTerm.count({ where: { id: termId, campusId: a.campusId, status: 'OPEN', startsAt: { gt: a.term.startsAt } } }))
        throw notFound()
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
