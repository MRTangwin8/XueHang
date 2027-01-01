import { workbookBuffer } from '../../lib/excel'
import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import ExcelJS from 'exceljs'
import { withLock } from '../../lib/lock'
import { once, zRequestId } from '../../lib/once'
import { claimVersion, digest, stale, zVersion } from '../../lib/version-guard'
import { prisma, type Tx } from '../../lib/prisma'
import { parse, pageQuery, pageArgs, paged, zIdParam, zId, zOptStr } from '../../lib/http'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { notifyUser } from '../../lib/notify'
import { fmtZoned } from '../../lib/time'
import { perm, staff } from '../../plugins/auth'
import { canReviewOwn, reviewableUsers } from './wage-scope'
import { DICTS } from '../../dict'
import { currentMonth, monthRange } from './util'
import { pickLang, translate, type Lang } from '../../i18n'
import { adjustmentBase, backfillMonth, getWageConfig, previewSession, saveWageConfig, scheduledHours, wageAmount, wageConfigSchema } from './wage-rules'

const statusLabel = (v: string) => DICTS.wageStatuses.find((o) => o.value === v)?.label ?? v
const zMonth = z.string().regex(/^\d{4}-\d{2}$/, '月份格式应为 YYYY-MM')

function displayNote(note: string, lang: Lang) {
  return note.replace(/计薪 \d+ 分钟|实际出勤 \d+ 人（出勤、迟到、早退）|未点名，按名单 \d+ 人|\(\d+ 分钟 ÷ 60\)/g, text => translate(text, lang))
}

// 从保存的说明读取当时的计薪分钟，不能用后来修改的签到时间反推。
function wageDetails(lang: Lang) {
  return <T extends { source: string; calcNote: string | null }>(row: T) => {
    const note = row.calcNote
    if (!note || row.source === 'MANUAL') return row
    const minutes = row.source === 'AUTO' && note.match(/^(?:[^；]+；)?计薪 (\d+) 分钟；/)
    return { ...row, calcNote: displayNote(note, lang), paidMinutes: minutes ? Number(minutes[1]) : undefined }
  }
}

/** 工时栏只有两位小数：起止时间与工时对得上时按分钟算金额（50 分钟不按 0.83 小时算） */
function claimAmount(hours: number, rate: number, startAt?: Date | null, endAt?: Date | null) {
  const minutes = startAt && endAt ? Math.round((+endAt - +startAt) / 60_000) : 0
  return minutes > 0 && Math.round((minutes / 60) * 100) === Math.round(hours * 100) ? wageAmount([rate, minutes], 60) : wageAmount([rate, hours])
}

const wageBody = z.object({
  workDate: z.coerce.date(),
  startAt: z.coerce.date().optional().nullable(),
  endAt: z.coerce.date().optional().nullable(),
  category: z.string().trim().min(1).max(20).default('授课'),
  hours: z.coerce.number().positive('工时必须大于 0').max(24, '工时不能超过 24 小时'),
  hourlyRate: z.coerce.number().int().min(0).optional().nullable(),
  transportFee: z.coerce.number().int().min(0).optional().nullable(),
  fromStation: zOptStr,
  toStation: zOptStr,
  content: z.string().trim().min(1, '请填写工作内容').max(1000),
  sessionId: zId.optional().nullable(),
}).refine(b => !b.startAt || !b.endAt || b.endAt > b.startAt, '结束时间必须晚于开始时间')

const wageInclude = {
  user: { select: { id: true, name: true, staffNo: true, campusId: true } },
  reviewer: { select: { id: true, name: true } },
  session: { select: { id: true, title: true, startAt: true, endAt: true } },
} satisfies Prisma.WageClaimInclude

/** 已被申报的课次（未删除、未被驳回） */
const activeClaimWhere: Prisma.WageClaimWhereInput = { deletedAt: null, status: { not: 'REJECTED' }, source: { not: 'ADJUST' } }

function totals(rows: { hours: number; amount: number; transportFee: number }[]) {
  const hours = Math.round(rows.reduce((s, r) => s + r.hours, 0) * 100) / 100
  const amount = rows.reduce((s, r) => s + r.amount, 0)
  const transport = rows.reduce((s, r) => s + r.transportFee, 0)
  return { count: rows.length, hours, amount, transport, total: amount + transport }
}

