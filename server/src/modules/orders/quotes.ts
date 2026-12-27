import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { Quote } from '../../generated/prisma/client'
import { prisma } from '../../lib/prisma'
import { parse, zId, zIdParam } from '../../lib/http'
import { forbidden, notFound, conflict } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { startOfZonedDay } from '../../lib/time'
import { staff, perm } from '../../plugins/auth'
import { canEditCustomer, canViewCustomer, loadCustomer } from '../crm/util'
import { changed, line, plan, prepare, pricing, readJson, totals } from './lines'

const input = pricing.extend({ title: z.string().trim().min(1).max(191, '标题过长'), validUntil: z.coerce.date().nullish() })
const version = z.number().int().nonnegative()
const include = { order: { select: { orderNo: true } } } as const
const stored = z.array(line.safeExtend({ listPrice: z.number().nullish() })).max(50)
function present(q: Quote & { order?: { orderNo: string } | null }) {
  return { ...q, orderNo: q.order?.orderNo ?? null, items: readJson(q.items, stored), installments: readJson(q.installments, plan),
    expired: !!q.validUntil && q.validUntil < startOfZonedDay(new Date()) }
}
async function access(req: FastifyRequest, write = false) {
  const { id } = parse(zIdParam, req.params)
  const q = await prisma.quote.findFirst({ where: { id, deletedAt: null, customer: { deletedAt: null } }, include: { ...include, customer: true } })
  if (!q) throw notFound('报价不存在')
  const { customer, ...quote } = q
  if (!(write ? canEditCustomer : canViewCustomer)(staff(req), customer)) throw forbidden()
  return { quote, customer }
}
function editable(q: Quote, expected: number) {
  if (q.status === 'CONVERTED') throw conflict('已转订单的报价不可修改')
  if (q.version !== expected) throw changed()
  return { id: q.id, deletedAt: null, status: { not: 'CONVERTED' }, version: expected }
}
async function save(req: FastifyRequest, customer: { id: number; campusId: number; updatedAt: Date }, b: z.infer<typeof input>, old?: Quote) {
  const result = await prisma.$transaction(async tx => {
    const claimed = await tx.customer.updateMany({ where: { id: customer.id, updatedAt: customer.updatedAt, deletedAt: null },
      data: { updatedAt: customer.updatedAt } })
    if (!claimed.count) throw changed()
    // 报价行号仅在本报价内有效，复制和转订单时重新分配。
    const previous = old ? present(old).items.map((i,index) => ({ id: i.id ?? index+1, kind: i.kind, productId: i.productId ?? null,
      listPrice: i.listPrice ?? null, teacherIds: JSON.stringify(i.teacherIds ?? []) })) : []
    const inputRows = old ? b.items : b.items.map(({ id, ...i }) => i)
    const { items, sum } = await prepare(tx,customer.campusId,inputRows,previous)
    let lastId = Math.max(0,...previous.map(i=>i.id))
    for (const i of items) i.id ??= ++lastId
    const data = { title: b.title, currency: b.currency, validUntil: b.validUntil ?? null, note: b.note ?? null,
      items: JSON.stringify(items), installments: JSON.stringify(b.installments), ...totals(sum,b.discountAmount,b.discountReason,b.installments) }
    if (!old) return tx.quote.create({ data: { ...data, customerId: customer.id, createdById: staff(req).id } })
    const updated = await tx.quote.updateMany({ where: editable(old,old.version), data: { ...data, version: { increment: 1 } } })
    if (!updated.count) throw changed()
    return tx.quote.findUniqueOrThrow({ where: { id: old.id } })
  })
  await audit(req,old ? 'update' : 'create','Quote',result.id,{ before: old && present(old), after: present(result) })
  return present(result)
}
export default async function quotes(app: FastifyInstance) {
  const guard = { preHandler: perm('crm.customer.view','crm.customer.all','crm.pool') }
  app.get('/quotes',guard,async req => {
    const { customerId } = parse(z.object({ customerId: zId }),req.query)
    if (!canViewCustomer(staff(req),await loadCustomer(customerId))) throw forbidden()
    return (await prisma.quote.findMany({ where: { customerId, deletedAt: null }, include, orderBy: [{ updatedAt: 'desc' },{ id: 'desc' }] })).map(present)
  })
  app.get('/quotes/:id',guard,async req => present((await access(req)).quote))
  app.post('/quotes',guard,async req => {
    const b = parse(input.extend({ customerId: zId }),req.body)
    const c = await loadCustomer(b.customerId)
    if (!canEditCustomer(staff(req),c)) throw forbidden()
    return save(req,c,b)
  })
  app.put('/quotes/:id',guard,async req => {
    const { quote, customer } = await access(req,true)
    const b = parse(input.extend({ version }),req.body)
    editable(quote,b.version)
    return save(req,customer,b,quote)
  })
  app.post('/quotes/:id/copy',guard,async req => {
    const { quote, customer } = await access(req,true)
    return save(req,customer,parse(input,{ ...present(quote), title: quote.title.slice(0, 180) + '（副本）' }))
  })
  app.post('/quotes/:id/status',guard,async req => {
    const { quote } = await access(req,true)
    const b = parse(z.object({ status: z.enum(['DRAFT','ACCEPTED','VOID']), version }),req.body)
    const result = await prisma.quote.updateMany({ where: editable(quote,b.version), data: { status: b.status, version: { increment: 1 } } })
    if (!result.count) throw changed()
    await audit(req,'status','Quote',quote.id,b)
    return present((await access(req)).quote)
  })
  app.delete('/quotes/:id',guard,async req => {
    const { quote } = await access(req,true)
    const result = await prisma.quote.updateMany({ where: editable(quote,quote.version), data: { deletedAt: new Date(), version: { increment: 1 } } })
    if (!result.count) throw changed()
    await audit(req,'delete','Quote',quote.id)
    return { ok: true }
  })
}
