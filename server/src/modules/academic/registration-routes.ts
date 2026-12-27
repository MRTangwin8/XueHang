import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import { pickLang, translate } from '../../i18n'
import { audit } from '../../lib/audit'
import { AppError, badRequest, forbidden } from '../../lib/errors'
import { parse, zId, zIdParam } from '../../lib/http'
import { notifyStudent } from '../../lib/notify'
import { prisma } from '../../lib/prisma'
import { zVersion } from '../../lib/version-guard'
import { perm, staff, student, studentOnly } from '../../plugins/auth'
import { label, slotsOf, termFor } from './shared'
import { active, apply, cap, drop, lottery, phase, fillSeats, sectionFor, studentFields, transaction, type Alert } from './registration'

const manage = { preHandler: perm('academic.register') }
const portal = { preHandler: studentOnly }
const termQuery = z.object({ termId: zId })
const dropQuery = z.object({ expectedStatus: z.enum(['CONFIRMED', 'APPLIED', 'WAITLIST']).optional(), updatedAt: zVersion })
const filters = z.object({ programId: zId.optional(), academicYear: zId.optional() })
const body = filters.extend({ studentIds: z.array(zId).max(500).optional(), force: z.boolean().default(false), reason: z.string().trim().max(500).optional() })
const priority = z.object({ kind: z.enum(['RANDOM', 'YEAR', 'PROGRAM']).default('RANDOM'), programId: zId.optional() })

export async function notify(req: FastifyRequest, alerts: Alert[]) {
  for (const a of alerts) {
    if (!RULES.academicEnabled) return
    try { await notifyStudent(a.studentId, a.title, { link: '/portal/academic/registration?termId=' + a.termId }) }
    catch (err) { req.log.warn({ err }, '选课通知发送失败') }
  }
}

// 候补名次按当前仍在排队的人计算，不能把原始抽签总排名当成实时顺位。
async function queuePositions(sectionIds: number[]) {
  const result = new Map<number, number>()
  if (sectionIds.length) {
    const waiting = await prisma.courseRegistration.findMany({ where: { sectionId: { in: sectionIds }, status: 'WAITLIST' },
      select: { sectionId: true, id: true }, orderBy: [{ sectionId: 'asc' }, { rank: 'asc' }, { id: 'asc' }] })
    let previous = 0, pos = 0
    for (const row of waiting) {
      if (previous !== row.sectionId) { pos = 0; previous = row.sectionId }
      result.set(row.id, ++pos)
    }
  }
  return result
}

async function summary(req: FastifyRequest, studentId: number) {
  const { termId } = parse(termQuery, req.query)
  const registered = await prisma.courseRegistration.findFirst({ where: { studentId, termId }, select: { section: { select: { term: { select: { campusId: true } } } } } })
  const term = await termFor(prisma, termId, req.user.type === 'student' ? registered?.section.term.campusId ?? req.user.campusId : req.user)
  const who = await prisma.student.findFirst({ where: { id: studentId, ...(!registered && { campusId: term.campusId }), deletedAt: null }, select: { ...studentFields, status: true } })
  if (!who) throw forbidden()
  const entries = await prisma.courseRegistration.findMany({ where: { studentId, termId, section: { classGroup: { deletedAt: null } } },
    select: { id: true, sectionId: true, status: true, createdAt: true, updatedAt: true, section: { select: { slots: true, classGroup: { select: { name: true } },
      course: { select: { code: true, name: true, credits: true } } } } }, orderBy: { createdAt: 'desc' } })
  const queue = await queuePositions(entries.filter(r => r.status === 'WAITLIST').map(r => r.sectionId))
  const rows = entries.map(({ id, section, ...entry }) => ({ ...entry, ...section.classGroup, course: section.course,
    slots: slotsOf(section.slots), position: queue.get(id) }))
  const total = (status: string) => rows.reduce((n, r) => n + (r.status === status ? r.course.credits : 0), 0)
  return { rows, student: who, phase: phase(term), creditCap: cap(term), confirmed: total('CONFIRMED'), pending: total('APPLIED') }
}

async function candidates(campusId: number, b: z.infer<typeof body> | z.infer<typeof filters>) {
  const ids = 'studentIds' in b ? b.studentIds : undefined
  if (!ids?.length && !b.programId && !b.academicYear) throw badRequest('请选择学员、学科或学年')
  const rows = await prisma.student.findMany({ where: { campusId, deletedAt: null, status: 'ENROLLED', programId: b.programId,
    academicYear: b.academicYear, id: ids ? { in: ids } : undefined }, select: studentFields, orderBy: { id: 'asc' }, take: 501 })
  if (rows.length > 500) throw badRequest('每次最多登记 500 人，请缩小筛选范围')
  if (ids && rows.length !== new Set(ids).size) throw forbidden('部分学员不存在，或不在您的数据范围内')
  return rows
}

