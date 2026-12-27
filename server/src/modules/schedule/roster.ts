import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma, type Tx } from '../../lib/prisma'
import { withLock } from '../../lib/lock'
import { activeAt, assertDeparture, inPeriod, joinClass, leaveClass, noteBoundary, refreshMembers, transfer } from '../../lib/membership'
import { dayjs, fmtZoned, startOfZonedDay, zonedDateTime } from '../../lib/time'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors'
import { parse, zId, zIdParam } from '../../lib/http'
import { digest, stale, zVersion } from '../../lib/version-guard'
import { audit } from '../../lib/audit'
import { hasPerm, perm, scopeWhere, staff, type StaffPrincipal } from '../../plugins/auth'
import { assertCanView } from '../students/service'

const manager = (me: StaffPrincipal) => hasPerm(me, 'class.manage') || hasPerm(me, 'schedule.edit')
// 本班老师可以跨校区任课，按任课判断；教务按校区
const scope = (me: StaffPrincipal) => manager(me) ? scopeWhere(me) : { teacherId: me.id }
export const effective = (tz: string, date?: string) => date ? zonedDateTime(date, '00:00', tz) : startOfZonedDay(new Date(), tz)
const day = (d: Date, tz: string) => fmtZoned(d, 'YYYY-MM-DD', tz)
const overlap = () => badRequest('在班期间重叠，请核对入班和离班日期')
const studentInfo = { id: true, name: true, studentNo: true }
function dates(tz: string, b: { start: string; end?: string | null }, old?: { startAt: Date; endAt: Date | null } | null) {
  const startAt = old && day(old.startAt, tz) === b.start ? old.startAt : effective(tz, b.start)
  const endAt = b.end ? old?.endAt && day(old.endAt, tz) === b.end ? old.endAt : effective(tz, b.end) : null
  return { startAt, endAt }
}

export async function protectIncoming(tx: Tx, me: StaffPrincipal, id: number, campusId?: number) {
  const g = await group(tx, me, id, false)
  if (campusId === g.campusId) return
  const now = new Date()
  const rows = await tx.classMembership.findMany({ where: { classGroupId: id, startAt: { gt: now } }, select: { studentId: true, startAt: true }, orderBy: { startAt: 'asc' } })
  if (rows.length) throw badRequest(`该班有 ${new Set(rows.map(p => p.studentId)).size} 人预约入班，最早为 ${day(rows[0]!.startAt, g.campus.timezone)}，请先处理预约`)
  const leaving = await tx.classMembership.findMany({ where: { classGroupId: id, endAt: { gt: now } }, select: { id: true, studentId: true, endAt: true }, orderBy: { endAt: 'asc' } })
  const pairs = await transferPairs(tx, leaving.map(p => ({ id: p.id, at: p.endAt! })))
  const outgoing = leaving.filter(p => pairs.has(p.id))
  if (outgoing.length) throw badRequest(`该班有 ${new Set(outgoing.map(p => p.studentId)).size} 人预约转出，最早为 ${day(outgoing[0]!.endAt!, g.campus.timezone)}，请先处理预约`)
}

async function transferPairs(db: Tx, pending: { id: number; at: Date }[]) {
  const pairs = new Map<number, number>()
  for (let i = 0; i < pending.length; i += 500) {
    const batch = pending.slice(i, i + 500)
    const logs = await db.operationLog.findMany({ where: { entity: 'ClassTransfer', entityId: { in: batch.map(p => String(p.id)) } }, orderBy: { id: 'asc' } })
    const latest = new Map(logs.map(l => [Number(l.entityId), l]))
    for (const p of batch) {
      const log = latest.get(p.id)
      if (log?.action !== 'transfer' || !log.detail) continue
      const link = JSON.parse(log.detail)
      if (link.at === p.at.toISOString()) pairs.set(p.id, link.other)
    }
  }
  return pairs
}

