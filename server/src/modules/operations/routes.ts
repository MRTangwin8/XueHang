import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Prisma } from '../../generated/prisma/client'
import { audit } from '../../lib/audit'
import { withLock } from '../../lib/lock'
import { zVersion, stale } from '../../lib/version-guard'
import { prisma } from '../../lib/prisma'
import { badRequest, conflict, forbidden } from '../../lib/errors'
import { pageArgs, paged, pageQuery, parse, zId, zIdParam } from '../../lib/http'
import { dayjs, fmtZoned, zonedDateTime } from '../../lib/time'
import { hasPerm, perm, staff } from '../../plugins/auth'
import { customerSearch } from '../crm/phone'
import { atomic } from '../academic/shared'
import { customers, debts, orders, packages, renewalList, lowHours } from './service'

const crm = { preHandler: perm('crm.customer.view', 'crm.customer.all') }
const finance = { preHandler: perm('order.view', 'order.all') }
const search = pageQuery.extend({ q: z.string().trim().max(100).optional(), due: z.literal('1').optional() })
const date = z.iso.date()
const plan = z.object({ updatedAt: z.iso.datetime(), rows: z.array(z.object({ dueDate: date, amount: z.number().int().positive().max(2147483647) })).max(36) })
const contact = z.object({ lastId: zId.nullable(), status: z.enum(['CONTACTED','RENEWED','DECLINED']),
  note: z.string().trim().min(1).max(1000), nextDate: date.nullish() })
const slot = { id: true, title: true, startAt: true, endAt: true, status: true, room: { select: { name: true } } } as const
const stages = ['NEW','FOLLOWING','BOOKED','VISITED','ATTENDED','SIGNED','LOST'] as const
const changed = () => conflict('记录已变化，请刷新后重试')
const active = { status: { notIn: ['SIGNED','LOST'] } }
const trial = (status: string) => ({ status, session: { status: { not: 'CANCELLED' } } })
const attended = { trials: { some: trial('ATTENDED') } }, booked = { trials: { some: trial('BOOKED') } }
const visited = { followUps: { some: { isVisit: true } } }
const stageFilter: Record<typeof stages[number], Prisma.CustomerWhereInput> = {
  SIGNED: { status: 'SIGNED' }, LOST: { status: 'LOST' },
  ATTENDED: { ...active, ...attended }, BOOKED: { ...active, ...booked, NOT: attended },
  VISITED: { ...active, ...visited, NOT: [attended, booked] },
  FOLLOWING: { ...active, OR: [{ lastFollowAt: { not: null } }, { status: 'FOLLOWING' }], NOT: [attended, booked, visited] },
  NEW: { status: 'NEW', lastFollowAt: null, NOT: [attended, booked, visited] },
}
function bounds(date: string, tz: string, month = false) {
  const end = dayjs.utc(date).add(1, month ? 'month' : 'day').format('YYYY-MM-DD')
  return { gte: zonedDateTime(date,'00:00',tz), lt: zonedDateTime(end,'00:00',tz) }
}

