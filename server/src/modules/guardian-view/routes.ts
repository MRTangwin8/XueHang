import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import { pickLang } from '../../i18n'
import { prisma } from '../../lib/prisma'
import { forbidden, notFound } from '../../lib/errors'
import { reservePublicLink } from '../../lib/rateLimit'
import { fmtZoned } from '../../lib/time'
import { parseScores } from '../../lib/educonfig'
import { readSubjects } from '../grades/service'
import { dateOnly } from '../learning/residence'
import { confirmedMonths } from '../residence/month'
import { periods } from '../../lib/membership'
import { parseJsonObj, parseLangs, sanitizeComments, type ReportSnapshot } from '../report/service'
import { active, digest, visibility } from '../guardian/service'

const safe = (value: unknown) => typeof value === 'string' ? value.replace(/(?:https?:\/\/|\/uploads\/|www\.)\S*/gi, '…') : ''
const numeric = (value: unknown) => typeof value === 'number' ? value : null
export default async function(app: FastifyInstance) {
  app.post('/', { bodyLimit: 4096 }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Robots-Tag', 'noindex')
    if (!RULES.guardianEnabled) throw forbidden('该功能暂未开放')
    const release = reservePublicLink(req.ip)
    const input = z.object({ token: z.string().min(1).max(256) }).safeParse(req.body)
    const invalid = () => notFound('链接无效或已过期，请重新申请')
    if (!input.success) throw invalid()
    const tokenHash = digest(input.data.token)
    const data = await prisma.$transaction(async tx => {
      const now = new Date()
      const where = { tokenHash, revokedAt: null, expiresAt: { gt: now }, contact: { status: 'ACTIVE', student: active } }
      if (!(await tx.guardianLink.updateMany({ where, data: { lastViewedAt: now, viewCount: { increment: 1 } } })).count) throw invalid()
      const { id: linkId, contact: c } = await tx.guardianLink.findUniqueOrThrow({
        where: { tokenHash }, select: {
          id: true,
          contact: {
            select: {
              language: true, student: {
                select: {
                  id: true, name: true, enrolledAt: true, birthday: true, privacy: true, campus: { select: { timezone: true } }
                }
              }
            }
          }
        }
      })
      const s = c.student, studentId = s.id, tz = s.campus.timezone, v = visibility(s, now)
      const links = await periods(tx, { studentIds: [studentId], from: now, to: new Date(+now + 1) })
      const classes = await tx.classGroup.findMany({ where: { id: { in: links.map(p => p.classGroupId) }, deletedAt: null, status: 'ACTIVE' }, select: { name: true } })
      const months = v.attendance ? (await confirmedMonths(s, tz, fmtZoned(now, 'YYYY-MM', tz), 3, now, tx)).months : undefined
      const grades = v.grades ? (await tx.assessmentScore.findMany({ where: { studentId, assessment: { published: true, deletedAt: null } }, select: { total: true, absent: true, scores: true, assessment: { select: { name: true, examDate: true, subjects: true } } }, orderBy: { assessment: { examDate: 'desc' } } })).map(g => {
        const scores = parseScores(g.scores)
        return {
          name: safe(g.assessment.name), date: fmtZoned(g.assessment.examDate, 'YYYY-MM-DD'), total: g.total, absent: g.absent,
          subjects: readSubjects(g.assessment.subjects).subjects.map(a => ({ name: safe(a.name), score: numeric(scores[a.key]), max: numeric(a.max) }))
        }
      }) : undefined
      const reports = v.reports ? (await tx.learningReport.findMany({ where: { studentId, status: 'PUBLISHED', deletedAt: null }, orderBy: { publishedAt: 'desc' }, select: { title: true, langs: true, comments: true, data: true, fromDate: true, toDate: true } })).map(r => {
        const langs = parseLangs(r.langs), preferred = pickLang(c.language), lang = langs.includes(preferred) ? preferred : langs[0]!
        const comments = sanitizeComments(parseJsonObj(r.comments, {})), snap = parseJsonObj<Partial<ReportSnapshot>>(r.data, {})
        // 仅投影已发布报告中的总评、目标和汇总数；不下发整个快照或分项评语。
        return {
          title: safe(r.title), from: fmtZoned(r.fromDate, 'YYYY-MM-DD', tz), to: fmtZoned(r.toDate, 'YYYY-MM-DD', tz), lang,
          summary: safe(comments.summary?.[lang] || comments.summary?.[langs[0]!]), nextGoal: safe(comments.nextGoal?.[lang] || comments.nextGoal?.[langs[0]!]),
          rate: numeric(snap?.attendance?.rate), submitted: numeric(snap?.homework?.submitted), due: numeric(snap?.homework?.due), quizRate: numeric(snap?.quiz?.avgRate)
        }
      }) : undefined
      const expiresAt = v.residence ? dateOnly((await tx.residenceInfo.findUnique({ where: { studentId }, select: { expiresAt: true } }))?.expiresAt) : undefined
      if (!RULES.guardianEnabled) throw forbidden()
      await tx.operationLog.create({ data: { action: 'view', entity: 'GuardianLink', entityId: String(linkId), ip: req.ip } })
      return { name: safe(s.name), classes: classes.map(g => safe(g.name)), language: c.language, attendance: months, grades, reports, expiresAt }
    })
    release()
    return data
  })
}
