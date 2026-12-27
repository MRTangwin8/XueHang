import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Survey, SurveyQuestion } from '../../generated/prisma/client'
import { prisma, type Tx } from '../../lib/prisma'
import { parse, zIdParam } from '../../lib/http'
import { badRequest, conflict, notFound } from '../../lib/errors'
import { startOfZonedDay } from '../../lib/time'
import { student, studentOnly } from '../../plugins/auth'
import { DICTS } from '../../dict'
import { phoneKey, phoneMatches } from '../crm/phone'
import { checkChallenge, newChallenge, rateLimit } from '../quiz/service'
import { answerBody, assertOpen, checkAnswers, dto, questions, state } from './service'

export async function labels(rows: { classGroupId: number | null; teacherId: number | null }[]) {
  const classIds = [...new Set(rows.flatMap(r => r.classGroupId ? [r.classGroupId] : []))]
  const teacherIds = [...new Set(rows.flatMap(r => r.teacherId ? [r.teacherId] : []))]
  const select = { id: true, name: true }
  const [classes, teachers] = await Promise.all([
    prisma.classGroup.findMany({ where: { id: { in: classIds } }, select }),
    prisma.user.findMany({ where: { id: { in: teacherIds } }, select }),
  ])
  const groups = new Map(classes.map(g => [g.id, g.name]))
  const users = new Map(teachers.map(u => [u.id, u.name]))
  return (r: (typeof rows)[number]) => ({ className: groups.get(r.classGroupId ?? 0), teacherName: users.get(r.teacherId ?? 0) })
}

function form(s: Survey & { questions: SurveyQuestion[] }) {
  assertOpen(s)
  return {
    title: s.title, description: s.description, kind: s.kind, anonymous: s.anonymous, closeAt: s.closeAt,
    publicToLead: s.publicToLead && !s.anonymous, questions: s.questions.map(dto),
  }
}
async function stamp(tx: Tx, s: Survey) {
  if (!s.anonymous) return new Date()
  const campus = s.campusId ? await tx.campus.findUnique({ where: { id: s.campusId }, select: { timezone: true } }) : null
  return startOfZonedDay(new Date(), campus?.timezone)
}
const guestBody = answerBody.extend({
  website: z.string().max(200).optional(), challengeToken: z.string().max(500), challengeAnswer: z.union([z.string(), z.number()]),
  consent: z.boolean().optional(), name: z.string().trim().max(100).optional(), phone: z.string().trim().max(40).optional(),
  email: z.string().trim().max(180).optional(), wechat: z.string().trim().max(80).optional(),
})

/** 仅在明确同意后登记，限制在问卷所属校区，公开响应不返回联系人或客户编号。 */
async function lead(tx: Tx, s: Survey, b: z.infer<typeof guestBody>) {
  if (s.anonymous || !s.publicToLead || !s.campusId || !s.createdById || !(b.name || b.phone || b.email || b.wechat)) return {}
  if (!b.consent) throw badRequest('请先阅读并同意个人信息的使用说明')
  const phone = b.phone || null
  const email = b.email?.toLowerCase() || null
  const wechat = b.wechat || null
  if ((!phone && !email && !wechat) || (phone && !/^\d{6,20}$/.test(phoneKey(phone))) || (email && !z.email().safeParse(email).success)) throw badRequest('请填写联系方式')
  const scope = { campusId: s.campusId, deletedAt: null }
  const found = await tx.customer.findFirst({
    where: { ...scope, OR: [
      ...(phone ? [await phoneMatches(tx, phone, scope, 'asc', 1)] : []), ...(email ? [{ email }, { email: b.email! }] : []), ...(wechat ? [{ wechat }] : []),
    ] }, orderBy: { id: 'asc' }, select: { id: true },
  })
  const content = `来自公开问卷「${s.title}」`
  const pick = (values: readonly string[]) => values.find(v => v === '其他') ?? values.at(-1) ?? '其他'
  const c = found ?? await tx.customer.create({ data: {
    campusId: s.campusId, name: b.name || phone || email || wechat!, phone, email, wechat,
    source: pick(DICTS.customerSources), channelId: s.channelId, note: content,
  } })
  await tx.followUp.create({ data: { customerId: c.id, userId: s.createdById, method: pick(DICTS.followMethods), content } })
  await tx.customer.update({ where: { id: c.id }, data: { lastFollowAt: new Date() } })
  return { guestName: b.name || null, guestPhone: phone, guestEmail: email, guestWechat: wechat, customerId: c.id }
}