async function checkOverlap(tx: Tx, id: number, ids: number[], at: Date, tz: string, adding = false) {
  const rows = await tx.classMembership.findMany({ where: { classGroupId: id, studentId: { in: ids },
    ...(adding ? { startAt: { gt: new Date() } } : {}), OR: [{ endAt: null }, { endAt: { gt: at } }] },
    orderBy: { startAt: 'asc' }, include: { student: { select: studentInfo } } })
  if (!rows.length) return
  const studentIds = [...new Set(rows.map(p => p.studentId))]
  const names = rows.slice(0, 5).map(p => `${p.student.studentNo} ${p.student.name} (${day(p.startAt, tz)}–${p.endAt ? day(p.endAt, tz) : ''})`).join('、')
  throw badRequest(`有 ${studentIds.length} 人在班期间或预约重叠，请在学员档案核对：${names}`, { studentIds })
}

async function clashes(tx: Tx, from: number, target: number, ids: number[], at: Date, tz: string) {
  const lessons = await tx.session.findMany({ where: { classGroupId: target, kind: 'CLASS', status: { not: 'CANCELLED' }, endAt: { gt: at } },
    select: { id: true, startAt: true, endAt: true }, orderBy: [{ startAt: 'asc' }, { id: 'asc' }] })
  if (!lessons.length) return []
  const hits = new Map<number, Set<number>>()
  const until = new Date(Math.max(...lessons.map(s => +s.endAt)))
  for (let i = 0; i < ids.length; i += 200) {
    const studentId = { in: ids.slice(i, i + 200) }
    const others = await tx.session.findMany({ where: { status: { not: 'CANCELLED' }, startAt: { lt: until }, endAt: { gt: lessons[0]!.startAt }, OR: [
      { kind: 'VIP', vipPackage: { studentId, deletedAt: null } },
      { kind: 'CLASS', classGroupId: { notIn: [from, target] }, classGroup: { deletedAt: null, memberships: { some: { studentId } } } },
    ] }, select: { startAt: true, endAt: true, vipPackage: { select: { studentId: true } }, classGroup: { select: {
      memberships: { where: { studentId }, select: { studentId: true, startAt: true, endAt: true } },
    } } } })
    for (const other of others) {
      const members = other.vipPackage ? [other.vipPackage.studentId] : other.classGroup?.memberships.filter(p => inPeriod(p, other)).map(p => p.studentId) ?? []
      for (const s of lessons) if (other.startAt < s.endAt && other.endAt > s.startAt) for (const id of members) {
        if (!hits.has(id)) hits.set(id, new Set())
        hits.get(id)!.add(s.id)
      }
    }
  }
  return [...hits].sort(([a], [b]) => a - b).map(([id, set]) => ({ id, dates: lessons.filter(s => set.has(s.id)).map(s => fmtZoned(s.startAt, 'YYYY-MM-DD HH:mm', tz)) }))
}

async function pendingTransfer(tx: Tx, p: { id: number; startAt: Date; endAt: Date | null }) {
  const now = new Date(), at = p.startAt > now ? p.startAt : p.endAt
  if (!at || at <= now) return
  const log = await tx.operationLog.findFirst({ where: { entity: 'ClassTransfer', entityId: String(p.id) }, orderBy: { id: 'desc' } })
  if (log?.action !== 'transfer' || !log.detail) return
  const link = JSON.parse(log.detail) as { at: string; other: number; version: string }
  if (link.at === at.toISOString()) return link
}

async function group(db: Tx, me: StaffPrincipal, id: number, write = true) {
  const g = await db.classGroup.findFirst({ where: { id, deletedAt: null, ...scope(me) },
    include: { campus: { select: { timezone: true } }, section: { select: { id: true } } } })
  if (!g) throw notFound('班课不存在')
  if (write && g.section) throw badRequest('学期科目的名单请在「选课管理」里调整')
  return g
}

export async function addMembers(me: StaffPrincipal, classGroupId: number, ids: number[], date?: string, imported = false) {
  return withLock('schedule', async tx => {
    const g = await group(tx, me, classGroupId)
    const valid = await tx.student.findMany({ where: { ...scopeWhere(me), id: { in: ids }, deletedAt: null }, select: { id: true } })
    const at = effective(g.campus.timezone, date), studentIds = valid.map(s => s.id)
    await checkOverlap(tx, classGroupId, studentIds, at, g.campus.timezone, true)
    return joinClass(tx, { classGroupId, studentIds, at, source: imported ? 'IMPORT' : 'MANUAL', by: me.id })
  })
}

