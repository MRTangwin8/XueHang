import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { parse, pageArgs, pageQuery, paged, zId, zIdParam } from '../../lib/http'
import { notFound } from '../../lib/errors'
import { perm, staff } from '../../plugins/auth'
import { labels } from './respond'
import { managed, questions, summarize } from './service'

export function registerReports(app: FastifyInstance) {
  const admin = { preHandler: perm('survey.manage') }
  const own = { preHandler: perm('survey.own') }
  app.get('/surveys/:id/report', admin, async req => {
    const { id } = parse(zIdParam, req.params)
    const { classGroupId } = parse(z.object({ classGroupId: zId.optional() }), req.query)
    const s = await managed(staff(req), id)
    const where = { surveyId: id, classGroupId }
    const [rows, total] = await Promise.all([
      prisma.surveyResponse.findMany({ where, select: { answers: true } }),
      prisma.surveyRecipient.count({ where }),
    ])
    return { total, count: rows.length, questions: summarize(s.questions, rows) }
  })

  // 只有非匿名内部问卷允许按人核对回答。公开表单的联系方式留在 CRM。
  app.get('/surveys/:id/recipients', admin, async req => {
    const { id } = parse(zIdParam, req.params)
    const q = parse(pageQuery.extend({ classGroupId: zId.optional() }), req.query)
    const s = await managed(staff(req), id)
    if (s.anonymous || s.kind === 'PUBLIC') throw notFound()
    const where = { surveyId: id, classGroupId: q.classGroupId }
    const [rows, count] = await Promise.all([
      prisma.surveyRecipient.findMany({
        where, ...pageArgs(q), orderBy: { id: 'asc' }, select: { id: true, classGroupId: true, teacherId: true, respondedAt: true,
          student: { select: { name: true, studentNo: true } } },
      }),
      prisma.surveyRecipient.count({ where }),
    ])
    const [label, answers] = await Promise.all([
      labels(rows), prisma.surveyResponse.findMany({
        where: { surveyId: id, recipientId: { in: rows.map(r => r.id) } }, select: { recipientId: true, answers: true },
      }),
    ])
    const byId = new Map(answers.map(a => [a.recipientId, JSON.parse(a.answers)]))
    return paged(rows.map(r => ({ ...r.student, ...label(r), respondedAt: r.respondedAt, answers: byId.get(r.id) ?? null })), count, q)
  })

  // 教师按发布时的主讲老师和班课分组。结束且本组达到阈值才返回；不给名单、日期和单人答卷。
  const shared = () => ({
    deletedAt: null, kind: 'EVAL', shareWithTeacher: true,
    OR: [{ status: 'CLOSED' }, { status: 'OPEN', closeAt: { lte: new Date() } }],
  })
  app.get('/mine', own, async req => {
    const teacherId = staff(req).id
    const groups = await prisma.surveyResponse.groupBy({
      by: ['surveyId', 'classGroupId', 'teacherId'], _count: true,
      where: { teacherId, classGroupId: { not: null }, survey: shared() }, orderBy: { surveyId: 'desc' },
    })
    const surveys = await prisma.survey.findMany({
      where: { id: { in: groups.map(g => g.surveyId) }, ...shared() }, select: { id: true, title: true, minShow: true },
    })
    const label = await labels(groups)
    return groups.flatMap(g => {
      const s = surveys.find(x => x.id === g.surveyId)
      if (!s || g._count < s.minShow) return []
      return [{ id: s.id, title: s.title, classGroupId: g.classGroupId, ...label(g), count: g._count }]
    })
  })
  app.get('/mine/:id/:classGroupId', own, async req => {
    const { id, classGroupId } = parse(zIdParam.extend({ classGroupId: zId }), req.params)
    const s = await prisma.survey.findFirst({ where: { id, ...shared() }, include: { questions } })
    if (!s) throw notFound()
    const rows = await prisma.surveyResponse.findMany({ where: { surveyId: id, teacherId: staff(req).id, classGroupId }, select: { answers: true } })
    if (rows.length < s.minShow) throw notFound()
    const summary = summarize(s.questions, rows)
    return { count: rows.length, questions: summary.map(q => q.answered >= s.minShow ? q : { ...q, counts: [], average: null, texts: [], hidden: true }) }
  })
}
