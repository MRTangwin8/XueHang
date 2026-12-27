import quotes from './quotes'
import { changed, lines, MAX, money, orderTitle, plan, prepare, pricing, subtotal, syncExpiry, syncLines, teachers, totals } from './lines'
import { canEditCustomer } from '../crm/util'
import { workbookBuffer } from '../../lib/excel'
import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import type { Prisma } from '../../generated/prisma/client'
import ExcelJS from 'exceljs'
import { prisma } from '../../lib/prisma'
import { once, zRequestId } from '../../lib/once'
import { withLock } from '../../lib/lock'
import { claimVersion, digest, stale, zVersion } from '../../lib/version-guard'
import { parse, pageQuery, pageArgs, paged, zIdParam, zId, zOptStr } from '../../lib/http'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors'
import { andCampus, inCampus, perm, staff, staffOnly, hasPerm, scopeWhere, type StaffPrincipal } from '../../plugins/auth'
import { audit } from '../../lib/audit'
import { dayjs, DEFAULT_TZ, fmtZoned } from '../../lib/time'
import { dayRange } from '../crm/util'
import { DICTS } from '../../dict'
import { studentAccess } from '../students/service'
import { nextOrderNo, recalcOrder, orderVisible, loadOrderForAccess, orderScope } from './service'

// ------------------------------------------------------------------
// zod 片段
// ------------------------------------------------------------------
const optDate = z.preprocess((v) => (v === '' ? null : v), z.coerce.date().nullable().optional())
const optNum = z.preprocess((v) => (v === '' ? null : v), z.coerce.number().nullable().optional())
const optInt = z.preprocess((v) => (v === '' ? null : v), z.coerce.number().int().min(0).max(MAX).nullable().optional())
const optId = z.preprocess((v) => (v === '' || v === 0 ? null : v), z.coerce.number().int().positive().nullable().optional())
const boolish = z.preprocess((v) => (v === 'true' || v === '1' ? true : v === 'false' || v === '0' ? false : v), z.boolean().optional())

const PAYMENT_METHODS = DICTS.paymentMethods as readonly string[]
const PAYMENT_KINDS = DICTS.paymentKinds as readonly string[]

const paymentBody = z.object({
  amount: z.coerce.number({ error: '请填写缴费金额' }).int('金额须为整数').positive('缴费金额须大于 0').max(MAX),
  method: z.string({ error: '请选择缴费方式' }).refine((v) => PAYMENT_METHODS.includes(v), '缴费方式无效'),
  kind: z
    .string()
    .default('报名缴费')
    .refine((v) => PAYMENT_KINDS.includes(v), '缴费类别无效'),
  paidAt: optDate,
  note: zOptStr,
  receiptUrl: zOptStr,
})

const productBody = z.object({
  type: z.enum(['SINGLE', 'PACKAGE'], { error: '课程类型无效' }),
  name: z.string({ error: '请填写课程名称' }).trim().min(1, '请填写课程名称'),
  category: zOptStr,
  price: z.coerce.number({ error: '请填写价格' }).int('价格须为整数').min(0, '价格不能为负').max(MAX),
  originalPrice: optInt,
  vipHours: optNum,
  description: zOptStr,
  active: z.boolean().default(true),
  sort: z.coerce.number().int().default(50),
  campusId: optId,
  itemIds: z.array(zId).default([]),
})

const userLite = { select: { id: true, name: true } } as const
const studentLite = { select: { id: true, name: true, studentNo: true } } as const
const refundPacks = {
  where: { deletedAt: null }, orderBy: { id: 'asc' },
  select: { id: true, name: true, subject: true, totalHours: true, usedHours: true, pendingHours: true, status: true },
} as const

async function sumsByCurrency<T extends { currency: string; _sum: { amount: number | null } }>(rows: T[]) {
  const sums: Record<string, number> = {}
  for (const r of rows) sums[r.currency] = (sums[r.currency] ?? 0) + (r._sum.amount ?? 0)
  return sums
}

function sendXlsx(reply: FastifyReply, name: string, buf: ArrayBuffer | Buffer) {
  return reply
    .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
    .send(Buffer.from(buf as ArrayBuffer))
}

// ------------------------------------------------------------------
// 缴费明细 where（列表与导出共用）
// ------------------------------------------------------------------
const paymentQuery = pageQuery.extend({
  from: z.string().optional(),
  to: z.string().optional(),
  method: z.string().optional(),
  kind: z.string().optional(),
  payeeId: z.coerce.number().int().optional(),
  campusId: z.coerce.number().int().optional(),
  orderId: z.coerce.number().int().optional(),
  q: z.string().trim().optional(),
})