export default async function (app: FastifyInstance) {
  app.get('/pipeline', crm, async req => {
    const q = parse(search.extend({ stage: z.enum(stages).optional(), month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), day: date.optional(),
      calendar: z.enum(['0','1']).optional() }), req.query)
    if (q.calendar === '1' && !q.month) q.month = fmtZoned(new Date(), 'YYYY-MM')
    const scope = customers(staff(req))
    const base = q.q ? { AND: [scope, await customerSearch(prisma, q.q, scope)] } : scope
    const sites = await prisma.campus.findMany({ where: { deletedAt: null }, select: { id: true, timezone: true } })
    const zones = new Map(sites.map(c=>[c.id,c.timezone]))
    const range = (day?: string): Prisma.CustomerWhereInput => ({ ...active, OR: sites.map(c => ({ campusId: c.id,
      nextFollowAt: day ? bounds(day,c.timezone) : q.month ? bounds(q.month+'-01',c.timezone,true) : { not: null } })) })
    const where = { AND: [base, q.stage ? stageFilter[q.stage] : {}, q.day || q.month ? range(q.day) : {},
      q.day && q.month && !q.day.startsWith(q.month) ? { id: -1 } : {}] }
    // 分段分页：已结束客户的历史回访时间不参与排序。
    const [total, numbers, activeCount] = await Promise.all([
      prisma.customer.count({ where }),
      Promise.all(stages.map(stage => prisma.customer.count({ where: { AND: [base, stageFilter[stage]] } }))),
      prisma.customer.count({ where: { AND: [where, active] } }),
    ])
    const { skip, take } = pageArgs(q)
    const load = (closed: boolean, skip: number, take: number) => prisma.customer.findMany({
        where: { AND: [where, closed ? { NOT: active } : active] }, skip, take,
        select: { id: true, name: true, campusId: true, status: true, nextFollowAt: true, lastFollowAt: true, owner: { select: { name: true } },
          followUps: { where: { isVisit: true }, select: { id: true }, take: 1 },
          trials: { where: { OR: [trial('BOOKED'),trial('ATTENDED')] }, orderBy: { status: 'asc' }, take: 1, select: { status: true } } },
        orderBy: closed ? { id: 'desc' } : [{ nextFollowAt: { sort: 'asc', nulls: 'last' } }, { id: 'desc' }],
      })
    const list = skip < activeCount ? await load(false, skip, Math.min(take, activeCount - skip)) : []
    if (list.length < take && total > activeCount) {
      list.push(...await load(true, Math.max(0, skip - activeCount), take - list.length))
    }
    const counts = Object.fromEntries(stages.flatMap((stage,i)=>numbers[i] ? [[stage,numbers[i]]] : []))
    const days: Record<string,number> = {}
    // 日历只统计一个月；普通列表不扫描日期。最后一批多取一个 ID 判断是否截断。
    const maxCalendar = 10_000
    let cursor = 0, scanned = 0, truncated = false
    const month = q.month ?? q.day?.slice(0, 7) ?? fmtZoned(new Date(), 'YYYY-MM')
    const calendar = { ...active, OR: sites.map(c => ({ campusId: c.id, nextFollowAt: bounds(month + '-01', c.timezone, true) })) }
    while (q.calendar !== '0' && (q.calendar === '1' || q.month || q.day) && scanned < maxCalendar) {
      const take = Math.min(500, maxCalendar - scanned)
      const batch = await prisma.customer.findMany({ where: { AND: [base, calendar], id: { gt: cursor } },
        orderBy: { id: 'asc' }, take: take + Number(scanned + take === maxCalendar),
        select: { id: true, campusId: true, nextFollowAt: true } })
      if (batch.length > take) { truncated = true; batch.pop() }
      scanned += batch.length
      for (const c of batch) {
        const day = fmtZoned(c.nextFollowAt!, 'YYYY-MM-DD', zones.get(c.campusId))
        days[day] = (days[day] ?? 0) + 1
        cursor = c.id
      }
      if (batch.length < take) break
    }
    const rows = list.map(({ followUps, trials, campusId, ...c }) => {
      const stage = ['SIGNED','LOST'].includes(c.status) ? c.status : trials[0]?.status ?? (followUps.length ? 'VISITED' : c.lastFollowAt ? 'FOLLOWING' : c.status)
      const day = c.nextFollowAt && !['SIGNED','LOST'].includes(stage) ? fmtZoned(c.nextFollowAt, 'YYYY-MM-DD', zones.get(campusId)) : null
      return { ...c, stage, day, timezone: zones.get(campusId) }
    })
    return { ...paged(rows,total,q), days, counts, truncated }
  })
  app.get('/customers/:id/trials', crm, async req => {
    const { id } = parse(zIdParam, req.params), { day } = parse(z.object({ day: date }), req.query)
    const customer = await prisma.customer.findFirst({ where: { ...customers(staff(req)), id }, select: { campusId: true, campus: { select: { timezone: true } } } })
    if (!customer) throw forbidden()
    const { gte: start, lt } = bounds(day, customer.campus.timezone)
    const [sessions, history] = await Promise.all([
      prisma.session.findMany({ where: { campusId: customer.campusId, kind: 'CLASS', status: 'SCHEDULED',
        classGroup: { deletedAt: null, campusId: customer.campusId, status: 'ACTIVE' },
        startAt: { gte: new Date(Math.max(Date.now(), +start)), lt } }, select: slot, orderBy: { startAt: 'asc' } }),
      prisma.trialBooking.findMany({ where: { customerId: id, session: { campusId: customer.campusId } }, orderBy: { id: 'desc' },
        select: { id: true, status: true, note: true, updatedAt: true, session: { select: slot } } }),
    ])
    return { sessions, history }
  })
  app.post('/customers/:id/trials', crm, async req => {
    const { id } = parse(zIdParam, req.params), me = staff(req)
    const body = parse(z.object({ sessionId: zId, status: z.enum(['BOOKED','CANCELLED','ATTENDED','ABSENT']),
      note: z.string().trim().max(1000).optional(), updatedAt: zVersion }), req.body)
    const head = await prisma.customer.findFirst({ where: { ...customers(me), id }, select: { updatedAt: true } })
    if (!head) throw forbidden()
    return withLock('schedule', async tx => {
      const locked = await tx.customer.updateMany({ where: { ...customers(me), id, updatedAt: head.updatedAt }, data: { updatedAt: head.updatedAt } })
      if (!locked.count) throw stale()
      const c = await tx.customer.findFirst({ where: { ...customers(me), id } })
      if (!c) throw forbidden()
      const s = await tx.session.findFirst({ where: { id: body.sessionId, kind: 'CLASS', campusId: c.campusId,
        classGroup: { campusId: c.campusId, deletedAt: null } }, include: { classGroup: { select: { status: true } } } })
      if (!s) throw forbidden()
      const prior = await tx.trialBooking.findUnique({ where: { customerId_sessionId: { customerId: id, sessionId: s.id } } })
      if (s.status === 'CANCELLED' || (body.updatedAt && prior?.updatedAt.toISOString() !== body.updatedAt)) throw stale()
      if (body.status === 'BOOKED') {
        if ((prior && prior.status !== 'CANCELLED') || !['NEW','FOLLOWING'].includes(c.status) || c.studentId ||
          s.status !== 'SCHEDULED' || s.classGroup?.status !== 'ACTIVE' || s.startAt <= new Date()) throw changed()
        if (await tx.trialBooking.count({ where: { customerId: id, status: 'BOOKED', session: { status: { not: 'CANCELLED' },
          startAt: { lt: s.endAt }, endAt: { gt: s.startAt } } } })) throw conflict('试听时间冲突')
      } else if (prior?.status !== 'BOOKED' || (body.status !== 'CANCELLED' && s.startAt > new Date())) throw changed()
      const title = body.status === 'BOOKED' ? '预约备注' : '试听反馈'
      const note = !prior ? body.note : !body.note || body.note === prior.note ? prior.note
        : [prior.note, `【${fmtZoned(new Date(), 'YYYY-MM-DD')} ${title}】${body.note}`].filter(Boolean).join('\n')
      const data = { status: body.status, note: note || null, userId: me.id,
        updatedAt: new Date(Math.max(Date.now(), (prior?.updatedAt.getTime() ?? 0) + 1)) }
      const row = prior ? await tx.trialBooking.update({ where: { id: prior.id }, data })
        : await tx.trialBooking.create({ data: { ...data, customerId: id, sessionId: s.id } })
      await tx.operationLog.create({ data: { userId: me.id, entity: 'TrialBooking', entityId: String(row.id), action: body.status, detail: JSON.stringify({ customerId: id, sessionId: s.id }) } })
      return row
    }, { isolationLevel: 'Serializable' })
  })

  app.get('/renewals', finance, async req => {
    const q = parse(search.extend({ campusId: zId.optional(), hours: z.coerce.number().min(0).max(1000).default(lowHours),
      packageId: zId.optional(), orderState: z.enum(['marked', 'ordered']).optional() }), req.query)
    return renewalList(staff(req), q)
  })
  app.get('/renewals/:id', finance, async req => {
    const { id } = parse(zIdParam, req.params)
    return prisma.renewalContact.findMany({ where: { vipPackageId: id, vipPackage: packages(staff(req)) }, orderBy: { id: 'desc' } })
  })
  app.post('/renewals/:id', finance, async req => {
    const { id } = parse(zIdParam, req.params), me = staff(req), b = parse(contact, req.body)
    // 占锁时写回原来的 updatedAt，不影响打开着的课时包表单
    const head = await prisma.vipPackage.findUnique({ where: { id }, select: { updatedAt: true } })
    if (!head) throw forbidden()
    const row = await atomic(async tx => {
      if (!(await tx.vipPackage.updateMany({ where: { id, updatedAt: head.updatedAt }, data: { updatedAt: head.updatedAt } })).count) throw changed()
      const p = await tx.vipPackage.findFirst({ where: { ...packages(me), id }, select: { renewals: { orderBy: { id: 'desc' }, take: 1, select: { id: true } } } })
      if (!p) throw forbidden()
      if ((p.renewals[0]?.id ?? null) !== b.lastId) throw changed()
      return tx.renewalContact.create({ data: { vipPackageId: id, userId: me.id, status: b.status, note: b.note,
        nextDate: b.status === 'CONTACTED' ? b.nextDate : null } })
    })
    await audit(req, 'create', 'RenewalContact', row.id, { vipPackageId: id, status: row.status, nextDate: row.nextDate })
    return row
  })
  app.get('/debts', finance, async req => {
    const q = parse(search.extend({ campusId: zId.optional() }), req.query)
    return debts(staff(req), q)
  })
  app.put('/debts/:id', finance, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params), input = parse(plan, req.body)
    if (!hasPerm(me, 'order.pay') && !hasPerm(me, 'order.all')) throw forbidden()
    return atomic(async tx => {
      const updatedAt = new Date(Math.max(Date.now(), Date.parse(input.updatedAt) + 1))
      const result = await tx.order.updateMany({ where: { id, updatedAt: input.updatedAt }, data: { updatedAt } })
      const o = await tx.order.findFirst({ where: { ...orders(me), id } })
      if (!o) throw forbidden()
      if (!result.count || o.paidAmount >= o.payableAmount) throw changed()
      if (input.rows.length && (input.rows.reduce((n, r) => n + r.amount, 0) !== o.payableAmount ||
        new Set(input.rows.map(r => r.dueDate)).size !== input.rows.length)) throw badRequest('分期日期不能重复，合计须等于订单应收')
      await tx.orderInstallment.deleteMany({ where: { orderId: id } })
      if (input.rows.length) await tx.orderInstallment.createMany({ data: input.rows.map(r => ({ ...r, orderId: id })) })
      await tx.operationLog.create({ data: { userId: me.id, entity: 'Order', entityId: String(id), action: 'installments', detail: JSON.stringify(input.rows) } })
      return { ok: true, updatedAt }
    })
  })
}
