/**
 * 题库与在线测验：/api/quiz
 *   后台（quiz.manage 录题组卷 / quiz.view 看成绩）：题目、共用材料、导入、测验、作答结果、导出
 *   学生端（/portal/*）：指派给本人的测验、作答、交卷、看结果
 *   公开链接（/public/*，不登录）：凭测验链接作答；作答凭证放在 HttpOnly Cookie（也接受 X-Quiz-Token 头）
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { createReadStream, existsSync } from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import ExcelJS from 'exceljs'
import { prisma } from '../../lib/prisma'
import { parse, pageArgs, pageQuery, paged, zIdParam } from '../../lib/http'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { notifyStudent } from '../../lib/notify'
import { workbookBuffer } from '../../lib/excel'
import { fmtZoned } from '../../lib/time'
import { uploadPath } from '../../lib/upload'
import { campusLimit, hasPerm, perm, staff, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import {
  attemptMediaUrl, attemptView, checkAnswer, checkChallenge, countDrawable, createAttempt, createPractice, createReview, drawRuleSchema, finalizeIfExpired,
  gradeItems, groupInput, newChallenge, newToken, normalizeQuestion, paperOpenError, parseJson, questionDto, questionInput, rateLimit,
  paperScope, personalLimits, effectivePaper, registerPlay, saveAnswers, sha256, studentPaperWhere, submitAttempt, wrongBook, QUESTION_TYPES, type DrawRule, type Snapshot,
} from './service'
import { excelTemplate, excelToQuestions, importBody, parseImport } from './import'
import { registerLead } from './lead'
import { transferToGrades } from './togrades'
import { paperAnalysis } from './analysis'
import { notifyUser } from '../../lib/notify'
import { RULES } from '../../dict'

const manage = perm('quiz.manage')
const view = perm('quiz.view', 'quiz.manage')

async function loadPaper(me: StaffPrincipal, id: number) {
  const p = await prisma.paper.findFirst({ where: { id, deletedAt: null, AND: [paperScope(me)] } })
  if (!p) throw notFound('测验不存在')
  return p
}

const paperBody = z.object({
  title: z.string().trim().min(1, '请填写测验名称').max(100),
  description: z.string().trim().max(3000).nullable().optional(),
  campusId: z.coerce.number().int().positive().nullable().optional(),
  timeLimitMin: z.coerce.number().int().min(1).max(600).nullable().optional(),
  maxAttempts: z.coerce.number().int().min(0).max(100).default(1),
  openAt: z.coerce.date().nullable().optional(),
  closeAt: z.coerce.date().nullable().optional(),
  shuffleQuestions: z.boolean().default(false),
  shuffleOptions: z.boolean().default(false),
  showAnswers: z.enum(['submit', 'close', 'never']).default('submit'),
  passScore: z.coerce.number().int().min(0).nullable().optional(),
  publicContact: z.enum(['none', 'optional', 'required']).default('optional'),
  publicConsent: z.string().trim().max(1000).nullable().optional(),
  publicToLead: z.boolean().default(false),
  audioPlays: z.coerce.number().int().min(1).max(20).nullable().optional(),
  practiceMode: z.boolean().optional(),
})

const answersBody = z.object({ answers: z.array(z.object({ itemId: z.coerce.number().int().positive(), answer: z.unknown() })).max(500) })

/** 学员列表里显示的作答信息 */
const attemptRow = {
  id: true, status: true, score: true, maxScore: true, correctCount: true, total: true, startedAt: true, submittedAt: true,
  guestName: true, guestContact: true, studentId: true, student: { select: { id: true, name: true, studentNo: true } },
  needsGrading: true, customerId: true,
} satisfies Prisma.QuizAttemptSelect
/** 抽题规则一共抽多少题 */
const drawnCount = (raw: string | null) => parseJson<DrawRule[]>(raw, []).reduce((s, r) => s + r.count, 0)
const playBody = z.object({ itemId: z.coerce.number().int().positive(), kind: z.enum(['audio', 'gaudio']) })