export const departure = z.object({ date: z.iso.date().optional(), updatedAt: zVersion, periodId: zId.optional() })
export async function removeMember(me: StaffPrincipal, classGroupId: number, studentId: number, b: z.infer<typeof departure>) {
  return withLock('schedule', async tx => {
    const g = await group(tx, me, classGroupId)
    const p = await tx.classMembership.findFirst({ where: { classGroupId, studentId, ...activeAt(new Date()) } })
    if (!p || p.endAt || b.periodId && b.periodId !== p.id || b.updatedAt && b.updatedAt !== p.updatedAt.toISOString()) throw stale()
    await leaveClass(tx, { classGroupId, studentIds: [studentId], at: effective(g.campus.timezone, b.date), source: 'MANUAL', by: me.id })
  })
}

export default async function (app: FastifyInstance) {
  const guard = { preHandler: perm('class.manage', 'attendance.manage') }
  const admin = { preHandler: perm('class.manage') }
  app.get('/roster/allowed', guard, async req => (await prisma.classGroup.findMany({ where: { ...scope(staff(req)), deletedAt: null }, select: { id: true } })).map(g => g.id))
  app.get('/roster/:id', { preHandler: perm('class.manage', 'attendance.manage', 'schedule.view', 'schedule.own') }, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const { date } = parse(z.object({ date: z.iso.date().optional() }), req.query)
    const g = await group(prisma, me, id, false), tz = g.campus.timezone, now = new Date()
    const at = date ? dayjs.tz(date, tz).endOf('day').toDate() : now
    const links = await prisma.classMembership.findMany({ where: { classGroupId: id, student: { deletedAt: null },
      OR: [activeAt(at), { startAt: { gt: now } }, { endAt: { gt: now } }] }, orderBy: { startAt: 'asc' },
      include: { student: { select: { id: true, studentNo: true, name: true, status: true } } } })
    const rows = links.map(p => ({ ...p.student, periodId: p.id, updatedAt: p.updatedAt, start: day(p.startAt, tz), end: p.endAt && day(p.endAt, tz),
      current: p.startAt <= at && (!p.endAt || p.endAt > at), pending: p.startAt > now ? 'incoming' : p.endAt && p.endAt > now ? 'outgoing' : null }))
    const canMove = hasPerm(me, 'class.manage')
    const targets = canMove ? await prisma.classGroup.findMany({ where: { ...scope(me), id: { not: id }, deletedAt: null, status: 'ACTIVE', section: null,
      campus: { timezone: tz, deletedAt: null } }, select: { id: true, name: true, campus: { select: { name: true } } }, orderBy: { name: 'asc' } }) : []
    const pending = rows.filter(r => r.pending)
    if (pending.length) {
      const pairs = await transferPairs(prisma, links.flatMap(p => {
        const at = p.startAt > now ? p.startAt : p.endAt
        return at && at > now ? [{ id: p.id, at }] : []
      }))
      const others = await prisma.classMembership.findMany({ where: { id: { in: [...pairs.values()] }, classGroup: { ...scope(me), deletedAt: null } }, select: { id: true, reason: true, classGroup: { select: { name: true } } } })
      const byId = new Map(others.map(p => [p.id, p])), reasons = new Map(links.map(p => [p.id, p.reason]))
      for (const r of pending) if (pairs.has(r.periodId)) {
        const other = byId.get(pairs.get(r.periodId)!)
        Object.assign(r, { canCancel: canMove && !!other, counterpart: other?.classGroup.name, reason: other && (r.pending === 'incoming' ? reasons.get(r.periodId) : other.reason) })
      }
    }
    return { name: g.name, today: day(now, tz), locked: !!g.section, rows, targets }
  })

  app.post('/roster/:id/remove', guard, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ date: z.iso.date().optional(), students: z.array(z.object({ id: zId, periodId: zId.optional(), updatedAt: zVersion })).min(1).max(500) }), req.body)
    const studentIds = [...new Set(b.students.map(s => s.id))]
    await withLock('schedule', async tx => {
      const g = await group(tx, me, id)
      const rows = await tx.classMembership.findMany({ where: { classGroupId: id, studentId: { in: studentIds }, ...activeAt(new Date()) },
        include: { student: { select: { ...studentInfo, deletedAt: true } } } })
      const byId = new Map(rows.map(p => [p.studentId, p]))
      for (const s of b.students) {
        const p = byId.get(s.id)
        if (!p || p.student.deletedAt || p.endAt || s.periodId && s.periodId !== p.id || s.updatedAt && s.updatedAt !== p.updatedAt.toISOString()) {
          const student = p?.student ?? await tx.student.findFirst({ where: { id: s.id, deletedAt: null, memberships: { some: { classGroupId: id } } }, select: studentInfo })
          const who = student ? `${student.studentNo} ${student.name}` : `#${s.id}`
          throw conflict(`${who}：名单已变化，请刷新后重试`, { studentIds: [s.id] })
        }
      }
      await leaveClass(tx, { classGroupId: id, studentIds, at: effective(g.campus.timezone, b.date), source: 'MANUAL', by: me.id })
    })
    await audit(req, 'removeStudent', 'ClassGroup', id, { studentIds, date: b.date })
    return { ok: true }
  })

  app.post('/roster/:id/transfer', admin, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ targetId: zId, date: z.iso.date(), reason: z.string().trim().max(500).optional(),
      preview: z.boolean().optional(), force: z.string().optional(), students: z.array(z.object({ id: zId, periodId: zId.optional(), updatedAt: zVersion })).min(1).max(500) }), req.body)
    const preview = await withLock('schedule', async tx => {
      const g = await group(tx, me, id), target = await group(tx, me, b.targetId)
      if (g.id === target.id || target.status !== 'ACTIVE' || g.campus.timezone !== target.campus.timezone) throw badRequest('班级不存在')
      const at = effective(g.campus.timezone, b.date), studentIds = b.students.map(s => s.id)
      const old = await tx.classMembership.findMany({ where: { classGroupId: id, studentId: { in: studentIds }, student: { deletedAt: null, ...scopeWhere(me) }, ...activeAt(new Date()) } })
      const byId = new Map(old.map(p => [p.studentId, p]))
      for (const s of b.students) {
        const p = byId.get(s.id)
        if (!p || p.endAt || s.periodId && s.periodId !== p.id || s.updatedAt && s.updatedAt !== p.updatedAt.toISOString()) throw stale()
      }
      await assertDeparture(tx, id, old, at)
      await checkOverlap(tx, target.id, studentIds, at, g.campus.timezone)
      const hits = await clashes(tx, id, target.id, studentIds, at, g.campus.timezone)
      const force = hits.length && hasPerm(me, 'schedule.edit') ? digest([id, target.id, at, hits]) : null
      if (b.preview) return { hits, force }
      if (hits.length && (!force || b.force !== force)) throw conflict('时间冲突', { studentIds: hits.map(h => h.id), hits, force })
      await transfer(tx, { classGroupId: id, targetId: target.id, studentIds, at, by: me.id, reason: b.reason })
    })
    if (preview) return preview
    await audit(req, 'transfer', 'ClassGroup', id, b)
    return { ok: true }
  })

  app.post('/roster/:id/cancel', guard, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ periodId: zId, updatedAt: zVersion }), req.body)
    await withLock('schedule', async tx => {
      await group(tx, me, id)
      const p = await tx.classMembership.findFirst({ where: { id: b.periodId, classGroupId: id } })
      if (!p || b.updatedAt && p.updatedAt.toISOString() !== b.updatedAt) throw stale()
      const now = new Date(), incoming = p.startAt > now
      if (!incoming && (!p.endAt || p.endAt <= now)) throw stale()
      const link = await pendingTransfer(tx, p)
      const other = link ? await tx.classMembership.findUnique({ where: { id: link.other } }) : null
      if (link) {
        if (!hasPerm(me, 'class.manage')) throw forbidden()
        if (!other) throw stale()
        await group(tx, me, other.classGroupId)
        if (other.studentId !== p.studentId || (incoming ? other.endAt : other.startAt)?.toISOString() !== link.at || other.updatedAt.toISOString() !== link.version) throw stale()
        await tx.operationLog.createMany({ data: [p.id, other.id].map(id => ({ entity: 'ClassTransfer', action: 'cancel', userId: me.id, entityId: String(id) })) })
      }
      const start = incoming ? p : other, end = incoming ? other : p
      if (start) await tx.classMembership.delete({ where: { id: start.id } })
      if (end) {
        if (await tx.classMembership.count({ where: { studentId: end.studentId, classGroupId: end.classGroupId, startAt: { gte: end.endAt! } } })) throw overlap()
        await tx.classMembership.update({ where: { id: end.id }, data: { endAt: null, endedById: null } })
      }
    })
    await audit(req, 'cancel', 'ClassMembership', b.periodId)
    return { ok: true }
  })

  app.get('/roster/options', admin, async req => prisma.classGroup.findMany({ where: { ...scopeWhere(staff(req)), section: null, deletedAt: null },
    select: { id: true, name: true, campus: { select: { name: true, timezone: true } } }, orderBy: { name: 'asc' } }))

  app.get('/roster/:id/impact', guard, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ start: z.iso.date(), end: z.iso.date().optional(), periodId: zId.optional() }), req.query)
    const g = await group(prisma, me, id), tz = g.campus.timezone
    const old = b.periodId ? await prisma.classMembership.findFirst({ where: { classGroupId: id, id: b.periodId } }) : null
    if (b.periodId && !old) throw stale()
    const next = dates(tz, b, old)
    const courses = await prisma.session.findMany({ where: { classGroupId: id, kind: 'CLASS', status: { not: 'CANCELLED' }, startAt: { lte: new Date() },
      endAt: { gte: old && old.startAt < next.startAt ? old.startAt : next.startAt } }, select: { startAt: true, endAt: true, title: true }, orderBy: { startAt: 'asc' } })
    return courses.filter(s => inPeriod(next, s) !== (!!old && inPeriod(old, s))).map(s => `${fmtZoned(s.startAt, 'YYYY-MM-DD HH:mm', tz)} ${g.name} · ${s.title}`)
  })

  app.post('/roster/:id/period', admin, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ studentId: zId, periodId: zId.optional(), updatedAt: zVersion, start: z.iso.date(), end: z.iso.date().nullish() }), req.body)
    const saved = await withLock('schedule', async tx => {
      const g = await group(tx, me, id), tz = g.campus.timezone
      const student = await tx.student.findFirst({ where: { id: b.studentId, deletedAt: null, ...scopeWhere(me) } })
      if (!student) throw forbidden()
      assertCanView(me, student)
      const where = { classGroupId: id, studentId: b.studentId }
      const old = b.periodId && await tx.classMembership.findFirst({ where: { ...where, id: b.periodId } })
      if (b.periodId && (!old || b.updatedAt && b.updatedAt !== old.updatedAt.toISOString())) throw stale()
      if (old && await pendingTransfer(tx, old)) throw badRequest('请先在班级名单中撤销预约转班，再修改在班期间')
      const { startAt, endAt } = dates(tz, b, old || null)
      if (endAt && startAt >= endAt) throw badRequest('日期无效')
      if (await tx.classMembership.count({ where: { ...where, id: old ? { not: old.id } : undefined, startAt: endAt ? { lt: endAt } : undefined,
        OR: [{ endAt: null }, { endAt: { gt: startAt } }] } })) throw overlap()
      const row = old ? await tx.classMembership.update({ where: { id: old.id }, data: { startAt, endAt, updatedAt: new Date(Math.max(Date.now(), +old.updatedAt + 1)) } })
        : await tx.classMembership.create({ data: { ...where, startAt, endAt, createdById: me.id } })
      await refreshMembers(tx, id, [student.id])
      noteBoundary(startAt)
      noteBoundary(endAt)
      return row
    })
    await audit(req, 'update', 'ClassMembership', saved.id, b)
    return saved
  })
}