export function registerRespond(app: FastifyInstance) {
  const portal = { preHandler: studentOnly }
  const assigned = (studentId: number) => ({ studentId, survey: { deletedAt: null, kind: { in: ['GENERAL', 'EVAL'] }, status: { in: ['OPEN', 'CLOSED'] } } })
  app.get('/portal/list', portal, async req => {
    const rows = await prisma.surveyRecipient.findMany({
      where: assigned(student(req).id), orderBy: { id: 'desc' },
      select: { id: true, respondedAt: true, classGroupId: true, teacherId: true, survey: {
        select: { kind: true, title: true, anonymous: true, openAt: true, closeAt: true, status: true },
      } },
    })
    const label = await labels(rows)
    return rows.map(r => ({ id: r.id, ...label(r), ...r.survey, status: r.respondedAt ? 'DONE' : state(r.survey) }))
  })
  app.get('/portal/:id', portal, async req => {
    const { id } = parse(zIdParam, req.params)
    const r = await prisma.surveyRecipient.findFirst({ where: { id, ...assigned(student(req).id) }, include: { survey: { include: { questions } } } })
    if (!r) throw notFound()
    if (r.respondedAt) throw conflict('这份问卷已经提交')
    return { ...form(r.survey), ...(await labels([r]))(r) }
  })
  app.post('/portal/:id', portal, async req => {
    const { id } = parse(zIdParam, req.params)
    const studentId = student(req).id
    const b = parse(answerBody, req.body)
    const recipient = await prisma.surveyRecipient.findFirst({ where: { id, studentId }, select: { surveyId: true } })
    if (!recipient) throw notFound()
    return prisma.$transaction(async tx => {
      await tx.survey.updateMany({ where: { id: recipient.surveyId, status: 'OPEN' }, data: { status: 'OPEN' } })
      const r = await tx.surveyRecipient.findFirst({ where: { id, ...assigned(studentId) }, include: { survey: { include: { questions } } } })
      if (!r) throw notFound()
      const s = r.survey
      assertOpen(s)
      const answers = checkAnswers(s.questions, b.answers)
      const submittedAt = await stamp(tx, s)
      // 匿名时不能依赖回答表的唯一键；名单条件更新成功才可写入回答。
      const changed = await tx.surveyRecipient.updateMany({ where: { id, studentId, respondedAt: null }, data: { respondedAt: submittedAt } })
      if (!changed.count) throw conflict('这份问卷已经提交')
      await tx.surveyResponse.create({ data: {
        surveyId: s.id, classGroupId: r.classGroupId || null, teacherId: r.teacherId, answers, submittedAt,
        ...(!s.anonymous && { recipientId: id, studentId }),
      } })
      return { thanksText: s.thanksText }
    })
  })

  const tokenParam = z.object({ token: z.string().min(10).max(64) })
  const byToken = (publicToken: string) => ({ publicToken, kind: 'PUBLIC', deletedAt: null })
  app.get('/public/:token', async (req, reply) => {
    const { token } = parse(tokenParam, req.params)
    const s = await prisma.survey.findFirst({ where: byToken(token), include: { questions } })
    if (!s) throw notFound()
    reply.header('Cache-Control', 'no-store')
    return { ...form(s), challenge: newChallenge() }
  })
  app.post('/public/:token', async req => {
    const { token } = parse(tokenParam, req.params)
    rateLimit(`survey:public:${req.ip}`, 30, 60 * 60_000)
    const b = parse(guestBody, req.body)
    if (b.website) throw badRequest('验证失败')
    checkChallenge(b.challengeToken, b.challengeAnswer)
    return prisma.$transaction(async tx => {
      await tx.survey.updateMany({ where: { ...byToken(token), status: 'OPEN' }, data: { status: 'OPEN' } })
      const s = await tx.survey.findFirst({ where: byToken(token), include: { questions } })
      if (!s) throw notFound()
      assertOpen(s)
      const answers = checkAnswers(s.questions, b.answers)
      const contact = await lead(tx, s, b)
      await tx.surveyResponse.create({ data: { surveyId: s.id, answers, submittedAt: await stamp(tx, s), ...contact } })
      return { thanksText: s.thanksText }
    }, { isolationLevel: 'Serializable' })
  })
}
