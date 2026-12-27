import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import { audit } from '../../lib/audit'
import { conflict, forbidden, notFound } from '../../lib/errors'
import { parse, zId, zIdParam } from '../../lib/http'
import { withLock } from '../../lib/lock'
import { mailIfEnabled } from '../../lib/notify'
import { prisma } from '../../lib/prisma'
import { stale } from '../../lib/version-guard'
import { hasPerm, inCampus, perm, scopeWhere, staff } from '../../plugins/auth'
import { active, notifyGuardians } from '../guardian/service'
import { canMark, confirmedMonths } from '../residence/month'
import { attendance, type Lesson } from '../learning/residence'
import { recipientKey, review, reviewPath, summarize } from './service'
import { autoClosed, batchRows, caseRows, decision, failedKey, markers, periodKey, retryWindow } from './cases'

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
const filter = z.object({ month: month.optional(), campusId: zId.optional(), teacherId: zId.optional() })
const guard = { preHandler: perm('attendance.manage') }
export default async function (app: FastifyInstance) {
  app.get('/review', guard, async req => summarize(await review(staff(req), parse(filter, req.query))))
  app.get('/students/:id', { preHandler: perm('residence.view', 'residence.manage') }, async req => {
    if (!RULES.residenceEnabled) throw forbidden('该功能暂未开放')
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const q = parse(z.object({ month, compare: z.literal('1').optional() }), req.query)
    const student = await prisma.student.findFirst({ where: { id, deletedAt: null, ...scopeWhere(me) },
      select: { id: true, enrolledAt: true, campus: { select: { timezone: true } } } })
    if (!student) throw notFound()
    const now = new Date()
    const evidence = new Map<number, Lesson[]>()
    await attendance([student], student.campus.timezone, q.month, 1, now, prisma, evidence)
    const lessons = (evidence.get(id) ?? []).filter(l => !l.mark).map(l => {
      if (!inCampus(me, l.campusId)) return { time: l.time.slice(0,10), other: true }
      const canRollCall = canMark(me, l.teacherId)
      return { id: l.id, name: l.classId ? l.group : l.title, time: l.time, canRollCall, canMark: canRollCall }
    })
    if (!q.compare) return lessons
    const { months } = await confirmedMonths(student, student.campus.timezone, q.month, 1, now)
    const row = months[0]!
    return { lessons, confirmedMissing: 'version' in row ? row.missing : null, currentMissing: lessons.length }
  })
  app.post('/remind', guard, async req => {
    const me = staff(req)
    if (!hasPerm(me, 'schedule.edit')) throw forbidden()
    const q = parse(filter.extend({ teacherId: zId, sessionId: zId.optional() }), req.body)
    const title = '请补点名', link = reviewPath + (q.month ? '?month=' + q.month : '')
    const result = await withLock('schedule', async tx => {
      const now = new Date()
      const rows = (await review(me, q, now, tx)).filter(r => r.missing && !r.cooling)
      if (!rows.length) return
      const user = await tx.user.findFirst({ where: { id: q.teacherId, deletedAt: null, status: 'ACTIVE' }, select: { email: true } })
      if (!user) throw notFound()
      for (const r of rows) {
        const stamp = { remindedAt: now, remindedById: me.id }
        const key = recipientKey(r.id), value = String(q.teacherId)
        await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } })
        await tx.rollCallReminder.upsert({ where: { sessionId: r.id }, create: { sessionId: r.id, ...stamp }, update: { ...stamp, count: r.count + 1 } })
      }
      const content = rows.map(r => `${r.time} · ${r.name}`).join('\n')
      await tx.notification.create({ data: { userId: q.teacherId, title, content, link } })
      return { email: user.email, content, ids: rows.map(r => r.id) }
    })
    if (!result) return { count: 0 }
    void mailIfEnabled(result.email, title, { content: result.content, link })
    await audit(req, 'remind', 'RollCallReminder', q.teacherId, { sessions: result.ids })
    return { count: result.ids.length }
  })
  const manage = { preHandler: perm('residence.manage') }
  app.get('/cases', manage, async req => {
    if (!RULES.residenceEnabled) throw forbidden('该功能暂未开放')
    const q = parse(z.object({ ids: z.string() }), req.query)
    const ids = parse(z.array(zId).max(100), q.ids.split(','))
    const rows = await prisma.residenceCase.findMany({ where: { id: { in: ids }, student: { deletedAt: null, ...scopeWhere(staff(req)) } },
      include: { student: { select: { id: true, enrolledAt: true, campus: { select: { timezone: true } } } } } })
    const saved = await markers(rows.map(r => periodKey(r.id)))
    const failed = await prisma.setting.findMany({ where: { OR: rows.map(r => ({ key: { startsWith: failedKey(r.id) } })) }, select: { key: true } })
    const batches = new Map<string, typeof rows>()
    for (const r of rows) {
      const key = [r.month, r.student.campus.timezone, saved.get(periodKey(r.id))].join(':')
      if (!batches.has(key)) batches.set(key, [])
      batches.get(key)!.push(r)
    }
    const result = []
    for (const batch of batches.values()) {
      const first = batch[0]!, count = Number(saved.get(periodKey(first.id))) || RULES.residenceLowMonths
      const stats = await batchRows(batch.map(r => r.student), first.student.campus.timezone, first.month, count, new Date())
      for (const { student, ...r } of batch) {
        const months = stats.get(student.id)!.map(({ month, missing, rate }) => ({ month, missing, rate }))
        const automatic = !r.handledById && r.record === autoClosed
        const undelivered = failed.some(f => f.key.startsWith(failedKey(r.id)))
        result.push({ ...r, currentRate: months[0]!.rate, months, autoClosed: automatic && r.status === 'CLOSED', reopened: automatic && r.status === 'OPEN',
          undelivered, canResend: undelivered && retryWindow(r, new Date()) })
      }
    }
    return result
  })
  for (const action of ['release', 'resend']) app.post('/cases/:id/' + action, manage, async req => {
    if (!RULES.residenceEnabled) throw forbidden('该功能暂未开放')
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const reason = action === 'release' ? parse(z.object({ reason: z.string().trim().min(1).max(2000) }), req.body).reason : undefined
    const target = await prisma.residenceCase.findFirst({ where: { id, student: { ...active, ...scopeWhere(me) } },
      select: { student: { select: { id: true, updatedAt: true, campusId: true } } } })
    if (!target) throw notFound()
    const now = new Date()
    const c = await prisma.$transaction(async tx => {
      if (!(await tx.student.updateMany({ where: { ...target.student, ...active }, data: { updatedAt: target.student.updatedAt } })).count) throw stale()
      const row = await tx.residenceCase.findFirst({ where: { id, studentId: target.student.id, status: action === 'release' ? 'OPEN' : undefined },
        include: { student: { select: { id: true, enrolledAt: true, campus: { select: { timezone: true } } } } } })
      if (!row) throw stale()
      const state = decision(await caseRows(tx, row.student, row.student.campus.timezone, row.month, now, id))
      if (state === 'met') throw conflict('出席率已达标，未发送保护者通知')
      if (state === 'unknown') throw conflict('判断期内有月份没有出席率，未发送保护者通知')
      if (action === 'resend') {
        const prefix = failedKey(id)
        const failed = await tx.setting.findMany({ where: { key: { startsWith: prefix } }, select: { key: true } })
        if (!retryWindow(row, now) || (state === 'hold' && !row.releasedById) || !failed.length) throw stale()
        return { ...row, retryIds: failed.map(f => Number(f.key.slice(prefix.length))) }
      }
      const updated = await tx.residenceCase.updateMany({ where: { id, status: 'OPEN', heldAt: { not: null }, releasedAt: null }, data: { releasedAt: now, releasedById: me.id, releaseReason: reason } })
      if (!updated.count) throw stale()
      return { ...row, retryIds: undefined }
    })
    await audit(req, action, 'ResidenceCase', id, { reason })
    await notifyGuardians('low', now, c.studentId, undefined, undefined, c.month, c.retryIds)
    return { releasedAt: c.releasedAt ?? now, undelivered: !!await prisma.setting.count({ where: { key: { startsWith: failedKey(id) } } }) }
  })
}