export default async function (app: FastifyInstance) {
  // ======================================================================
  // 题目
  // ======================================================================
  app.get('/questions', { preHandler: manage }, async (req) => {
    const q = parse(pageQuery.extend({
      q: z.string().optional(), type: z.enum(QUESTION_TYPES).optional(), subject: z.string().optional(), level: z.string().optional(),
      tag: z.string().optional(), groupId: z.coerce.number().int().optional(), ids: z.string().optional(), practice: z.enum(['0', '1']).optional(),
    }), req.query)
    const where: Prisma.QuestionWhereInput = { deletedAt: null }
    if (q.ids) where.id = { in: q.ids.split(',').map(Number).filter(Boolean) }
    if (q.type) where.type = q.type
    if (q.subject) where.subject = q.subject
    if (q.level) where.level = q.level
    if (q.groupId) where.groupId = q.groupId
    if (q.tag) where.tags = { contains: q.tag }
    if (q.practice) where.practiceOpen = q.practice === '1'
    if (q.q) where.OR = [{ stem: { contains: q.q } }, { source: { contains: q.q } }, { tags: { contains: q.q } }]
    const [rows, total] = await Promise.all([
      prisma.question.findMany({
        where, ...pageArgs(q), orderBy: { id: 'desc' },
        include: { group: { select: { id: true, title: true } }, _count: { select: { paperItems: true } } },
      }),
      prisma.question.count({ where }),
    ])
    return paged(rows.map((r) => ({ ...questionDto(r), usedIn: r._count.paperItems })), total, q)
  })

  /** 筛选用：已有的科目、等级、标签 */
  app.get('/questions/meta', { preHandler: manage }, async () => {
    const rows = await prisma.question.findMany({ where: { deletedAt: null }, select: { subject: true, level: true, tags: true } })
    const uniq = (list: (string | null)[]) => [...new Set(list.filter((v): v is string => !!v))].sort()
    return { subjects: uniq(rows.map((r) => r.subject)), levels: uniq(rows.map((r) => r.level)), tags: uniq(rows.flatMap((r) => (r.tags ?? '').split(','))) }
  })

  app.get('/questions/:id', { preHandler: manage }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const q = await prisma.question.findFirst({ where: { id, deletedAt: null }, include: { group: true } })
    if (!q) throw notFound('题目不存在')
    return questionDto(q)
  })

  async function assertGroup(groupId: number | null | undefined) {
    if (groupId && !(await prisma.questionGroup.count({ where: { id: groupId, deletedAt: null } }))) throw badRequest('共用材料不存在')
  }

  app.post('/questions', { preHandler: manage }, async (req) => {
    const b = parse(questionInput, req.body)
    await assertGroup(b.groupId)
    const q = await prisma.question.create({ data: { ...normalizeQuestion(b), createdById: staff(req).id } })
    await audit(req, 'create', 'Question', q.id)
    return questionDto(q)
  })

  app.put('/questions/:id', { preHandler: manage }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const b = parse(questionInput, req.body)
    if (!(await prisma.question.count({ where: { id, deletedAt: null } }))) throw notFound('题目不存在')
    await assertGroup(b.groupId)
    const q = await prisma.question.update({ where: { id }, data: normalizeQuestion(b) })
    await audit(req, 'update', 'Question', id)
    return questionDto(q)
  })

  app.delete('/questions/:id', { preHandler: manage }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const r = await prisma.question.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } })
    if (!r.count) throw notFound('题目不存在')
    await audit(req, 'delete', 'Question', id)
    return { ok: true }
  })

  /** 批量：开放 / 关闭自由练习，或删除 */
  app.post('/questions/batch', { preHandler: manage }, async (req) => {
    const b = parse(z.object({ ids: z.array(z.coerce.number().int().positive()).min(1).max(1000), practiceOpen: z.boolean().optional(), delete: z.boolean().optional() }), req.body)
    const where = { id: { in: b.ids }, deletedAt: null }
    const r = b.delete
      ? await prisma.question.updateMany({ where, data: { deletedAt: new Date() } })
      : await prisma.question.updateMany({ where, data: { practiceOpen: !!b.practiceOpen } })
    await audit(req, b.delete ? 'delete' : 'practice', 'Question', null, { ids: b.ids, practiceOpen: b.practiceOpen })
    return { updated: r.count }
  })

  // ======================================================================
  // 共用材料（阅读文章 / 听力）
  // ======================================================================
  app.get('/groups', { preHandler: manage }, async (req) => {
    const q = parse(z.object({ q: z.string().optional() }), req.query)
    const rows = await prisma.questionGroup.findMany({
      where: { deletedAt: null, ...(q.q ? { title: { contains: q.q } } : {}) },
      orderBy: { id: 'desc' },
      take: 500,
      include: { _count: { select: { questions: { where: { deletedAt: null } } } } },
    })
    return rows.map(({ _count, ...g }) => ({ ...g, questionCount: _count.questions }))
  })
  app.post('/groups', { preHandler: manage }, async (req) => {
    const b = parse(groupInput, req.body)
    const g = await prisma.questionGroup.create({ data: { ...b, createdById: staff(req).id } })
    await audit(req, 'create', 'QuestionGroup', g.id)
    return g
  })
  app.put('/groups/:id', { preHandler: manage }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const b = parse(groupInput, req.body)
    const r = await prisma.questionGroup.updateMany({ where: { id, deletedAt: null }, data: b })
    if (!r.count) throw notFound('共用材料不存在')
    await audit(req, 'update', 'QuestionGroup', id)
    return { ok: true }
  })
  app.delete('/groups/:id', { preHandler: manage }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    await prisma.$transaction([
      prisma.questionGroup.updateMany({ where: { id, deletedAt: null }, data: { deletedAt: new Date() } }),
      prisma.question.updateMany({ where: { groupId: id }, data: { groupId: null } }),
    ])
    await audit(req, 'delete', 'QuestionGroup', id)
    return { ok: true }
  })

  // ======================================================================
  // 导入
  // ======================================================================
  app.post('/import', { preHandler: manage, bodyLimit: 20 * 1024 * 1024 }, async (req) => {
    const b = parse(importBody, req.body)
    return runImport(req, b.data, b.dryRun, b.createPapers)
  })

  async function runImport(req: FastifyRequest, data: unknown, dryRun: boolean, createPapers: boolean) {
    const me = staff(req)
    const b = { dryRun, createPapers }
    const r = parseImport(data)
    const summary = { questions: r.rows.length, groups: r.groups.length, papers: b.createPapers ? r.papers.length || (r.rows.length ? 1 : 0) : 0, errors: r.errors.slice(0, 100), errorCount: r.errors.length }
    if (b.dryRun || !r.rows.length) return { ...summary, dryRun: true }
    const createdPapers: number[] = []
    await prisma.$transaction(async (tx) => {
      const groupIds = new Map<string, number>()
      for (const g of r.groups) {
        const row = await tx.questionGroup.create({ data: { title: g.title, content: g.content, subject: g.subject, level: g.level, createdById: me.id } })
        groupIds.set(g.key, row.id)
      }
      const qIds: number[] = []
      for (const row of r.rows) {
        const q = await tx.question.create({ data: { ...normalizeQuestion({ ...row.q, groupId: row.groupKey ? groupIds.get(row.groupKey) ?? null : null }), createdById: me.id } })
        qIds.push(q.id)
      }
      if (b.createPapers) {
        const papers = r.papers.length ? r.papers : [{ title: '导入的题目', keys: r.rows.map((_, i) => i) }]
        for (const p of papers) {
          if (!p.keys.length) continue
          const paper = await tx.paper.create({ data: { title: p.title.slice(0, 100), createdById: me.id, campusId: null } })
          await tx.paperItem.createMany({ data: p.keys.map((k, i) => ({ paperId: paper.id, questionId: qIds[k], sort: i + 1, points: 1 })) })
          createdPapers.push(paper.id)
        }
      }
    }, { timeout: 120_000 })
    await audit(req, 'import', 'Question', null, { questions: r.rows.length, groups: r.groups.length, papers: createdPapers })
    return { ...summary, dryRun: false, paperIds: createdPapers }
  }

  /** Excel 模板 */
  app.get('/import/template', { preHandler: manage }, async (_req, reply: FastifyReply) => {
    const wb = await excelTemplate()
    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent('题库导入模板.xlsx')}`)
    return reply.send(await workbookBuffer(wb))
  })
  /** Excel 导入：先转成 JSON 格式，再走同样的检查 / 写入（?dryRun=1 只检查） */
  app.post('/import/excel', { preHandler: manage }, async (req) => {
    const q = parse(z.object({ dryRun: z.enum(['0', '1']).default('1'), createPapers: z.enum(['0', '1']).default('0') }), req.query)
    const f = await req.file({ limits: { fileSize: 10 * 1024 * 1024 } })
    if (!f) throw badRequest('没有收到文件')
    if (!/\.xlsx$/i.test(f.filename)) throw badRequest('请上传 .xlsx 格式的 Excel 文件')
    const buf = await f.toBuffer()
    const data = await excelToQuestions(buf)
    return runImport(req, data, q.dryRun === '1', q.createPapers === '1')
  })

  // ======================================================================
  // 测验
  // ======================================================================
  app.get('/papers', { preHandler: view }, async (req) => {
    const me = staff(req)
    const q = parse(pageQuery.extend({ q: z.string().optional(), status: z.string().optional() }), req.query)
    const where: Prisma.PaperWhereInput = { deletedAt: null, AND: [paperScope(me)] }
    if (q.status) where.status = { in: q.status.split(',') }
    if (q.q) where.title = { contains: q.q }
    const [rows, total] = await Promise.all([
      prisma.paper.findMany({
        where, ...pageArgs(q), orderBy: { id: 'desc' },
        include: { _count: { select: { items: true, targets: true, attempts: { where: { status: 'SUBMITTED' } } } } },
      }),
      prisma.paper.count({ where }),
    ])
    return paged(rows.map(({ _count, publicToken, drawRules, ...p }) => ({
      ...p, hasPublicLink: !!publicToken && p.publicEnabled, itemCount: _count.items + drawnCount(drawRules), targetCount: _count.targets, submittedCount: _count.attempts,
    })), total, q)
  })

  app.post('/papers', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const b = parse(paperBody, req.body)
    if (b.campusId && !campusOk(me, b.campusId)) throw forbidden('只能为可管理的校区创建测验')
    const practiceMode = b.practiceMode ?? false
    const p = await prisma.paper.create({
      data: { ...b, practiceMode, ...(practiceMode ? { showAnswers: 'submit', publicEnabled: false } : {}), createdById: me.id },
    })
    await audit(req, 'create', 'Paper', p.id)
    return p
  })

  const campusOk = (me: StaffPrincipal, campusId: number) => {
    const lim = campusLimit(me)
    return lim == null || lim.includes(campusId)
  }

  app.get('/papers/:id', { preHandler: view }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadPaper(me, id)
    const p = await prisma.paper.findUniqueOrThrow({
      where: { id },
      include: {
        items: { orderBy: [{ sort: 'asc' }, { id: 'asc' }], include: { question: { include: { group: { select: { id: true, title: true } } } } } },
        targets: true,
      },
    })
    const classIds = p.targets.map((t) => t.classGroupId).filter((v): v is number => !!v)
    const studentIds = p.targets.map((t) => t.studentId).filter((v): v is number => !!v)
    const [classes, students, counts] = await Promise.all([
      prisma.classGroup.findMany({ where: { id: { in: classIds } }, select: { id: true, name: true } }),
      prisma.student.findMany({ where: { id: { in: studentIds } }, select: { id: true, name: true, studentNo: true } }),
      prisma.quizAttempt.groupBy({ by: ['status'], where: { paperId: id }, _count: true }),
    ])
    const rules = parseJson<DrawRule[]>(p.drawRules, [])
    const available = await Promise.all(rules.map((r) => countDrawable(r)))
    return {
      ...p,
      drawRules: rules.map((r, i) => ({ ...r, available: available[i] })),
      items: p.items.map((it) => ({ id: it.id, questionId: it.questionId, sort: it.sort, points: it.points, question: { ...questionDto(it.question), deleted: !!it.question.deletedAt } })),
      targets: { classes, students },
      attemptCounts: Object.fromEntries(counts.map((c) => [c.status, c._count])),
      canEdit: hasPerm(me, 'quiz.manage'),
    }
  })

  app.put('/papers/:id', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const p = await loadPaper(me, id)
    const b = parse(paperBody, req.body)
    if (b.campusId && !campusOk(me, b.campusId)) throw forbidden('只能选择可管理的校区')
    if (b.openAt && b.closeAt && b.closeAt <= b.openAt) throw badRequest('截止时间必须晚于开始时间')
    const practiceMode = b.practiceMode ?? p.practiceMode
    if (practiceMode !== p.practiceMode && (await prisma.quizAttempt.count({ where: { paperId: id } })) > 0) {
      throw badRequest('已有作答，不能切换练习模式')
    }
    await prisma.paper.update({
      where: { id },
      data: { ...b, practiceMode, ...(practiceMode ? { showAnswers: 'submit', publicEnabled: false } : {}) },
    })
    await audit(req, 'update', 'Paper', id)
    return { ok: true }
  })

  /** 替换测验题目（顺序与分值）。已有的作答不受影响（作答时已存快照） */
  app.put('/papers/:id/items', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadPaper(me, id)
    const b = parse(z.object({
      items: z.array(z.object({ questionId: z.coerce.number().int().positive(), points: z.coerce.number().int().min(0).max(1000).default(1) })).max(500),
      drawRules: z.array(drawRuleSchema).max(30).optional(),
    }), req.body)
    const ids = [...new Set(b.items.map((i) => i.questionId))]
    if (ids.length !== b.items.length) throw badRequest('同一道题不能重复加入')
    const found = await prisma.question.count({ where: { id: { in: ids }, deletedAt: null } })
    if (found !== ids.length) throw badRequest('有题目不存在或已删除')
    await prisma.$transaction([
      prisma.paperItem.deleteMany({ where: { paperId: id } }),
      prisma.paperItem.createMany({ data: b.items.map((it, i) => ({ paperId: id, questionId: it.questionId, sort: i + 1, points: it.points })) }),
      ...(b.drawRules ? [prisma.paper.update({ where: { id }, data: { drawRules: b.drawRules.length ? JSON.stringify(b.drawRules) : null } })] : []),
    ])
    await audit(req, 'items', 'Paper', id, { count: b.items.length, drawRules: b.drawRules?.length })
    return { ok: true }
  })

  /** 指派：全体在籍学员（按所属校区）/ 班课 / 学员 */
  app.put('/papers/:id/targets', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadPaper(me, id)
    const b = parse(z.object({
      assignAll: z.boolean().default(false),
      classGroupIds: z.array(z.coerce.number().int().positive()).max(200).default([]),
      studentIds: z.array(z.coerce.number().int().positive()).max(2000).default([]),
    }), req.body)
    await prisma.$transaction([
      prisma.paper.update({ where: { id }, data: { assignAll: b.assignAll } }),
      prisma.paperTarget.deleteMany({ where: { paperId: id } }),
      prisma.paperTarget.createMany({ data: [
        ...[...new Set(b.classGroupIds)].map((c) => ({ paperId: id, classGroupId: c, studentId: null })),
        ...[...new Set(b.studentIds)].map((st) => ({ paperId: id, classGroupId: null, studentId: st })),
      ] }),
    ])
    await audit(req, 'targets', 'Paper', id, b)
    return { ok: true }
  })

  // 个人安排仅调整已指派测验的限制，不会让未指派的学员获得测验。
  const overrideParams = zIdParam.extend({ studentId: z.coerce.number().int().positive() })
  const overrideBody = z.object({
    closeAt: z.coerce.date().nullish(), extraAttempts: z.number().int().min(0).max(100).default(0),
    extraMinutes: z.number().int().min(0).max(600).default(0), note: z.string().trim().max(500).nullish(),
  })
  app.get('/papers/:id/overrides', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadPaper(me, id)
    const campuses = campusLimit(me)
    return prisma.quizOverride.findMany({
      where: { paperId: id, student: { deletedAt: null, ...(campuses && { campusId: { in: campuses } }) } },
      select: { studentId: true, student: { select: { name: true, studentNo: true } }, closeAt: true, extraMinutes: true, extraAttempts: true, note: true },
      orderBy: { id: 'asc' },
    })
  })

  app.put('/papers/:id/overrides/:studentId', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id: paperId, studentId } = parse(overrideParams, req.params)
    const p = await loadPaper(me, paperId)
    const b = parse(overrideBody, req.body)
    const s = await prisma.student.findFirst({ where: { id: studentId, deletedAt: null }, select: { campusId: true } })
    if (!s || !campusOk(me, s.campusId)) throw forbidden('部分学员不存在，或不在您的数据范围内')
    const { OR } = await studentPaperWhere(studentId, s.campusId)
    if (!await prisma.paper.count({ where: { id: paperId, OR } })) throw badRequest('这名学员不在名单上')
    if (b.closeAt && ((p.closeAt && b.closeAt <= p.closeAt) || (p.openAt && b.closeAt <= p.openAt))) throw badRequest('个人截止时间须晚于测验开始和原截止时间')
    if ((!b.closeAt && !b.extraAttempts && !b.extraMinutes) || (!p.timeLimitMin && b.extraMinutes) || (!p.maxAttempts && b.extraAttempts)) {
      throw badRequest('请设置有效的个人安排')
    }
    const data = { ...b, closeAt: b.closeAt ?? null, note: b.note || null, createdById: me.id }
    const key = { paperId, studentId }
    await prisma.quizOverride.upsert({ where: { paperId_studentId: key }, create: { ...key, ...data }, update: data })
    await audit(req, 'update', 'QuizOverride', paperId, { studentId })
    return { ok: true }
  })

  app.delete('/papers/:id/overrides/:studentId', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id: paperId, studentId } = parse(overrideParams, req.params)
    await loadPaper(me, paperId)
    const campuses = campusLimit(me)
    const r = await prisma.quizOverride.deleteMany({ where: { paperId, studentId, ...(campuses && { student: { campusId: { in: campuses } } }) } })
    if (!r.count) throw notFound()
    await audit(req, 'delete', 'QuizOverride', paperId, { studentId })
    return { ok: true }
  })

  /** 发布 / 结束 / 退回草稿。第一次发布时通知被指派的学员 */
  app.post('/papers/:id/status', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const p = await loadPaper(me, id)
    const { status } = parse(z.object({ status: z.enum(['DRAFT', 'PUBLISHED', 'CLOSED']) }), req.body)
    if (status === 'PUBLISHED' && !p.drawRules && !(await prisma.paperItem.count({ where: { paperId: id, question: { deletedAt: null } } }))) throw badRequest('测验里还没有题目')
    if (status === 'DRAFT' && (await prisma.quizAttempt.count({ where: { paperId: id } }))) throw badRequest('已有人作答，不能退回草稿；可以结束测验')
    await prisma.paper.update({ where: { id }, data: { status } })
    let notified = 0
    if (status === 'PUBLISHED' && p.status === 'DRAFT') {
      const ids = await targetStudentIds(id)
      for (const sid of ids) await notifyStudent(sid, `新的测验：${p.title}`, { link: '/portal/quiz' })
      notified = ids.length
    }
    await audit(req, 'status', 'Paper', id, { status })
    return { ok: true, notified }
  })

  async function targetStudentIds(paperId: number): Promise<number[]> {
    const p = await prisma.paper.findUniqueOrThrow({ where: { id: paperId }, include: { targets: true } })
    const ids = new Set<number>(p.targets.map((t) => t.studentId).filter((v): v is number => !!v))
    const classIds = p.targets.map((t) => t.classGroupId).filter((v): v is number => !!v)
    if (classIds.length) for (const m of await prisma.classGroupStudent.findMany({ where: { classGroupId: { in: classIds } }, select: { studentId: true } })) ids.add(m.studentId)
    if (p.assignAll) for (const s of await prisma.student.findMany({ where: { deletedAt: null, status: 'ENROLLED', ...(p.campusId ? { campusId: p.campusId } : {}) }, select: { id: true } })) ids.add(s.id)
    const alive = await prisma.student.findMany({ where: { id: { in: [...ids] }, deletedAt: null }, select: { id: true } })
    return alive.map((s) => s.id)
  }

  /** 公开链接：开启 / 关闭 / 换一个新链接（旧链接立即失效） */
  app.post('/papers/:id/public', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const p = await loadPaper(me, id)
    const b = parse(z.object({ enabled: z.boolean(), regenerate: z.boolean().default(false) }), req.body)
    if (b.enabled && p.practiceMode) throw badRequest('练习模式的测验不能开启公开链接')
    const token = b.enabled && (!p.publicToken || b.regenerate) ? newToken() : p.publicToken
    await prisma.paper.update({ where: { id }, data: { publicEnabled: b.enabled, publicToken: token } })
    await audit(req, 'public', 'Paper', id, { enabled: b.enabled, regenerate: b.regenerate })
    return { publicEnabled: b.enabled, publicToken: token }
  })

  app.delete('/papers/:id', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadPaper(me, id)
    await prisma.paper.update({ where: { id }, data: { deletedAt: new Date(), publicEnabled: false } })
    await audit(req, 'delete', 'Paper', id)
    return { ok: true }
  })

  // ---------------- 结果 ----------------
  app.get('/papers/:id/attempts', { preHandler: view }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadPaper(me, id)
    const q = parse(z.object({ kind: z.enum(['student', 'guest', 'grading']).optional() }), req.query)
    const rows = await prisma.quizAttempt.findMany({
      where: { paperId: id, ...(q.kind === 'student' ? { studentId: { not: null } } : q.kind === 'guest' ? { studentId: null } : q.kind === 'grading' ? { needsGrading: true } : {}) },
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      take: 2000,
      select: attemptRow,
    })
    return rows
  })

  async function paperStats(paperId: number) {
    const items = await prisma.quizAttemptItem.findMany({
      where: { attempt: { paperId, status: 'SUBMITTED' } },
      select: { questionId: true, correct: true, answer: true, snapshot: true },
    })
    const map = new Map<number, { questionId: number; answered: number; correct: number; total: number; choices: Record<string, number>; stem: string; type: string; options: { id: string; text: string }[]; answer: string[] }>()
    for (const it of items) {
      let m = map.get(it.questionId)
      if (!m) {
        const s = parseJson<Snapshot>(it.snapshot, {} as Snapshot)
        m = { questionId: it.questionId, answered: 0, correct: 0, total: 0, choices: {}, stem: s.stem, type: s.type, options: [...s.options].sort((a, b) => a.id.localeCompare(b.id)), answer: s.answer }
        map.set(it.questionId, m)
      }
      m.total++
      const ans = parseJson<string[] | null>(it.answer, null)
      if (ans?.length) {
        m.answered++
        if (m.type !== 'fill' && m.type !== 'order' && m.type !== 'essay') for (const a of ans) m.choices[a] = (m.choices[a] ?? 0) + 1
      }
      if (it.correct) m.correct++
    }
    const order = await prisma.paperItem.findMany({ where: { paperId }, orderBy: { sort: 'asc' }, select: { questionId: true, sort: true } })
    const pos = new Map(order.map((o) => [o.questionId, o.sort]))
    return [...map.values()].sort((a, b) => (pos.get(a.questionId) ?? 9999) - (pos.get(b.questionId) ?? 9999)).map((m) => ({ ...m, no: pos.get(m.questionId) ?? null, rate: m.total ? Math.round((m.correct / m.total) * 1000) / 10 : null }))
  }

  app.get('/papers/:id/stats', { preHandler: view }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadPaper(me, id)
    const attempts = await prisma.quizAttempt.findMany({ where: { paperId: id, status: 'SUBMITTED' }, select: { score: true, maxScore: true } })
    const scores = attempts.map((a) => a.score)
    const p = await prisma.paper.findUniqueOrThrow({ where: { id }, select: { passScore: true } })
    return {
      summary: {
        count: attempts.length,
        avg: scores.length ? Math.round((scores.reduce((s, v) => s + v, 0) / scores.length) * 10) / 10 : null,
        max: scores.length ? Math.max(...scores) : null,
        min: scores.length ? Math.min(...scores) : null,
        maxScore: attempts[0]?.maxScore ?? null,
        passRate: p.passScore != null && scores.length ? Math.round((scores.filter((s) => s >= p.passScore!).length / scores.length) * 1000) / 10 : null,
      },
      questions: await paperStats(id),
    }
  })

  app.get('/papers/:id/analysis', { preHandler: view }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadPaper(me, id)
    const q = parse(
      z.object({
        basis: z.enum(['first', 'best', 'last']).default('first'),
        classGroupId: z.union([z.literal(''), z.coerce.number().int().positive()]).optional().transform((v) => (typeof v === 'number' ? v : undefined)),
        guests: z.enum(['0', '1']).default('0'),
      }),
      req.query,
    )
    return paperAnalysis(id, { basis: q.basis, classGroupId: q.classGroupId, includeGuests: q.guests === '1' })
  })

  app.get('/papers/:id/export', { preHandler: view }, async (req, reply: FastifyReply) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const p = await loadPaper(me, id)
    const rows = await prisma.quizAttempt.findMany({ where: { paperId: id }, orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }], select: attemptRow })
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('作答')
    ws.columns = [
      { header: '姓名', key: 'name', width: 14 }, { header: '学号 / 联系方式', key: 'who', width: 22 }, { header: '类型', key: 'kind', width: 8 },
      { header: '开始时间', key: 'start', width: 18 }, { header: '交卷时间', key: 'submit', width: 18 }, { header: '得分', key: 'score', width: 8 },
      { header: '满分', key: 'max', width: 8 }, { header: '答对题数', key: 'correct', width: 10 }, { header: '状态', key: 'status', width: 10 },
    ]
    for (const r of rows)
      ws.addRow({
        name: r.student?.name ?? r.guestName ?? '', who: r.student?.studentNo ?? r.guestContact ?? '', kind: r.studentId ? '学员' : '访客',
        start: fmtZoned(r.startedAt), submit: r.submittedAt ? fmtZoned(r.submittedAt) : '', score: r.status === 'SUBMITTED' ? r.score : '',
        max: r.maxScore, correct: r.status === 'SUBMITTED' ? `${r.correctCount}/${r.total}` : '', status: r.status !== 'SUBMITTED' ? '作答中' : r.needsGrading ? '待批改' : '已交卷',
      })
    const ws2 = wb.addWorksheet('每题正确率')
    ws2.columns = [{ header: '题号', key: 'no', width: 6 }, { header: '题干', key: 'stem', width: 60 }, { header: '作答人数', key: 'total', width: 10 }, { header: '答对', key: 'correct', width: 8 }, { header: '正确率 %', key: 'rate', width: 10 }]
    for (const s of await paperStats(id)) ws2.addRow({ no: s.no, stem: s.stem.replace(/<[^>]+>/g, '').slice(0, 200), total: s.total, correct: s.correct, rate: s.rate })
    for (const w of [ws, ws2]) w.getRow(1).font = { bold: true }
    const name = `测验成绩_${p.title}.xlsx`.replace(/[\\/:*?"<>|]/g, '_')
    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
    return reply.send(await workbookBuffer(wb))
  })

  /** 后台查看一次作答（含答案与对错） */
  app.get('/attempts/:id', { preHandler: view }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const a = await prisma.quizAttempt.findUnique({ where: { id }, select: { ...attemptRow, paperId: true } })
    if (!a?.paperId) throw notFound('作答记录不存在')
    await loadPaper(me, a.paperId)
    await finalizeIfExpired(id)
    const items = await prisma.quizAttemptItem.findMany({ where: { attemptId: id }, orderBy: { sort: 'asc' } })
    return {
      ...a,
      items: items.map((it) => {
        const s = parseJson<Snapshot>(it.snapshot, {} as Snapshot)
        const { answer: correctAnswer, ...rest } = s
        return {
          id: it.id, sort: it.sort, points: it.points, score: it.score, correct: it.correct, feedback: it.feedback, graded: !!it.gradedAt,
          ...rest, answer: parseJson<string[] | null>(it.answer, null), correctAnswer,
        }
      }),
    }
  })

  /** 删除一次作答（让学员重新作答） */
  app.delete('/attempts/:id', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const a = await prisma.quizAttempt.findUnique({ where: { id } })
    if (!a?.paperId) throw notFound('作答记录不存在')
    await loadPaper(me, a.paperId)
    await prisma.quizAttempt.delete({ where: { id } })
    await audit(req, 'delete', 'QuizAttempt', id, { paperId: a.paperId, studentId: a.studentId, score: a.score })
    return { ok: true }
  })

  /** 批改主观题：[{ itemId, score, feedback }]；全部批完后通知学员 */
  app.post('/attempts/:id/grade', { preHandler: manage }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ grades: z.array(z.object({ itemId: z.coerce.number().int().positive(), score: z.coerce.number().min(0).max(1000), feedback: z.string().max(2000).nullable().optional() })).min(1).max(200) }), req.body)
    const a = await prisma.quizAttempt.findUnique({ where: { id }, include: { paper: { select: { title: true } } } })
    if (!a?.paperId) throw notFound('作答记录不存在')
    await loadPaper(me, a.paperId)
    const r = await gradeItems(id, b.grades, me.id)
    if (a.needsGrading && !r.needsGrading && a.studentId) await notifyStudent(a.studentId, `测验「${a.paper?.title ?? ''}」已批改完成：${r.score} / ${r.maxScore}`, { link: `/portal/quiz/attempt/${id}` })
    await audit(req, 'grade', 'QuizAttempt', id, { items: b.grades.length, score: r.score })
    return { score: r.score, maxScore: r.maxScore, needsGrading: r.needsGrading }
  })

  /** 把测验成绩转入「成绩管理」（需要成绩管理权限） */
  app.post('/papers/:id/to-grades', { preHandler: view }, async (req) => {
    const me = staff(req)
    if (!hasPerm(me, 'grade.manage')) throw forbidden('需要「成绩管理：创建 / 编辑考试」权限')
    const { id } = parse(zIdParam, req.params)
    await loadPaper(me, id)
    const b = parse(z.object({ kind: z.string().trim().min(1).max(30), examDate: z.coerce.date(), pick: z.enum(['best', 'latest']).default('best'), publish: z.boolean().default(false) }), req.body)
    const r = await transferToGrades(id, { ...b, createdById: me.id })
    await audit(req, 'toGrades', 'Paper', id, r)
    return r
  })

  // ======================================================================
  // 学生端
  // ======================================================================
  app.get('/portal/papers', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const where = await studentPaperWhere(me.id, me.campusId)
    const papers = await prisma.paper.findMany({
      where, orderBy: [{ status: 'asc' }, { id: 'desc' }], take: 200,
      select: { id: true, title: true, description: true, status: true, timeLimitMin: true, maxAttempts: true, openAt: true, closeAt: true, passScore: true, practiceMode: true, deletedAt: true, drawRules: true, overrides: personalLimits(me.id), _count: { select: { items: true } } },
    })
    const attempts = await prisma.quizAttempt.findMany({ where: { studentId: me.id, paperId: { in: papers.map((p) => p.id) } }, orderBy: { id: 'asc' }, select: { id: true, paperId: true, status: true, score: true, maxScore: true, submittedAt: true, deadlineAt: true } })
    return papers.map((row) => {
      const { _count, deletedAt: _d, drawRules, ...p } = effectivePaper(row)
      const mine = attempts.filter((a) => a.paperId === p.id)
      const done = mine.filter((a) => a.status === 'SUBMITTED')
      const inProgress = mine.find((a) => a.status === 'IN_PROGRESS') ?? null
      const left = p.maxAttempts === 0 ? null : Math.max(0, p.maxAttempts - mine.length)
      const closed = paperOpenError({ ...p, deletedAt: null })
      return {
        ...p, questionCount: _count.items + drawnCount(drawRules),
        attempts: done.map((a) => ({ id: a.id, score: a.score, maxScore: a.maxScore, submittedAt: a.submittedAt })),
        best: done.length ? Math.max(...done.map((a) => a.score)) : null,
        inProgressId: inProgress?.id ?? null,
        attemptsLeft: left,
        canStart: !closed && !inProgress && (left == null || left > 0),
        closedReason: closed,
      }
    })
  })

  async function ownAttempt(req: FastifyRequest, id: number) {
    const me = student(req)
    const a = await prisma.quizAttempt.findUnique({ where: { id } })
    if (!a || a.studentId !== me.id) throw notFound('作答记录不存在')
    return a
  }

  app.post('/portal/papers/:id/start', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const { id } = parse(zIdParam, req.params)
    const p = await prisma.paper.findFirst({ where: { id, AND: [await studentPaperWhere(me.id, me.campusId)] } })
    if (!p) throw notFound('测验不存在')
    const going = await prisma.quizAttempt.findFirst({ where: { paperId: id, studentId: me.id, status: 'IN_PROGRESS' } })
    if (going) {
      await finalizeIfExpired(going.id)
      const still = await prisma.quizAttempt.findUnique({ where: { id: going.id } })
      if (still?.status === 'IN_PROGRESS') return { attemptId: going.id }
    }
    const a = await prisma.$transaction((tx) => createAttempt(tx, id, { studentId: me.id, ip: req.ip }), { isolationLevel: 'Serializable' })
    return { attemptId: a.id }
  })

  app.get('/portal/attempts/:id', { preHandler: studentOnly }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    await ownAttempt(req, id)
    return attemptView(id)
  })
  app.put('/portal/attempts/:id/answers', { preHandler: studentOnly }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    await ownAttempt(req, id)
    return saveAnswers(id, parse(answersBody, req.body).answers)
  })
  app.post('/portal/attempts/:id/check', { preHandler: studentOnly }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    await ownAttempt(req, id)
    const b = parse(z.object({ itemId: z.coerce.number().int().positive(), answer: z.unknown() }), req.body)
    return checkAnswer(id, b.itemId, b.answer)
  })
  app.post('/portal/attempts/:id/play', { preHandler: studentOnly }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    await ownAttempt(req, id)
    const b = parse(playBody, req.body)
    return registerPlay(id, b.itemId, b.kind)
  })

  /** 错题本 */
  app.get('/portal/wrong', { preHandler: studentOnly }, async (req) => wrongBook(student(req).id))
  /** 错题重练：默认全部错题（最多 50 题） */
  app.post('/portal/review', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const b = parse(z.object({ questionIds: z.array(z.coerce.number().int().positive()).max(50).optional(), instant: z.boolean().default(false) }), req.body ?? {})
    const wrong = (await wrongBook(me.id)).filter((w) => w.canRetry)
    const ids = (b.questionIds?.length ? wrong.filter((w) => b.questionIds!.includes(w.questionId)) : wrong).slice(0, 50).map((w) => w.questionId)
    const a = await prisma.$transaction((tx) => createReview(tx, me.id, ids, null, b.instant))
    return { attemptId: a.id }
  })
  /** 自由练习：可选的科目 / 等级 / 标签（只统计开放练习的题） */
  app.get('/portal/practice/meta', { preHandler: studentOnly }, async () => {
    if (!RULES.portalQuizPractice) return { enabled: false, total: 0, subjects: [], levels: [], tags: [] }
    const rows = await prisma.question.findMany({ where: { deletedAt: null, practiceOpen: true }, select: { subject: true, level: true, tags: true } })
    const uniq = (list: (string | null)[]) => [...new Set(list.filter((v): v is string => !!v))].sort()
    return { enabled: true, total: rows.length, subjects: uniq(rows.map((r) => r.subject)), levels: uniq(rows.map((r) => r.level)), tags: uniq(rows.flatMap((r) => (r.tags ?? '').split(','))) }
  })
  app.post('/portal/practice', { preHandler: studentOnly }, async (req) => {
    if (!RULES.portalQuizPractice) throw forbidden('自由练习暂未开放')
    const me = student(req)
    const b = parse(drawRuleSchema.extend({ count: z.coerce.number().int().min(1).max(50).default(10), instant: z.boolean().default(false) }), req.body)
    rateLimit(`practice:${me.id}`, 30, 60 * 60_000)
    // 标题只存筛选条件，「自由练习」「错题重练」由前端按语言显示
    const title = [b.subject, b.level, b.tag].filter(Boolean).join(' · ') || null
    const a = await prisma.$transaction((tx) => createPractice(tx, me.id, b, title, b.instant))
    return { attemptId: a.id }
  })
  /** 我的练习记录（自由练习、错题重练） */
  app.get('/portal/practice/history', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    return prisma.quizAttempt.findMany({
      where: { studentId: me.id, kind: { in: ['PRACTICE', 'REVIEW'] } },
      orderBy: { id: 'desc' },
      take: 20,
      select: { id: true, kind: true, title: true, status: true, score: true, maxScore: true, total: true, correctCount: true, startedAt: true, submittedAt: true },
    })
  })

  app.post('/portal/attempts/:id/submit', { preHandler: studentOnly }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    await ownAttempt(req, id)
    const b = parse(answersBody.partial(), req.body ?? {})
    if (b.answers?.length) await saveAnswers(id, b.answers).catch(() => undefined)
    await submitAttempt(id)
    return attemptView(id)
  })

  // ======================================================================
  // 公开链接（不登录）
  // ======================================================================
  const COOKIE = (id: number) => `xh_q${id}`
  const PUBLIC_PATH = '/api/quiz/public'
  async function publicPaper(token: string) {
    const p = await prisma.paper.findFirst({ where: { publicToken: token, publicEnabled: true, deletedAt: null }, include: { _count: { select: { items: true } } } })
    if (!p || p.status === 'DRAFT') throw notFound('测验不存在或链接已失效')
    return p
  }
  function readCookie(req: FastifyRequest, name: string) {
    for (const part of (req.headers.cookie ?? '').split(';')) {
      const i = part.indexOf('=')
      if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
    }
    return null
  }
  async function guestAttempt(req: FastifyRequest, id: number) {
    const token = (req.headers['x-quiz-token'] as string | undefined) ?? readCookie(req, COOKIE(id))
    const a = token ? await prisma.quizAttempt.findFirst({ where: { id, accessHash: sha256(token), studentId: null } }) : null
    if (!a) throw notFound('作答记录不存在或已过期')
    return a
  }
  const media = (id: number) => (itemId: number, kind: string) => `${PUBLIC_PATH}/attempts/${id}/media/${itemId}/${kind}`

  app.get('/public/:token', async (req) => {
    const { token } = parse(z.object({ token: z.string().min(10).max(64) }), req.params)
    const p = await publicPaper(token)
    const points = await prisma.paperItem.aggregate({ where: { paperId: p.id, question: { deletedAt: null } }, _sum: { points: true }, _count: true })
    return {
      title: p.title, description: p.description, timeLimitMin: p.timeLimitMin, openAt: p.openAt, closeAt: p.closeAt,
      questionCount: points._count + drawnCount(p.drawRules),
      maxScore: (points._sum.points ?? 0) + parseJson<DrawRule[]>(p.drawRules, []).reduce((s, r) => s + r.count * r.points, 0),
      contact: p.publicContact, consent: p.publicConsent, toLead: p.publicToLead,
      closedReason: paperOpenError(p),
      challenge: newChallenge(),
    }
  })

  app.post('/public/:token/start', async (req, reply) => {
    const { token } = parse(z.object({ token: z.string().min(10).max(64) }), req.params)
    const p = await publicPaper(token)
    const err = paperOpenError(p)
    if (err) throw badRequest(err)
    const b = parse(z.object({
      name: z.string().trim().min(1, '请填写姓名').max(30),
      contact: z.string().trim().max(100).optional().nullable(),
      consent: z.boolean().default(false),
      challengeToken: z.string().max(500).optional(),
      challengeAnswer: z.union([z.string(), z.number()]).optional(),
      /** 蜜罐：页面上看不见的输入框，正常用户不会填写 */
      website: z.string().max(200).optional(),
    }), req.body)
    if (b.website) throw badRequest('验证失败')
    checkChallenge(b.challengeToken, b.challengeAnswer)
    if (p.publicContact === 'required' && !b.contact) throw badRequest('请填写联系方式')
    if (p.publicContact !== 'none' && b.contact && !b.consent) throw badRequest('请先阅读并同意个人信息的使用说明')
    rateLimit(`start:${p.id}:${req.ip}`, 10, 10 * 60_000)
    rateLimit(`start:${req.ip}`, 30, 60 * 60_000)
    const secret = newToken(24)
    const a = await prisma.$transaction((tx) => createAttempt(tx, p.id, {
      guestName: b.name, guestContact: p.publicContact === 'none' ? null : b.contact || null, accessHash: sha256(secret), ip: req.ip,
    }))
    const secure = req.protocol === 'https' ? '; Secure' : ''
    reply.header('Set-Cookie', `${COOKIE(a.id)}=${secret}; Path=${PUBLIC_PATH}; HttpOnly; SameSite=Lax; Max-Age=${7 * 86400}${secure}`)
    return { attemptId: a.id, token: secret }
  })

  app.get('/public/attempts/:id', async (req) => {
    const { id } = parse(zIdParam, req.params)
    await guestAttempt(req, id)
    return attemptView(id, media(id))
  })
  app.put('/public/attempts/:id/answers', async (req) => {
    const { id } = parse(zIdParam, req.params)
    await guestAttempt(req, id)
    rateLimit(`save:${id}`, 600, 60 * 60_000)
    return saveAnswers(id, parse(answersBody, req.body).answers)
  })
  app.post('/public/attempts/:id/submit', async (req) => {
    const { id } = parse(zIdParam, req.params)
    await guestAttempt(req, id)
    const b = parse(answersBody.partial(), req.body ?? {})
    if (b.answers?.length) await saveAnswers(id, b.answers).catch(() => undefined)
    await submitAttempt(id)
    // 开启了「登记为客户线索」：按联系方式去重后登记（失败不影响交卷）
    await registerLead(id).catch((e) => req.log.error(e, '公开测验登记客户线索失败'))
    return attemptView(id, media(id))
  })
  app.post('/public/attempts/:id/play', async (req) => {
    const { id } = parse(zIdParam, req.params)
    await guestAttempt(req, id)
    const b = parse(playBody, req.body)
    return registerPlay(id, b.itemId, b.kind)
  })

  /** 公开作答里的图片 / 音频：只允许本次作答快照里的文件 */
  const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.ogg': 'audio/ogg' }
  app.get('/public/attempts/:id/media/:itemId/:kind', async (req, reply) => {
    const { id, itemId, kind } = parse(z.object({ id: z.coerce.number().int().positive(), itemId: z.coerce.number().int().positive(), kind: z.enum(['image', 'audio', 'gimage', 'gaudio']) }), req.params)
    await guestAttempt(req, id)
    const url = await attemptMediaUrl(id, itemId, kind)
    if (!url) throw notFound('文件不存在')
    const full = uploadPath(url)
    if (!existsSync(full)) throw notFound('文件不存在')
    reply.header('Content-Type', MIME[path.extname(full).toLowerCase()] ?? 'application/octet-stream').header('Cache-Control', 'private, max-age=3600')
    return reply.send(createReadStream(full))
  })
}
