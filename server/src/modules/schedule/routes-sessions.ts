import { countedMember } from '../../lib/membership'
/** 课次：查询 / 冲突检测 / 新建 / 批量排课 / 修改 / 取消 / 确认 / 课堂记录 */
import { stale, zVersion } from '../../lib/version-guard'
import { withLock } from '../../lib/lock'
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { parse, zId, zIdParam } from '../../lib/http'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors'
import { hasPerm, perm, scopeWhere, staff, trialSession, type StaffPrincipal } from '../../plugins/auth'
import { audit } from '../../lib/audit'
import { queueWageSync, syncWageLater } from '../service/wage-rules'
import { zScope, zPlan, zCreate, zUpdate, plan, createSession, updateSession, seriesTargets } from './recur'
import { RULES } from '../../dict'
import {
  assertRange, canEditSession, cancelSession, confirmSession, findConflicts, remainingOf, round2, type ConflictInfo, isOwnOnly,
} from './service'

const zBool = z.union([z.boolean(), z.enum(['true', 'false', '1', '0'])]).transform((v) => v === true || v === 'true' || v === '1')
/** 课次列表 / 详情通用 include */
export const sessionInclude = {
  room: { select: { id: true, name: true, building: true, campusId: true } },
  teacher: { select: { id: true, name: true } },
  classGroup: { select: { id: true, name: true } },
  vipPackage: { select: { id: true, name: true, student: { select: { id: true, name: true } } } },
  series: { select: { id: true, startDate: true, endDate: true, weekdays: true, interval: true, skipHolidays: true, startTime: true, endTime: true } },
  lessonRecord: { select: { id: true } },
} satisfies Prisma.SessionInclude

type SessionRow = Prisma.SessionGetPayload<{ include: typeof sessionInclude }>

export function presentSession(s: SessionRow, me: StaffPrincipal) {
  const { lessonRecord, ...rest } = s
  return { ...rest, hasRecord: !!lessonRecord, canEdit: canEditSession(me, s) }
}


