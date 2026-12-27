import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Gradebook, GradebookItem } from '../../generated/prisma/client'
import { z } from 'zod'
import { audit } from '../../lib/audit'
import { stale, zVersion } from '../../lib/version-guard'
import { badRequest, forbidden } from '../../lib/errors'
import { parse, zId, zIdParam } from '../../lib/http'
import { prisma, type Tx } from '../../lib/prisma'
import { perm, staff } from '../../plugins/auth'
import { categoryId, classScope, lockBook, managed, settingsOf } from './service'
import { loadSources } from './sources'

export const classParam = z.object({ classGroupId: zId })
export const guard = { preHandler: perm('gradebook.own', 'gradebook.manage') }
const itemBody = z.object({
  name: z.string().trim().min(1, '请填写成绩项名称').max(180), categoryId, visible: z.boolean(),
  source: z.enum(['QUIZ', 'HOMEWORK', 'ASSESSMENT', 'MANUAL', 'ATTENDANCE']),
  sourceId: zId.nullable(), subjectKey: z.string().trim().max(80).nullable(),
  maxScore: z.number().positive().max(1000000).nullable(), fromDate: z.coerce.date().nullable(), toDate: z.coerce.date().nullable(),
})
const createBody = itemBody.partial({ sourceId: true, subjectKey: true, maxScore: true, fromDate: true, toDate: true, visible: true })
const editBody = itemBody.omit({ source: true, sourceId: true, subjectKey: true }).partial().strict()
const scoreBody = z.array(z.object({ studentId: zId, updatedAt: zVersion.nullable(), score: z.number().nonnegative().nullish(), excused: z.boolean().optional(),
  note: z.string().trim().max(1000).nullish() })).min(1).max(2000)

function checkFields(data: z.infer<typeof createBody>) {
  const external = ['QUIZ', 'HOMEWORK', 'ASSESSMENT'].includes(data.source)
  if (external !== (data.sourceId != null) || (data.subjectKey && data.source !== 'ASSESSMENT')) throw badRequest('成绩项来源不正确')
  if ((data.source === 'MANUAL') !== (data.maxScore != null)) throw badRequest('请仅为手动列设置满分')
  if ((data.fromDate || data.toDate) && data.source !== 'ATTENDANCE') throw badRequest('仅出勤率可指定日期范围')
  if (data.fromDate && data.toDate && data.fromDate > data.toDate) throw badRequest('结束日期不能早于开始日期')
}

async function withItem<T>(req: FastifyRequest, fn: (tx: Tx, item: GradebookItem, book: Gradebook) => Promise<T>) {
  const me = staff(req), { id } = parse(zIdParam, req.params)
  const ref = await prisma.gradebookItem.findFirst({ where: { id, gradebook: { classGroup: classScope(me) } },
    select: { gradebook: { select: { classGroupId: true } } } })
  if (!ref) throw forbidden()
  return prisma.$transaction(async tx => {
    const book = await lockBook(tx, ref.gradebook.classGroupId, me.id)
    const item = await tx.gradebookItem.findFirst({ where: { id, gradebookId: book.id } })
    if (!item) throw forbidden()
    return fn(tx, item, book)
  })
}

