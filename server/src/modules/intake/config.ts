import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { audit } from '../../lib/audit'
import { badRequest, conflict, notFound } from '../../lib/errors'
import { parse } from './parse'
import { zId, zIdParam } from '../../lib/http'
import { assertCampus, perm, staff } from '../../plugins/auth'
import { campuses, date, item, name } from './service'
const term = z.object({
  name, campusId: zId, startsAt: date, docsDue: date, submissionDue: date, capacity: z.number().int().positive(), status: z.enum(['OPEN', 'CLOSED', 'FINISHED'])
})
const template = z.object({ name, countries: z.array(name).max(200), items: z.array(item).min(1).max(100) })
const defaults = [
  ['护照', 'IDENTITY'], ['照片', 'IDENTITY'], ['最终学历毕业证明', 'EDUCATION'], ['成绩证明', 'EDUCATION'], ['日语学习证明', 'LANGUAGE'], ['经费支弁书', 'FINANCIAL'], ['支弁者在职 / 收入证明', 'FINANCIAL'], ['存款证明', 'FINANCIAL'], ['关系证明', 'FINANCIAL']
]

export async function upgrade() {
  let claimed = false
  try {
    await prisma.$transaction(async (tx) => {
      await tx.setting.create({ data: { key: 'migrated.intakePerms.v1', value: new Date().toISOString() } })
      claimed = true
      const roles = await tx.role.findMany({ where: { readOnly: false }, include: { permissions: true } })
      for (const role of roles) {
        const codes = new Set(role.permissions.map(p => p.code))
        if (!codes.has('*') && !(codes.has('student.all') && codes.has('student.edit')))
          continue
        for (const code of ['intake.view', 'intake.manage'])
          if (!codes.has(code))
            await tx.rolePermission.create({ data: { roleId: role.id, code } })
      }
      if (!await tx.intakeChecklist.count())
        await tx.intakeChecklist.create({
          data: {
            name: '默认材料清单', countries: '[]', items: JSON.stringify(defaults.map(([name, category]) => ({ name, category, required: true, translation: false })))
          }
        })
    })
  }
  catch (e) {
    if (claimed || (e as {
      code?: string
    }).code !== 'P2002')
      throw e
  }
}

export function config(app: FastifyInstance) {
  const guard = { preHandler: perm('intake.manage') }

  app.get('/organizations', async (req) => {
    const { q } = parse(z.object({ q: name.optional() }), req.query)
    const limit = campuses(staff(req))
    return prisma.organization.findMany({
      where: { deletedAt: null, ...(limit.campusId && { OR: [limit, { campusId: null }] }), ...(q && { name: { contains: q } }) }, select: { id: true, name: true }, take: 100
    })
  })

  app.get('/terms', async (req) => prisma.intakeTerm.findMany({ where: { ...campuses(staff(req)), campus: { deletedAt: null } }, include: { campus: { select: { name: true } }, _count: { select: { applicants: true } } }, orderBy: { startsAt: 'desc' } }))

  app.post('/terms', guard, async (req) => {
    const data = parse(term, req.body)
    assertCampus(staff(req), data.campusId)
    if (!await prisma.campus.count({ where: { id: data.campusId, deletedAt: null } }))
      throw notFound()
    if (data.docsDue > data.submissionDue || data.submissionDue > data.startsAt)
      throw badRequest('请检查入学流程的必填日期和先后顺序')
    const id = parse(zId.optional(), (req.body as {
      id?: number
    }).id)
    if (id && !await prisma.intakeTerm.count({ where: { id, campusId: data.campusId } }))
      throw notFound()
    const row = id ? await prisma.intakeTerm.update({ where: { id }, data }) : await prisma.intakeTerm.create({ data })
    await audit(req, id ? 'update' : 'create', 'IntakeTerm', row.id)
    return row
  })

  app.delete('/terms/:id', guard, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const row = await prisma.intakeTerm.findUnique({ where: { id }, select: { campusId: true } })
    if (!row) throw notFound()
    assertCampus(staff(req), row.campusId)
    // 条件写进删除语句，避免检查之后又有人登记出愿者
    if (!(await prisma.intakeTerm.deleteMany({ where: { id, applicants: { none: {} } } })).count) throw conflict('该入学期已有出愿记录，不能删除')
    await audit(req, 'delete', 'IntakeTerm', id)
    return { ok: true }
  })

  app.get('/templates', guard, async () => (await prisma.intakeChecklist.findMany()).map(t => ({ ...t, countries: JSON.parse(t.countries), items: JSON.parse(t.items) })))

  app.post('/templates', guard, async (req) => {
    const { id, name, countries, items } = parse(template.extend({ id: zId.optional() }), req.body)
    const data = { name, countries: JSON.stringify(countries), items: JSON.stringify(items) }
    const row = await prisma.$transaction(async (tx) => {
      const all = await tx.intakeChecklist.findMany()
      if (all.some(t => t.id !== id && (countries.length ? countries.some(c => JSON.parse(t.countries).includes(c)) : t.countries === '[]')) || countries.length && all.some(t => t.id === id && t.countries === '[]'))
        throw badRequest('材料模板国籍重复或缺少默认模板')
      return id ? tx.intakeChecklist.update({ where: { id }, data }) : tx.intakeChecklist.create({ data })
    })
    await audit(req, id ? 'update' : 'create', 'IntakeChecklist', row.id)
    return row
  })

  app.delete('/templates/:id', guard, async (req) => {
    const { id } = parse(zIdParam, req.params)
    if (!(await prisma.intakeChecklist.deleteMany({ where: { id, countries: { not: '[]' } } })).count)
      throw badRequest('材料模板国籍重复或缺少默认模板')
    await audit(req, 'delete', 'IntakeChecklist', id)
    return { ok: true }
  })
}
