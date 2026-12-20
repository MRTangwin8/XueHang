import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import { audit } from '../../lib/audit'
import { badRequest, conflict, forbidden } from '../../lib/errors'
import { pageArgs, paged, pageQuery, parse, zId, zIdParam } from '../../lib/http'
import { prisma, type Tx } from '../../lib/prisma'
import { fmtZoned, startOfZonedDay } from '../../lib/time'
import { staff, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import { atomic, label, scope } from '../academic/shared'
import { calculateGpa, type Requirements } from './gpa'
import { grading, reason, review } from './service'

export function requirements(value: string | null): Requirements {
  return value ? JSON.parse(value) : { totalCredits: 0, byCategory: [] }
}

/** 学生查看与签发共用字段白名单，不带出退回理由、修改记录或教职工 ID。 */
export async function snapshot(tx: Tx, studentId: number, me?: StaffPrincipal) {
  const person = await tx.student.findFirst({
    where: { id: studentId, deletedAt: null, campus: { deletedAt: null }, ...(me && scope(me)) },
    select: { ...label, studentNo: true, nameAlt: true, academicYear: true, campus: { select: { ...label, timezone: true } },
      program: { select: { ...label, nameEn: true, requirements: true, deletedAt: true } } },
  })
  if (!person) throw forbidden()
  const { program, campus, ...student } = person
  const today = startOfZonedDay(new Date(), campus.timezone)
  const [rows, pending, rules] = await Promise.all([
    tx.courseGrade.findMany({ where: { studentId, status: 'CONFIRMED' },
      select: { id: true, termId: true, courseId: true, kind: true, score: true, mark: true, credits: true, letter: true,
        gp: true, passed: true, countsInGpa: true, status: true, course: { select: { ...label, code: true, nameEn: true, category: true } },
        section: { select: { term: { select: { ...label, startDate: true } } } } },
      orderBy: [{ section: { term: { startDate: 'desc' } } }, { id: 'desc' }] }),
    tx.courseRegistration.findMany({ where: { studentId, status: 'CONFIRMED', section: {
      classGroup: { deletedAt: null }, term: { deletedAt: null, status: 'ACTIVE', startDate: { lte: today }, endDate: { gte: today } },
      grades: { none: { studentId, status: 'CONFIRMED' } },
    } }, select: { section: { select: { course: { select: { credits: true } } } } } }), grading(tx),
  ])
  const grades = rows.map(({ section, ...g }) => ({ ...g, term: section?.term ?? null }))
  const enrolled = program && !program.deletedAt ? program : null
  const progress = calculateGpa(grades, rules, enrolled ? requirements(enrolled.requirements) : null,
    pending.reduce((sum, r) => sum + r.section.course.credits, 0))
  return { student: { ...student, campus: { id: campus.id, name: campus.name },
    program: enrolled && { id: enrolled.id, name: enrolled.name, nameEn: enrolled.nameEn } }, grades, ...progress }
}

const issueBody = z.object({ studentId: zId, lang: z.enum(['zh-CN', 'ja', 'en']), replacesId: zId.optional() })
const fields = { id: true, serial: true, studentId: true, student: { select: { name: true, studentNo: true } },
  lang: true, issuedAt: true, voidedAt: true, voidReason: true, replacesId: true } as const
const issueScope = (me: StaffPrincipal) => ({ student: { ...scope(me), deletedAt: null, campus: { deletedAt: null } } })

async function issue(me: StaffPrincipal, body: z.infer<typeof issueBody>) {
  // 串行化事务 + 唯一编号约束：并发签发时回滚后重读当年最后一个号码和补发状态。
  for (let attempt = 0; ; attempt++) {
    if (!RULES.academicEnabled) throw forbidden('学期制教务未开启')
    try {
      return await atomic(async tx => {
        const { replacesId, studentId } = body
        if (replacesId) {
          const prior = await tx.transcriptIssue.findFirst({ where: { id: replacesId, studentId, ...issueScope(me) }, select: { voidedAt: true } })
          if (!prior) throw forbidden()
          if (!prior.voidedAt) throw badRequest('请先作废原成绩单再补发')
          if (await tx.transcriptIssue.count({ where: { replacesId } })) throw conflict('该成绩单已补发')
        }
        const data = await snapshot(tx, studentId, me)
        const issuedAt = new Date(), prefix = `T-${fmtZoned(issuedAt, 'YYYY')}-`
        const last = await tx.transcriptIssue.findFirst({ where: { serial: { startsWith: prefix } },
          select: { serial: true }, orderBy: { id: 'desc' } })
        const next = last ? Number(last.serial.slice(prefix.length)) + 1 : 1
        const serial = prefix + String(next).padStart(6, '0')
        const row = await tx.transcriptIssue.create({ data: { ...body, issuedById: me.id, issuedAt, serial,
          snapshot: JSON.stringify(data) }, select: fields })
        return { ...row, snapshot: data }
      })
    } catch (err) {
      if (!['P2034', 'P2002'].includes((err as { code: string }).code)) throw err
      if (attempt >= 3) throw conflict('签发编号冲突，请重试')
    }
  }
}

export function registerTranscripts(app: FastifyInstance) {
  app.get('/portal/grades', { preHandler: studentOnly }, async req => snapshot(prisma, student(req).id))
  app.get('/students/:id', review, async req => snapshot(prisma, parse(zIdParam, req.params).id, staff(req)))
  app.post('/issues', review, async req => {
    const row = await issue(staff(req), parse(issueBody, req.body))
    await audit(req, 'issue', 'TranscriptIssue', row.id, { serial: row.serial, replacesId: row.replacesId })
    return row
  })
  app.get('/issues', review, async req => {
    const q = parse(pageQuery.extend({ studentId: zId.optional(), serial: z.string().trim().max(80).optional(), q: z.string().trim().max(100).optional() }), req.query)
    const access = issueScope(staff(req))
    const where = { ...access, studentId: q.studentId, ...(q.serial && { serial: { contains: q.serial } }),
      ...(q.q && { OR: [{ serial: { contains: q.q } }, { student: { name: { contains: q.q } } }, { student: { studentNo: { contains: q.q } } }] }) }
    const [rows, total] = await Promise.all([
      prisma.transcriptIssue.findMany({ where, select: fields, orderBy: { id: 'desc' }, ...pageArgs(q) }),
      prisma.transcriptIssue.count({ where }),
    ])
    const ids = rows.map(r => r.id)
    const related = rows.length ? await prisma.transcriptIssue.findMany({ where: { ...access, OR: [
      { replacesId: { in: ids } }, { id: { in: rows.flatMap(r => r.replacesId ? [r.replacesId] : []) } },
    ] }, select: { id: true, serial: true, replacesId: true, studentId: true } }) : []
    return paged(rows.map(r => ({ ...r,
      previous: related.find(i => i.studentId === r.studentId && i.id === r.replacesId) ?? null,
      replacement: related.find(i => i.studentId === r.studentId && i.replacesId === r.id) ?? null,
    })), total, q)
  })
  app.get('/issues/:id', review, async req => {
    const row = await prisma.transcriptIssue.findFirst({ where: { ...issueScope(staff(req)), ...parse(zIdParam, req.params) },
      select: { ...fields, snapshot: true } })
    if (!row) throw forbidden()
    return { ...row, snapshot: JSON.parse(row.snapshot) }
  })
  app.post('/issues/:id/void', review, async req => {
    const { id } = parse(zIdParam, req.params), me = staff(req)
    const { reason: voidReason } = parse(z.object({ reason }), req.body)
    const where = { ...issueScope(me), id }
    const changed = await prisma.transcriptIssue.updateMany({ where: { ...where, voidedAt: null },
      data: { voidedById: me.id, voidReason, voidedAt: new Date() } })
    if (!changed.count) {
      if (!await prisma.transcriptIssue.count({ where })) throw forbidden()
      throw conflict('成绩单已作废')
    }
    await audit(req, 'void', 'TranscriptIssue', id, { voidReason })
    return { ok: true }
  })
}
