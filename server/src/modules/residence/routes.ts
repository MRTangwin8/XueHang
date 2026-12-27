import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { z } from 'zod'
import { DICTS, RULES } from '../../dict'
import { stale, zVersion } from '../../lib/version-guard'
import { audit } from '../../lib/audit'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { workbookBuffer } from '../../lib/excel'
import { pageArgs, paged, pageQuery, parse, zId, zIdParam } from '../../lib/http'
import { prisma } from '../../lib/prisma'
import { fmtZoned } from '../../lib/time'
import { hasPerm, perm, scopeWhere, staff, staffOnly, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import { aggregate, attendance, dateOnly, historyMonths, remaining } from '../learning/residence'
import { upgrade } from './upgrade'
import { withStudent } from '../parttime/alerts'

const date = z.iso.date().transform(d => new Date(d)).nullish()
const body = z.object({
  updatedAt: zVersion.nullable(),
  status: z.string().trim().min(1).max(100), expiresAt: date, passportExpiresAt: date,
  workPermit: z.boolean().default(false), workPermitAt: date, cardLast4: z.string().regex(/^[a-zA-Z0-9]{4}$/).nullish(),
  note: z.string().trim().max(2000).refine(v => !/[a-z]{2}\d{8}[a-z]{2}/i.test(v.replace(/[\s-]/g, '')), '请勿填写完整在留卡号').nullish()
})
const filter = pageQuery.extend({
  q: z.string().trim().max(100).optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), status: z.string().optional(), classId: zId.optional(),
  days: z.coerce.number().int().min(0).max(3650).optional(), low: z.coerce.number().min(0).max(100).optional(),
  period: z.enum(['current', 'previous', 'recent']).default('current'), sort: z.enum(['current', 'previous', 'recent', 'days', 'studentNo']).default('days'),
  desc: z.enum(['0', '1']).default('0')
})
const manage = { preHandler: perm('residence.manage') }
const view = { preHandler: perm('residence.view', 'residence.manage') }
const studentSelect = { status:true, id: true, name: true, studentNo: true, nationality: true, enrolledAt: true, residence: true } as const
async function list(me: StaffPrincipal, q: z.infer<typeof filter>, lowExport = false) {
  const now = new Date()
  const campuses = await prisma.campus.findMany({ where: { deletedAt: null }, select: { id: true, timezone: true } })
  const rows = []
  for (const { id, timezone } of campuses) {
    const month = q.month ?? fmtZoned(now, 'YYYY-MM', timezone)
    const students = await prisma.student.findMany({
      where: {
        AND: [scopeWhere(me), {
          campusId: id, deletedAt: null, status: { in: ['ENROLLED', 'SUSPENDED'] },
          ...(q.q && { OR: [{ name: { contains: q.q } }, { studentNo: { contains: q.q } }] }),
          ...(q.status && { residence: { status: q.status } }), ...(q.classId && { classLinks: { some: { classGroupId: q.classId, classGroup: { deletedAt: null } } } })
        }]
      }, select: { ...studentSelect, residenceCases: lowExport && { where: { status: 'OPEN' }, select: { id: true }, take: 1 } }
    })
    const monthly = await attendance(students, timezone, month, 3, now)
    for (const s of students) {
      const m = monthly.get(s.id)!, info = s.residence
      const days = remaining(info?.expiresAt, now, timezone)
      if (q.days != null && (days == null || days > q.days)) continue
      const rates = { current: m[0]!.rate, previous: m[1]!.rate, recent: aggregate(m) }
      const rate = rates[q.period]
      if (q.low != null && (rate == null || rate >= q.low) && !(lowExport && s.residenceCases.length)) continue
      const stats = lowExport && q.period === 'recent' ? {
        month: `${m[2]!.month} – ${m[0]!.month}`, rate,
        expected: m.reduce((n, r) => n + r.expected, 0), attended: m.reduce((n, r) => n + r.attended, 0),
        leave: m.reduce((n, r) => n + r.leave, 0), missing: m.reduce((n, r) => n + r.missing, 0)
      } : m[lowExport && q.period === 'previous' ? 1 : 0]!
      rows.push({
        id: s.id, name: s.name, studentNo: s.studentNo, suspended: RULES.academicEnabled && s.status === 'SUSPENDED', nationality: s.nationality, status: info?.status, days,
        expiresAt: dateOnly(info?.expiresAt), passportExpiresAt: dateOnly(info?.passportExpiresAt), workPermit: info?.workPermit, ...rates, stats,
        missing: q.period === 'recent' ? m.reduce((n, r) => n + r.missing, 0) : m[q.period === 'previous' ? 1 : 0]!.missing
      })
    }
  }
  return rows.sort((a, b) => {
    const x = a[q.sort], y = b[q.sort]
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    return (x < y ? -1 : x > y ? 1 : a.id - b.id) * (q.desc === '1' ? -1 : 1)
  })
}