export function registerRegistration(app: FastifyInstance) {
  app.get('/portal/registration', portal, req => summary(req, student(req).id))
  app.post('/portal/registration/:id', portal, async req => {
    const me = student(req), { id } = parse(zIdParam, req.params)
    const { alerts, ...result } = await transaction(tx => apply(tx, me, id, me.id))
    await notify(req, alerts)
    await audit(req, 'apply', 'AcademicSection', id, { studentId: me.id, ...result })
    return result
  })
  app.delete('/portal/registration/:id', portal, async req => {
    const me = student(req), { id } = parse(zIdParam, req.params)
    const expected = parse(dropQuery, req.query)
    const alert = await transaction(tx => drop(tx, me, id, me.id, false, expected))
    await audit(req, 'drop', 'AcademicSection', id, { studentId: me.id })
    if (alert) await notify(req, [alert])
    return { ok: true }
  })
  app.get('/registration/student/:id', manage, req => summary(req, parse(zIdParam, req.params).id))
  app.get('/registration', manage, async req => {
    const { termId } = parse(termQuery, req.query)
    const term = await termFor(prisma, termId, staff(req)), campusId = term.campusId
    const [sections, groups, programs] = await Promise.all([
      prisma.academicSection.findMany({ where: { termId, classGroup: { deletedAt: null, campusId }, course: { deletedAt: null } },
        select: { id: true, capacity: true, seatsTaken: true, selectionMode: true, lotteryAt: true, classGroup: { select: { name: true } },
          course: { select: { name: true, code: true } } }, orderBy: { id: 'asc' } }),
      prisma.courseRegistration.groupBy({ by: ['sectionId', 'status'], where: { termId, status: { in: active } }, _count: true }),
      prisma.program.findMany({ where: { deletedAt: null, active: true, OR: [{ campusId }, { campusId: null }] }, select: label, orderBy: { name: 'asc' } }),
    ])
    const counts = new Map(groups.map(g => [g.sectionId + ':' + g.status, g._count]))
    return { programs, phase: phase(term), canDraw: !!term.regEnd && term.regEnd <= new Date(),
      sections: sections.map(({ classGroup, ...s }) => ({ ...s, ...classGroup,
        waiting: counts.get(s.id + ':WAITLIST') ?? 0, applied: counts.get(s.id + ':APPLIED') ?? 0 })) }
  })
  app.get('/registration/:id', manage, async req => {
    const { id: sectionId } = parse(zIdParam, req.params)
    const s = await sectionFor(prisma, staff(req), sectionId)
    const [rows, logs, queue] = await Promise.all([
      prisma.courseRegistration.findMany({ where: { sectionId, student: { deletedAt: null } },
        select: { studentId: true, status: true, rank: true, id: true, createdAt: true, updatedAt: true, student: { select: studentFields } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
      prisma.registrationLog.findMany({ where: { sectionId }, orderBy: { id: 'desc' } }), queuePositions([sectionId]),
    ])
    const staffIds = [...new Set(logs.flatMap(l => l.byUserId ? [l.byUserId] : []))]
    const users = await prisma.user.findMany({ where: { id: { in: staffIds } }, select: label })
    const actors = new Map(users.map(u => [u.id, u.name]))
    const names = new Map(rows.map(r => [r.studentId, r.student.name]))
    return { rows: rows.map(r => ({ ...r, position: queue.get(r.id) })), lottery: s.lotteryLog ? JSON.parse(s.lotteryLog) : null,
      logs: logs.map(({ detail, ...l }) => ({ ...l, student: names.get(l.studentId ?? -1), actor: actors.get(l.byUserId ?? -1),
        detail: detail ? JSON.parse(detail) : {} })) }
  })
  app.get('/registration/:id/candidates', manage, async req => {
    const s = await sectionFor(prisma, staff(req), parse(zIdParam, req.params).id)
    return candidates(s.term.campusId, parse(filters, req.query))
  })
  app.post('/registration/:id/batch', manage, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params), b = parse(body, req.body)
    if (b.force && !b.reason) throw badRequest('强制登记必须填写理由')
    const s = await sectionFor(prisma, me, id)
    const selected = await candidates(s.term.campusId, b)
    const lang = pickLang(req.headers['accept-language'])
    const items = []
    for (const st of selected) {
      // 每位学员单独提交事务；上一人的成功不因下一人不符合条件而回滚。
      try {
        const result = await transaction(tx => apply(tx, me, id, st.id, b.force ? b.reason : undefined))
        await notify(req, result.alerts)
        if (result.status === 'FULL') throw badRequest('该科目已满员')
        items.push({ ...st, ok: true })
      } catch (err) {
        if (!(err instanceof AppError) || ![400, 409].includes(err.statusCode)) throw err
        items.push({ ...st, ok: false, reason: translate(err.message, lang) })
      }
    }
    const count = items.filter(r => r.ok).length
    await audit(req, 'batch', 'AcademicSection', id, { count, total: items.length, force: b.force })
    return { items, count }
  })
  app.post('/registration/:id/lottery', manage, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params), p = parse(priority, req.body ?? {})
    const alerts = await transaction(tx => lottery(tx, me, id, p))
    await audit(req, 'lottery', 'AcademicSection', id, { priority: p, count: alerts.length })
    await notify(req, alerts)
    return { count: alerts.length }
  })
  app.post('/registration/:id/promote', manage, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const { alert, skipped } = await transaction(async tx => {
      const skipped: { studentId: number; reason: string }[] = []
      const [alert] = await fillSeats(tx, me, await sectionFor(tx, me, id), 1, skipped)
      return { alert, skipped }
    })
    if (!alert && !skipped.length) throw badRequest('无空余名额或没有符合条件的候补学员')
    if (alert) {
      await audit(req, 'promote', 'AcademicSection', id, { studentId: alert.studentId })
      await notify(req, [alert])
    }
    const lang = pickLang(req.headers['accept-language'])
    return { ok: !!alert, studentId: alert?.studentId, skipped: skipped.map(r => ({ ...r, reason: translate(r.reason, lang) })) }
  })
  app.delete('/registration/:id/students/:studentId', manage, async req => {
    const me = staff(req), { id, studentId } = parse(zIdParam.extend({ studentId: zId }), req.params)
    const expected = parse(dropQuery, req.query)
    const alert = await transaction(tx => drop(tx, me, id, studentId, false, expected))
    await audit(req, 'drop', 'AcademicSection', id, { studentId })
    if (alert) await notify(req, [alert])
    return { ok: true }
  })
}
