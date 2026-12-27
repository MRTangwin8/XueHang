import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma, type Tx } from '../../lib/prisma'
import { audit } from '../../lib/audit'
import { withLock } from '../../lib/lock'
import { badRequest, forbidden } from '../../lib/errors'
import { parse, zId, zIdParam } from '../../lib/http'
import { assertCampus, staff, type StaffPrincipal } from '../../plugins/auth'
import { atomic, label, manage, periods, scope, slotsOf, termFor, type Slot } from './shared'
import { notify } from './registration-routes'
import { active as activeRegistrations, fillSeats, phase, sectionFor, transaction } from './registration'

const text = z.string().trim().max(10000).default('')
export const syllabus = z.object({
  objectives: text, evaluation: text, textbooks: text, notes: text,
  plan: z.array(z.object({ week: zId, topic: z.string().trim().min(1).max(2000) })).max(120).default([]),
})
const definition = z.object({
  termId: zId, courseId: zId, teacherId: zId, capacity: zId.nullish(), name: z.string().trim().max(220).optional(),
  selectionMode: z.enum(['FCFS', 'LOTTERY', 'FIXED']).default('FCFS'), syllabus: syllabus.optional(),
  slots: z.array(z.object({ id: z.string().min(1).max(80).optional(), weekday: zId.max(7), period: zId.max(10), roomId: zId })).max(70),
})

export async function managed(tx: Tx, me: StaffPrincipal, id: number) {
  const s = await tx.academicSection.findFirst({ where: { id, classGroup: { deletedAt: null, ...scope(me) },
    term: { deletedAt: null, ...scope(me) }, course: { deletedAt: null } },
    include: { classGroup: true, term: { include: { campus: { select: { timezone: true } } } } } })
  if (!s || s.classGroup.campusId !== s.term.campusId) throw forbidden()
  return s
}

const teacherScope = (campusId: number) => ({ deletedAt: null, status: 'ACTIVE', identity: 'TEACHER',
  OR: [{ campusId }, { manageCampuses: { some: { campusId } } }] })

export async function validateResources(tx: Tx, campusId: number, teacherId: number, slots: { roomId: number }[]) {
  if (!await tx.user.count({ where: { id: teacherId, ...teacherScope(campusId) } })) throw forbidden('主讲老师不可用')
  const roomIds = [...new Set(slots.map(s => s.roomId))]
  if (await tx.room.count({ where: { campusId, active: true, id: { in: roomIds } } }) !== roomIds.length) throw forbidden('教室不可用')
}

async function save(req: FastifyRequest, id?: number) {
  const me = staff(req)
  const b = parse(definition, req.body)
  const { alerts, ...result } = await transaction(async tx => {
    const old = id ? await managed(tx, me, id) : null
    if (old && (old.termId !== b.termId || old.courseId !== b.courseId)) throw badRequest('请新建开讲科目以更换学期或科目')
    if (old && b.capacity && b.capacity < old.seatsTaken) throw badRequest('定员不能小于已占座位数')
    if (old && old.selectionMode !== b.selectionMode && (old.lotteryAt || await tx.courseRegistration.count({ where: { sectionId: old.id, status: { in: activeRegistrations } } })))
      throw badRequest('已有选课记录，不能更换选课方式')
    const term = await termFor(tx, b.termId, me)
    const { campusId, startDate, endDate, name: termName } = term
    const course = await tx.academicCourse.findFirst({ where: { id: b.courseId, deletedAt: null, OR: [{ campusId }, { campusId: null }] } })
    if (!course) throw forbidden()
    if (!old && !course.active) throw badRequest('已停用的科目不能新开讲')
    await validateResources(tx, campusId, b.teacherId, b.slots)
    const table = (await periods(tx))[campusId] ?? []
    const previous = new Map((old ? slotsOf(old.slots) : []).map(s => [s.id, s]))
    const used = new Set<string>()
    const slots: Slot[] = b.slots.map(s => {
      if (!table[s.period - 1]) throw badRequest('请先配置对应的节次')
      const key = s.weekday + ':' + s.period
      if (used.has(key)) throw badRequest('同一时间不能重复排课')
      used.add(key)
      const prior = s.id && previous.get(s.id)
      if (s.id && !prior) throw badRequest('时间割已变化，请刷新后重试')
      if (s.id) previous.delete(s.id)
      // 调整星期、节次或教室相当于替换一条安排；原安排的未来课次必须单独确认取消。
      const same = prior && prior.weekday === s.weekday && prior.period === s.period && prior.roomId === s.roomId
      return { ...s, id: same ? prior.id : randomUUID() }
    })
    // 教务改时间割也要守住选课冲突约束；更换教室或调整顺序不改变占用的节次。
    if (old) {
      for (const p of slotsOf(old.slots)) used.delete(`${p.weekday}:${p.period}`)
      if (used.size) {
        const peers = await tx.academicSection.findMany({
          where: { termId: old.termId, id: { not: old.id }, classGroup: { deletedAt: null }, registrations: { some: {
            status: { in: activeRegistrations }, student: { courseRegistrations: { some: { sectionId: old.id, status: { in: activeRegistrations } } } },
          } } }, select: { slots: true },
        })
        if (peers.some(s => slotsOf(s.slots).some(p => used.has(`${p.weekday}:${p.period}`)))) throw badRequest('与已选或已申请的科目时间冲突')
      }
    }
    const plan = b.syllabus ?? syllabus.parse({})
    if (new Set(plan.plan.map(p => p.week)).size !== plan.plan.length) throw badRequest('每周计划中的周次不能重复')
    plan.plan.sort((a, b) => a.week - b.week)
    const group = { name: b.name || old?.classGroup.name || `${course.name}（${termName}）`, subject: course.name,
      campusId, teacherId: b.teacherId, startDate, endDate }
    const data = { capacity: b.capacity ?? null, slots: JSON.stringify(slots), syllabus: JSON.stringify(plan), selectionMode: b.selectionMode }
    const g = old ? await tx.classGroup.update({ where: { id: old.classGroupId }, data: group }) : await tx.classGroup.create({ data: group })
    const row = old ? await tx.academicSection.update({ where: { id: old.id }, data }) :
      await tx.academicSection.create({ data: { ...data, classGroupId: g.id, courseId: b.courseId, termId: b.termId } })
    const raised = old?.capacity != null && (row.capacity == null || row.capacity > old.capacity)
    const alerts = raised && g.status === 'ACTIVE' && phase(term) !== 'CLOSED'
      ? await fillSeats(tx, me, await sectionFor(tx, me, row.id)) : []
    return { id: row.id, classGroupId: g.id, slots, alerts }
  })
  await notify(req, alerts)
  await audit(req, id ? 'update' : 'create', 'AcademicSection', result.id, { classGroupId: result.classGroupId })
  return result
}

