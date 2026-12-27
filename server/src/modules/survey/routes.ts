/** 问卷管理与授课评价。管理、教师汇总、学生和公开链接分别鉴权。 */
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { audit } from '../../lib/audit'
import { claimVersion, stale, zVersion } from '../../lib/version-guard'
import { badRequest, conflict } from '../../lib/errors'
import { parse, paged, pageArgs, pageQuery, zIdParam } from '../../lib/http'
import { notifyStudent } from '../../lib/notify'
import { campusLimit, perm, staff } from '../../plugins/auth'
import { RULES } from '../../dict'
import { newToken } from '../quiz/service'
import { addRecipients, assertOpen, definition, draft, dto, managed, scope, state } from './service'
import { labels, registerRespond } from './respond'
import { registerReports } from './reports'

export default async function (app: FastifyInstance) {
  // 升级：能安排本人课次的角色（教师）补上「查看本人的授课评价」，只做一次。
  // 管理权限能看到所有老师的评价，仍由管理员在「职务权限」里手动分配。
  app.addHook('onReady', async () => {
    try {
      const key = 'migrated.surveyPerms'
      if (await prisma.setting.findUnique({ where: { key } })) return
      const rows = await prisma.rolePermission.findMany({ where: { code: 'schedule.own' }, select: { roleId: true } })
      for (const { roleId } of rows) {
        if (!await prisma.rolePermission.findFirst({ where: { roleId, code: 'survey.own' } })) await prisma.rolePermission.create({ data: { roleId, code: 'survey.own' } })
      }
      await prisma.setting.create({ data: { key, value: new Date().toISOString() } })
    } catch (e) {
      app.log.error(e, '问卷权限升级失败')
    }
  })
  registerRespond(app)
  registerReports(app)
  const guard = { preHandler: perm('survey.manage') }
  app.get('/campuses', guard, async req => {
    const limit = campusLimit(staff(req))
    return { all: !limit, items: await prisma.campus.findMany({
      where: { deletedAt: null, ...(limit && { id: { in: limit } }) }, select: { id: true, name: true }, orderBy: { sort: 'asc' },
    }) }
  })
  app.get('/surveys', guard, async req => {
    const q = parse(pageQuery.extend({ q: z.string().trim().max(120).optional() }), req.query)
    const where = { ...scope(staff(req)), ...(q.q && { title: { contains: q.q } }) }
    const [rows, count] = await Promise.all([
      prisma.survey.findMany({
        where, ...pageArgs(q), orderBy: { id: 'desc' }, select: {
          id: true, kind: true, title: true, anonymous: true, openAt: true, closeAt: true, status: true, campusId: true,
          _count: { select: { recipients: true, responses: true } },
        },
      }),
      prisma.survey.count({ where }),
    ])
    return paged(rows.map(r => ({ ...r, status: state(r) })), count, q)
  })
  app.post('/surveys', guard, async req => {
    const me = staff(req)
    const data = await draft(me, parse(definition, req.body))
    const s = await prisma.survey.create({ data: { ...data, createdById: me.id }, select: { id: true } })
    await audit(req, 'create', 'Survey', s.id)
    return s
  })
  app.get('/surveys/:id', guard, async req => {
    const { id } = parse(zIdParam, req.params)
    const { targets, questions, ...s } = await managed(staff(req), id)
    const groups = await prisma.surveyRecipient.groupBy({ by: ['classGroupId', 'teacherId'], where: { surveyId: id }, _count: { id: true, respondedAt: true } })
    const label = await labels(groups)
    return {
      ...s, status: state(s), questions: questions.map(dto),
      classGroupIds: targets.flatMap(t => t.classGroupId ? [t.classGroupId] : []),
      studentIds: targets.flatMap(t => t.studentId ? [t.studentId] : []),
      groups: groups.filter(g => g.classGroupId).map(g => ({ classGroupId: g.classGroupId, ...label(g), total: g._count.id, done: g._count.respondedAt })),
    }
  })
  app.put('/surveys/:id', guard, async req => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const body = parse(definition.extend({ updatedAt: zVersion }), req.body)
    const data = await draft(me, body)
    const where = { id, ...scope(me), status: 'DRAFT' }
    const saved = await prisma.$transaction(async tx => {
      await claimVersion(body.updatedAt, updatedAt => tx.survey.updateMany({ where: { ...where, updatedAt }, data: { updatedAt: new Date() } }))
      if (!body.updatedAt) await tx.survey.updateMany({ where, data: { status: 'DRAFT' } })
      return tx.survey.update({
        where, select: { id: true, updatedAt: true },
        data: { ...data, questions: { deleteMany: {}, ...data.questions }, targets: { deleteMany: {}, ...data.targets } },
      })
    })
    await audit(req, 'update', 'Survey', id)
    return saved
  })
  app.delete('/surveys/:id', guard, async req => {
    const { id } = parse(zIdParam, req.params)
    await prisma.survey.update({ where: { id, ...scope(staff(req)) }, data: { deletedAt: new Date(), publicToken: null } })
    await audit(req, 'delete', 'Survey', id)
    return { ok: true }
  })

  app.post('/surveys/:id/:action', guard, async req => {
    const me = staff(req)
    const { id, action } = parse(zIdParam.extend({ action: z.enum(['publish', 'sync', 'remind', 'close']) }), req.params)
    const s = await managed(me, id)
    const now = new Date()
    const isPublic = s.kind === 'PUBLIC'
    const filter = { id, ...scope(me) }
    const ids = await prisma.$transaction(async tx => {
      if (action === 'close') {
        const closed = await tx.survey.updateMany({ where: { id, ...scope(me), deletedAt: null, status: 'OPEN' }, data: { status: 'CLOSED' } })
        if (!closed.count) throw badRequest('问卷未开放或已结束')
        return []
      }
      if (action === 'publish') {
        if (s.status !== 'DRAFT' || (s.closeAt && s.closeAt <= now)) throw badRequest('问卷未开放或已结束')
        const published = await tx.survey.updateMany({ where: { ...filter, status: 'DRAFT', updatedAt: s.updatedAt }, data: {
          status: 'OPEN', publishedAt: now, publicToken: isPublic ? newToken() : null,
        } })
        if (!published.count) throw stale()
        return isPublic ? [] : addRecipients(tx, s)
      }
      if (isPublic) throw badRequest('参数错误')
      const locked = await tx.survey.updateMany({ where: { ...filter, status: 'OPEN' }, data: { status: 'OPEN' } })
      if (!locked.count) throw badRequest('问卷未开放或已结束')
      assertOpen(s)
      if (action === 'sync') return addRecipients(tx, s)
      if (!RULES.portalModules.includes('survey')) throw badRequest('该功能暂未开放')
      const cutoff = new Date(+now - 24 * 3600_000)
      const claimed = await tx.survey.updateMany({
        where: { ...filter, status: 'OPEN', OR: [{ remindedAt: null }, { remindedAt: { lte: cutoff } }] }, data: { remindedAt: now },
      })
      if (!claimed.count) throw conflict('每份问卷每 24 小时可提醒一次')
      const where = { surveyId: id, respondedAt: null, student: { deletedAt: null, portalEnabled: true } }
      const todo = await tx.surveyRecipient.findMany({ where, select: { studentId: true } })
      if (!todo.length) throw badRequest('所有学员都已提交')
      await tx.surveyRecipient.updateMany({ where, data: { remindedAt: now } })
      return [...new Set(todo.map(r => r.studentId))]
    })
    await audit(req, action, 'Survey', id, { students: ids.length })
    let notified = 0
    if (RULES.portalModules.includes('survey')) {
      for (const sid of ids) {
        try {
          await notifyStudent(sid, `${action === 'remind' ? '问卷提醒' : '新问卷'}：${s.title}`, { link: '/portal/survey' })
          notified++
        } catch (err) { req.log.warn({ err }, '问卷提醒发送失败') }
      }
    }
    return { notified }
  })
}
