import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import { pickLang, translate } from '../../i18n'
import { audit } from '../../lib/audit'
import { withLock } from '../../lib/lock'
import { digest, stale } from '../../lib/version-guard'
import { badRequest, conflict, forbidden } from '../../lib/errors'
import { pageArgs, paged, pageQuery, parse, zId, zIdParam } from '../../lib/http'
import { notifyStudent } from '../../lib/notify'
import { prisma } from '../../lib/prisma'
import { assertCampus, campusLimit, hasPerm, staff, staffOnly } from '../../plugins/auth'
import { atomic, config, label, saveSetting, scope } from '../academic/shared'
import { studentFields } from '../academic/registration'
import { campusTz } from '../schedule/service'
import { edit, generate, grading, lockedGrades, log, markBody, presets, review, reviewBody, roster, sections, settingsKey, settingsSchema, transition } from './service'
import { registerTranscripts, requirements } from './transcript'

const teacher = { preHandler: staffOnly }
const gradingKeys = ['scale', 'includeFailed', 'retake'] as const
const gradingVersions = (s: z.infer<typeof settingsSchema>) => Object.fromEntries(gradingKeys.map(k => [k, digest(s[k])]))
const programBody = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,10}$/).nullish(),
  durationYears: zId.max(6).optional(), maxYears: zId.max(50).nullish(), leaveYears: z.number().int().min(0).max(30).optional(),
  countLeave: z.boolean().optional(), minAttendance: z.number().min(0).max(100).nullish(),
  promotionRules: z.array(z.object({ year: zId.max(6), minCredits: z.number().min(0).max(1000), requiredCourseIds: z.array(zId).optional() }))
    .max(6).refine(rows => new Set(rows.map(r => r.year)).size === rows.length).optional(),
  campusId: zId.nullable(), name: z.string().trim().min(1).max(100), nameEn: z.string().trim().max(180).nullish(),
  active: z.boolean().default(true), requirements: z.object({
    totalCredits: z.number().min(0).max(1000).multipleOf(0.5),
    byCategory: z.array(z.object({ category: z.string().trim().min(1).max(60), minCredits: z.number().min(0).max(1000).multipleOf(0.5) })).max(100),
  }),
})
const assignment = z.object({ studentIds: z.array(zId).min(1).max(500), programId: zId.nullish(), academicYear: zId.max(6).nullish() })
  .refine(b => b.programId !== undefined || b.academicYear !== undefined)
const transfer = z.object({ studentId: zId, courseId: zId, credits: z.number().positive().max(1000).multipleOf(0.5),
  note: z.string().trim().max(1000).nullish() })

async function saveProgram(req: FastifyRequest, id?: number) {
  const b = parse(programBody, req.body), me = staff(req)
  assertCampus(me, b.campusId)
  const ids = [...new Set(b.promotionRules?.flatMap(r => r.requiredCourseIds ?? []))]
  const row = await lockedGrades(ids, async tx => {
    if (id) {
      const previous = await tx.program.findFirst({ where: { id, ...scope(me), deletedAt: null } })
      if (!previous) throw forbidden()
      if (previous.campusId !== b.campusId) throw badRequest('学科所属校区不能修改')
      if (previous.code && b.code !== undefined && b.code !== previous.code) {
        // 序列与毕业编号同事务创建，作废或转学科后仍保留。兼容旧版以学科 ID 发号的记录。
        const issued = await tx.registrarSequence.findFirst({ where: { OR: [
          { key: { startsWith: `D:${previous.code}:` } }, { key: { startsWith: `D${id}:` } },
        ] } })
        if (issued || await tx.diplomaNumber.count({ where: { change: { review: { programId: id } } } }))
          throw conflict('已分配毕业编号，不能修改学科代码')
      }
    }
    if (b.campusId) await campusTz(tx, b.campusId)
    const categories = b.requirements.byCategory.map(r => r.category)
    if (new Set(categories).size !== categories.length) throw badRequest('科目类别不能重复')
    const allowed = (await config(tx)).categories
    if (categories.some(c => !allowed.includes(c))) throw badRequest('请选择已有的科目类别')
    if (ids.length && await tx.academicCourse.count({ where: { id: { in: ids }, deletedAt: null, OR: [{ campusId: null }, { campusId: b.campusId }] } }) !== ids.length) throw forbidden()
    const data = { ...b, promotionRules: JSON.stringify(b.promotionRules), requirements: JSON.stringify(b.requirements) }
    return id ? tx.program.update({ where: { id }, data }) : tx.program.create({ data })
  })
  await audit(req, id ? 'update' : 'create', 'Program', row.id)
  return { ...row, promotionRules:JSON.parse(row.promotionRules ?? '[]'), requirements: requirements(row.requirements) }
}

