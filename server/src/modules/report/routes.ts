import type { FastifyInstance } from 'fastify'
import { zVersion, stale } from '../../lib/version-guard'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { parse, pageQuery, pageArgs, paged, zId, zIdParam, zOptStr } from '../../lib/http'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { notifyStudent } from '../../lib/notify'
import { inCampus, perm, staff, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import { alertStudentWhere, canViewLearning } from '../learning/service'
import {
  buildReportSnapshot,
  listInterviewCandidates,
  normalizeLangs,
  parseJsonObj,
  parseLangs,
  pickIncludedInterviews,
  resolveReportPeriod,
  sanitizeComments,
  sanitizeInclude,
  type ReportComments,
  type ReportInclude,
  type ReportSnapshot,
} from './service'

const STAFF_GUARD = perm('teacher.students', 'student.all')
const DATE_INPUT = z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD'), z.coerce.date()])

const createBody = z.object({
  studentId: zId,
  title: z.string().trim().max(120).optional().nullable(),
  fromDate: DATE_INPUT,
  toDate: DATE_INPUT,
  langs: z.union([z.array(z.string()).min(1).max(2), z.string().min(1)]).default(['zh-CN', 'ja']),
  comments: z.unknown().optional(),
  include: z.unknown().optional(),
})

const versionBody = z.object({ updatedAt: zVersion })
const updateBody = versionBody.extend({
  title: z.string().trim().max(120).optional().nullable(),
  fromDate: DATE_INPUT.optional(),
  toDate: DATE_INPUT.optional(),
  langs: z.union([z.array(z.string()).min(1).max(2), z.string().min(1)]).optional(),
  comments: z.unknown().optional(),
  include: z.unknown().optional(),
})

const batchBody = z.object({
  classGroupId: zId,
  title: zOptStr,
  fromDate: DATE_INPUT,
  toDate: DATE_INPUT,
  langs: z.union([z.array(z.string()).min(1).max(2), z.string().min(1)]).default(['zh-CN', 'ja']),
})

const studentAccessSelect = {
  id: true,
  name: true,
  studentNo: true,
  campusId: true,
  salesId: true,
  mainTeacherId: true,
  contractTeacherId: true,
  deletedAt: true,
} as const

function dtoStaff(r: {
  id: number
  studentId: number
  campusId: number
  title: string | null
  fromDate: Date
  toDate: Date
  langs: string
  data: string | null
  comments: string | null
  include: string | null
  status: string
  publishedAt: Date | null
  publishedById: number | null
  createdById: number
  createdAt: Date
  updatedAt: Date
  student?: { id: number; name: string; studentNo: string; campus?: { id: number; name: string } | null }
}) {
  return {
    id: r.id,
    studentId: r.studentId,
    campusId: r.campusId,
    title: r.title,
    fromDate: r.fromDate,
    toDate: r.toDate,
    langs: parseLangs(r.langs),
    data: parseJsonObj<ReportSnapshot | null>(r.data, null),
    comments: parseJsonObj<ReportComments>(r.comments, {}),
    include: parseJsonObj<ReportInclude>(r.include, { interviewIds: [] }),
    status: r.status,
    publishedAt: r.publishedAt,
    publishedById: r.publishedById,
    createdById: r.createdById,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    student: r.student,
  }
}

async function loadStaffReport(me: StaffPrincipal, id: number) {
  const r = await prisma.learningReport.findFirst({
    where: { id, deletedAt: null },
    include: { student: { select: { ...studentAccessSelect, campus: { select: { id: true, name: true } } } } },
  })
  if (!r || r.student.deletedAt || !canViewLearning(me, r.student)) throw notFound('学习报告不存在或无权查看')
  return r
}

function summary<T extends { data: string | null; langs: string }>({ data, ...row }: T) {
  const snap = parseJsonObj<ReportSnapshot | null>(data, null)
  return { ...row, from: snap?.from, to: snap?.to, langs: parseLangs(row.langs) }
}

export default async function (app: FastifyInstance) {
  // ---------------- 学生端（/api/report/portal/*，由 auth.ts 的 reports 开关控制） ----------------
  app.get('/portal/list', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const rows = await prisma.learningReport.findMany({
      where: { studentId: me.id, status: 'PUBLISHED', deletedAt: null },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      select: { id: true, title: true, fromDate: true, toDate: true, langs: true, data: true, publishedAt: true, updatedAt: true },
    })
    return rows.map(summary)
  })

  app.get('/portal/:id', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const { id } = parse(zIdParam, req.params)
    const r = await prisma.learningReport.findFirst({
      where: { id, studentId: me.id, status: 'PUBLISHED', deletedAt: null },
      select: { id: true, title: true, fromDate: true, toDate: true, langs: true, data: true, comments: true, publishedAt: true },
    })
    if (!r) throw notFound('学习报告不存在')
    return {
      id: r.id,
      title: r.title,
      fromDate: r.fromDate,
      toDate: r.toDate,
      langs: parseLangs(r.langs),
      data: parseJsonObj<ReportSnapshot | null>(r.data, null),
      comments: parseJsonObj<ReportComments>(r.comments, {}),
      publishedAt: r.publishedAt,
    }
  })

  // ---------------- 教职工端 ----------------
  app.get('/classes', { preHandler: STAFF_GUARD }, async (req) => {
    const me = staff(req)
    const stWhere = alertStudentWhere(me)
    if (!stWhere) return []
    const { q } = parse(z.object({ q: z.string().trim().max(120).optional() }), req.query)
    const groups = await prisma.classGroup.findMany({
      where: {
        deletedAt: null,
        ...(q && { AND: [{ OR: [{ name: { contains: q } }, { campus: { name: { contains: q } } }] }] }),
        OR: [
          { teacherId: me.id },
          { memberships: { some: { student: stWhere } } },
        ],
      },
      orderBy: { id: 'desc' },
      select: {
        id: true,
        name: true,
        status: true,
        campusId: true,
        campus: { select: { name: true } },
        _count: { select: { students: true } },
      },
      take: 200,
    })
    return groups.map((g) => ({
      id: g.id,
      name: g.name,
      status: g.status,
      campusId: g.campusId,
      campusName: g.campus.name,
      studentCount: g._count.students,
    }))
  })

  app.get('/', { preHandler: STAFF_GUARD }, async (req) => {
    const me = staff(req)
    const q = parse(pageQuery.extend({
      studentId: z.coerce.number().int().positive().optional(),
      status: z.enum(['DRAFT', 'PUBLISHED']).optional(),
      campusId: z.coerce.number().int().positive().optional(),
    }), req.query)
    const stWhere = alertStudentWhere(me)
    if (!stWhere) return paged([], 0, q)
    if (q.studentId) {
      const s = await prisma.student.findFirst({ where: { id: q.studentId, deletedAt: null }, select: studentAccessSelect })
      if (!s || !canViewLearning(me, s)) throw forbidden('无权查看该学员的学习报告')
    }
    const where = {
      deletedAt: null,
      student: stWhere,
      ...(q.studentId ? { studentId: q.studentId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.campusId ? { campusId: q.campusId } : {}),
    }
    const [rows, total] = await Promise.all([
      prisma.learningReport.findMany({
        where,
        ...pageArgs(q),
        orderBy: [{ id: 'desc' }],
        select: {
          id: true,
          studentId: true,
          campusId: true,
          title: true,
          fromDate: true,
          toDate: true,
          langs: true, data: true,
          status: true,
          publishedAt: true,
          createdById: true,
          createdAt: true,
          updatedAt: true,
          student: { select: { id: true, name: true, studentNo: true, campus: { select: { id: true, name: true } } } },
        },
      }),
      prisma.learningReport.count({ where }),
    ])
    return paged(rows.map(summary), total, q)
  })

  async function batchMembers(me: StaffPrincipal, b: z.infer<typeof batchBody>) {
    const g = await prisma.classGroup.findFirst({
      where: { id: b.classGroupId, deletedAt: null },
      select: {
        id: true,
        name: true,
        campusId: true,
        teacherId: true,
        memberships: { select: { startAt: true, endAt: true, student: { select: studentAccessSelect } } },
      },
    })
    if (!g) throw notFound('班课不存在')
    const { rangeStart, rangeEndExcl } = await resolveReportPeriod(g.campusId, b.fromDate, b.toDate)
    const activeStudents = [...new Map(g.memberships.filter(p => !p.student.deletedAt && p.startAt < rangeEndExcl && (!p.endAt || p.endAt > rangeStart)).map(p => [p.student.id, p.student])).values()]
    const anyAllowed = activeStudents.some((s) => canViewLearning(me, s))
    if (g.teacherId !== me.id && !inCampus(me, g.campusId) && !anyAllowed) {
      throw notFound('班课不存在或无权操作')
    }
    return { g, activeStudents }
  }

  app.get('/batch/count', { preHandler: STAFF_GUARD }, async req => {
    const me = staff(req)
    const { activeStudents } = await batchMembers(me, parse(batchBody, req.query))
    return { count: activeStudents.filter(s => canViewLearning(me, s)).length }
  })

  app.post('/batch', { preHandler: STAFF_GUARD }, async (req) => {
    const me = staff(req)
    const b = parse(batchBody, req.body)
    const langs = normalizeLangs(b.langs)
    const { g, activeStudents } = await batchMembers(me, b)
    const created: { id: number; studentId: number; name: string; studentNo: string }[] = []
    const skipped: { studentId: number; name?: string; studentNo?: string; reason: string }[] = []
    for (const s of activeStudents) {
      if (!canViewLearning(me, s)) {
        const showMeta = g.teacherId === me.id || inCampus(me, s.campusId)
        skipped.push(
          showMeta
            ? { studentId: s.id, name: s.name, studentNo: s.studentNo, reason: '无权为该学员生成学习报告' }
            : { studentId: s.id, reason: '无权为该学员生成学习报告' },
        )
        continue
      }
      const { snapshot, fromDate, toDate, include } = await buildReportSnapshot(s.id, b.fromDate, b.toDate, [])
      const row = await prisma.learningReport.create({
        data: {
          studentId: s.id,
          campusId: s.campusId,
          title: b.title || null,
          fromDate,
          toDate,
          langs: langs.join(','),
          data: JSON.stringify(snapshot),
          comments: JSON.stringify({}),
          include: JSON.stringify(include),
          status: 'DRAFT',
          createdById: me.id,
        },
        select: { id: true, studentId: true },
      })
      created.push({ id: row.id, studentId: s.id, name: s.name, studentNo: s.studentNo })
    }
    await audit(req, 'batch_create', 'LearningReport', g.id, { created: created.length, skipped: skipped.length })
    return { created, skipped, createdCount: created.length, skippedCount: skipped.length }
  })

  app.post('/', { preHandler: STAFF_GUARD }, async (req) => {
    const me = staff(req)
    const b = parse(createBody, req.body)
    const st = await prisma.student.findFirst({ where: { id: b.studentId, deletedAt: null }, select: studentAccessSelect })
    if (!st) throw notFound('学员不存在')
    if (!canViewLearning(me, st)) throw forbidden('无权为该学员生成学习报告')

    const langs = normalizeLangs(b.langs)
    const comments = sanitizeComments(b.comments)
    const reqInclude = sanitizeInclude(b.include)
    const { snapshot, fromDate, toDate, include } = await buildReportSnapshot(st.id, b.fromDate, b.toDate, reqInclude.interviewIds)

    const row = await prisma.learningReport.create({
      data: {
        studentId: st.id,
        campusId: st.campusId,
        title: b.title?.trim() || null,
        fromDate,
        toDate,
        langs: langs.join(','),
        data: JSON.stringify(snapshot),
        comments: JSON.stringify(comments),
        include: JSON.stringify(include),
        status: 'DRAFT',
        createdById: me.id,
      },
      include: { student: { select: { id: true, name: true, studentNo: true, campus: { select: { id: true, name: true } } } } },
    })
    await audit(req, 'create', 'LearningReport', row.id, { studentId: st.id, from: snapshot.from, to: snapshot.to })
    const period = await resolveReportPeriod(st.campusId, snapshot.from, snapshot.to)
    const interviewCandidates = await listInterviewCandidates(st.id, period.rangeStart, period.rangeEndExcl)
    return { ...dtoStaff(row), interviewCandidates }
  })

  app.get('/:id', { preHandler: STAFF_GUARD }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const r = await loadStaffReport(me, id)
    const dto = dtoStaff(r)
    // 草稿态提供期间内面谈「下一步行动」候选项（绝不含内部备注 content）
    const period = await resolveReportPeriod(r.campusId, r.fromDate, r.toDate)
    const interviewCandidates = r.status === 'DRAFT'
      ? await listInterviewCandidates(r.studentId, period.rangeStart, period.rangeEndExcl)
      : (dto.data?.interviews ?? [])
    return { ...dto, interviewCandidates }
  })

  app.put('/:id', { preHandler: STAFF_GUARD }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(updateBody, req.body)
    const r = await loadStaffReport(me, id)
    if (b.updatedAt && Date.parse(b.updatedAt) !== +r.updatedAt) throw stale()
    if (r.status === 'PUBLISHED') throw badRequest('已发布的报告已冻结，请先撤回后再修改')

    const nextLangs = b.langs !== undefined ? normalizeLangs(b.langs) : parseLangs(r.langs)
    const nextComments = b.comments !== undefined ? sanitizeComments(b.comments) : parseJsonObj<ReportComments>(r.comments, {})
    const curInclude = parseJsonObj<ReportInclude>(r.include, { interviewIds: [] })
    const reqInclude = b.include !== undefined ? sanitizeInclude(b.include) : curInclude
    const requested = await resolveReportPeriod(r.campusId, b.fromDate ?? r.fromDate, b.toDate ?? r.toDate)
    const previous = await resolveReportPeriod(r.campusId, r.fromDate, r.toDate)
    const periodChanged = requested.fromStr !== previous.fromStr || requested.toStr !== previous.toStr

    let nextFrom = r.fromDate
    let nextTo = r.toDate
    let nextData = parseJsonObj<ReportSnapshot | null>(r.data, null)
    let nextInclude = reqInclude

    if (periodChanged || !nextData) {
      const built = await buildReportSnapshot(r.studentId, b.fromDate ?? r.fromDate, b.toDate ?? r.toDate, reqInclude.interviewIds)
      nextFrom = built.fromDate
      nextTo = built.toDate
      nextData = built.snapshot
      nextInclude = built.include
    } else if (b.include !== undefined) {
      const picked = await pickIncludedInterviews(r.studentId, previous.rangeStart, previous.rangeEndExcl, reqInclude.interviewIds)
      nextInclude = { interviewIds: picked.ids }
      nextData = { ...nextData, interviews: picked.items }
    }

    const savedAt = new Date(Math.max(Date.now(), +r.updatedAt + 1))
    const updated = await prisma.learningReport.updateMany({
      where: { id, deletedAt: null, status: 'DRAFT', updatedAt: r.updatedAt },
      data: {
        updatedAt: savedAt,
        ...(b.title !== undefined ? { title: b.title?.trim() || null } : {}),
        fromDate: nextFrom,
        toDate: nextTo,
        langs: nextLangs.join(','),
        data: JSON.stringify(nextData),
        comments: JSON.stringify(nextComments),
        include: JSON.stringify(nextInclude),
      },
    })
    if (!updated.count) throw stale()
    await audit(req, 'update', 'LearningReport', id)
    const fresh = await loadStaffReport(me, id)
    if (+fresh.updatedAt !== +savedAt) throw stale()
    const period = await resolveReportPeriod(fresh.campusId, fresh.fromDate, fresh.toDate)
    const interviewCandidates = await listInterviewCandidates(fresh.studentId, period.rangeStart, period.rangeEndExcl)
    return { ...dtoStaff(fresh), interviewCandidates }
  })

  app.post('/:id/refresh', { preHandler: STAFF_GUARD }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const r = await loadStaffReport(me, id)
    const { updatedAt } = parse(versionBody, req.body ?? {})
    if (updatedAt && Date.parse(updatedAt) !== +r.updatedAt) throw stale()
    if (r.status === 'PUBLISHED') throw badRequest('已发布的报告已冻结，请先撤回后再重新统计')

    const curInclude = parseJsonObj<ReportInclude>(r.include, { interviewIds: [] })
    const built = await buildReportSnapshot(r.studentId, r.fromDate, r.toDate, curInclude.interviewIds)
    const updated = await prisma.learningReport.updateMany({
      where: { id, deletedAt: null, status: 'DRAFT', updatedAt: r.updatedAt },
      data: {
        fromDate: built.fromDate,
        toDate: built.toDate,
        data: JSON.stringify(built.snapshot),
        include: JSON.stringify(built.include),
      },
    })
    if (!updated.count) throw stale()
    await audit(req, 'refresh', 'LearningReport', id)
    const fresh = await loadStaffReport(me, id)
    const period = await resolveReportPeriod(fresh.campusId, fresh.fromDate, fresh.toDate)
    const interviewCandidates = await listInterviewCandidates(fresh.studentId, period.rangeStart, period.rangeEndExcl)
    return { ...dtoStaff(fresh), interviewCandidates }
  })

  app.post('/:id/publish', { preHandler: STAFF_GUARD }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const r = await loadStaffReport(me, id)
    const { updatedAt } = parse(versionBody, req.body ?? {})
    if (updatedAt && Date.parse(updatedAt) !== +r.updatedAt) throw stale()
    if (r.status === 'PUBLISHED') throw badRequest('该学习报告已发布')
    const now = new Date()
    const updated = await prisma.learningReport.updateMany({
      where: { id, deletedAt: null, status: 'DRAFT', updatedAt: r.updatedAt },
      data: { status: 'PUBLISHED', publishedAt: now, publishedById: me.id },
    })
    if (!updated.count) throw stale()
    const snap = parseJsonObj<ReportSnapshot | null>(r.data, null)
    const label = r.title || (snap ? `${snap.from} – ${snap.to}` : '')
    await notifyStudent(r.studentId, `新的学习报告已发布${label ? `：${label}` : ''}`, { link: `/portal/reports/${id}` })
    await audit(req, 'publish', 'LearningReport', id)
    const fresh = await loadStaffReport(me, id)
    return { ...dtoStaff(fresh), interviewCandidates: dtoStaff(fresh).data?.interviews ?? [] }
  })

  app.post('/:id/unpublish', { preHandler: STAFF_GUARD }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const r = await loadStaffReport(me, id)
    const { updatedAt } = parse(versionBody, req.body ?? {})
    if (updatedAt && Date.parse(updatedAt) !== +r.updatedAt) throw stale()
    if (r.status !== 'PUBLISHED') throw badRequest('只有已发布的报告才能撤回')
    const updated = await prisma.learningReport.updateMany({
      where: { id, deletedAt: null, status: 'PUBLISHED', updatedAt: r.updatedAt },
      data: { status: 'DRAFT', publishedAt: null, publishedById: null },
    })
    if (!updated.count) throw stale()
    await audit(req, 'unpublish', 'LearningReport', id)
    const fresh = await loadStaffReport(me, id)
    const period = await resolveReportPeriod(fresh.campusId, fresh.fromDate, fresh.toDate)
    const interviewCandidates = await listInterviewCandidates(fresh.studentId, period.rangeStart, period.rangeEndExcl)
    return { ...dtoStaff(fresh), interviewCandidates }
  })

  app.delete('/:id', { preHandler: STAFF_GUARD }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const r = await loadStaffReport(me, id)
    if (r.status === 'PUBLISHED') throw badRequest('已发布的报告不能删除，请先撤回')
    const { updatedAt } = parse(versionBody, req.query)
    const updated = await prisma.learningReport.updateMany({
      where: { id, deletedAt: null, status: 'DRAFT', updatedAt: updatedAt ?? r.updatedAt },
      data: { deletedAt: new Date() },
    })
    if (!updated.count) throw stale()
    await audit(req, 'delete', 'LearningReport', id)
    return { ok: true }
  })
}
