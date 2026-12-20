import { RULES } from '../../dict'
import { z } from 'zod'
import { ensureCertificate } from './presets'
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { prisma } from '../../lib/prisma'
import { audit } from '../../lib/audit'
import { badRequest, conflict, notFound } from '../../lib/errors'
import { parse, zId, zIdParam } from '../../lib/http'
import { assertCampus, campusLimit, perm, staff, staffOnly, student, studentOnly } from '../../plugins/auth'
import { loadApplication, office } from './access'
import { upload } from './files'
import { ensurePresets } from './presets'
import { cancel, decision, definition, detail, list, query, resubmit, review, revision, snapshot, submission, submit } from './service'

export default async function (app: FastifyInstance) {
  app.addHook('onReady', async()=>{await ensurePresets();if(RULES.academicEnabled)await ensureCertificate()})
  const manage = { preHandler: perm('application.manage') }
  const portal = { preHandler: studentOnly }
  const employee = { preHandler: staffOnly }
  const orderBy = [{ sort: 'asc' }, { id: 'asc' }] satisfies Prisma.ApplicationTypeOrderByWithRelationInput[]

  app.get('/types', manage, async req => {
    const me = staff(req)
    const limit = campusLimit(me)
    const [types, campuses] = await Promise.all([
      prisma.applicationType.findMany({
        where: { deletedAt: null, ...(!RULES.academicEnabled && { OR:[{preset:null},{preset:{not:'CERTIFICATE'}}] }), ...(limit && { campusId: { in: limit } }) }, orderBy,
        include: { _count: { select: { applications: true } } },
      }),
      prisma.campus.findMany({ where: { deletedAt: null, ...(limit && { id: { in: limit } }) }, select: { id: true, name: true }, orderBy: { sort: 'asc' } }),
    ])
    return { all: !limit, campuses, items: types.map(r => ({
      ...snapshot(r), id: r.id, active: r.active, campusId: r.campusId, sort: r.sort, removable: !r.preset && !r._count.applications,
    })) }
  })

  for (const method of ['POST', 'PUT'] as const) {
    app.route({ method, url: method === 'POST' ? '/types' : '/types/:id', ...manage, handler: async req => {
      const me = staff(req)
      const b = parse(definition, req.body)
      if (!RULES.academicEnabled) delete b.academicAction
      if (method==='PUT' && b.academicAction && await prisma.applicationType.count({where:{id:parse(zIdParam,req.params).id,preset:'CERTIFICATE'}})) throw notFound()
      const campusId = b.campusId ?? null
      assertCampus(me, campusId)
      if (campusId && !await prisma.campus.count({ where: { id: campusId, deletedAt: null } })) throw notFound()
      const scope = campusLimit(me)
      const data = { ...b, campusId, description: b.description || null, fields: JSON.stringify(b.fields) }
      const saved = method === 'POST'
        ? await prisma.applicationType.create({ data })
        : await prisma.applicationType.update({
          where: { id: parse(zIdParam, req.params).id, deletedAt: null, ...(scope && { campusId: { in: scope } }) }, data,
        })
      await audit(req, method === 'POST' ? 'create' : 'update', 'ApplicationType', saved.id)
      return { id: saved.id }
    } })
  }

  app.delete('/types/:id', manage, async req => {
    const limit = campusLimit(staff(req))
    const { id } = parse(zIdParam, req.params)
    const where = { id, deletedAt: null, ...(limit && { campusId: { in: limit } }) }
    if (!await prisma.applicationType.count({ where })) throw notFound()
    const change = await prisma.applicationType.updateMany({
      where: { ...where, preset: null, applications: { none: {} } }, data: { deletedAt: new Date(), active: false },
    })
    if (!change.count) throw badRequest('预置或已有申请的类型只能停用')
    await audit(req, 'delete', 'ApplicationType', id)
    return { id }
  })

  app.get('/portal/types', portal, async req => {
    const items = await prisma.applicationType.findMany({
      where: { active: true, deletedAt: null, OR: [{ campusId: student(req).campusId }, { campusId: null }] }, orderBy,
    })
    return items.filter(t => (RULES.academicEnabled || t.preset !== 'CERTIFICATE') && (!RULES.academicEnabled || student(req).status !== 'GRADUATED' || t.preset === 'CERTIFICATE')).map(t => ({ id: t.id, ...snapshot(t) }))
  })
  app.post('/portal/upload', portal, async req => {
    const me=student(req)
    if (RULES.academicEnabled && me.status==='GRADUATED') {
      const {typeId,requestId}=parse(z.object({typeId:zId.optional(),requestId:zId.optional()}),req.query)
      if (requestId) {
        const row=await loadApplication(me,requestId)
        if (row.status!=='RETURNED' || JSON.parse(row.typeSnapshot).preset!=='CERTIFICATE') throw notFound()
      } else if (!typeId || !await prisma.applicationType.count({where:{id:typeId,preset:'CERTIFICATE',active:true,deletedAt:null,OR:[{campusId:null},{campusId:me.campusId}]}})) throw notFound()
    }
    return upload(req)
  })
  app.post('/portal/requests', portal, req => {
    const b = parse(submission.extend({ typeId: zId }), req.body)
    return submit(req, b.typeId, b)
  })
  app.get('/portal/requests', portal, req => list(student(req), parse(query, req.query)))
  app.get('/portal/requests/:id', portal, req => detail(student(req), parse(zIdParam, req.params).id))
  app.post('/portal/requests/:id/resubmit', portal, req =>
    resubmit(req, parse(zIdParam, req.params).id, parse(submission.extend(revision.shape), req.body)))
  app.post('/portal/requests/:id/cancel', portal, req => cancel(req, parse(zIdParam, req.params).id, parse(revision, req.body)))

  // 担当老师不需要额外职务权限；可见范围和当前步骤在服务层校验。
  app.get('/requests', employee, req => list(staff(req), parse(query, req.query)))
  app.get('/requests/:id', employee, req => detail(staff(req), parse(zIdParam, req.params).id))
  app.post('/requests/:id/review', employee, req => review(req, parse(zIdParam, req.params).id, parse(decision, req.body)))
  app.post('/requests/:id/upload', { preHandler: perm('application.review') }, async req => {
    const me = staff(req)
    const row = await loadApplication(me, parse(zIdParam, req.params).id)
    if (!office(me, row.student.campusId)) throw notFound()
    if (row.status !== 'APPROVED') throw conflict('申请已更新，请刷新后重试')
    return upload(req, row.id)
  })
}
