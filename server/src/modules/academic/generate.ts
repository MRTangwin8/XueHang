import { withLock } from '../../lib/lock'
import { recordChanges } from '../schedule/notices'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { parse, zId, zIdParam } from '../../lib/http'
import { audit } from '../../lib/audit'
import { badRequest, forbidden } from '../../lib/errors'
import { holidays } from '../../lib/holidays'
import { fmtZoned, zonedDateTime } from '../../lib/time'
import { staff } from '../../plugins/auth'
import { assertRange, durationHours, expandDates, findConflicts } from '../schedule/service'
import { managed, validateResources } from './sections'
import { atomic, manage, periods, slotsOf } from './shared'
import { noticeState } from './state'

interface Candidate { termSlot: string; roomId: number; teacherId: number; startAt: Date; endAt: Date }

const writeSchedule: typeof atomic = fn => withLock('schedule', fn, { isolationLevel: 'Serializable' })

export function registerGeneration(app: FastifyInstance) {
  app.post('/sections/:id/generate', manage, async req => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { preview } = parse(z.object({ preview: z.boolean().default(false) }), req.body ?? {})
    const run = preview ? atomic : writeSchedule
    const result = await run(async tx => {
      const { classGroupId, classGroup, slots: json, term } = await managed(tx, me, id)
      const { teacherId, campusId } = classGroup
      if (!teacherId) throw badRequest('请先指定主讲老师')
      const slots = slotsOf(json)
      await validateResources(tx, campusId, teacherId, slots)
      const tz = term.campus.timezone
      const table = (await periods(tx))[campusId] ?? []
      const dates = expandDates(fmtZoned(term.startDate, 'YYYY-MM-DD', tz), fmtZoned(term.endDate, 'YYYY-MM-DD', tz), slots.map(s => s.weekday))
      const off = await holidays(tx)
      const current = await tx.session.findMany({ where: { classGroupId, termSlot: { not: null } },
        select: { id: true, campusId: true, status: true, termSlot: true, plannedStartAt: true, startAt: true, endAt: true, roomId: true, updatedAt: true },
        orderBy: { startAt: 'asc' } })
      const key = (slot: string, start: Date) => slot + ':' + fmtZoned(start, 'YYYY-MM-DD', tz)
      const seen = new Set(current.flatMap(s => s.termSlot ? [key(s.termSlot, s.plannedStartAt ?? s.startAt)] : []))
      const now = new Date()
      const obsolete = current.filter(s => s.campusId === campusId && s.status === 'SCHEDULED' && s.startAt > now && !slots.some(p => p.id === s.termSlot))
      const candidates: Candidate[] = []
      const skipped: (Candidate & { reason: string })[] = []
      for (const { date, weekday } of dates) {
        for (const slot of slots) {
          if (slot.weekday !== weekday) continue
          const p = table[slot.period - 1]
          if (!p) throw badRequest('请先配置对应的节次')
          const startAt = zonedDateTime(date, p.start, tz)
          const endAt = zonedDateTime(date, p.end, tz)
          assertRange(startAt, endAt)
          const item = { teacherId, roomId: slot.roomId, termSlot: slot.id, startAt, endAt }
          if (seen.has(key(slot.id, startAt))) skipped.push({ ...item, reason: 'EXISTS' })
          else if (off.has(date)) skipped.push({ ...item, reason: 'HOLIDAY' })
          else candidates.push(item)
        }
      }
      const conflicts: (Candidate & { reasons: string[] })[] = []
      const generate: Candidate[] = []
      const matches = await findConflicts(tx, candidates.map(item => ({ ...item, classGroupId })))
      candidates.forEach((item, index) => {
        // 冲突只返回原因，不暴露其他校区的课次或 VIP 学员信息。
        const reasons = [...new Set(matches[index].flatMap(c => c.reasons))]
        if (reasons.length) conflicts.push({ ...item, reasons })
        else generate.push(item)
      })
      if (!preview && generate.length) await tx.session.createMany({ data: generate.map(item => ({
        ...item, campusId, classGroupId, title: classGroup.name, kind: 'CLASS', createdById: me.id, hours: durationHours(item.startAt, item.endAt),
        plannedStartAt: item.startAt, plannedRoomId: item.roomId, noticeState: noticeState({ ...item, status: 'SCHEDULED' }),
      })) })
      return { generate, skipped, conflicts, obsolete }
    })
    if (!preview) await audit(req, 'generate', 'AcademicSection', id, { count: result.generate.length })
    return result
  })

  app.post('/sections/:id/cancel-obsolete', manage, async req => {
    const { id } = parse(zIdParam, req.params)
    const { sessions } = parse(z.object({ sessions: z.array(z.object({ id: zId, updatedAt: z.coerce.date() })).min(1) }), req.body)
    await writeSchedule(async tx => {
      const s = await managed(tx, staff(req), id)
      const ids = slotsOf(s.slots).map(slot => slot.id)
      for (const entry of sessions) {
        const before = await tx.session.findUnique({ where: { id: entry.id } })
        const changed = await tx.session.updateMany({ where: { ...entry, classGroupId: s.classGroupId, campusId: s.term.campusId,
          kind: 'CLASS', termSlot: { not: null, notIn: ids }, status: 'SCHEDULED', startAt: { gt: new Date() } }, data: { status: 'CANCELLED' } })
        if (!changed.count) throw forbidden('课次不可取消或已变化，请重新预览')
        // 学员由讲义通知负责，这里通知任课老师
        await recordChanges(tx, [{ id: entry.id, before }], { id: req.user.id })
      }
    })
    await audit(req, 'cancelObsolete', 'AcademicSection', id, sessions.map(s => s.id))
    return { count: sessions.length }
  })
}