async function assertSessionClaimable(tx: Tx, userId: number, sessionId: number, exceptClaimId?: number) {
  const s = await tx.session.findFirst({ where: { id: sessionId, teacherId: userId, status: { not: 'CANCELLED' } } })
  if (!s) throw badRequest('关联课次不存在、已取消或不是本人的课次')
  const dup = await tx.wageClaim.findFirst({ where: { ...activeClaimWhere, userId, sessionId, ...(exceptClaimId ? { id: { not: exceptClaimId } } : {}) } })
  if (dup) throw badRequest('该课次已申报过')
  return s
}

/** 这段时间里已经计过交通费的日期 */
async function transportDays(tx: Tx, userId: number, from: Date, to: Date) {
  const paid = await tx.wageClaim.findMany({
    where: { deletedAt: null, status: { not: 'REJECTED' }, userId, transportFee: { not: 0 }, workDate: { gte: new Date(+from - 2 * 86400000), lt: new Date(+to + 2 * 86400000) } },
    select: { id: true, workDate: true, autoKey: true, source: true, calcNote: true, transportFee: true, session: { select: { campus: { select: { timezone: true } } } } },
  })
  const deltas = new Map<number, number>()
  for (const r of paid) if (r.source === 'ADJUST') {
    const id = adjustmentBase(r.calcNote)
    if (id) deltas.set(id, (deltas.get(id) ?? 0) + r.transportFee)
  }
  return new Set(paid.filter(r => r.source !== 'ADJUST' && r.transportFee + (deltas.get(r.id) ?? 0) > 0).map((r) => r.autoKey?.startsWith('transport:')
    ? r.autoKey.slice(-10) : fmtZoned(r.workDate, 'YYYY-MM-DD', r.session?.campus.timezone)))
}
const hasTransport = async (tx: Tx, userId: number, day: Date) => (await transportDays(tx, userId, day, day)).has(fmtZoned(day, 'YYYY-MM-DD'))

const reviewQuery = z.object({
  status: z.string().optional(),
  userId: z.coerce.number().int().optional(),
  month: zMonth.optional(),
  campusId: z.coerce.number().int().optional(),
  category: z.string().optional(),
  /** MANUAL 本人申报 | AUTO 上课自动生成 | ADJUST 差额调整 */
  source: z.enum(['MANUAL', 'AUTO', 'ADJUST']).optional(),
})
export async function reviewWhere(req: Parameters<typeof staff>[0], q: z.infer<typeof reviewQuery>, tx: Tx = prisma): Promise<Prisma.WageClaimWhereInput> {
  const me = staff(req)
  // 审核范围（按人配置，见 wage-scope.ts）放在 AND 里，筛选参数无法越出范围
  const where: Prisma.WageClaimWhereInput = { deletedAt: null, AND: [{ user: await reviewableUsers(me, tx) }] }
  if (q.campusId) where.user = { campusId: q.campusId }
  if (q.status) where.status = { in: q.status.split(',') }
  if (q.userId) where.userId = q.userId
  if (q.category) where.category = q.category
  if (q.source) where.source = q.source
  if (q.month) {
    const { start, end } = monthRange(q.month)
    where.workDate = { gte: start, lt: end }
  }
  return where
}

/** 本人可以申报的课次：已结束、没取消、没有有效申报 */
const claimable = (userId: number, month?: { start: Date; end: Date }): Prisma.SessionWhereInput => ({
  teacherId: userId, status: { not: 'CANCELLED' }, endAt: { lte: new Date() },
  startAt: month && { gte: month.start, lt: month.end }, wageClaims: { none: { ...activeClaimWhere, userId } },
})

