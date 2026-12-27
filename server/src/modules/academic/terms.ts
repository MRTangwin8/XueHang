import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { audit } from '../../lib/audit'
import { badRequest } from '../../lib/errors'
import { parse, zId, zIdParam, zOptStr } from '../../lib/http'
import { dayjs, zonedDateTime } from '../../lib/time'
import { assertCampus, campusLimit, hasPerm, perm, staff, student, studentOnly } from '../../plugins/auth'
import { campusTz, zYmd } from '../schedule/service'
import { atomic, campusInfo, manage, periodList, periods, saveSetting, scope, slotsOf, termFor } from './shared'

const date = z.string().regex(zYmd).refine(v => dayjs.utc(v).format('YYYY-MM-DD') === v, '日期无效')
const body = z.object({
  campusId: zId, name: z.string().trim().min(1).max(100), startDate: date, endDate: date,
  regStart: z.coerce.date().nullish(), regEnd: z.coerce.date().nullish(), changeEnd: z.coerce.date().nullish(),
  creditCap: z.number().nonnegative().nullish(), status: z.enum(['PLANNING', 'ACTIVE', 'CLOSED']).default('PLANNING'), note: zOptStr,
})
const termFields = { id: true, name: true, campusId: true, campus: { select: campusInfo }, startDate: true, endDate: true,
  regStart: true, regEnd: true, changeEnd: true, creditCap: true, status: true } as const

async function save(req: FastifyRequest, id?: number) {
  const me = staff(req)
  const b = parse(body, req.body)
  assertCampus(me, b.campusId)
  if (b.endDate < b.startDate || dayjs.utc(b.endDate).diff(dayjs.utc(b.startDate), 'day') > 730) throw badRequest('学期起止日期无效或超过两年')
  if (!!b.regStart !== !!b.regEnd || (b.regStart && b.regEnd && b.regStart >= b.regEnd) ||
    (b.changeEnd && (!b.regEnd || b.changeEnd < b.regEnd))) throw badRequest('请检查选课期和修改期的先后顺序')
  const row = await atomic(async tx => {
    if (id) await tx.academicTerm.updateMany({ where: { id }, data: { updatedAt: new Date() } })
    const tz = await campusTz(tx, b.campusId)
    const data = { ...b, startDate: zonedDateTime(b.startDate, '00:00', tz), endDate: zonedDateTime(b.endDate, '00:00', tz) }
    if (!id) return tx.academicTerm.create({ data })
    const old = await termFor(tx, id, me)
    if (old.campusId !== b.campusId && await tx.promotionReview.count({ where: { termId: id } })) throw badRequest('已有进级或毕业判定，不能删除学期或更换校区')
    if (old.campusId !== b.campusId && await tx.academicSection.count({ where: { termId: id } })) throw badRequest('已有开讲科目，不能更换校区')
    await tx.classGroup.updateMany({ where: { section: { termId: id }, campusId: old.campusId, deletedAt: null }, data: { startDate: data.startDate, endDate: data.endDate } })
    return tx.academicTerm.update({ where: { id }, data })
  })
  await audit(req, id ? 'update' : 'create', 'AcademicTerm', row.id)
  return row
}

export function registerTerms(app: FastifyInstance) {
  app.get('/campuses', manage, async req => {
    const limit = campusLimit(staff(req))
    return { all: !limit, items: await prisma.campus.findMany({ where: { deletedAt: null, ...(limit && { id: { in: limit } }) },
      select: campusInfo, orderBy: { sort: 'asc' } }) }
  })
  app.get('/terms', { preHandler: perm('academic.manage', 'academic.register', 'schedule.view', 'schedule.own') }, async req => {
    const { campusId } = parse(z.object({ campusId: zId.optional() }), req.query)
    return prisma.academicTerm.findMany({ where: { deletedAt: null, campus: { deletedAt: null }, ...scope(staff(req), campusId) },
      select: { ...termFields, note: hasPerm(staff(req), 'academic.manage') }, orderBy: { startDate: 'desc' } })
  })
  app.get('/portal/terms', { preHandler: studentOnly }, async req => prisma.academicTerm.findMany({
    where: { campusId: student(req).campusId, deletedAt: null, campus: { deletedAt: null } }, select: termFields, orderBy: { startDate: 'desc' },
  }))
  app.get('/terms/:id', manage, async req => termFor(prisma, parse(zIdParam, req.params).id, staff(req)))
  app.post('/terms', manage, async req => save(req))
  app.put('/terms/:id', manage, async req => save(req, parse(zIdParam, req.params).id))
  app.delete('/terms/:id', manage, async req => {
    const { id } = parse(zIdParam, req.params)
    await atomic(async tx => {
      await tx.academicTerm.updateMany({ where: { id }, data: { updatedAt: new Date() } })
      await termFor(tx, id, staff(req))
      if (await tx.promotionReview.count({ where: { termId: id } })) throw badRequest('已有进级或毕业判定，不能删除学期或更换校区')
      if (await tx.academicSection.count({ where: { termId: id } })) throw badRequest('已有开讲科目，不能删除学期')
      await tx.academicTerm.update({ where: { id }, data: { deletedAt: new Date() } })
    })
    await audit(req, 'delete', 'AcademicTerm', id)
    return { ok: true }
  })
  app.get('/periods/:id', manage, async req => {
    const { id } = parse(zIdParam, req.params)
    assertCampus(staff(req), id)
    return (await periods(prisma))[id] ?? []
  })
  app.put('/periods/:id', manage, async req => {
    const { id } = parse(zIdParam, req.params)
    assertCampus(staff(req), id)
    const rows = parse(periodList, req.body)
    await atomic(async tx => {
      await campusTz(tx, id)
      const all = await periods(tx)
      if (rows.length < (all[id]?.length ?? 0)) {
        const used = await tx.academicSection.findMany({ where: { term: { campusId: id }, classGroup: { deletedAt: null } }, select: { slots: true } })
        if (used.some(s => slotsOf(s.slots).some(p => p.period > rows.length))) throw badRequest('节次仍在时间割中使用')
      }
      await saveSetting(tx, 'academic.periods', { ...all, [id]: rows })
    })
    await audit(req, 'update', 'AcademicPeriods', id, rows)
    return rows
  })
}
