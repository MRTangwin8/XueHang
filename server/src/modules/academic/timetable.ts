import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { fmtZoned, zonedDateTime } from '../../lib/time'
import { parse, zId } from '../../lib/http'
import { hasPerm, staff, student, studentOnly } from '../../plugins/auth'
import { config, label, manage, periods, slotsOf, termFor, view } from './shared'
import { prerequisites } from './catalog'
import { syllabus } from './sections'
import { marks } from './state'

const filters = z.object({ termId: zId, teacherId: zId.optional(), roomId: zId.optional(), sectionId: zId.optional(),
  weekday: zId.max(7).optional(), period: zId.max(10).optional(), category: z.string().trim().optional(), q: z.string().trim().max(120).optional() })

type Mode = 'manage' | 'staff' | 'mine' | 'syllabus'
async function list(req: FastifyRequest, mode: Mode) {
  const q = parse(filters, req.query)
  const portal = mode === 'mine' || mode === 'syllabus'
  const me = portal ? student(req) : staff(req)
  const term = await termFor(prisma, q.termId, me.type === 'student' ? me.campusId : me)
  const campusId = term.campusId
  const own = mode === 'staff' && !hasPerm(me, 'academic.manage') && !hasPerm(me, 'schedule.view')
  const rows = await prisma.academicSection.findMany({
    where: { termId: term.id, id: q.sectionId, classGroup: { campusId, deletedAt: null, teacherId: own ? me.id : q.teacherId,
      ...(mode === 'mine' && { students: { some: { studentId: me.id } } }) },
      course: { deletedAt: null, category: q.category, OR: [{ campusId }, { campusId: null }] } },
    select: { id: true, classGroupId: true, termId: true, courseId: true, capacity: true, seatsTaken: true, selectionMode: true,
      slots: true, syllabus: true, lotteryAt: true, classGroup: { select: { name: true, teacher: { select: label } } },
      course: { select: { ...label, nameEn: true, code: true, credits: true, category: true, description: true, prerequisiteIds: true, allowRetake: true } } },
    orderBy: { id: 'asc' },
  })
  const rooms = await prisma.room.findMany({ where: { campusId }, select: label })
  const names = new Map(rooms.map(r => [r.id, r.name]))
  const sections = rows.flatMap(({ classGroup, course, slots, syllabus: json, ...s }) => {
    const details = syllabus.parse(json ? JSON.parse(json) : {})
    if (q.q && ![course.name, course.nameEn, course.code, course.description, classGroup.name, classGroup.teacher?.name,
      details.objectives, details.evaluation, details.textbooks, details.notes, ...details.plan.map(p => p.topic)]
      .some(v => v?.toLowerCase().includes(q.q!.toLowerCase()))) return []
    const all = slotsOf(slots).map(p => ({ ...p, roomName: names.get(p.roomId) }))
    const matches = all.filter(p => (!q.weekday || p.weekday === q.weekday) && (!q.period || p.period === q.period) && (!q.roomId || p.roomId === q.roomId))
    if ((q.weekday || q.period || q.roomId) && !matches.length && mode !== 'staff') return []
    return [{ ...s, ...classGroup, course: { ...course, prerequisiteIds: prerequisites(course.prerequisiteIds) },
      slots: mode === 'staff' ? matches : all, syllabus: details }]
  })
  const table = (await periods(prisma))[campusId] ?? []
  if (mode === 'manage' || mode === 'syllabus') return { sections, periods: table, categories: (await config(prisma)).categories }
  const byGroup = new Map(sections.map(s => [s.classGroupId, s.id]))
  const sessions = await prisma.session.findMany({
    where: { classGroupId: { in: [...byGroup.keys()] }, campusId, kind: 'CLASS', ...(own && { teacherId: me.id }) },
    select: { id: true, classGroupId: true, termSlot: true, status: true, startAt: true, endAt: true, roomId: true,
      plannedStartAt: true, plannedRoomId: true, teacher: { select: label } }, orderBy: { startAt: 'asc' },
  })
  const slots = new Map(rows.map(r => [r.classGroupId, slotsOf(r.slots)]))
  const tz = term.campus.timezone
  const changes = sessions.flatMap(s => {
    const flags = marks(s)
    const slot = slots.get(s.classGroupId!)?.find(p => p.id === s.termSlot)
    const period = slot && table[slot.period - 1]
    if (period && !flags.includes('TIME')) {
      const day = fmtZoned(s.plannedStartAt ?? s.startAt, 'YYYY-MM-DD', tz)
      if (+s.startAt !== +zonedDateTime(day, period.start, tz) || +s.endAt !== +zonedDateTime(day, period.end, tz)) flags.push('TIME')
    }
    if (!flags.length || (q.roomId && s.roomId !== q.roomId && s.plannedRoomId !== q.roomId)) return []
    return [{ ...s, marks: flags, sectionId: byGroup.get(s.classGroupId!), roomName: names.get(s.roomId ?? -1),
      plannedRoomName: names.get(s.plannedRoomId ?? -1) }]
  })
  return { sections: sections.filter(s => !q.roomId || s.slots.length || changes.some(c => c.sectionId === s.id)), periods: table, changes }
}

export function registerTimetable(app: FastifyInstance) {
  app.get('/sections', manage, async req => list(req, 'manage'))
  app.get('/timetable', view, async req => list(req, 'staff'))
  app.get('/portal/timetable', { preHandler: studentOnly }, async req => list(req, 'mine'))
  app.get('/portal/syllabus', { preHandler: studentOnly }, async req => list(req, 'syllabus'))
}
