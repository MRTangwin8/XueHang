import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { DICTS, RULES } from '../../dict'
import { languages } from '../../i18n/lang'
import { prisma, type Tx } from '../../lib/prisma'
import { digest, stale } from '../../lib/version-guard'
import type { GuardianContact } from '../../generated/prisma/client'
import { audit } from '../../lib/audit'
import { conflict, forbidden, notFound } from '../../lib/errors'
import { parse, zId, zIdParam } from '../../lib/http'
import { perm, scopeWhere, staff, student, studentOnly } from '../../plugins/auth'
import { studentAccess } from '../students/service'
import { active, canChoose, defaults, deliver, revoke, visibility } from './service'

const contact = z.object({
  name: z.string().trim().min(1).max(80), relation: z.enum(DICTS.guardianRelations.map(r => r.value)), email: z.email().max(191).toLowerCase(),
  language: z.enum(languages), monthly: z.boolean().default(true), low: z.boolean().default(false), expiry: z.boolean().default(false), status: z.enum(['ACTIVE', 'DISABLED']).default('ACTIVE')
})
const version = (c: GuardianContact) => digest([c.name, c.relation, c.email, c.language, c.monthly, c.low, c.expiry, c.status])
const privacy = z.object({ attendance: z.boolean(), grades: z.boolean(), reports: z.boolean(), residence: z.boolean() })
const guard = { preHandler: perm('student.edit', 'student.all') }
async function access(req: FastifyRequest) {
  const me = staff(req), { id } = parse(zIdParam, req.params)
  const s = await prisma.student.findFirst({ where: { id, ...scopeWhere(me), deletedAt: null } })
  if (!s || !studentAccess(me, s).canView) throw notFound()
  return s
}
async function own(req: FastifyRequest, tx: Tx) {
  const s = await tx.student.findFirst({ where: { id: student(req).id, ...active }, select: { id: true, birthday: true, privacy: true, campus: { select: { timezone: true } } } })
  if (!s) throw forbidden()
  const now = new Date(), allowed = canChoose(s.birthday, s.campus.timezone, now)
  const settings = allowed ? privacy.parse(s.privacy ?? defaults) : visibility(s, now)
  return { id: s.id, canChoose: allowed, settings, updatedAt: digest(settings), residenceEnabled: RULES.residenceEnabled }
}
export default async function(app: FastifyInstance) {
  app.addHook('preHandler', async () => { if (!RULES.guardianEnabled) throw forbidden('该功能暂未开放') })
  app.get('/portal/privacy', { preHandler: studentOnly }, req => own(req, prisma))
  app.put('/portal/privacy', { preHandler: studentOnly }, async req => {
    const studentId = student(req).id, { updatedAt, ...data } = parse(privacy.extend({ updatedAt: z.string().optional() }), req.body)
    const s = await prisma.student.findFirst({ where: { id: studentId, ...active }, select: { updatedAt: true } })
    if (!s) throw forbidden()
    await prisma.$transaction(async tx => {
      if (!(await tx.student.updateMany({ where: { id: studentId, ...active, ...s }, data: s })).count) throw stale()
      const { canChoose, updatedAt: current } = await own(req, tx)
      if (!canChoose && Object.values(data).includes(false)) throw forbidden()
      if (updatedAt !== undefined && updatedAt !== current) throw stale()
      await tx.privacySetting.upsert({ where: { studentId }, create: { studentId, ...data }, update: data })
    })
    await audit(req, 'update', 'PrivacySetting', studentId)
    return { ok: true, updatedAt: digest(data) }
  })
  app.get('/:id', guard, async req => (await prisma.guardianContact.findMany({ where: { studentId: (await access(req)).id }, orderBy: { slot: 'asc' }, include: { links: { where: { revokedAt: null }, select: { expiresAt: true, lastViewedAt: true, viewCount: true } } } })).map(c => ({ ...c, updatedAt: version(c) })))
  app.post('/:id', guard, async req => {
    const { id: studentId, updatedAt } = await access(req), data = parse(contact, req.body)
    const row = await prisma.$transaction(async tx => {
      if (!(await tx.student.updateMany({ where: { id: studentId, updatedAt, deletedAt: null }, data: { updatedAt } })).count) throw stale()
      const used = await tx.guardianContact.findMany({ where: { studentId }, select: { slot: true } })
      const slot = [1, 2, 3].find(n => !used.some(c => c.slot === n))
      if (!slot) throw conflict('每名学员最多添加三位保护者')
      return tx.guardianContact.create({ data: { studentId, slot, createdById: staff(req).id, ...data } })
    })
    await audit(req, 'create', 'GuardianContact', row.id, { studentId })
    return { id: row.id, updatedAt: version(row) }
  })
  const path = '/:id/:contactId'
  async function target(req: FastifyRequest) {
    const { id: studentId } = await access(req), { contactId: id } = parse(z.object({ contactId: zId }), req.params)
    const row = await prisma.guardianContact.findFirst({ where: { id, studentId } })
    if (!row) throw notFound()
    return row
  }
  app.put(path, guard, async req => {
    const row = await target(req), { updatedAt, ...data } = parse(contact.extend({ updatedAt: z.string().optional() }), req.body)
    const saved = await prisma.$transaction(async tx => {
      const where = { id: row.id, studentId: row.studentId }
      if (!(await tx.guardianContact.updateMany({ where, data: { slot: { increment: 0 } } })).count) throw stale()
      const current = await tx.guardianContact.findUniqueOrThrow({ where })
      if (updatedAt !== undefined && updatedAt !== version(current)) throw stale()
      if (data.email !== current.email || data.status === 'DISABLED') await revoke(tx, row.id)
      return tx.guardianContact.update({ where, data })
    })
    await audit(req, 'update', 'GuardianContact', row.id)
    return { ok: true, updatedAt: version(saved) }
  })
  app.delete(path, guard, async req => {
    const row = await target(req)
    await prisma.guardianContact.delete({ where: { id: row.id } })
    await audit(req, 'delete', 'GuardianContact', row.id)
    return { ok: true }
  })
  for (const action of ['send', 'revoke']) app.post(path + '/' + action, guard, async req => {
    const row = await target(req)
    if (action === 'send') await deliver(row.id, 'manual')
    else await revoke(prisma, row.id)
    await audit(req, action, 'GuardianContact', row.id)
    return { ok: true }
  })
}