function paymentWhere(me: StaffPrincipal, q: z.infer<typeof paymentQuery>): Prisma.PaymentWhereInput {
  const sc = orderScope(me, 'payeeId')
  const orderW: Prisma.OrderWhereInput = { deletedAt: null }
  const and: Prisma.PaymentWhereInput[] = []
  if (sc.kind === 'all') Object.assign(orderW, sc.where)
  else and.push({ payeeId: me.id })
  andCampus(orderW, q.campusId)
  if (q.q) orderW.OR = [{ orderNo: { contains: q.q } }, { student: { name: { contains: q.q } } }, { student: { studentNo: { contains: q.q } } }]
  and.push({ order: orderW })
  const paidAt = dayRange(q.from, q.to)
  if (paidAt) and.push({ paidAt })
  if (q.method) and.push({ method: q.method })
  if (q.kind) and.push({ kind: q.kind })
  if (q.payeeId) and.push({ payeeId: q.payeeId })
  if (q.orderId) and.push({ orderId: q.orderId })
  return { AND: and }
}

export default async function (app: FastifyInstance) {
  await quotes(app)
  // ================================================================
  // 课程产品（单期 / 套餐）
  // ================================================================
  app.get('/products', { preHandler: staffOnly }, async (req) => {
    const q = parse(
      z.object({ type: z.enum(['SINGLE', 'PACKAGE']).optional(), q: z.string().trim().optional(), active: boolish, campusId: z.coerce.number().int().optional() }),
      req.query,
    )
    const where: Prisma.CourseProductWhereInput = { deletedAt: null }
    if (q.type) where.type = q.type
    if (q.q) where.name = { contains: q.q }
    if (q.active !== undefined) where.active = q.active
    if (q.campusId) where.OR = [{ campusId: q.campusId }, { campusId: null }]
    const rows = await prisma.courseProduct.findMany({
      where,
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      include: {
        campus: { select: { id: true, name: true } },
        packageItems: { include: { product: { select: { id: true, name: true, price: true, deletedAt: true } } } },
      },
    })
    return rows.map(({ packageItems, ...p }) => {
      const items = packageItems.filter((i) => !i.product.deletedAt).map((i) => ({ id: i.product.id, name: i.product.name, price: i.product.price }))
      return { ...p, items, itemIds: items.map((i) => i.id) }
    })
  })

  async function checkItemIds(itemIds: number[]) {
    if (!itemIds.length) return
    const n = await prisma.courseProduct.count({ where: { id: { in: itemIds }, type: 'SINGLE', deletedAt: null } })
    if (n !== new Set(itemIds).size) throw badRequest('套餐只能包含有效的单期课程')
  }

  app.post('/products', { preHandler: perm('product.manage') }, async (req) => {
    const body = parse(productBody, req.body)
    const itemIds = body.type === 'PACKAGE' ? [...new Set(body.itemIds)] : []
    await checkItemIds(itemIds)
    const { itemIds: _i, ...data } = body
    const p = await prisma.courseProduct.create({
      data: { ...data, packageItems: { create: itemIds.map((productId) => ({ productId })) } },
    })
    await audit(req, 'create', 'CourseProduct', p.id, { name: p.name, type: p.type })
    return p
  })

  app.put('/products/:id', { preHandler: perm('product.manage') }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const body = parse(productBody, req.body)
    const old = await prisma.courseProduct.findFirst({ where: { id, deletedAt: null } })
    if (!old) throw notFound('课程不存在')
    if (old.type !== body.type) throw badRequest('不能修改课程类型')
    const itemIds = body.type === 'PACKAGE' ? [...new Set(body.itemIds)].filter((x) => x !== id) : []
    await checkItemIds(itemIds)
    const { itemIds: _i, ...data } = body
    await prisma.$transaction(async (tx) => {
      await tx.courseProduct.update({ where: { id }, data })
      if (body.type === 'PACKAGE') {
        await tx.packageItem.deleteMany({ where: { packageId: id } })
        if (itemIds.length) await tx.packageItem.createMany({ data: itemIds.map((productId) => ({ packageId: id, productId })) })
      }
    })
    await audit(req, 'update', 'CourseProduct', id, { name: body.name })
    return { ok: true }
  })

  app.patch('/products/:id', { preHandler: perm('product.manage') }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const data = parse(z.object({ active: z.boolean() }).strict(), req.body)
    if (!(await prisma.courseProduct.updateMany({ where: { id, deletedAt: null }, data })).count) throw notFound('课程不存在')
    await audit(req, 'update', 'CourseProduct', id, data)
    return { ok: true }
  })

  app.delete('/products/:id', { preHandler: perm('product.manage') }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const p = await prisma.courseProduct.findFirst({ where: { id, deletedAt: null } })
    if (!p) throw notFound('课程不存在')
    await prisma.courseProduct.update({ where: { id }, data: { deletedAt: new Date(), active: false } })
    await audit(req, 'delete', 'CourseProduct', id, { name: p.name })
    return { ok: true }
  })

  // ================================================================
  // 缴费明细 / 导出（静态路径，放在 /:id 之前便于阅读）
  // ================================================================
  app.get('/payments', { preHandler: perm('order.view', 'order.all') }, async (req) => {
    const me = staff(req)
    const q = parse(paymentQuery, req.query)
    const where = paymentWhere(me, q)
    const [items, total, groups] = await Promise.all([
      prisma.payment.findMany({
        where,
        ...pageArgs(q),
        orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
        include: {
          payee: userLite,
          order: { select: { id: true, orderNo: true, campusId: true, campus: { select: { name: true } }, student: studentLite, items: { select: { name: true }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] }, package: { select: { name: true } } } },
        },
      }),
      prisma.payment.count({ where }),
      prisma.payment.groupBy({ by: ['currency'], where, _sum: { amount: true } }),
    ])
    const protectedIds = await receiptPayments(items)
    const today = fmtZoned(new Date(), 'YYYY-MM-DD', DEFAULT_TZ)
    return { ...paged(items.map(p => ({ ...p, deletable: !me.readOnly && hasPerm(me,'order.all') && !protectedIds.has(p.id) && fmtZoned(p.createdAt,'YYYY-MM-DD',DEFAULT_TZ) === today })), total, q), sums: await sumsByCurrency(groups) }
  })

  async function receiptPayments(rows: { id: number }[]) {
    const docs = await prisma.billingDocument.findMany({ where: { paymentId: { in: rows.map(p => p.id) }, kind: 'RECEIPT', voidedAt: null }, select: { paymentId: true } })
    return new Set(docs.map(d => d.paymentId))
  }

  app.get('/payments/export', { preHandler: perm('order.view', 'order.all') }, async (req, reply) => {
    const me = staff(req)
    const q = parse(paymentQuery, req.query)
    const page = (cursor?: number) => prisma.payment.findMany({
      where: paymentWhere(me, q),
      orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
      take: 2000, ...(cursor && { cursor: { id: cursor }, skip: 1 }),
      include: {
        payee: userLite,
        order: { select: { orderNo: true, campus: { select: { name: true } }, student: studentLite, items: { select: { name: true }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] }, package: { select: { name: true } } } },
      },
    })
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('缴费明细')
    ws.columns = [
      { header: '缴费日期', key: 'paidAt', width: 14 },
      { header: '订单号', key: 'orderNo', width: 16 },
      { header: '学号', key: 'studentNo', width: 12 },
      { header: '学员', key: 'student', width: 12 },
      { header: '订单明细', key: 'pkg', width: 24 },
      { header: '类别', key: 'kind', width: 16 },
      { header: '方式', key: 'method', width: 12 },
      { header: '币种', key: 'currency', width: 8 },
      { header: '金额', key: 'amount', width: 12 },
      { header: '经手人', key: 'payee', width: 10 },
      { header: '校区', key: 'campus', width: 12 },
      { header: '备注', key: 'note', width: 30 },
    ]
    ws.getRow(1).font = { bold: true }
    const sums: Record<string, number> = {}
    async function* payments() {
      let cursor: number | undefined
      for (;;) {
        const rows = await page(cursor)
        yield* rows
        if (rows.length < 2000) return
        cursor = rows[rows.length - 1]!.id
      }
    }
    for await (const r of payments()) {
      sums[r.currency] = (sums[r.currency] ?? 0) + r.amount
      ws.addRow({
        paidAt: fmtZoned(r.paidAt, 'YYYY-MM-DD', DEFAULT_TZ),
        orderNo: r.order.orderNo,
        studentNo: r.order.student.studentNo,
        student: r.order.student.name,
        pkg: orderTitle(r.order),
        kind: r.kind,
        method: r.method,
        currency: r.currency,
        amount: r.amount,
        payee: r.payee?.name ?? '',
        campus: r.order.campus.name,
        note: r.note ?? '',
      })
    }
    for (const [cur, amt] of Object.entries(sums)) {
      const row = ws.addRow({ kind: '合计', currency: cur, amount: amt })
      row.font = { bold: true }
    }
    ws.getColumn('amount').numFmt = '#,##0'
    const buf = await workbookBuffer(wb)
    return sendXlsx(reply, `缴费明细_${dayjs().tz(DEFAULT_TZ).format('YYYYMMDD')}.xlsx`, buf)
  })

  app.delete('/payments/:pid', { preHandler: perm('order.all') }, async (req) => {
    const me = staff(req)
    const { pid } = parse(z.object({ pid: zId }), req.params)
    const p = await prisma.payment.findUnique({ where: { id: pid }, include: { order: { include: { student: { select: { salesId: true } } } } } })
    if (!p || p.order.deletedAt) throw notFound('缴费记录不存在')
    if (!orderVisible(me, p.order)) throw forbidden('无权操作该订单')
    const today = dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD')
    await prisma.$transaction(async (tx) => {
      const lock = await tx.order.updateMany({ where: { id: p.orderId, deletedAt: null, updatedAt: p.order.updatedAt }, data: { updatedAt: new Date(Math.max(Date.now(), +p.order.updatedAt+1)) } })
      if (!lock.count) throw changed()
      const current = await tx.payment.findUnique({ where: { id: pid }, include: { order: true } })
      if (!current || current.orderId !== p.orderId || current.order.deletedAt || !orderVisible(me,current.order)) throw notFound('缴费记录不存在')
      if (await tx.billingDocument.count({ where: { paymentId: pid, kind: 'RECEIPT', voidedAt: null } })) throw conflict('该缴费已开领收书，请先作废领收书')
      if (fmtZoned(current.createdAt, 'YYYY-MM-DD', DEFAULT_TZ) !== today) throw badRequest('只能删除当天登记的缴费记录')
      const refunded = (await tx.refund.aggregate({ where: { orderId: p.orderId }, _sum: { amount: true } }))._sum.amount ?? 0
      if (current.order.paidAmount - current.amount < refunded) throw badRequest('删除后已收金额将少于已退金额，无法删除')
      await tx.payment.delete({ where: { id: pid } })
      await recalcOrder(tx, p.orderId)
    })
    await audit(req, 'delete', 'Payment', pid, { orderNo: p.order.orderNo, amount: p.amount })
    return { ok: true }
  })

  // ================================================================
  // 退费记录
  // ================================================================
  app.get('/refunds', { preHandler: perm('order.refund', 'order.all') }, async (req) => {
    const me = staff(req)
    const q = parse(
      pageQuery.extend({
        from: z.string().optional(),
        to: z.string().optional(),
        method: z.string().optional(),
        campusId: z.coerce.number().int().optional(),
        q: z.string().trim().optional(),
      }),
      req.query,
    )
    const orderW: Prisma.OrderWhereInput = { deletedAt: null, ...(scopeWhere(me) as Prisma.OrderWhereInput) }
    andCampus(orderW, q.campusId)
    if (q.q) orderW.OR = [{ orderNo: { contains: q.q } }, { student: { name: { contains: q.q } } }, { student: { studentNo: { contains: q.q } } }]
    const where: Prisma.RefundWhereInput = { order: orderW }
    const range = dayRange(q.from, q.to)
    if (range) where.refundedAt = range
    if (q.method) where.method = q.method
    const [items, total, groups] = await Promise.all([
      prisma.refund.findMany({
        where,
        ...pageArgs(q),
        orderBy: [{ refundedAt: 'desc' }, { id: 'desc' }],
        include: {
          operator: userLite,
          order: { select: { id: true, orderNo: true, campus: { select: { name: true } }, student: studentLite, items: { select: { name: true }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] }, package: { select: { name: true } } } },
        },
      }),
      prisma.refund.count({ where }),
      prisma.refund.groupBy({ by: ['currency'], where, _sum: { amount: true } }),
    ])
    return { ...paged(items, total, q), sums: await sumsByCurrency(groups) }
  })

  // ================================================================
  // 订单
  // ================================================================
  app.post('/', { preHandler: perm('student.enroll', 'order.pay') }, async (req) => {
    const me = staff(req)
    const body = parse(pricing.extend({ requestId: zRequestId, studentId: zId, signedAt: optDate, expireAt: optDate, salesId: optId,
      firstPayment: paymentBody.nullish(), quoteId: zId.nullish(), quoteVersion: z.number().int().nonnegative().optional() }).strict(), req.body)
    if (body.firstPayment && !hasPerm(me, 'order.pay')) throw forbidden()
    const create = () => prisma.$transaction(async tx => {
      const result = await once(tx, `order.${me.id}.${body.studentId}`, body.requestId, body, async () => {
        if (body.quoteId && body.quoteVersion !== undefined) {
          const claim = await tx.quote.updateMany({ where: { id: body.quoteId, version: body.quoteVersion, deletedAt: null }, data: { version: { increment: 0 } } })
          if (!claim.count) throw changed()
        }
        const student = await tx.student.findFirst({ where: { id: body.studentId, deletedAt: null } })
        if (!student) throw notFound('学员不存在')
        if (!(hasPerm(me,'order.all') && inCampus(me,student.campusId)) && !studentAccess(me,student).canView && student.salesId !== me.id)
          throw forbidden('无权为该学员下单')
        if (body.salesId && !await tx.user.count({ where: { id: body.salesId, deletedAt: null } })) throw badRequest('销售顾问工号不存在')
        const { items, summary, sum, reductions } = await prepare(tx,student.campusId,body.items.map(({ id, ...i }) => i))
        const amounts = totals(sum,body.discountAmount,body.discountReason,body.installments)
        const fp = body.firstPayment
        if (fp && fp.amount > amounts.payableAmount) throw badRequest('首付款金额不得超过应收')
        const o = await tx.order.create({ data: {
          orderNo: await nextOrderNo(tx), studentId: student.id, campusId: student.campusId,
          salesId: body.salesId === undefined ? me.id : body.salesId, ...summary, ...amounts, currency: body.currency,
          signedAt: body.signedAt ?? new Date(), expireAt: body.expireAt, note: body.note,
          installments: { create: body.installments },
        } })
        if (body.quoteId) {
          const q = await tx.quote.findFirst({ where: { id: body.quoteId, deletedAt: null, customer: { deletedAt: null } }, include: { customer: true } })
          if (!q || !canEditCustomer(me,q.customer)) throw forbidden()
          if (q.customer.studentId !== student.id) throw badRequest('报价与学员不匹配')
          const r = await tx.quote.updateMany({ where: { id: q.id, version: body.quoteVersion ?? q.version, deletedAt: null, status: { in: ['DRAFT','ACCEPTED'] }, orderId: null,
            customer: { studentId: student.id, deletedAt: null } }, data: { status: 'CONVERTED', orderId: o.id, version: { increment: 1 } } })
          if (!r.count) throw conflict('报价已失效或已转订单')
        }
        await syncLines(tx,o,items,[],[])
        if (fp) await tx.payment.create({ data: { ...fp, paidAt: fp.paidAt ?? new Date(), orderId: o.id, currency: o.currency, payeeId: me.id } })
        const order = await recalcOrder(tx,o.id)
        await tx.operationLog.create({ data: { action: 'create', entity: 'Order', entityId: String(o.id), userId: me.id, ip: req.ip,
          detail: JSON.stringify({ ...order, items, reductions, installments: body.installments, firstPayment: fp?.amount, quoteId: body.quoteId }) } })
        return order.id
      })
      const order = await tx.order.findFirst({ where: { id: result.id, studentId: body.studentId, deletedAt: null },
        include: { items: { select: { name: true }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] }, package: { select: { id: true, name: true } } } })
      if (!order) throw notFound('订单不存在')
      if (result.repeated) {
        const student = await tx.student.findFirst({ where: { id: body.studentId, deletedAt: null } })
        if (!student || (!orderVisible(me, { ...order, student }) && !studentAccess(me, student).canView)) throw forbidden()
      }
      return order
    })
    for (let retry = 0; ; retry++) {
      try { return await create() } catch (e) {
        const err = e as { code?: string; meta?: unknown }
        if (retry >= 3 || err.code !== 'P2002' || !JSON.stringify(err.meta ?? {}).includes('orderNo')) throw e
      }
    }
  })

  app.get('/', { preHandler: perm('order.view', 'order.all') }, async (req) => {
    const me = staff(req)
    const q = parse(
      pageQuery.extend({
        scope: z.enum(['mine', 'all']).optional(),
        q: z.string().trim().optional(),
        status: z.string().optional(),
        studentId: z.coerce.number().int().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
        salesId: z.coerce.number().int().optional(),
        campusId: z.coerce.number().int().optional(),
        packageId: z.coerce.number().int().optional(),
      }),
      req.query,
    )
    const scope = q.scope ?? (hasPerm(me, 'order.all') ? 'all' : 'mine')
    const and: Prisma.OrderWhereInput[] = [{ deletedAt: null }]
    if (scope === 'all') {
      if (!hasPerm(me, 'order.all')) throw forbidden()
      and.push(scopeWhere(me) as Prisma.OrderWhereInput)
    } else and.push({ salesId: me.id })
    if (q.q) and.push({ OR: [{ orderNo: { contains: q.q } }, { student: { name: { contains: q.q } } }, { student: { studentNo: { contains: q.q } } }] })
    if (q.status) and.push({ status: q.status })
    if (q.studentId) and.push({ studentId: q.studentId })
    if (q.salesId && scope === 'all') and.push({ salesId: q.salesId })
    if (q.campusId) and.push({ campusId: q.campusId })
    if (q.packageId) and.push({ OR: [{ packageId: q.packageId }, { items: { some: { productId: q.packageId } } }] })
    const range = dayRange(q.from, q.to)
    if (range) and.push({ signedAt: range })
    const where: Prisma.OrderWhereInput = { AND: and }
    const [items, total, groups, unpaid] = await Promise.all([
      prisma.order.findMany({
        where,
        ...pageArgs(q),
        orderBy: { id: 'desc' },
        include: { items: { select: { name: true }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] }, student: studentLite, package: { select: { id: true, name: true } }, sales: userLite, campus: { select: { id: true, name: true } } },
      }),
      prisma.order.count({ where }),
      prisma.order.groupBy({
        by: ['currency'],
        where: { AND: [where, { status: { not: 'CANCELLED' } }] },
        _sum: { payableAmount: true, paidAmount: true, refundedAmount: true },
      }),
      // 待收只算还没收齐的订单，别的订单多收的钱不能抵
      prisma.order.groupBy({
        by: ['currency'],
        where: { AND: [where, { status: { in: ['UNPAID', 'PARTIAL'] } }] },
        _sum: { payableAmount: true, paidAmount: true },
      }),
    ])
    const owed = new Map(unpaid.map((g) => [g.currency, (g._sum.payableAmount ?? 0) - (g._sum.paidAmount ?? 0)]))
    const sums: Record<string, { payable: number; paid: number; refunded: number; outstanding: number }> = {}
    for (const g of groups)
      sums[g.currency] = { outstanding: owed.get(g.currency) ?? 0, payable: g._sum.payableAmount ?? 0, paid: g._sum.paidAmount ?? 0, refunded: g._sum.refundedAmount ?? 0 }
    return { ...paged(items, total, q), scope, sums }
  })

  app.get('/:id', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const o = await prisma.order.findFirst({
      where: { id, deletedAt: null },
      include: {
        student: { select: { id: true, name: true, studentNo: true, salesId: true, deletedAt: true, campus: { select: { name: true } } } },
        package: { select: { id: true, name: true, price: true, originalPrice: true } },
        sales: userLite,
        campus: { select: { id: true, name: true } },
        items: { orderBy: [{ sort: 'asc' },{ id: 'asc' }], include: { vipPackage: { select: {
          status: true, id: true, usedHours: true, pendingHours: true, totalHours: true, deletedAt: true,
        } } } },
        installments: { orderBy: { dueDate: 'asc' } },
        payments: { orderBy: [{ paidAt: 'asc' }, { id: 'asc' }], include: { payee: userLite } },
        refunds: { orderBy: [{ refundedAt: 'asc' }, { id: 'asc' }], include: { operator: userLite } },
        vipPackages: refundPacks,
      },
    })
    if (!o) throw notFound('订单不存在')
    const canAll = hasPerm(me, 'order.all')
    const visible = orderVisible(me, o) || (hasPerm(me, 'order.refund') && refundScopeOk(me, o.campusId))
    if (!visible) throw forbidden('无权查看该订单')
    const today = dayjs().tz(DEFAULT_TZ).format('YYYY-MM-DD')
    const active = !me.readOnly && o.status !== 'CANCELLED'
    const canEdit = active && orderVisible(me,o) && (canAll || hasPerm(me,'order.pay') || hasPerm(me,'student.enroll'))
    const protectedIds = await receiptPayments(o.payments)
    const users = await prisma.user.findMany({ where: { id: { in: o.items.flatMap(teachers) }, deletedAt: null }, select: userLite.select })
    return {
      ...o, studentDeleted: !!o.student.deletedAt, packVersion: digest(o.vipPackages.filter(v => v.status === 'ACTIVE')),
      items: o.items.map(i => ({ ...i, amount: subtotal(i), teacherIds: teachers(i), teachers: users.filter(u => teachers(i).includes(u.id)) })),
      payments: o.payments.map((p) => ({ ...p, deletable: !me.readOnly && canAll && !protectedIds.has(p.id) && fmtZoned(p.createdAt, 'YYYY-MM-DD', DEFAULT_TZ) === today })),
      access: {
        canPay: active && hasPerm(me, 'order.pay') && orderVisible(me, o),
        canRefund: active && hasPerm(me, 'order.refund') && o.paidAmount - o.refundedAmount > 0,
        canEdit, canEditItems: canEdit && o.status !== 'REFUNDED',
        canCancel: active && o.payments.length === 0 && orderVisible(me, o) && (canAll || hasPerm(me, 'order.pay') || hasPerm(me, 'student.enroll')),
      },
    }
  })

  /** 退费权限的校区范围：order.refund 按角色数据范围（SELF 退化为本校区） */
  function refundScopeOk(me: StaffPrincipal, campusId: number) {
    return inCampus(me, campusId)
  }

  app.put('/:id', { preHandler: perm('order.all', 'order.pay', 'student.enroll') }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam,req.params)
    const b = parse(z.object({ updatedAt: zVersion, note: zOptStr, expireAt: optDate, discountAmount: money.optional(),
      discountReason: zOptStr, items: lines.optional(), installments: plan.optional() }),req.body)
    return withLock('schedule', async tx => {
      const claim = (updatedAt?: Date) => tx.order.updateMany({ where: { id, deletedAt: null, updatedAt }, data: { paidAmount: { increment: 0 }, updatedAt } })
      if (b.updatedAt) await claimVersion(b.updatedAt, claim)
      else await claim()
      const o = await tx.order.findFirst({ where: { id, deletedAt: null }, include: {
        student: { select: { salesId: true, campusId: true } }, items: true, vipPackages: true, installments: true,
      } })
      if (!o || !orderVisible(me,o)) throw forbidden()
      if (o.status === 'CANCELLED') throw badRequest('订单已作废')
      if (b.items && o.status === 'REFUNDED') throw badRequest('全额退费后不可修改明细')
      const legacy = o.vipPackages.filter(v => !v.deletedAt && !o.items.some(i => i.vipPackageId === v.id))
      const next = b.items && await prepare(tx,o.student.campusId,b.items,o.items,legacy)
      // 不改明细时以原应收为准，早期没有明细的订单不会被算成 0
      const amounts = !next && !b.installments && b.discountAmount === undefined && b.discountReason === undefined
        ? { payableAmount: o.payableAmount }
        : totals(next?.sum ?? o.payableAmount + o.discountAmount, b.discountAmount ?? o.discountAmount,
          b.discountReason === undefined ? o.discountReason : b.discountReason,b.installments)
      if (amounts.payableAmount < o.payableAmount && amounts.payableAmount < o.paidAmount - o.refundedAmount) throw badRequest('应收不能低于实收金额，请先退费')
      if (o.installments.length && !b.installments && amounts.payableAmount !== o.payableAmount) throw badRequest('应收已变化，请同时调整分期')
      const expireAt = b.expireAt === undefined ? o.expireAt : b.expireAt
      const updatedAt = new Date(Math.max(Date.now(),+o.updatedAt+1))
      const r = await tx.order.updateMany({ where: { id, updatedAt: o.updatedAt }, data: {
        updatedAt, note: b.note, expireAt, ...amounts, ...next?.summary,
      } })
      if (!r.count) throw changed()
      if (next) await syncLines(tx,{ id, studentId: o.studentId, expireAt, oldExpireAt: o.expireAt },next.items,o.items,o.vipPackages)
      else await syncExpiry(tx,{ expireAt, oldExpireAt: o.expireAt },o.items,o.vipPackages)
      if (b.installments) {
        await tx.orderInstallment.deleteMany({ where: { orderId: id } })
        if (b.installments.length) await tx.orderInstallment.createMany({ data: b.installments.map(row => ({ ...row, orderId: id })) })
      }
      const result = await recalcOrder(tx,id,updatedAt)
      const { vipPackages, student, ...before } = o
      const after = { ...result, items: await tx.orderItem.findMany({ where: { orderId: id } }), installments: b.installments ?? o.installments }
      await tx.operationLog.create({ data: { action: 'update', entity: 'Order', entityId: String(id), userId: me.id, ip: req.ip,
        detail: JSON.stringify({ before, after, reductions: next?.reductions }) } })
      return result
    })
  })

  app.post('/:id/cancel', { preHandler: perm('order.all', 'order.pay', 'student.enroll') }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const o = await loadOrderForAccess(me, id)
    if (o.status === 'CANCELLED') throw badRequest('订单已作废')
    const nPay = await prisma.payment.count({ where: { orderId: id } })
    if (nPay > 0) throw badRequest('订单已有缴费记录，不能作废（请走退费流程）')
    await withLock('schedule', async (tx) => {
      const r = await tx.order.updateMany({ where: { id, updatedAt: o.updatedAt, payments: { none: {} } },
        data: { status: 'CANCELLED', updatedAt: new Date(Math.max(Date.now(),+o.updatedAt+1)) } })
      if (!r.count) throw changed()
      const where = { orderId: id, deletedAt: null }
      const count = await tx.vipPackage.count({ where })
      const removed = await tx.vipPackage.updateMany({ where: { ...where, usedHours: 0, pendingHours: 0,
        sessions: { none: { status: { not: 'CANCELLED' } } } }, data: { deletedAt: new Date() } })
      if (removed.count !== count) throw badRequest('该订单的 VIP 课时已有排课，请先取消排课')
    })
    await audit(req, 'cancel', 'Order', id, { orderNo: o.orderNo })
    return { ok: true }
  })

  // ---------------- 缴费 ----------------
  app.post('/:id/payments', { preHandler: perm('order.pay') }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const body = parse(paymentBody.extend({ requestId: zRequestId, allowOver: z.boolean().default(false), updatedAt: zVersion }), req.body)
    const o = await loadOrderForAccess(me, id)
    const result = await prisma.$transaction(async (tx) => {
      const saved = await once(tx, `pay.${me.id}.${id}`, body.requestId, body, async () => {
        if (body.updatedAt && Date.parse(body.updatedAt) !== +o.updatedAt) throw stale()
        if (o.status === 'CANCELLED') throw badRequest('订单已作废，不能登记到账')
        // 多收须由前端确认后带 allowOver，避免手误多打一个 0
        if (!body.allowOver && o.paidAmount - o.refundedAmount + body.amount > o.payableAmount) throw badRequest('缴费金额超过待收金额，请确认')
        const locked = await tx.order.updateMany({ where: { id, updatedAt: o.updatedAt, status: { not: 'CANCELLED' } },
          data: { updatedAt: new Date(Math.max(Date.now(),+o.updatedAt+1)) } })
        if (!locked.count) throw changed()
        const p = await tx.payment.create({
          data: {
            orderId: id,
            kind: body.kind,
            amount: body.amount,
            currency: o.currency,
            method: body.method,
            paidAt: body.paidAt ?? new Date(),
            payeeId: me.id,
            receiptUrl: body.receiptUrl ?? null,
            note: body.note ?? null,
          },
        })
        await recalcOrder(tx, id)
        return p.id
      })
      const payment = await tx.payment.findFirst({ where: { id: saved.id, orderId: id } })
      if (!payment) throw stale()
      const order = await tx.order.findUniqueOrThrow({ where: { id } })
      return { payment, order, repeated: saved.repeated }
    })
    if (!result.repeated) await audit(req, 'pay', 'Order', id, { paymentId: result.payment.id, amount: body.amount, method: body.method })
    return { payment: result.payment, order: result.order }
  })

  // ---------------- 退费 ----------------
  app.post('/:id/refunds', { preHandler: perm('order.refund') }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const body = parse(
      z.object({
        amount: z.coerce.number({ error: '请填写退费金额' }).int('金额须为整数').positive('退费金额须大于 0').max(MAX),
        method: zOptStr,
        refundedAt: optDate,
        reason: zOptStr,
        finishVipIds: z.array(zId).optional(),
        /** 旧客户端未逐包选择时，true 表示全部结束 */
        finishVip: z.boolean().default(false),
        requestId: zRequestId, updatedAt: zVersion, packVersion: z.string().optional(),
      }),
      req.body,
    )
    const o = await prisma.order.findFirst({ where: { id, deletedAt: null }, include: { student: { select: { salesId: true } } } })
    if (!o) throw notFound('订单不存在')
    if (!orderVisible(me, o) && !refundScopeOk(me, o.campusId)) throw forbidden('无权操作该订单')
    const result = await withLock('schedule', async (tx) => {
      let finishVipIds = body.finishVipIds
      const saved = await once(tx, `refund.${me.id}.${id}`, body.requestId, body, async () => {
        if (body.updatedAt && Date.parse(body.updatedAt) !== +o.updatedAt) throw stale()
        if (o.status === 'CANCELLED') throw badRequest('订单已作废')
        if (body.method && !PAYMENT_METHODS.includes(body.method)) throw badRequest('退费方式无效')
        const locked = await tx.order.updateMany({ where: { id, updatedAt: o.updatedAt, status: { not: 'CANCELLED' } },
          data: { updatedAt: new Date(Math.max(Date.now(),+o.updatedAt+1)) } })
        if (!locked.count) throw changed()
        const fresh = await recalcOrder(tx, id)
        if (fresh.refundedAmount + body.amount > fresh.paidAmount)
          throw badRequest(`累计退费不能超过已收金额（最多还可退 ${fresh.paidAmount - fresh.refundedAmount}）`)
        const r = await tx.refund.create({
          data: {
            orderId: id,
            amount: body.amount,
            currency: o.currency,
            method: body.method ?? null,
            refundedAt: body.refundedAt ?? new Date(),
            reason: body.reason ?? null,
            operatorId: me.id,
          },
        })
        if (finishVipIds?.length ?? body.finishVip) {
          const where = { orderId: id, deletedAt: null, status: 'ACTIVE' }
          const packs = await tx.vipPackage.findMany({ ...refundPacks, where })
          if (body.packVersion !== undefined && digest(packs) !== body.packVersion) throw stale()
          const active = new Set(packs.map(p => p.id))
          finishVipIds = [...new Set(finishVipIds ?? active)]
          if (finishVipIds.some(id => !active.has(id))) throw stale()
          const ended = await tx.vipPackage.updateMany({ where: { ...where, id: { in: finishVipIds } }, data: { status: 'FINISHED' } })
          if (ended.count !== finishVipIds.length) throw stale()
        }
        await recalcOrder(tx, id)
        return r.id
      })
      const refund = await tx.refund.findFirst({ where: { id: saved.id, orderId: id } })
      if (!refund) throw stale()
      const order = await tx.order.findUniqueOrThrow({ where: { id } })
      return { refund, order, repeated: saved.repeated, finishVipIds: finishVipIds ?? [] }
    })
    if (!result.repeated) await audit(req, 'refund', 'Order', id, { refundId: result.refund.id, amount: body.amount, finishVip: !!result.finishVipIds.length, finishVipIds: result.finishVipIds })
    return { refund: result.refund, order: result.order }
  })
}