export function registerSections(app: FastifyInstance) {
  app.get('/options/:id', manage, async req => {
    const { id: campusId } = parse(zIdParam, req.params)
    assertCampus(staff(req), campusId)
    const [teachers, rooms, tables] = await Promise.all([
      prisma.user.findMany({ where: teacherScope(campusId), select: label, orderBy: { name: 'asc' } }),
      prisma.room.findMany({ where: { campusId, active: true }, select: label, orderBy: { sort: 'asc' } }), periods(prisma),
    ])
    return { teachers, rooms, periods: tables[campusId] ?? [] }
  })
  app.post('/sections', manage, async req => save(req))
  app.get('/sections/archived', manage, async req => {
    const { termId } = parse(z.object({ termId: zId }), req.query)
    const term = await termFor(prisma, termId, staff(req))
    return prisma.academicSection.findMany({
      where: { termId, classGroup: { campusId: term.campusId, deletedAt: { not: null } } },
      select: { id: true, classGroup: { select: { name: true } }, course: { select: { code: true } } },
      orderBy: { id: 'desc' },
    })
  })
  app.post('/sections/:id/restore', manage, async req => {
    const { id } = parse(zIdParam, req.params)
    const groupId = await atomic(async tx => {
      const s = await tx.academicSection.findFirst({
        where: { id, classGroup: { deletedAt: { not: null }, ...scope(staff(req)) }, course: { deletedAt: null } },
        include: { classGroup: true, course: true },
      })
      if (!s) throw forbidden()
      const { campusId, startDate, endDate } = await termFor(tx, s.termId, staff(req))
      if (campusId !== s.classGroup.campusId || (s.course.campusId && campusId !== s.course.campusId)) throw forbidden()
      if (!s.classGroup.teacherId) throw forbidden('主讲老师不可用')
      const slots = slotsOf(s.slots)
      await validateResources(tx, campusId, s.classGroup.teacherId, slots)
      const table = (await periods(tx))[campusId] ?? []
      if (slots.some(p => !table[p.period - 1])) throw badRequest('请先配置对应的节次')
      await tx.classGroup.update({ where: { id: s.classGroupId }, data: { deletedAt: null, startDate, endDate, subject: s.course.name } })
      return s.classGroupId
    })
    await audit(req, 'restore', 'AcademicSection', id, { classGroupId: groupId })
    return { ok: true }
  })
  app.put('/sections/:id', manage, async req => save(req, parse(zIdParam, req.params).id))
  app.delete('/sections/:id', manage, async req => {
    const { id } = parse(zIdParam, req.params)
    const groupId = await withLock('schedule', async tx => {
      const { classGroupId } = await managed(tx, staff(req), id)
      if (await tx.courseRegistration.count({ where: { sectionId: id, status: { in: activeRegistrations } } })) throw badRequest('请先取消已有选课')
      // 与 schedule/routes-base 删除班课一致，保留历史记录及一对一关系以供恢复。
      const future = await tx.session.count({ where: { classGroupId, status: { not: 'CANCELLED' }, startAt: { gte: new Date() } } })
      if (future) throw badRequest(`该班还有 ${future} 节未上的课次，请先取消后再删除`)
      await tx.classGroup.update({ where: { id: classGroupId }, data: { deletedAt: new Date() } })
      return classGroupId
    })
    await audit(req, 'delete', 'AcademicSection', id, { classGroupId: groupId })
    return { ok: true }
  })
}