export function registerItems(app: FastifyInstance) {
  app.get('/class/:classGroupId/sources', guard, async req => {
    const g = await managed(staff(req), parse(classParam, req.params).classGroupId)
    const items = await prisma.gradebookItem.findMany({ where: { gradebook: { classGroupId: g.id } } })
    return (await loadSources(prisma, g, items)).options()
  })
  app.post('/class/:classGroupId/items', guard, async req => {
    const me = staff(req), g = await managed(me, parse(classParam, req.params).classGroupId)
    const body = parse(createBody, req.body)
    checkFields(body)
    const result = await prisma.$transaction(async tx => {
      const book = await lockBook(tx, g.id, me.id)
      if (!settingsOf(book).categories.some(c => c.id === body.categoryId)) throw badRequest('分类不存在')
      const link = { source: body.source, sourceId: body.sourceId ?? null, subjectKey: body.subjectKey || null }
      if (link.sourceId) {
        const sources = await loadSources(tx, g, [link], { ids: [], basis: 'best', now: new Date() })
        if (!sources.has(link)) throw badRequest('成绩来源不可用或不属于本班')
        if (await tx.gradebookItem.count({ where: { gradebookId: book.id, ...link } })) throw badRequest('该成绩项已加入')
      }
      const last = await tx.gradebookItem.aggregate({ where: { gradebookId: book.id }, _max: { sort: true } })
      return tx.gradebookItem.create({ data: { ...body, ...link, gradebookId: book.id, sort: (last._max.sort ?? 0) + 1 } })
    })
    await audit(req, 'create', 'GradebookItem', result.id)
    return result
  })
  app.patch('/items/:id', guard, async req => {
    const data = parse(editBody, req.body)
    const result = await withItem(req, async (tx, item, book) => {
      const merged = parse(itemBody, { ...item, ...data })
      checkFields(merged)
      if (!settingsOf(book).categories.some(c => c.id === merged.categoryId)) throw badRequest('分类不存在')
      if (data.maxScore != null && await tx.gradebookScore.count({ where: { itemId: item.id, score: { gt: data.maxScore } } })) {
        throw badRequest('满分不能低于已录入的分数')
      }
      return tx.gradebookItem.update({ where: { id: item.id }, data })
    })
    await audit(req, 'update', 'GradebookItem', result.id, data)
    return result
  })
  app.delete('/items/:id', guard, async req => {
    const item = await withItem(req, (tx, item) => tx.gradebookItem.delete({ where: { id: item.id } }))
    await audit(req, 'delete', 'GradebookItem', item.id, { name: item.name })
    return { ok: true }
  })
  app.post('/class/:classGroupId/items/sort', guard, async req => {
    const me = staff(req), g = await managed(me, parse(classParam, req.params).classGroupId)
    const { ids } = parse(z.object({ ids: z.array(zId) }), req.body)
    const bookId = await prisma.$transaction(async tx => {
      const book = await lockBook(tx, g.id, me.id)
      const items = await tx.gradebookItem.findMany({ where: { gradebookId: book.id }, select: { id: true, sort: true } })
      const current = new Map(items.map(i => [i.id, i.sort]))
      if (new Set(ids).size !== items.length || ids.length !== items.length || ids.some(id => !current.has(id))) throw badRequest('请提交本班全部成绩项的排序')
      for (const [n, id] of ids.entries()) if (current.get(id) !== n + 1) await tx.gradebookItem.update({ where: { id }, data: { sort: n + 1 } })
      return book.id
    })
    await audit(req, 'sort', 'Gradebook', bookId, { ids })
    return { ok: true }
  })
  app.put('/items/:id/scores', guard, async req => {
    const entries = parse(scoreBody, req.body)
    const { id, versions } = await withItem(req, async (tx, item, book) => {
      const ids = entries.map(e => e.studentId)
      const count = await tx.classGroupStudent.count({ where: { classGroupId: book.classGroupId, studentId: { in: ids }, student: { deletedAt: null } } })
      if (count !== ids.length) throw badRequest('学员重复或不在本班')
      const versions = []
      for (const { studentId, updatedAt, ...fields } of entries) {
        if (fields.score !== undefined && item.source !== 'MANUAL') throw badRequest('仅手动列可录入分数')
        if (fields.score != null && fields.score > item.maxScore!) throw badRequest('分数不能超过满分')
        const pair = { itemId: item.id, studentId }, data = { ...fields, updatedById: staff(req).id }
        const where = { itemId_studentId: pair }
        if (updatedAt !== undefined) {
          const current = await tx.gradebookScore.findUnique({ where })
          if ((current?.updatedAt.toISOString() ?? null) !== updatedAt) throw stale()
        }
        versions.push(await tx.gradebookScore.upsert({ where, create: { ...pair, ...data }, update: data, select: { studentId: true, updatedAt: true } }))
      }
      return { id: item.id, versions }
    })
    await audit(req, 'score', 'GradebookItem', id, { studentIds: entries.map(e => e.studentId) })
    return { ok: true, versions }
  })
}
