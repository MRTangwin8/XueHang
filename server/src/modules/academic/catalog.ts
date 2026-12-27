import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma, type Tx } from '../../lib/prisma'
import { audit } from '../../lib/audit'
import { badRequest, forbidden } from '../../lib/errors'
import { parse, zId, zIdParam, zOptStr } from '../../lib/http'
import { assertCampus, staff, type StaffPrincipal } from '../../plugins/auth'
import { campusTz } from '../schedule/service'
import { atomic, config, manage, saveSetting, scope } from './shared'

const category = z.string().trim().min(1).max(60)
const definition = z.object({
  campusId: zId.nullable(), code: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(100), nameEn: z.string().trim().max(180).nullish(),
  credits: z.number().min(0).max(20).multipleOf(0.5), category, description: zOptStr,
  prerequisiteIds: z.array(zId).max(100).default([]), allowRetake: z.boolean().default(false), active: z.boolean().default(true),
})
export const prerequisites = (json: string | null): number[] => json ? JSON.parse(json) : []

async function owned(tx: Tx, me: StaffPrincipal, id: number) {
  const row = await tx.academicCourse.findFirst({ where: { id, deletedAt: null, ...scope(me) } })
  if (!row) throw forbidden()
  return row
}

async function save(req: FastifyRequest, id?: number) {
  const me = staff(req)
  const b = parse(definition, req.body)
  assertCampus(me, b.campusId)
  const row = await atomic(async tx => {
    const old = id ? await owned(tx, me, id) : null
    if (old && old.campusId !== b.campusId) throw badRequest('科目所属校区不能修改')
    if (b.campusId) await campusTz(tx, b.campusId)
    if (!(await config(tx)).categories.includes(b.category)) throw badRequest('请选择已有的科目类别')
    const courses = await tx.academicCourse.findMany({ where: { deletedAt: null,
      ...(b.campusId && { OR: [{ campusId: b.campusId }, { campusId: null }] }) },
      select: { id: true, code: true, campusId: true, prerequisiteIds: true } })
    if (courses.some(c => c.id !== id && c.code.toUpperCase() === b.code.toUpperCase())) throw badRequest('科目代码已存在')
    // 全校共用的科目也只能依赖全校共用的先修科目。
    const graph = new Map(courses.filter(c => !c.campusId || c.campusId === b.campusId).map(c => [c.id, prerequisites(c.prerequisiteIds)]))
    const todo = [...b.prerequisiteIds]
    const visited = new Set<number>()
    while (todo.length) {
      const next = todo.pop()!
      if (next === id) throw badRequest('先修科目不能包含自身或形成循环')
      if (visited.has(next)) continue
      visited.add(next)
      const edges = graph.get(next)
      if (!edges) throw forbidden('先修科目不可用')
      todo.push(...edges)
    }
    const data = { ...b, prerequisiteIds: JSON.stringify([...new Set(b.prerequisiteIds)]) }
    return id ? tx.academicCourse.update({ where: { id }, data }) : tx.academicCourse.create({ data })
  })
  await audit(req, id ? 'update' : 'create', 'AcademicCourse', row.id)
  return { ...row, prerequisiteIds: prerequisites(row.prerequisiteIds) }
}

export function registerCatalog(app: FastifyInstance) {
  app.get('/categories', manage, async () => (await config(prisma)).categories)
  app.put('/categories', manage, async req => {
    assertCampus(staff(req), null)
    const categories = parse(z.array(category).min(1).max(100), req.body)
    if (new Set(categories).size !== categories.length) throw badRequest('科目类别不能重复')
    await atomic(async tx => {
      if (await tx.academicCourse.count({ where: { deletedAt: null, category: { notIn: categories } } })) throw badRequest('不能移除仍在使用的科目类别')
      // 有些学科会先设置毕业要件，再陆续开课。尚未开课的类别也可能已被引用。
      const programs = await tx.program.findMany({ where: { deletedAt: null, requirements: { not: null } }, select: { requirements: true } })
      if (programs.some(p => JSON.parse(p.requirements!).byCategory?.some((r: { category: string }) => !categories.includes(r.category))))
        throw badRequest('不能移除仍在使用的科目类别')
      await saveSetting(tx, 'academic.config', { ...await config(tx), categories })
    })
    await audit(req, 'update', 'Setting', 'academic.config', { categories })
    return categories
  })
  app.get('/courses', manage, async req => {
    const { campusId } = parse(z.object({ campusId: zId.optional() }), req.query)
    const filter = scope(staff(req), campusId)
    const rows = await prisma.academicCourse.findMany({ where: { deletedAt: null,
      ...(filter.campusId && { OR: [filter, { campusId: null }] }) }, orderBy: { code: 'asc' } })
    return rows.map(r => ({ ...r, prerequisiteIds: prerequisites(r.prerequisiteIds) }))
  })
  app.post('/courses', manage, async req => save(req))
  app.put('/courses/:id', manage, async req => save(req, parse(zIdParam, req.params).id))
  app.delete('/courses/:id', manage, async req => {
    const { id } = parse(zIdParam, req.params)
    await atomic(async tx => {
      await tx.academicCourse.updateMany({ where: { id }, data: { updatedAt: new Date() } })
      await owned(tx, staff(req), id)
      if (await tx.academicSection.count({ where: { courseId: id } }) || await tx.courseGrade.count({ where: { courseId: id } }))
        throw badRequest('科目已有开讲或成绩记录，只能停用')
      const rows = await tx.academicCourse.findMany({ where: { deletedAt: null, prerequisiteIds: { not: null } }, select: { prerequisiteIds: true } })
      if (rows.some(c => prerequisites(c.prerequisiteIds).includes(id))) throw badRequest('该科目已被设为先修科目，只能停用')
      const programs = await tx.program.findMany({ where: { deletedAt: null, promotionRules: { not: null } }, select: { promotionRules: true } })
      if (programs.some(p => JSON.parse(p.promotionRules || '[]').some((r: { requiredCourseIds?: number[] }) => r.requiredCourseIds?.includes(id))))
        throw badRequest('该科目已被设为必修科目，只能停用')
      await tx.academicCourse.update({ where: { id }, data: { deletedAt: new Date() } })
    })
    await audit(req, 'delete', 'AcademicCourse', id)
    return { ok: true }
  })
}
