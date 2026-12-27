import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { audit } from '../../lib/audit'
import { stale } from '../../lib/version-guard'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { parse, zId, zIdParam } from '../../lib/http'
import { prisma } from '../../lib/prisma'
import { staff, student, studentOnly } from '../../plugins/auth'
import { classScope, grid, groupFields, lockBook, managed, portalGrid, settingsSchema } from './service'
import { classParam, guard, registerItems } from './items'
import { exportBook } from './export'

const adjustment = z.object({ studentId: zId, updatedAt: z.string().optional(), score: z.number().min(0).max(100).nullish(),
  letter: z.string().trim().min(1).max(4).nullish(), reason: z.string().trim().min(1, '请填写调整理由').max(1000),
}).refine(o => o.score != null || o.letter, '请填写调整后的总分或等级')

export default async function (app: FastifyInstance) {
  app.addHook('onReady', async () => {
    const key = 'migrated.gradebookPerms'
    try {
      if (await prisma.setting.findUnique({ where: { key } })) return
      await prisma.$transaction(async tx => {
        const roles = await tx.rolePermission.findMany({ where: { code: { in: ['homework.own', 'course.own', 'grade.manage'] } } })
        for (const { roleId, code } of roles) {
          const pair = { roleId, code: code === 'grade.manage' ? 'gradebook.manage' : 'gradebook.own' }
          await tx.rolePermission.upsert({ where: { roleId_code: pair }, create: pair, update: {} })
        }
        await tx.setting.create({ data: { key, value: new Date().toISOString() } })
      })
    } catch (err) { app.log.error(err, '成绩册权限升级失败') }
  })
  registerItems(app)
  app.get('/classes', guard, async req => {
    const groups = await prisma.classGroup.findMany({ where: classScope(staff(req)), orderBy: [{ status: 'asc' }, { id: 'desc' }],
      select: { ...groupFields, status: true, teacher: { select: { name: true } }, campus: { select: { name: true } },
        gradebook: { select: { published: true, _count: { select: { items: true } } } } } })
    return groups.map(({ gradebook, teacher, campus, ...g }) => ({ ...g, teacherName: teacher?.name, campusName: campus.name,
      created: !!gradebook, published: !!gradebook?.published, itemCount: gradebook?._count.items ?? 0 }))
  })
  const path = '/class/:classGroupId'
  app.get(path, guard, async req => grid(prisma, await managed(staff(req), parse(classParam, req.params).classGroupId)))
  app.put(path + '/settings', guard, async req => {
    const me = staff(req), g = await managed(me, parse(classParam, req.params).classGroupId)
    const s = parse(settingsSchema, req.body)
    const data = { ...s, categories: JSON.stringify(s.categories), scale: s.scale ? JSON.stringify(s.scale) : null, updatedById: me.id }
    const book = await prisma.$transaction(async tx => {
      const result = await tx.gradebook.upsert({ where: { classGroupId: g.id }, create: { classGroupId: g.id, ...data }, update: data })
      if (await tx.gradebookItem.count({ where: { gradebookId: result.id, categoryId: { notIn: s.categories.map(c => c.id) } } })) {
        throw badRequest('请先移动或删除分类中的成绩项')
      }
      return result
    })
    await audit(req, 'settings', 'Gradebook', book.id, s)
    return { id: book.id }
  })
  app.post(path + '/publish', guard, async req => {
    const me = staff(req), g = await managed(me, parse(classParam, req.params).classGroupId)
    const { published } = parse(z.object({ published: z.boolean() }), req.body)
    const book = await prisma.gradebook.update({ where: { classGroupId: g.id },
      data: { published, publishedAt: published ? new Date() : null, updatedById: me.id } })
    await audit(req, 'publish', 'Gradebook', book.id, { published })
    return { published }
  })
  app.post(path + '/overrides', guard, async req => {
    const me = staff(req), g = await managed(me, parse(classParam, req.params).classGroupId)
    const { updatedAt, ...data } = parse(adjustment, req.body)
    const entry = await prisma.$transaction(async tx => {
      const book = await lockBook(tx, g.id, me.id)
      const [row] = (await grid(tx, g, data.studentId)).rows
      if (!row) throw badRequest('学员不在本班')
      if (updatedAt && updatedAt !== row.updatedAt) throw stale()
      const revoked = await tx.gradebookOverride.updateMany({ where: { gradebookId: book.id, studentId: data.studentId, revokedAt: null },
        data: { revokedAt: new Date(), revokedById: me.id } })
      if (updatedAt && row.adjusted && !revoked.count) throw stale()
      return tx.gradebookOverride.create({ data: { ...data, gradebookId: book.id, computed: row.computed, createdById: me.id } })
    })
    await audit(req, 'create', 'GradebookOverride', entry.id)
    return entry
  })
  app.delete('/overrides/:id', guard, async req => {
    const { id } = parse(zIdParam, req.params), me = staff(req)
    const result = await prisma.gradebookOverride.updateMany({ where: { id, revokedAt: null, gradebook: { classGroup: classScope(me) } },
      data: { revokedAt: new Date(), revokedById: me.id } })
    if (!result.count) throw forbidden()
    await audit(req, 'revoke', 'GradebookOverride', id)
    return { ok: true }
  })
  app.get(path + '/export', guard, async (req, reply) => {
    const g = await managed(staff(req), parse(classParam, req.params).classGroupId)
    const file = await exportBook(await grid(prisma, g))
    reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(g.name + '-成绩册.xlsx'))
    return reply.send(file)
  })
  const portal = { preHandler: studentOnly }
  const publishedFor = (id: number) => ({ deletedAt: null, gradebook: { published: true }, students: { some: { studentId: id, student: { deletedAt: null } } } })
  app.get('/portal/list', portal, async req => prisma.classGroup.findMany({ where: publishedFor(student(req).id),
    select: { id: true, name: true }, orderBy: { id: 'desc' } }))
  app.get('/portal' + path, portal, async req => {
    const id = student(req).id
    const g = await prisma.classGroup.findFirst({ where: { id: parse(classParam, req.params).classGroupId, ...publishedFor(id) }, select: groupFields })
    if (!g) throw notFound()
    return portalGrid(g, id)
  })
}