/** 按课次算出将要申报的内容。预览和提交共用，同一天只计一次交通费 */
async function sessionLines(tx: Tx, userId: number, month: string | undefined, sessionIds?: number[], transportFee?: number | null) {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { hourlyWage: true, transportFee: true } })
  const sessions = await tx.session.findMany({
    where: { AND: [claimable(userId, month ? monthRange(month) : undefined), sessionIds ? { id: { in: sessionIds } } : {}] },
    orderBy: [{ startAt: 'asc' }, { id: 'asc' }], include: { campus: { select: { timezone: true } } },
  })
  const fee = transportFee ?? user.transportFee ?? 0
  const paid = sessions.length ? await transportDays(tx, userId, sessions[0].startAt, sessions[sessions.length - 1].startAt) : new Set<string>()
  const used = new Set(paid)
  const lines = sessions.map(s => {
    const day = fmtZoned(s.startAt, 'YYYY-MM-DD', s.campus.timezone)
    const first = !used.has(day)
    used.add(day)
    const hours = scheduledHours(s)
    const time = `${fmtZoned(s.startAt, 'HH:mm', s.campus.timezone)}-${fmtZoned(s.endAt, 'HH:mm', s.campus.timezone)}`
    const amount = user.hourlyWage == null ? 0 : claimAmount(hours, user.hourlyWage, s.startAt, s.endAt)
    return { session: s, day, time, hours, amount, transportFee: first ? fee : 0, first, dayPaid: paid.has(day) }
  })
  return { hourlyRate: user.hourlyWage, fee, lines }
}
type Line = Awaited<ReturnType<typeof sessionLines>>['lines'][number]
/** 页面上看到的这一行；提交时不一样就要重新确认 */
const lineVersion = (l: Line, rate: number | null) => digest([l.session.title, l.day, l.time, l.hours, rate, l.amount, l.dayPaid])