export default async function (app: FastifyInstance) {
  const viewPerm = perm('schedule.view', 'schedule.own')
  const editPerm = perm('schedule.edit', 'schedule.own')

  // ======================= 查询 =======================
  app.get('/sessions', { preHandler: viewPerm }, async (req) => {
    const me = staff(req)
    const q = parse(
      z.object({
        from: z.coerce.date({ message: '请提供开始日期 from' }),
        to: z.coerce.date({ message: '请提供结束日期 to' }),
        campusId: zId.optional(),
        roomId: zId.optional(),
        teacherId: zId.optional(),
        kind: z.string().optional(),
        classGroupId: zId.optional(),
        vipPackageId: zId.optional(),
        status: z.string().optional(),
        includeCancelled: zBool.optional(),
      }),
      req.query,
    )
    if (q.to <= q.from) throw badRequest('结束日期必须晚于开始日期')
    if (q.to.getTime() - q.from.getTime() > 62 * 86_400_000) throw badRequest('查询跨度不能超过 62 天')
    const where: Prisma.SessionWhereInput = { startAt: { lt: q.to }, endAt: { gt: q.from } }
    if (q.campusId) where.campusId = q.campusId
    if (q.roomId) where.roomId = q.roomId
    if (q.teacherId) where.teacherId = q.teacherId
    if (q.kind) where.kind = { in: q.kind.split(',') }
    if (q.classGroupId) where.classGroupId = q.classGroupId
    if (q.vipPackageId) where.vipPackageId = q.vipPackageId
    if (q.status) where.status = { in: q.status.split(',') }
    else if (!q.includeCancelled) where.status = { not: 'CANCELLED' }
    if (!hasPerm(me, 'schedule.view')) where.teacherId = me.id
    const rows = await prisma.session.findMany({ where, include: sessionInclude, orderBy: [{ startAt: 'asc' }, { roomId: 'asc' }] })
    return rows.map((s) => presentSession(s, me))
  })

  app.get('/sessions/:id', { preHandler: viewPerm }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const s = await prisma.session.findUnique({
      where: { id },
      include: {
        ...sessionInclude,
        campus: { select: { id: true, name: true, timezone: true } },
        classGroup: { select: { id: true, name: true, memberships: { select: { studentId: true, startAt: true, endAt: true, source: true } } } },
        vipPackage: {
          select: {
            id: true, name: true, status: true, totalHours: true, usedHours: true, pendingHours: true,
            student: { select: { id: true, name: true, studentNo: true } },
          },
        },
        lessonRecord: { include: { teacher: { select: { id: true, name: true } } } },
      },
    })
    if (!s) throw notFound('课次不存在')
    if (!hasPerm(me, 'schedule.view') && s.teacherId !== me.id) throw forbidden()
    const seriesCount = s.seriesId ? await prisma.session.count({ where: { seriesId: s.seriesId, status: { not: 'CANCELLED' } } }) : 0
    const { lessonRecord, vipPackage, ...rest } = s
    return {
      ...rest,
      classGroup: s.classGroup && { id: s.classGroup.id, name: s.classGroup.name, _count: { students: new Set(s.classGroup.memberships.filter(p => countedMember(p, s)).map(p => p.studentId)).size } },
      vipPackage: vipPackage ? { ...vipPackage, remaining: remainingOf(vipPackage) } : null,
      record: lessonRecord,
      hasRecord: !!lessonRecord,
      seriesCount,
      canEdit: canEditSession(me, s) && (!me.readOnly || (RULES.readOnlyCanSchedule && !!await trialSession(prisma, id))),
      canCancelConfirmed: !me.readOnly && (s.kind === 'VIP' ? hasPerm(me, 'vip.delete_confirmed') : hasPerm(me, 'schedule.edit')),
    }
  })

  // ======================= 冲突检测 =======================
  app.post('/sessions/check', { preHandler: viewPerm }, async (req) => {
    const b = parse(
      z.object({
        items: z
          .array(
            z.object({
              roomId: zId.optional().nullable(),
              teacherId: zId.optional().nullable(),
              classGroupId: zId.optional().nullable(),
              vipPackageId: zId.optional().nullable(),
              startAt: z.coerce.date(),
              endAt: z.coerce.date(),
              excludeId: zId.optional().nullable(),
            }),
          )
          .min(1)
          .max(200),
      }),
      req.body,
    )
    b.items.forEach((i) => assertRange(i.startAt, i.endAt))
    const me = staff(req)
    // 只能管理自己课次的老师：不能拿别人的老师、课时包来探查日程
    const mine = isOwnOnly(me) ? new Set((await prisma.vipPackage.findMany({ where: { teachers: { some: { teacherId: me.id } } }, select: { id: true } })).map(p => p.id)) : null
    const classes = [...new Set(b.items.flatMap(i => i.classGroupId ? [i.classGroupId] : []))]
    if (classes.length && await prisma.classGroup.count({ where: { id: { in: classes }, deletedAt: null, ...scopeWhere(me),
      ...(mine && { OR: [{ teacherId: me.id }, { sessions: { some: { teacherId: me.id, status: { not: 'CANCELLED' } } } }] }) } }) !== classes.length) throw forbidden()
    return findConflicts(prisma, mine ? b.items.map(i => ({ ...i, teacherId: i.teacherId === me.id ? me.id : null,
      vipPackageId: i.vipPackageId && mine.has(i.vipPackageId) ? i.vipPackageId : null })) : b.items, me)
  })

  app.post('/sessions/plan', { preHandler: editPerm }, async req => {
    const b = parse(zPlan, req.body)
    return (await plan(prisma, staff(req), b, b.sessionId)).result
  })

  app.post('/sessions', { preHandler: editPerm }, async req => {
    const b = parse(zCreate, req.body)
    const result = await withLock('schedule', tx => createSession(tx, staff(req), b))
    if ('totalHours' in result) {
      await audit(req, 'batchCreate', 'SessionSeries', result.seriesId, { kind: b.kind, ...result })
      return result
    }
    const { created, forced } = result
    await audit(req, 'create', 'Session', created.id, { kind: created.kind, title: created.title, startAt: created.startAt, hours: created.hours, forced })
    return created
  })

  app.put('/sessions/:id', { preHandler: editPerm }, async req => {
    const { id } = parse(zIdParam, req.params)
    const b = parse(zUpdate, req.body)
    const result = await withLock('schedule', async tx => {
      const me = staff(req)
      if (me.readOnly && !await trialSession(tx, id)) throw forbidden()
      const changes = await updateSession(tx, me, id, b)
      const { updatedAt } = await tx.session.findUniqueOrThrow({ where: { id }, select: { updatedAt: true } })
      return { ...changes, updatedAt }
    })
    await audit(req, 'update', 'Session', id, { ...b, ...result })
    if (result.hoursDelta) syncWageLater([id], app.log)
    return result
  })

  // ======================= 取消 =======================
  app.post('/sessions/:id/cancel', { preHandler: editPerm }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ scope: zScope, updatedAt: zVersion, expectedStatus: z.enum(['SCHEDULED', 'CONFIRMED']).optional(), reason: z.string().trim().max(500).optional().nullable(), notify: z.boolean().optional() }), req.body ?? {})
    const by = { id: me.id, notify: b.notify }
    const result = await withLock('schedule', async (tx) => {
      if (me.readOnly && !await trialSession(tx, id)) throw forbidden()
      const target = await tx.session.findUnique({ where: { id } })
      if (!target) throw notFound('课次不存在')
      if (!canEditSession(me, target)) throw forbidden('只能取消自己的课次')
      if ((b.expectedStatus && target.status !== b.expectedStatus) || (b.updatedAt && +target.updatedAt !== Date.parse(b.updatedAt))) throw stale()
      if (target.status === 'CANCELLED') throw badRequest('该课次已取消')

      if (target.status === 'CONFIRMED') {
        if (target.kind === 'VIP' && !hasPerm(me, 'vip.delete_confirmed')) throw forbidden('删除已确认的 VIP 课次需要相应权限')
        if (target.kind !== 'VIP' && !hasPerm(me, 'schedule.edit')) throw forbidden('取消已确认的课次需要教务权限')
        if (!(await cancelSession(tx, id, 'CONFIRMED', b.reason, by))) throw conflict('课次状态已变化，请刷新后重试')
        return { cancelled: 1, skipped: 0, ids: [id], confirmed: true, hours: target.kind === 'VIP' ? target.hours : 0 }
      }

      const scope = target.seriesId ? b.scope : 'one'
      const group = await seriesTargets(tx, target, scope)
      const targets = (group?.targets ?? [target]).filter((t) => canEditSession(me, t))
      const ids: number[] = []
      let hours = 0
      for (const t of targets) {
        if (await cancelSession(tx, t.id, 'SCHEDULED', b.reason, by)) {
          ids.push(t.id)
          if (t.kind === 'VIP') hours += t.hours
        }
      }
      if (!ids.length) throw conflict('课次状态已变化，请刷新后重试')
      return { cancelled: ids.length, skipped: (group?.total ?? 1) - ids.length, ids, confirmed: false, hours: round2(hours) }
    })
    await audit(req, result.confirmed ? 'deleteConfirmed' : 'cancel', 'Session', id, { scope: b.scope, reason: b.reason, cancelled: result.cancelled, ids: result.ids, releasedHours: result.hours })
    // 删除已确认的课次：作废 / 冲回自动生成的工资
    if (result.confirmed) syncWageLater(result.ids, app.log)
    return { cancelled: result.cancelled, skipped: result.skipped, releasedHours: result.hours }
  })

  // ======================= 确认课次 =======================
  app.post('/sessions/:id/confirm', { preHandler: editPerm }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { updatedAt } = parse(z.object({ updatedAt: zVersion }), req.body ?? {})
    await withLock('schedule', async (tx) => {
      const s = await tx.session.findUnique({ where: { id } })
      if (!s) throw notFound('课次不存在')
      if (!canEditSession(me, s)) throw forbidden('只能确认自己的课次')
      if (updatedAt && +s.updatedAt !== Date.parse(updatedAt)) throw stale()
      if (s.status !== 'SCHEDULED') throw badRequest(s.status === 'CONFIRMED' ? '该课次已确认' : '已取消的课次不能确认')
      if (RULES.vipRecordRequired && s.kind === 'VIP' && !(await tx.lessonRecord.count({ where: { sessionId: id } })))
        throw badRequest('请先填写课堂记录，再确认课时')
      if (!(await confirmSession(tx, id, 'STAFF', s.updatedAt))) throw conflict('课次状态已变化，请刷新后重试')
    })
    await audit(req, 'confirm', 'Session', id)
    syncWageLater([id], app.log)
    return { ok: true }
  })

  // ======================= 签到 / 签退（工资可按实际授课时长计算） =======================
  /** 老师本人：上课前 1 小时起可签到，下课后 6 小时内可签退 */
  app.post('/sessions/:id/check-in', { preHandler: viewPerm }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const s = await prisma.session.findUnique({ where: { id } })
    if (!s) throw notFound('课次不存在')
    if (!RULES.teacherCheckIn) throw forbidden('未开启老师签到签退（业务规则）')
    if (s.teacherId !== me.id) throw forbidden('只能为自己的课签到')
    if (s.status === 'CANCELLED') throw badRequest('课次已取消')
    if (s.checkInAt) throw badRequest('已经签到过了')
    const now = new Date()
    if (now.getTime() < s.startAt.getTime() - 60 * 60_000) throw badRequest('上课前 1 小时内才能签到')
    if (now > s.endAt) throw badRequest('课程已结束，不能再签到；如需补登请联系教务')
    await withLock('schedule', async tx => {
      const r = await tx.session.updateMany({ where: { id, updatedAt: s.updatedAt, checkInAt: null }, data: { checkInAt: now } })
      if (!r.count) throw conflict('已经签到过了')
      if (s.status === 'CONFIRMED') await queueWageSync(tx, id)
    })
    await audit(req, 'checkIn', 'Session', id)
    syncWageLater([id], app.log)
    return { checkInAt: now }
  })
  app.post('/sessions/:id/check-out', { preHandler: viewPerm }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const s = await prisma.session.findUnique({ where: { id } })
    if (!s) throw notFound('课次不存在')
    if (!RULES.teacherCheckIn) throw forbidden('未开启老师签到签退（业务规则）')
    if (s.teacherId !== me.id) throw forbidden('只能为自己的课签退')
    if (s.status === 'CANCELLED') throw badRequest('课次已取消')
    if (!s.checkInAt) throw badRequest('还没有签到')
    if (s.checkOutAt) throw badRequest('已经签退过了')
    const now = new Date()
    if (now.getTime() > s.endAt.getTime() + 6 * 3_600_000) throw badRequest('已超过签退时间（下课后 6 小时内）；如需补登请联系教务')
    await withLock('schedule', async tx => {
      const r = await tx.session.updateMany({ where: { id, updatedAt: s.updatedAt, checkOutAt: null }, data: { checkOutAt: now } })
      if (!r.count) throw conflict('已经签退过了')
      if (s.status === 'CONFIRMED') await queueWageSync(tx, id)
    })
    await audit(req, 'checkOut', 'Session', id)
    syncWageLater([id], app.log)
    return { checkOutAt: now }
  })
  /** 教务补登 / 修改签到签退时间（需要排课编辑权限，老师本人不能改） */
  app.put('/sessions/:id/check', { preHandler: perm('schedule.edit') }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ updatedAt: zVersion, checkInAt: z.coerce.date().nullable(), checkOutAt: z.coerce.date().nullable() }), req.body)
    const s = await prisma.session.findUnique({ where: { id } })
    if (!s) throw notFound('课次不存在')
    if (!canEditSession(me, s)) throw forbidden()
    if (b.updatedAt && +s.updatedAt !== Date.parse(b.updatedAt)) throw stale()
    if (s.status === 'CANCELLED') throw badRequest('课次已取消')
    if (b.checkOutAt && !b.checkInAt) throw badRequest('请先填写签到时间')
    if (b.checkInAt && b.checkOutAt && b.checkOutAt <= b.checkInAt) throw badRequest('签退时间必须晚于签到时间')
    if (b.checkInAt && b.checkOutAt && b.checkOutAt.getTime() - b.checkInAt.getTime() > 16 * 3_600_000) throw badRequest('签到签退相差不能超过 16 小时')
    if (b.checkInAt && Math.abs(b.checkInAt.getTime() - s.startAt.getTime()) > 12 * 3_600_000) throw badRequest('签到时间与上课时间相差太远，请检查日期')
    if (s.checkInAt?.getTime() === b.checkInAt?.getTime() && s.checkOutAt?.getTime() === b.checkOutAt?.getTime()) return { ok: true, updatedAt: s.updatedAt }
    const updatedAt = new Date(Math.max(Date.now(), +s.updatedAt + 1))
    await withLock('schedule', async tx => {
      if (!(await tx.session.updateMany({ where: { id, updatedAt: s.updatedAt }, data: { checkInAt: b.checkInAt, checkOutAt: b.checkOutAt, updatedAt } })).count) throw stale()
      if (s.status === 'CONFIRMED') await queueWageSync(tx, id)
    })
    await audit(req, 'check', 'Session', id, { checkInAt: b.checkInAt, checkOutAt: b.checkOutAt })
    syncWageLater([id], app.log)
    return { ok: true, updatedAt }
  })

  // ======================= 课堂记录 =======================
  app.put('/sessions/:id/record', { preHandler: editPerm }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(
      z.object({
        updatedAt: zVersion.nullable(),
        content: z.string().trim().min(1, '请填写授课内容').max(5000),
        homework: z.string().trim().max(2000).optional().nullable(),
        performance: z.string().trim().max(2000).optional().nullable(),
        studentVisible: z.boolean().optional(),
      }),
      req.body,
    )
    const rec = await withLock('schedule', async tx => {
      const s = await tx.session.findUnique({ where: { id }, include: { lessonRecord: { select: { updatedAt: true } } } })
      if (!s) throw notFound('课次不存在')
      if (!canEditSession(me, s)) throw forbidden('只能填写自己课次的课堂记录')
      if (s.status === 'CANCELLED') throw badRequest('已取消的课次不能填写课堂记录')
      if (b.updatedAt !== undefined && b.updatedAt !== (s.lessonRecord?.updatedAt.toISOString() ?? null)) throw stale()
      const data = { teacherId: me.id, content: b.content, homework: b.homework || null, performance: b.performance || null, studentVisible: b.studentVisible ?? true }
      return tx.lessonRecord.upsert({ where: { sessionId: id }, create: { sessionId: id, ...data }, update: data })
    })
    await audit(req, 'record', 'Session', id)
    return rec
  })
}

export type { ConflictInfo }
