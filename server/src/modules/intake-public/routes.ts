import type { FastifyInstance, FastifyRequest } from 'fastify'
import { unlink } from 'node:fs/promises'
import { RULES } from '../../dict'
import { prisma } from '../../lib/prisma'
import { notFound } from '../../lib/errors'
import { fmtZoned } from '../../lib/time'
import { reservePublicLink } from '../../lib/rateLimit'
import { uploadPath } from '../../lib/upload'
import { digest } from '../guardian/service'
import { event, linkStages } from '../intake/service'
import { files, stage } from '../intake/files'
const active = () => ({ revokedAt: null, expiresAt: { gt: new Date() }, applicant: { deletedAt: null, status: { in: linkStages } } })
// 旧记录在最后一个文件被删除或清理后，可能仍标为已提交。
const uploadable = { OR: [{ status: { in: ['MISSING', 'NEEDS_FIX'] } }, { status: 'SUBMITTED', files: '[]' }] }
const safe = (s: string | null) => s?.replace(/(?:https?:\/\/|\/uploads\/|www\.)\S*/gi, '…') ?? ''

async function authenticate(req: FastifyRequest) {
  if (!RULES.intakeEnabled)
    throw notFound()
  const release = reservePublicLink('intake:' + req.ip)
  const token = req.headers['x-intake-token']
  if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token))
    throw notFound()
  const link = await prisma.intakeLink.findFirst({
    where: { tokenHash: digest(token), ...active() }, include: { applicant: { select: { name: true, language: true, term: { select: { name: true } }, campus: { select: { timezone: true } } } } }
  })
  if (!link)
    throw notFound()
  return { link, release }
}
export default async function (app: FastifyInstance) {
  app.setErrorHandler((error, _req, reply) => reply.code((error as {
    statusCode?: number
  }).statusCode === 429 ? 429 : 404).send({ ok: false }))

  app.post('/session', async (req) => {
    const { link, release } = await authenticate(req)
    const docs = await prisma.applicantDoc.findMany({ where: { applicantId: link.applicantId }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] })
    if (!(await prisma.intakeLink.updateMany({ where: { id: link.id, ...active() }, data: { lastUsedAt: new Date() } })).count)
      throw notFound()
    release()
    const a = link.applicant
    return {
      name: a.name.split(/\s+/).map(w => Array.from(w)[0] + '***').join(' '), term: a.term.name, language: a.language,
      docs: docs.map(d => ({
        id: d.id, name: d.name, category: d.category, required: d.required, translation: d.translation,
        status: d.status === 'SUBMITTED' && d.files === '[]' ? 'MISSING' : d.status, feedback: safe(d.feedback), count: files(d.files).length
      }))
    }
  })
  const reservations = new WeakMap<FastifyRequest, {
    id: number
    applicantId: number
    docId: number
    release: () => void
  }>()

  app.post('/docs/:docId/files', {
    preHandler: async (req) => {
      const { link, release } = await authenticate(req)
      const docId = Number((req.params as { docId: string }).docId)
      if (!Number.isSafeInteger(docId) || docId < 1) throw notFound()
      const { id, applicantId } = link
      const doc = await prisma.applicantDoc.findFirst({ where: { id: docId, applicantId, ...uploadable } })
      if (!doc || files(doc.files).length >= 5 || !req.isMultipart())
        throw notFound()
      const day = fmtZoned(new Date(), 'YYYY-MM-DD', link.applicant.campus.timezone)
      // Reserve before reading any bytes; invalid attempts consume quota too.
      const where = { id, ...active() }
      const reset = await prisma.intakeLink.updateMany({ where: { ...where, day: { lt: day } }, data: { day, daily: 1 } })
      if (!reset.count && !(await prisma.intakeLink.updateMany({ where: { ...where, day, daily: { lt: RULES.intakeDailyUploads } }, data: { daily: { increment: 1 } } })).count)
        throw notFound()
      reservations.set(req, { id, applicantId, docId, release })
    }
  }, async (req) => {
    const { id, applicantId, docId, release } = reservations.get(req)!
    const { file } = await stage(req, docId, 'link')
    try {
      await prisma.$transaction(async (tx) => {
        if (!RULES.intakeEnabled || !(await tx.applicant.updateMany({ where: { id: applicantId, deletedAt: null, status: { in: linkStages } }, data: { version: { increment: 1 } } })).count)
          throw notFound()
        if (!(await tx.intakeLink.updateMany({ where: { id, ...active() }, data: { lastUsedAt: new Date(), uploadCount: { increment: 1 } } })).count)
          throw notFound()
        const doc = await tx.applicantDoc.findFirst({ where: { id: docId, applicantId, ...uploadable } })
        if (!doc || files(doc.files).length >= 5)
          throw notFound()
        await tx.applicantDoc.update({ where: { id: docId }, data: { status: 'SUBMITTED', files: JSON.stringify([...files(doc.files), file]) } })
        await event(tx, req, applicantId, 'UPLOAD', [String(docId)])
      })
    }
    catch (e) {
      await unlink(uploadPath(file.url)).catch(() => { })
      throw e
    }
    release()
    return { ok: true }
  })
}
