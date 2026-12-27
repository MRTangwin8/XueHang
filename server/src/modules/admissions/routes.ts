import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Prisma } from '../../generated/prisma/client'
import { prisma, type Tx } from '../../lib/prisma'
import { badRequest, conflict, forbidden } from '../../lib/errors'
import { pageArgs, pageQuery, paged, parse, zId, zIdParam } from '../../lib/http'
import { campusLimit, hasPerm, inCampus, perm, staff, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import { atomic } from '../academic/shared'
import { normalizeUni } from '../students/service'

const advisor = { preHandler: perm('teacher.students', 'student.all') }
const listLimit = 500
const guideScanLimit = 10_000
const year = z.number().int().min(2000).max(2100)
const text = z.string().trim().min(1).max(100)
const date = z.iso.date()
const guideBody = z.object({
  university: text, faculty: text, department: z.string().trim().max(100), round: text, year,
  url: z.url({ protocol: /^https?$/ }).max(1500).nullable(), conditions: z.string().trim().max(5000),
  materials: z.array(text).max(50).refine(a => new Set(a).size === a.length),
  opens: date, deadline: date, exam: date.nullable(), interview: date.nullable(), result: date.nullable(),
  archived: z.boolean(), version: z.number().int().nonnegative(),
}).refine(b => b.opens <= b.deadline && (!b.result || [b.deadline,b.exam,b.interview].every(d => !d || d <= b.result!)))
const targetBody = z.object({
  guideId: zId, guideVersion: zId, version: z.number().int().nonnegative(), tier: z.enum(['REACH','MATCH','SAFE']),
  status: z.enum(['PREPARING','SUBMITTED','ACCEPTED','EXAM','PASSED','FAILED','WITHDRAWN']),
  completed: z.array(text).max(50), feedback: z.string().trim().max(3000), internal: z.string().trim().max(3000),
})
const stale = () => conflict('记录已变化，请刷新后重试')
const person = { id: true, name: true, studentNo: true, campusId: true } as const
function scope(me: StaffPrincipal): Prisma.StudentWhereInput {
  const campuses = campusLimit(me)
  return { deletedAt: null, campus: { deletedAt: null }, OR: [
    ...(hasPerm(me,'student.all') ? [campuses ? { campusId: { in: campuses } } : { id: { gt: 0 } }] : []),
    ...(hasPerm(me,'teacher.students') ? [{ mainTeacherId: me.id }, { contractTeacherId: me.id }] : []),
  ] }
}
async function targets(tx: Tx, studentId: number, me?: StaffPrincipal) {
  const s = await tx.student.findFirst({ where: { ...(me ? scope(me) : { deletedAt: null, campus: { deletedAt: null } }), id: studentId }, select: person })
  if (!s) throw forbidden()
  const rows = await tx.admissionTarget.findMany({ where: { studentId }, orderBy: { guide: { deadline: 'asc' } },
    select: { id: true, tier: true, status: true, version: true, completed: true, feedback: true, internal: !!me, guide: true } })
  return rows.map(({guide,completed,...r}) => {
    const materials: string[] = JSON.parse(guide.materials)
    const done = new Set<string>(JSON.parse(completed))
    return { ...r, guide: { ...guide, materials }, completed: materials.filter(m => done.has(m)) }
  })
}

export default async function (app: FastifyInstance) {
  app.get('/portal/targets', { preHandler: studentOnly }, req => targets(prisma, student(req).id))
  app.get('/guides', advisor, async req => {
    const q = parse(z.object({ q: z.string().max(100).optional(), archived: z.enum(['0','1']).optional(), year: z.coerce.number().int().optional() }), req.query)
    const manage = hasPerm(staff(req),'student.all') && !campusLimit(staff(req))
    const where = { year: q.year, archived: q.archived == null ? undefined : q.archived === '1' }
    const orderBy: Prisma.AdmissionGuideOrderByWithRelationInput[] = [{ year: 'desc' }, { deadline: 'asc' }, { id: 'desc' }]
    const search = normalizeUni(q.q ?? '')
    const ids: number[] = []
    // 简繁及日本新旧字体匹配只读取名称列，匹配后再取最多 500 条完整要项。
    let cursor: number | undefined
    let scanned = 0
    while (search && ids.length < listLimit && scanned < guideScanLimit) {
      const batch = await prisma.admissionGuide.findMany({ where, orderBy, take: Math.min(listLimit, guideScanLimit - scanned),
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        select: { id: true, university: true, faculty: true, department: true, round: true } })
      scanned += batch.length
      for (const g of batch) {
        if (normalizeUni(g.university + g.faculty + g.department + g.round).includes(search)) ids.push(g.id)
        if (ids.length === listLimit) break
      }
      if (batch.length < listLimit) break
      cursor = batch[batch.length - 1].id
    }
    const rows = await prisma.admissionGuide.findMany({ take: listLimit, where: { ...where, ...(search && { id: { in: ids } }) },
      include: { _count: { select: { targets: true } } }, orderBy })
    return rows.map(({_count,...g}) => ({ ...g, used: manage && _count.targets > 0, materials: JSON.parse(g.materials) }))
  })
  app.put('/guides/:id', { preHandler: perm('student.all') }, async req => {
    const me = staff(req)
    // 募集目录全校共享，限全校区教务维护。
    if (campusLimit(me)) throw forbidden()
    const { id } = parse(z.object({ id: z.coerce.number().int().nonnegative() }), req.params)
    const { version, materials, ...fields } = parse(guideBody, req.body)
    const data = { ...fields, materials: JSON.stringify(materials) }
    return atomic(async tx => {
      if (!!id !== !!version) throw stale()
      if (id && !(await tx.admissionGuide.updateMany({ where: { id, version }, data: { version: { increment: 0 } } })).count) throw stale()
      const key = { university: data.university, year: data.year, faculty: data.faculty, department: data.department, round: data.round }
      if (await tx.admissionGuide.count({ where: { ...key, id: { not: id } } })) throw conflict('数据重复（唯一字段已存在）')
      if (id) {
        const used = await tx.admissionTarget.count({ where: { guideId: id } })
        const updated = await tx.admissionGuide.updateMany({ where: { id, version, ...(used ? key : {}) }, data: { ...data, version: { increment: 1 } } })
        if (!updated.count) throw stale()
      }
      const saved = id || (await tx.admissionGuide.create({ data })).id
      await tx.operationLog.create({ data: { userId: me.id, entity: 'AdmissionGuide', entityId: String(saved), action: id ? 'update' : 'create', detail: JSON.stringify({version:version+1}) } })
      return { id: saved }
    })
  })
  app.get('/students/:id', advisor, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const s = await prisma.student.findFirst({ where: { ...scope(me), id }, select: { ...person,
      exams: { select: { examType: true, examDate: true, level: true, score: true, scores: true }, orderBy: { examDate: 'desc' } },
      admissions: { select: { university: true, faculty: true, admittedAt: true } },
    } })
    if (!s) throw forbidden()
    const manage = hasPerm(me,'document.manage')
    const interviewRecords = hasPerm(me,'interview.manage') && inCampus(me,s.campusId) ? await prisma.interviewRecord.findMany({
      where: { studentId: id }, select: { heldAt: true, kind: true, guidance: true, nextAction: true }, orderBy: { heldAt: 'desc' }, take: 5,
    }) : []
    const documents = (manage && inCampus(me,s.campusId)) || hasPerm(me,'document.review') ? await prisma.documentRequest.findMany({
      where: { studentId: id, deletedAt: null, ...(!(manage && inCampus(me,s.campusId)) && { assignedTeacherId: me.id }) },
      select: { title: true, status: true, submittedAt: true }, orderBy: { submittedAt: 'desc' }, take: 10,
    }) : []
    return { ...s, documents, interviewRecords, targets: await targets(prisma,id,me) }
  })
  app.put('/students/:id', advisor, async req => {
    const me = staff(req), { id: studentId } = parse(zIdParam, req.params)
    const { guideId, guideVersion, version, completed, ...fields } = parse(targetBody, req.body)
    return atomic(async tx => {
      const locked = await tx.admissionGuide.updateMany({ where: { id: guideId, version: guideVersion }, data: { version: { increment: 0 } } })
      if (!await tx.student.count({ where: { ...scope(me), id: studentId } })) throw forbidden()
      if (!locked.count) throw stale()
      const guide = await tx.admissionGuide.findFirst({ where: { id: guideId, version: guideVersion } })
      if (!guide || (!version && guide.archived)) throw stale()
      const items: string[] = JSON.parse(guide.materials)
      if (completed.some(m => !items.includes(m)) || new Set(completed).size !== completed.length) throw badRequest('参数错误')
      const data = { ...fields, completed: JSON.stringify(completed) }
      const key = { studentId, guideId }
      const old = await tx.admissionTarget.findUnique({ where: { studentId_guideId: key } })
      if ((old?.version ?? 0) !== version) throw stale()
      if (old && !(await tx.admissionTarget.updateMany({ where: { ...key, version }, data: { ...data, version: { increment: 1 } } })).count) throw stale()
      const id = old?.id ?? (await tx.admissionTarget.create({ data: { ...key, ...data } })).id
      await tx.operationLog.create({ data: { userId: me.id, entity: 'AdmissionTarget', entityId: String(id), action: old ? 'update' : 'create',
        detail: JSON.stringify({ ...key, before: old?.status, status: data.status, version: version + 1 }) } })
      return { id }
    })
  })
  const filters = pageQuery.extend({ academicYear: z.coerce.number().int().positive().optional(), status: z.string().trim().min(1).max(30).default('ENROLLED') })
  const within = (me: StaffPrincipal, q: z.infer<typeof filters>) => ({ ...scope(me), academicYear: q.academicYear, status: q.status === 'ALL' ? undefined : q.status })
  app.get('/choices', advisor, async req => {
    const q = parse(filters.extend({ q: z.string().trim().max(100).optional() }), req.query)
    const search = { contains: q.q ?? '' }
    return prisma.student.findMany({ where: { ...within(staff(req), q), AND: [{ OR: [{ name: search }, { studentNo: search }] }] },
      select: { ...person, _count: { select: { targets: true } } }, orderBy: { studentNo: 'asc' }, take: listLimit })
  })
  app.get('/report', advisor, async req => {
    const q = parse(filters.extend({ year: z.coerce.number().int().optional(), teacher: zId.optional(), university: text.optional(), faculty: text.optional(),
      month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), day: date.optional(), order: z.enum(['asc', 'desc']).optional() }), req.query)
    const rows = await prisma.admissionTarget.findMany({ where: { student: within(staff(req), q) }, orderBy: [{ student: { studentNo: 'asc' } }, { id: 'desc' }],
      select: { status: true, student: { select: { ...person, mainTeacher: { select: { id: true, name: true } } } },
        guide: { select: { year: true, university: true, faculty: true, department: true, round: true, opens: true, deadline: true, exam: true, interview: true, result: true } } } })
    const teachers = new Map<number, string>(), years = new Set<number>(), universities = new Set<string>(), faculties = new Set<string>()
    const people = new Set<number>(), counts: Record<string, number> = {}
    type Row = typeof rows[number]
    const details: { s: Row['student']; guide: Row['guide']; status: string; date?: string; key?: string }[] = []
    for (const { student: s, guide, status } of rows) {
      years.add(guide.year)
      universities.add(guide.university)
      if (!q.university || q.university === guide.university) faculties.add(guide.faculty)
      if (s.mainTeacher) teachers.set(s.mainTeacher.id, s.mainTeacher.name)
      if (q.teacher && s.mainTeacher?.id !== q.teacher || q.year && guide.year !== q.year || q.university && guide.university !== q.university || q.faculty && guide.faculty !== q.faculty) continue
      if (!q.month) {
        if (status === 'PASSED') { people.add(s.id); details.push({ s, guide, status }) }
      } else if (status !== 'WITHDRAWN') {
        for (const key of ['opens', 'deadline', 'exam', 'interview', 'result'] as const) {
          const date = guide[key]
          if (!date?.startsWith(q.month)) continue
          counts[date] = (counts[date] ?? 0) + 1
          if (!q.day || q.day === date) details.push({ s, guide, status, date, key })
        }
      }
    }
    if (q.month) details.sort((a, b) => a.date!.localeCompare(b.date!) * (q.order === 'desc' ? -1 : 1))
    const { skip, take } = pageArgs(q)
    return { ...paged(details.slice(skip, skip + take), details.length, q), people: people.size, counts,
      years: [...years], universities: [...universities], faculties: [...faculties], teachers: [...teachers] }
  })
  app.get('/overview', advisor, async req => {
    const me = staff(req), q = parse(z.object({ year: z.coerce.number().int().optional(), academicYear: z.coerce.number().int().positive().optional(),
      status: z.string().trim().min(1).max(30).default('ENROLLED') }), req.query)
    const students = await prisma.student.findMany({ where: { ...scope(me), academicYear: q.academicYear, status: q.status === 'ALL' ? undefined : q.status }, select: { ...person, mainTeacher: { select: { id: true, name: true } },
      targets: { orderBy: [{ guide: { year: 'desc' } }, { id: 'desc' }], where: { guide: { year: q.year } }, select: { status: true, tier: true, guide: { select: { year: true, university: true, faculty: true, department: true,
        round: true, opens: true, deadline: true, exam: true, interview: true, result: true } } } },
    }, orderBy: { studentNo: 'asc' } })
    return students
  })
}