export default async function (app: FastifyInstance) {
  app.addHook('preHandler', async () => {
    if (!RULES.academicEnabled) throw forbidden('学期制教务未开启')
  })
  registerTranscripts(app)
  app.get('/settings', review, async req => {
    const current = await grading(prisma)
    return { ...current, updatedAt: gradingVersions(current), presets, canEdit: !campusLimit(staff(req)) }
  })
  app.put('/settings', review, async req => {
    assertCampus(staff(req), null)
    const { updatedAt, ...patch } = parse(settingsSchema.partial().extend({ updatedAt: z.record(z.string(), z.string()).optional() }), req.body)
    const body = await withLock('setting', async tx => {
      const current = await grading(tx)
      const next = parse(settingsSchema, { ...current, ...patch })
      for (const k of gradingKeys) {
        if (Object.hasOwn(patch, k) && updatedAt?.[k] && updatedAt[k] !== digest(current[k]) && digest(next[k]) !== digest(current[k])) throw stale()
      }
      await saveSetting(tx, settingsKey, next)
      return next
    })
    await audit(req, 'update', 'Setting', settingsKey, patch)
    return { ...body, updatedAt: gradingVersions(body) }
  })
  app.get('/sections', teacher, async req => {
    const { pending } = parse(z.object({ pending: z.literal('1').optional() }), req.query)
    if (pending && !hasPerm(staff(req), 'academic.grade')) throw forbidden()
    return sections(prisma, staff(req), undefined, !!pending)
  })
  app.get('/sections/:id', teacher, async req => roster(prisma, staff(req), parse(zIdParam, req.params).id))
  app.post('/sections/:id/generate', teacher, async req => {
    const { id } = parse(zIdParam, req.params)
    const { versions } = parse(reviewBody, req.body ?? {})
    const { count, skipped, skippedRows } = await lockedGrades(id, tx => generate(tx, staff(req), id, versions))
    await audit(req, 'generate', 'AcademicSection', id, { count, skipped })
    const lang = pickLang(req.headers['accept-language'])
    return { count, skipped, skippedRows: skippedRows.map(r => ({ ...r, reason: translate(r.reason, lang) })) }
  })
  app.put('/grades/:id', teacher, async req => {
    const { id } = parse(zIdParam, req.params), body = parse(markBody, req.body)
    const result = await atomic(tx => edit(tx, staff(req), id, body))
    await audit(req, 'update', 'CourseGrade', id, { reason: body.reason })
    return result
  })
  for (const action of ['submit', 'confirm', 'return'] as const) {
    app.post(`/sections/:id/${action}`, action === 'submit' ? teacher : review, async req => {
      const { id } = parse(zIdParam, req.params), body = parse(reviewBody, req.body ?? {})
      const { count, studentIds, course } = await lockedGrades(id, tx => transition(tx, staff(req), id, action, action === 'submit' ? { versions: body.versions } : body))
      await audit(req, action, 'AcademicSection', id, { count, ...body })
      if (action === 'confirm') {
        for (const studentId of studentIds) {
          if (!RULES.academicEnabled) break
          try { await notifyStudent(studentId, `科目成绩已确认：${course}`, { link: '/portal/academic/grades' }) }
          catch (err) { req.log.warn({ err }, '成绩通知发送失败') }
        }
      }
      return { count }
    })
  }

  app.get('/options', review, async req => {
    const limit = campusLimit(staff(req))
    const filter = { deletedAt: null, ...(limit && { OR: [{ campusId: { in: limit } }, { campusId: null }] }) }
    const [campuses, courses, programs, { categories }] = await Promise.all([
      prisma.campus.findMany({ where: { deletedAt: null, ...(limit && { id: { in: limit } }) }, select: label, orderBy: { sort: 'asc' } }),
      prisma.academicCourse.findMany({ where: { ...filter, active: true }, select: { ...label, code: true, credits: true, campusId: true }, orderBy: { code: 'asc' } }),
      prisma.program.findMany({ where: filter, orderBy: { name: 'asc' } }), config(prisma),
    ])
    return { all: !limit, campuses, courses, categories, programs: programs.map(p => ({ ...p, promotionRules:JSON.parse(p.promotionRules ?? '[]'), requirements: requirements(p.requirements) })) }
  })
  app.post('/programs', review, async req => saveProgram(req))
  app.put('/programs/:id', review, async req => saveProgram(req, parse(zIdParam, req.params).id))
  app.get('/students', review, async req => {
    const q = parse(pageQuery.extend({ campusId: zId.optional(), programId: zId.optional(), q: z.string().trim().max(100).optional() }), req.query)
    const where = { ...scope(staff(req), q.campusId), deletedAt: null, campus: { deletedAt: null }, programId: q.programId,
      ...(q.q && { OR: [{ name: { contains: q.q } }, { studentNo: { contains: q.q } }] }) }
    const [items, total] = await Promise.all([
      prisma.student.findMany({ where, ...pageArgs(q), orderBy: { studentNo: 'asc' }, select: { ...studentFields, campusId: true } }),
      prisma.student.count({ where }),
    ])
    return paged(items, total, q)
  })
  app.post('/assign', review, async req => {
    const { studentIds, programId, academicYear } = parse(assignment, req.body), me = staff(req)
    const result = await atomic(async tx => {
      const program = programId ? await tx.program.findFirst({ where: { id: programId, active: true, deletedAt: null } }) : null
      if (programId && !program) throw forbidden()
      const where = { id: { in: studentIds }, deletedAt: null, campus: { deletedAt: null }, ...scope(me, program?.campusId ?? undefined) }
      const before = await tx.student.findMany({where,select:{id:true,academicYear:true,programId:true,status:true}})
      if (before.some(s => programId !== undefined && s.programId && s.programId !== programId)) throw forbidden('请通过学籍异动办理')
      const result = await tx.student.updateMany({ where, data: { programId, academicYear, registrarVersion: { increment: 1 } } })
      if (academicYear !== undefined) {
        await tx.operationLog.createMany({data:before.map(s=>({action:'yearCorrection',entity:'Student',entityId:String(s.id),userId:me.id,
          detail:JSON.stringify({before:s.academicYear,after:academicYear})}))})
      }
      if (result.count !== new Set(studentIds).size) throw forbidden('部分学员不存在，或不在您的数据范围内')
      return result
    })
    await audit(req, academicYear !== undefined ? 'yearCorrection' : 'assign', 'Program', programId, { studentIds, academicYear })
    return result
  })
  app.post('/transfers', review, async req => {
    const b = parse(transfer, req.body), me = staff(req)
    const grade = await atomic(async tx => {
      const person = await tx.student.findFirst({ where: { id: b.studentId, ...scope(me), deletedAt: null, campus: { deletedAt: null } },
        select: { campusId: true } })
      if (!person || !await tx.academicCourse.count({ where: { id: b.courseId, active: true, deletedAt: null,
        OR: [{ campusId: person.campusId }, { campusId: null }] } })) throw forbidden()
      if (await tx.courseGrade.count({ where: { studentId: b.studentId, courseId: b.courseId, passed: true, status: 'CONFIRMED' } }))
        throw conflict('该科目已取得学分')
      const row = await tx.courseGrade.create({ data: { ...b, kind: 'TRANSFER', passed: true, countsInGpa: false,
        confirmedAt: new Date(), confirmedById: me.id, status: 'CONFIRMED' } })
      await log(tx, me.id, 'CREATE', null, row)
      return row
    })
    await audit(req, 'transfer', 'CourseGrade', grade.id)
    return grade
  })
}