export default async function (app: FastifyInstance) {
  // ---------------- 本人申报 ----------------
  app.get('/wage/mine', { preHandler: perm('wage.claim') }, async (req) => {
    const me = staff(req)
    const q = parse(z.object({ month: zMonth.optional() }), req.query)
    const month = q.month ?? currentMonth()
    const { start, end } = monthRange(month)
    const items = await prisma.wageClaim.findMany({
      where: { userId: me.id, deletedAt: null, workDate: { gte: start, lt: end } },
      orderBy: [{ workDate: 'asc' }, { startAt: 'asc' }, { id: 'asc' }],
      include: wageInclude,
    })
    const user = await prisma.user.findUnique({ where: { id: me.id }, select: { hourlyWage: true, transportFee: true } })
    return {
      month,
      items: items.map(wageDetails(pickLang(req.headers['accept-language']))),
      summary: totals(items),
      approved: totals(items.filter((i) => i.status === 'APPROVED')),
      pending: totals(items.filter((i) => i.status === 'PENDING')),
      defaults: { hourlyRate: user?.hourlyWage ?? null, transportFee: user?.transportFee ?? null },
    }
  })

  // 原提交可能不在当前筛选月份内。
  app.get('/wage/mine/:id', { preHandler: perm('wage.claim') }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const row = await prisma.wageClaim.findFirst({ where: { id, userId: staff(req).id, deletedAt: null, source: 'MANUAL' }, include: wageInclude })
    if (!row) throw notFound()
    return wageDetails(pickLang(req.headers['accept-language']))(row)
  })

  /** 本人当月已上的课次（未取消、未申报过） */
  app.get('/wage/my-sessions', { preHandler: perm('wage.claim') }, async (req) => {
    const me = staff(req)
    const q = parse(z.object({ month: zMonth.optional() }), req.query)
    const sessions = await prisma.session.findMany({
      where: claimable(me.id, monthRange(q.month ?? currentMonth())),
      orderBy: { startAt: 'asc' },
      select: { id: true, kind: true, title: true, startAt: true, endAt: true, hours: true, room: { select: { name: true } } },
    })
    return sessions.map((s) => ({ ...s, duration: Math.round(((+s.endAt - +s.startAt) / 3_600_000) * 100) / 100 }))
  })

  app.get('/wage/transport', { preHandler: perm('wage.claim') }, async (req) => {
    const { workDate } = parse(z.object({ workDate: z.coerce.date() }), req.query)
    const id = staff(req).id
    const user = await prisma.user.findUniqueOrThrow({ where: { id }, select: { transportFee: true } })
    const transportFee = await hasTransport(prisma, id, workDate) ? 0 : user.transportFee ?? 0
    return { transportFee }
  })

  app.post('/wage', { preHandler: perm('wage.claim') }, async (req) => {
    const me = staff(req)
    const b = parse(wageBody.safeExtend({ requestId: zRequestId, suggestedFee: z.number().optional() }), req.body)
    const result = await withLock('wage', tx => once(tx, `wage.${me.id}`, b.requestId, { ...b, suggestedFee: undefined }, async () => {
      const user = await tx.user.findUniqueOrThrow({ where: { id: me.id }, select: { hourlyWage: true, transportFee: true } })
      const hourlyRate = b.hourlyRate ?? user.hourlyWage
      if (hourlyRate == null) throw badRequest('未设置默认时薪，请填写时薪')
      if (b.sessionId) await assertSessionClaimable(tx, me.id, b.sessionId)
      const suggested = await hasTransport(tx, me.id, b.workDate) ? 0 : user.transportFee ?? 0
      if (b.suggestedFee !== undefined && suggested !== b.suggestedFee) throw stale()
      const row = await tx.wageClaim.create({
        data: {
          userId: me.id,
          workDate: b.workDate,
          startAt: b.startAt ?? null,
          endAt: b.endAt ?? null,
          category: b.category,
          hours: b.hours,
          hourlyRate,
          amount: claimAmount(b.hours, hourlyRate, b.startAt, b.endAt),
          transportFee: b.transportFee ?? suggested,
          fromStation: b.fromStation ?? null,
          toStation: b.toStation ?? null,
          content: b.content,
          sessionId: b.sessionId ?? null,
        },
      })
      return row.id
    }))
    if (!result.repeated) await audit(req, 'create', 'WageClaim', result.id)
    return prisma.wageClaim.findUniqueOrThrow({ where: { id: result.id, userId: me.id } })
  })

  /** 按课次申报前的预览：金额和提交时用同一套计算 */
  app.get('/wage/from-sessions', { preHandler: perm('wage.claim') }, async (req) => {
    const { month } = parse(z.object({ month: zMonth }), req.query)
    const { hourlyRate, fee, lines } = await sessionLines(prisma, staff(req).id, month)
    return {
      hourlyRate, transportFee: fee,
      items: lines.map(l => ({ id: l.session.id, title: l.session.title, kind: l.session.kind, status: l.session.status, day: l.day, time: l.time,
        minutes: Math.round(l.hours * 60), amount: l.amount, dayPaid: l.dayPaid, version: lineVersion(l, hourlyRate) })),
    }
  })

  /** 按课次批量申报（同一天只计一次交通费）。带 items 和 total 时，和预览不一致就拒绝；只带 sessionIds 是旧页面 */
  app.post('/wage/from-sessions', { preHandler: perm('wage.claim') }, async (req) => {
    const me = staff(req)
    const b = parse(z.object({
      month: zMonth.optional(), sessionIds: z.array(zId).min(1, '请选择课次').optional(),
      items: z.array(z.object({ id: zId, version: z.string() })).min(1, '请选择课次').optional(), total: z.number().optional(), requestId: zRequestId,
      fromStation: zOptStr, toStation: zOptStr, transportFee: z.coerce.number().int().min(0).optional().nullable(),
    }).refine(b => b.sessionIds || b.items, '请选择课次'), req.body)
    const ids = b.items?.map(i => i.id) ?? b.sessionIds!
    let created: number[] = []
    const saved = await withLock('wage', tx => once(tx, `wage.${me.id}`, b.requestId, b, async () => {
      const { hourlyRate, lines } = await sessionLines(tx, me.id, b.month, ids, b.transportFee)
      if (hourlyRate == null) throw badRequest('未设置默认时薪，请逐条申报并填写时薪')
      if (b.items) {
        const seen = new Map(b.items.map(i => [i.id, i.version]))
        const total = lines.reduce((sum, l) => sum + l.amount + l.transportFee, 0)
        if (lines.length !== seen.size || lines.some(l => seen.get(l.session.id) !== lineVersion(l, hourlyRate)) || total !== b.total) throw stale()
      }
      if (!lines.length) throw badRequest('所选课次均已申报或不可申报')
      await tx.wageClaim.createMany({ data: lines.map(({ session: s, time, hours, amount, transportFee, first }) => ({
        userId: me.id,
        workDate: s.startAt,
        startAt: s.startAt,
        endAt: s.endAt,
        category: '授课',
        hours,
        hourlyRate,
        amount,
        transportFee,
        fromStation: first ? (b.fromStation ?? null) : null,
        toStation: first ? (b.toStation ?? null) : null,
        content: `${s.title}（${time}）`,
        sessionId: s.id,
      })) })
      created = lines.map(l => l.session.id)
      return created[0]
    }))
    if (saved.repeated) return { created: ids.length }
    await audit(req, 'create', 'WageClaim', null, { fromSessions: created })
    return { created: created.length }
  })

  app.put('/wage/:id', { preHandler: perm('wage.claim') }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(wageBody.safeExtend({ updatedAt: zVersion }), req.body)
    const w = await withLock('wage', async (tx) => {
      await claimVersion(b.updatedAt, updatedAt => tx.wageClaim.updateMany({
        where: { id, userId: me.id, deletedAt: null, updatedAt }, data: { updatedAt: new Date(Math.max(Date.now(), +updatedAt + 1)) },
      }))
      const old = await tx.wageClaim.findFirst({ where: { id, deletedAt: null } })
      if (!old) throw notFound('申报记录不存在')
      if (old.userId !== me.id) throw forbidden('只能修改本人的申报')
      if (old.source !== 'MANUAL') throw forbidden('自动生成的工资记录不能修改，如有问题请联系审核人')
      if (old.status === 'APPROVED') throw badRequest('已通过的申报不能修改')
      if (old.sessionId && b.sessionId === null) throw badRequest('不能解除已关联的课次')
      const sessionId = b.sessionId ?? old.sessionId
      if (sessionId) await assertSessionClaimable(tx, me.id, sessionId, id)
      const hourlyRate = b.hourlyRate ?? old.hourlyRate
      return tx.wageClaim.update({
        where: { id, userId: me.id, deletedAt: null, status: { not: 'APPROVED' }, updatedAt: old.updatedAt },
        data: {
          workDate: b.workDate,
          startAt: b.startAt ?? null,
          endAt: b.endAt ?? null,
          category: b.category,
          hours: b.hours,
          hourlyRate,
          amount: claimAmount(b.hours, hourlyRate, b.startAt, b.endAt),
          transportFee: b.transportFee ?? old.transportFee,
          fromStation: b.fromStation ?? null,
          toStation: b.toStation ?? null,
          content: b.content,
          sessionId,
          updatedAt: new Date(Math.max(Date.now(), +old.updatedAt + 1)),
          // 未通过的申报修改后重新进入待审核
          status: 'PENDING',
          reviewerId: null,
          reviewedAt: null,
          reviewNote: null,
        },
      })
    })
    await audit(req, 'update', 'WageClaim', id)
    return w
  })

  app.delete('/wage/:id', { preHandler: perm('wage.claim') }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { updatedAt } = parse(z.object({ updatedAt: zVersion }), req.query)
    await withLock('wage', async (tx) => {
      const old = await tx.wageClaim.findFirst({ where: { id, deletedAt: null } })
      if (!old) throw notFound('申报记录不存在')
      if (old.userId !== me.id) throw forbidden('只能删除本人的申报')
      if (updatedAt && +old.updatedAt !== Date.parse(updatedAt)) throw stale()
      if (old.source !== 'MANUAL') throw forbidden('自动生成的工资记录不能删除，如有问题请联系审核人')
      if (old.status === 'APPROVED') throw badRequest('已通过的申报不能删除')
      await tx.wageClaim.update({
        where: { id, userId: me.id, deletedAt: null, status: { not: 'APPROVED' }, updatedAt: old.updatedAt },
        data: { deletedAt: new Date() },
      })
    })
    await audit(req, 'delete', 'WageClaim', id)
    return { ok: true }
  })

  // ---------------- 工资规则（上课自动生成） ----------------
  const rulesGuard = { preHandler: perm('wage.rules') }
  app.get('/wage/rules', rulesGuard, async () => getWageConfig())
  app.put('/wage/rules', rulesGuard, async (req) => {
    const c = await saveWageConfig(req.body)
    await audit(req, 'update', 'WageRules', 'wage', { autoEnabled: c.autoEnabled, rules: c.rules.length })
    return c
  })
  /** 试算：用（可能尚未保存的）规则计算某个课次，不写入 */
  app.post('/wage/rules/preview', rulesGuard, async (req) => {
    const b = parse(z.object({ sessionId: zId, config: wageConfigSchema.optional() }), req.body)
    const r = await previewSession(b.sessionId, b.config)
    if (!r) throw notFound('课次不存在')
    return { ...r, note: displayNote(r.note, pickLang(req.headers['accept-language'])) }
  })
  /** 试算用：最近 31 天已确认的课次 */
  app.get('/wage/rules/sessions', rulesGuard, async (req) => {
    const q = parse(z.object({ teacherId: z.coerce.number().int().optional(), kind: z.string().optional() }), req.query)
    return prisma.session.findMany({
      where: { status: 'CONFIRMED', teacherId: q.teacherId ?? { not: null }, ...(q.kind ? { kind: q.kind } : {}), startAt: { gte: new Date(Date.now() - 31 * 86_400_000) } },
      orderBy: { startAt: 'desc' },
      take: 200,
      select: { id: true, kind: true, title: true, startAt: true, endAt: true, teacher: { select: { id: true, name: true } } },
    })
  })
  /** 为某月已确认、还没有工资记录的课次补生成 */
  app.post('/wage/rules/backfill', rulesGuard, async (req) => {
    const b = parse(z.object({ month: zMonth }), req.body)
    const c = await getWageConfig()
    if (!c.autoEnabled) throw badRequest('请先开启「上课后自动生成工资」')
    const { start, end } = monthRange(b.month)
    const result = await backfillMonth(start, end, app.log)
    await audit(req, 'backfill', 'WageClaim', null, { month: b.month, ...result })
    return result
  })

  // ---------------- 审核 ----------------
  const snapshot = (rows: { id: number; updatedAt: Date }[]) => digest(rows.map(r => [r.id, +r.updatedAt]).sort((a, b) => a[0] - b[0]))
  app.get('/wage', { preHandler: perm('wage.review') }, async (req) => {
    const q = parse(pageQuery.extend(reviewQuery.shape), req.query)
    const where = await reviewWhere(req, q)
    const asOf = new Date()
    // 明细和批量审核摘要必须来自同一快照，否则可能通过页面没显示的新金额。
    const [items, total, all, counts] = await prisma.$transaction([
      prisma.wageClaim.findMany({ where, ...pageArgs(q), orderBy: [{ workDate: 'desc' }, { id: 'desc' }], include: wageInclude }),
      prisma.wageClaim.count({ where }),
      prisma.wageClaim.findMany({ where, select: { id: true, updatedAt: true, status: true, hours: true, amount: true, transportFee: true } }),
      prisma.wageClaim.groupBy({ by: ['status'], where: { ...where, status: undefined }, orderBy: { status: 'asc' }, _count: true }),
    ], { isolationLevel: 'Serializable' })
    const pending = all.filter(r => r.status === 'PENDING')
    const details = items.map(wageDetails(pickLang(req.headers['accept-language'])))
    return { asOf, snapshot: snapshot(pending), pendingCount: pending.length, ...paged(details, total, q), summary: totals(all), counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) }
  })

  /** 批量通过 / 不通过 */
  app.post('/wage/review', { preHandler: perm('wage.review') }, async (req) => {
    const me = staff(req)
    const decision = z.object({
      status: z.enum(['APPROVED', 'REJECTED']),
      reviewNote: zOptStr,
    })
    const timestamp = z.iso.datetime().transform((value) => new Date(value))
    const b = parse(z.union([
      decision.extend({ items: z.array(z.object({ id: zId, updatedAt: timestamp })).min(1).max(5000) }).strict(),
      decision.extend({ filter: reviewQuery, asOf: timestamp, snapshot: z.string() }).strict(),
    ]), req.body)
    if (b.status === 'REJECTED' && !b.reviewNote) throw badRequest('不通过时请填写原因')
    const versions = 'items' in b ? new Map(b.items.map((r) => [r.id, +r.updatedAt])) : null
    const { targets, skipped } = await withLock('wage', async (tx) => {
      const scope = await reviewWhere(req, 'filter' in b ? b.filter : {}, tx)
      const rows = await tx.wageClaim.findMany({
        // 逐条勾选时允许改判已审核的记录（版本一致说明审核人看到的就是当前状态）；按筛选批量处理只动待审核的
        where: { AND: [scope, versions ? { id: { in: [...versions.keys()] } } : { status: 'PENDING' }] },
        select: { id: true, userId: true, updatedAt: true, sessionId: true, source: true, status: true, calcNote: true,
          session: { select: { status: true, teacherId: true } } },
      })
      if ('filter' in b && snapshot(rows) !== b.snapshot) throw stale()
      const eligible = rows.filter((r) => canReviewOwn(me) || r.userId !== me.id)
      if (rows.length && !eligible.length) throw badRequest('不能审核自己的工资申报')
      const invalidLesson = (r: typeof rows[number]) => r.sessionId && r.source !== 'ADJUST' &&
        (r.session?.status === 'CANCELLED' || r.session?.teacherId !== r.userId)
      const targets = eligible.filter((r) => 'filter' in b
        ? r.updatedAt <= b.asOf && !(b.status === 'APPROVED' && invalidLesson(r))
        : versions!.get(r.id) === +r.updatedAt)
      // 后续差额已按当时的通过净额计算，不能再单独改判它所依赖的记录。
      for (const r of targets) {
        if (r.source === 'MANUAL' || r.status === 'PENDING' || r.status === b.status) continue
        const base = r.source === 'AUTO' ? r.id : adjustmentBase(r.calcNote)
        if (base && await tx.wageClaim.findFirst({ where: { deletedAt: null, source: 'ADJUST', status: r.source === 'AUTO' ? { not: 'REJECTED' } : undefined, id: { gt: r.id }, calcNote: { startsWith: `针对已通过的记录 #${base}：` } } }))
          throw badRequest('已有后续差额，不能改判这条记录')
      }
      if (b.status === 'APPROVED') {
        for (const r of targets) {
          if (r.source !== 'ADJUST' || r.status === 'APPROVED') continue
          const base = adjustmentBase(r.calcNote)
          if (base && !await tx.wageClaim.findFirst({ where: { id: base, deletedAt: null, status: 'APPROVED' } })) throw stale()
        }
        const restoring = targets.filter(r => r.sessionId && r.source !== 'ADJUST' && r.status !== 'APPROVED')
        const seen = new Set<string>()
        for (let i = 0; i < restoring.length; i += 500) {
          const batch = restoring.slice(i, i + 500)
          const active = await tx.wageClaim.findMany({
            where: { ...activeClaimWhere, sessionId: { in: batch.map(r => r.sessionId!) } }, select: { id: true, userId: true, sessionId: true },
          })
          for (const r of batch) {
            if (invalidLesson(r)) throw badRequest('关联课次不存在、已取消或不是本人的课次')
            const key = `${r.userId}:${r.sessionId}`
            if (seen.has(key) || active.some(a => a.id !== r.id && a.userId === r.userId && a.sessionId === r.sessionId)) throw badRequest('该课次已申报过')
            seen.add(key)
          }
        }
      }
      const reviewedAt = new Date()
      for (let i = 0; i < targets.length; i += 500) {
        await tx.wageClaim.updateMany({
          where: { id: { in: targets.slice(i, i + 500).map((t) => t.id) }, deletedAt: null },
          data: { status: b.status, reviewerId: me.id, reviewedAt, reviewNote: b.reviewNote ?? null },
        })
      }
      return { targets, skipped: (versions?.size ?? eligible.length) - targets.length }
    })
    const byUser = new Map<number, number>()
    for (const t of targets) byUser.set(t.userId, (byUser.get(t.userId) ?? 0) + 1)
    for (const [userId, n] of byUser)
      await notifyUser(userId, `您有 ${n} 条工资申报${b.status === 'APPROVED' ? '已通过' : '未通过'}`, { content: b.reviewNote ?? undefined, link: '/teacher/wage' })
    await audit(req, 'review', 'WageClaim', null, { ids: targets.map((t) => t.id), status: b.status })
    return { updated: targets.length, skipped }
  })

  const summaryInclude = { user: { select: { id: true, name: true, staffNo: true, bankName: true, bankBranch: true, bankAccount: true, bankHolder: true } } } as const
  function summaryRows(rows: Prisma.WageClaimGetPayload<{ include: typeof summaryInclude }>[]) {
    const map = new Map<number, { userId: number; name: string; staffNo: string; bank: string; rows: typeof rows }>()
    for (const r of rows) {
      let m = map.get(r.userId)
      if (!m) {
        const u = r.user
        m = { userId: u.id, name: u.name, staffNo: u.staffNo, bank: [u.bankName, u.bankBranch, u.bankAccount, u.bankHolder].filter(Boolean).join(' '), rows: [] }
        map.set(r.userId, m)
      }
      m.rows.push(r)
    }
    return [...map.values()]
      .map((m) => ({
        userId: m.userId,
        name: m.name,
        staffNo: m.staffNo,
        bank: m.bank,
        ...totals(m.rows),
        approved: totals(m.rows.filter((r) => r.status === 'APPROVED')),
        pending: totals(m.rows.filter((r) => r.status === 'PENDING')),
        rejected: totals(m.rows.filter((r) => r.status === 'REJECTED')),
      }))
      .sort((a, b) => a.staffNo.localeCompare(b.staffNo))
  }

  /** 按人汇总 */
  app.get('/wage/summary', { preHandler: perm('wage.review') }, async (req) => {
    const q = parse(reviewQuery.extend({ month: z.union([zMonth, z.literal('all')]).optional() }), req.query)
    const month = q.month === 'all' ? undefined : q.month ?? currentMonth()
    const items = summaryRows(await prisma.wageClaim.findMany({ where: await reviewWhere(req, { ...q, month }), include: summaryInclude }))
    return { month: month ?? 'all', items }
  })

  app.get('/wage/export', { preHandler: perm('wage.review') }, async (req, reply: FastifyReply) => {
    const q = parse(reviewQuery, req.query)
    const where = await reviewWhere(req, q)
    const rows = await prisma.wageClaim.findMany({ where, orderBy: [{ userId: 'asc' }, { workDate: 'asc' }], include: summaryInclude })
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('申报明细')
    const lang = pickLang(req.headers['accept-language'])
    ws.columns = [
      { header: '工号', key: 'staffNo', width: 10 },
      { header: '姓名', key: 'name', width: 12 },
      { header: '日期', key: 'date', width: 12 },
      { header: '时间', key: 'time', width: 14 },
      { header: '类别', key: 'category', width: 8 },
      { header: '工时', key: 'hours', width: 8 },
      { header: '时薪', key: 'hourlyRate', width: 8 },
      { header: '金额', key: 'amount', width: 10 },
      { header: '交通费', key: 'transportFee', width: 8 },
      { header: '区间', key: 'route', width: 20 },
      { header: '工作内容', key: 'content', width: 36 },
      { header: '状态', key: 'status', width: 8 },
      { header: '审核备注', key: 'reviewNote', width: 20 },
      { header: translate('计算说明', lang), key: 'calcNote', width: 60 },
      { header: translate('申报编号', lang), key: 'id', width: 12 },
      { header: translate('课次编号', lang), key: 'sessionId', width: 12 },
    ]
    for (const r of rows)
      ws.addRow({
        id: r.id,
        sessionId: r.sessionId,
        staffNo: r.user.staffNo,
        name: r.user.name,
        date: fmtZoned(r.workDate, 'YYYY-MM-DD'),
        time: r.startAt && r.endAt ? `${fmtZoned(r.startAt, 'HH:mm')}-${fmtZoned(r.endAt, 'HH:mm')}` : '',
        category: r.category,
        hours: r.hours,
        hourlyRate: r.hourlyRate,
        amount: r.amount,
        transportFee: r.transportFee,
        route: [r.fromStation, r.toStation].filter(Boolean).join(' → '),
        content: r.content,
        status: statusLabel(r.status),
        reviewNote: r.reviewNote ?? '',
        calcNote: displayNote(r.calcNote ?? '', lang),
      })
    const ws2 = wb.addWorksheet('按人汇总')
    ws2.columns = [
      { header: '工号', key: 'staffNo', width: 10 },
      { header: '姓名', key: 'name', width: 12 },
      { header: '条数', key: 'count', width: 8 },
      { header: '总工时', key: 'hours', width: 10 },
      { header: '工资', key: 'amount', width: 12 },
      { header: '交通费', key: 'transport', width: 10 },
      { header: '合计', key: 'total', width: 12 },
      { header: '其中已通过', key: 'approvedTotal', width: 12 },
      { header: '待审核', key: 'pendingTotal', width: 12 },
      { header: '银行信息', key: 'bank', width: 36 },
    ]
    for (const s of summaryRows(rows)) ws2.addRow({ ...s, approvedTotal: s.approved.total, pendingTotal: s.pending.total })
    for (const w of [ws, ws2]) w.getRow(1).font = { bold: true }
    const name = `工资申报_${q.month ?? '全部'}.xlsx`
    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
    return reply.send(await workbookBuffer(wb))
  })
}