export default async function(app: FastifyInstance) {
  app.addHook('onReady', upgrade)
  app.addHook('preHandler', async () => { if (!RULES.residenceEnabled) throw forbidden('该功能暂未开放') })
  app.get('/portal/me', { preHandler: studentOnly }, async req => {
    if (!RULES.residencePortal) throw forbidden('该功能暂未开放')
    return await prisma.residenceInfo.findUnique({ where: { studentId: student(req).id }, select: { status: true, expiresAt: true, workPermit: true } }) ?? {}
  })
  app.get('/classes', view, async req => prisma.classGroup.findMany({ where: { ...scopeWhere(staff(req)), deletedAt: null }, select: { id: true, name: true } }))
  app.get('/students', view, async req => {
    const q = parse(filter, req.query), rows = await list(staff(req), q), { skip, take } = pageArgs(q)
    return paged(rows.slice(skip, skip + take), rows.length, q)
  })
  app.get('/students/:id', { preHandler: staffOnly }, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const full = hasPerm(me, 'residence.view') || hasPerm(me, 'residence.manage')
    const s = await prisma.student.findFirst({
      where: { id, deletedAt: null, ...scopeWhere(me), ...(!full && { mainTeacherId: me.id }) },
      select: { ...studentSelect, campus: { select: { timezone: true } } }
    })
    if (!s) throw notFound()
    if (!full) return { limited: true, info: { expiresAt: s.residence?.expiresAt, workPermit: s.residence?.workPermit } }
    const now = new Date(), tz = s.campus.timezone, month = fmtZoned(now, 'YYYY-MM', tz)
    const count = await historyMonths(s, tz, month, now)
    const months = (await attendance([s], tz, month, count, now)).get(id)!
    const logs = await prisma.residenceLog.findMany({ where: { studentId: id }, orderBy: { id: 'desc' } })
    const actors = await prisma.user.findMany({ where: { id: { in: [...new Set(logs.map(l => l.actorId))] } }, select: { id: true, name: true } })
    return { info: s.residence, months, cumulative: aggregate(months), logs: logs.map(l => ({ ...l, actor: actors.find(a => a.id === l.actorId)?.name })) }
  })
  app.put('/students/:id', manage, async req => {
    const me = staff(req), { id: studentId } = parse(zIdParam, req.params), { updatedAt, ...data } = parse(body, req.body)
    if (!data.workPermit) data.workPermitAt = null
    const version = await withStudent(studentId, scopeWhere(me), async tx => {
      const s = await tx.student.findFirst({ where: { id: studentId, deletedAt: null, ...scopeWhere(me) }, select: { residence: true } })
      if (!s) throw notFound()
      if (updatedAt !== undefined && updatedAt !== (s.residence?.updatedAt.toISOString() ?? null)) throw stale()
      if (data.status !== s.residence?.status && !(DICTS.residenceStatuses as readonly string[]).includes(data.status)) throw badRequest('参数错误')
      const fields = { ...data, updatedById: me.id }
      const after = await tx.residenceInfo.upsert({ where: { studentId }, create: { studentId, ...fields }, update: fields })
      await tx.residenceLog.create({ data: { studentId, actorId: me.id, before: s.residence && JSON.stringify(s.residence), after: JSON.stringify(after) } })
      return after.updatedAt
    })
    await audit(req, 'update', 'ResidenceInfo', studentId)
    return { ok: true, updatedAt: version }
  })
  app.get('/cases', manage, async req => {
    const q = parse(pageQuery.extend({ status: z.enum(['OPEN', 'CLOSED']).default('OPEN') }), req.query)
    const where = { status: q.status, student: { deletedAt: null, ...scopeWhere(staff(req)) } }
    const rows = await prisma.residenceCase.findMany({ where, ...pageArgs(q), orderBy: { id: 'desc' }, include: {
      student: { select: { id: true, studentNo: true, name: true, enrolledAt: true, campus: { select: { timezone: true } } } }
    } })
    const batches = new Map<string, typeof rows>()
    for (const row of rows) {
      const key = row.month + ':' + row.student.campus.timezone
      if (!batches.has(key)) batches.set(key, [])
      batches.get(key)!.push(row)
    }
    const current = new Map<number, { rate: number | null; missing: number }>()
    for (const batch of batches.values()) {
      const first = batch[0]!
      const stats = await attendance(batch.map(r => r.student), first.student.campus.timezone, first.month, 1, new Date())
      for (const r of batch) current.set(r.id, stats.get(r.studentId)![0]!)
    }
    const items = rows.map(({ student: { name, studentNo }, ...r }) => ({ ...r, student: { name, studentNo },
      currentRate: current.get(r.id)!.rate, missing: current.get(r.id)!.missing }))
    return paged(items, await prisma.residenceCase.count({ where }), q)
  })
  app.post('/cases/:id/close', manage, async req => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const data = parse(z.object({ record: z.string().trim().min(1).max(4000), interviewId: zId.nullish() }), req.body)
    const where = { id, status: 'OPEN', student: { deletedAt: null, ...scopeWhere(me) } }
    const row = await prisma.residenceCase.findFirst({ where })
    if (!row || (data.interviewId && !await prisma.interviewRecord.findFirst({ where: { id: data.interviewId, studentId: row.studentId } }))) throw notFound()
    if (!(await prisma.residenceCase.updateMany({ where, data: { ...data, status: 'CLOSED', handledById: me.id, handledAt: new Date() } })).count) throw notFound()
    await audit(req, 'close', 'ResidenceCase', id)
    return { ok: true }
  })
  app.get('/export/:kind', manage, async (req, reply) => {
    const { kind } = parse(z.object({ kind: z.enum(['month', 'expiry', 'low']) }), req.params)
    const q = parse(filter, req.query)
    if (kind === 'expiry') q.days ??= 90
    if (kind === 'low') q.low ??= RULES.residenceThreshold
    const rows = await list(staff(req), q, kind === 'low')
    const cases = kind === 'low' ? await prisma.residenceCase.findMany({ where: { studentId: { in: rows.map(r => r.id) }, student: scopeWhere(staff(req)) }, orderBy: { month: 'desc' } }) : []
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(kind, { views: [{ state: 'frozen', ySplit: 1 }] })
    ws.addRow(['学籍番号 / 学号', '氏名 / 姓名', '国籍 / 国籍', '在留資格 / 在留资格', '在留期限 / 在留期限', ...(kind === 'expiry' ? ['残日数 / 剩余天数'] : ['出席すべき時数 / 应出席课时', '出席時数 / 出席课时', '届出欠席時数 / 请假课时', '出席率 / 出席率', '未点呼 / 未点名课次', '対象月 / 月份']), ...(kind === 'low' ? ['指導記録 / 指导记录'] : [])]).font = { bold: true }
    for (const r of rows) {
      const m = r.stats
      const row = ws.addRow([r.studentNo, r.name, r.nationality, r.status, r.expiresAt, ...(kind === 'expiry' ? [r.days] : [m.expected, m.attended, m.leave, m.rate == null ? null : m.rate / 100, m.missing, m.month]),
      ...(kind === 'low' ? [cases.filter(c => c.studentId === r.id).map(c => `${c.month}: ${c.record ?? c.status}`).join('\n')] : [])])
      if (kind !== 'expiry' && m.missing) {
        row.getCell(10).font = { bold: true, color: { argb: 'FFCC0000' } }
        row.getCell(10).numFmt = '"未点呼 / 未点名 "0" 节"'
      }
    }
    ws.columns.forEach(c => { c.width = 26; c.alignment = { wrapText: true } })
    if (kind !== 'expiry') ws.getColumn(9).numFmt = '0.00%'
    await audit(req, 'export', 'ResidenceInfo', null, { kind, count: rows.length, month: q.month, period: q.period })
    return reply.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('Content-Disposition', `attachment; filename="residence-${kind}.xlsx"`).send(await workbookBuffer(wb))
  })
}
