import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { z } from 'zod'
import { RULES } from '../../dict'
import { audit } from '../../lib/audit'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { workbookBuffer } from '../../lib/excel'
import { pageArgs, paged, pageQuery, parse, zId, zIdParam } from '../../lib/http'
import { prisma } from '../../lib/prisma'
import { stale, zVersion } from '../../lib/version-guard'
import { fmtZoned } from '../../lib/time'
import { pickLang, translate } from '../../i18n'
import { inCampus, perm, scopeWhere, staff, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import { offsetMonth } from '../learning/residence'
import { person, policy, refresh, withStudent } from './alerts'
import { calculate, limited, permit, plus, split, type Shift } from './service'
import { monthSchema, registerWrites } from './writes'

const view = { preHandler: perm('residence.view', 'residence.manage') }, manage = { preHandler: perm('residence.manage') }
const query = pageQuery.extend({ month: monthSchema.optional(), campusId: zId.optional(), q: z.string().trim().optional(), filter: z.enum(['all', 'alert', 'over', 'unreported', 'nojob']).default('all') })
const PERMITS: Record<string, string> = { VALID: '有效', NONE: '没有许可', EXPIRED: '在留期限已过', UNKNOWN: '未核实' }
const hours = (min: number) => Math.round(min / 6) / 10
const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
/** 系统自动关闭时写的说明按界面语言显示；老师写的指导记录原样返回 */
const localized = <T extends { record: string | null; handledById: number | null }>(rows: T[], lang?: string) =>
  rows.map(r => r.record && !r.handledById ? { ...r, record: translate(r.record, pickLang(lang)) } : r)
const endOf = (m: string) => plus(offsetMonth(m, 1) + '-01', -1)
function inMonth<T extends Shift>(shifts: T[], from: string, to: string) {
  return shifts.flatMap(s => {
    const [first, next] = split(s)
    const minutes = s.date < from ? next : first + (s.date === to ? 0 : next)
    return s.date <= to && (s.date >= from || (s.date === plus(from, -1) && next > 0)) ? [{ ...s, monthMinutes: minutes }] : []
  })
}
async function list(me: StaffPrincipal, q: z.infer<typeof query>, exporting = false) {
  const rows = []
  for (const c of await prisma.campus.findMany({ where: { deletedAt: null, id: q.campusId } })) {
    if (!inCampus(me, c.id)) continue
    const month = q.month ?? fmtZoned(new Date(), 'YYYY-MM', c.timezone), from = month + '-01', to = endOf(month)
    const students = await prisma.student.findMany({
      where: {
        AND: [scopeWhere(me), {
          campusId: c.id, deletedAt: null, status: { in: ['ENROLLED', 'SUSPENDED'] },
          ...(q.q && { OR: [{ studentNo: { contains: q.q } }, { name: { contains: q.q } }] })
        }]
      }, orderBy: { id: 'asc' }, select: {
        ...person,
        partTimeAlerts: { where: { status: 'OPEN' }, orderBy: { id: 'desc' }, take: 1, select: { id: true, kind: true, peakOn: true, fromOn: true, toOn: true, status: true, minutes: true, updatedAt: true } },
        partTimeReports: { where: { month } }, _count: { select: { partTimeAlerts: { where: { status: 'OPEN' } } } },
        partTimeJobs: { select: { employer: true, startedOn: true, endedOn: true, shifts: { where: { date: { gte: plus(from, -7), lte: to } } } } }
      }
    })
    for (const s of students) {
      const p = policy(s), state = permit(p, p.today), report = s.partTimeReports[0]?.worked ?? null, alerts = s._count.partTimeAlerts
      const shifts = s.partTimeJobs.flatMap(j => j.shifts.map(r => ({ ...r, employer: j.employer })))
      const days = calculate(shifts, p, from, to), over = days.some(d => d.flags.length)
      if ((q.filter === 'alert' && !alerts) || (q.filter === 'over' && !over) || (q.filter === 'unreported' && (state !== 'VALID' || report !== null)) || (q.filter === 'nojob' && report !== false)) continue
      rows.push({
        id: s.id, name: s.name, studentNo: s.studentNo, status: p.status, permit: state, month, report, alerts, over,
        latestAlert: s.partTimeAlerts[0], kinds: [...new Set(days.flatMap(d => d.flags.map(f => f.kind)))],
        jobs: s.partTimeJobs.filter(j => j.startedOn <= to && (!j.endedOn || j.endedOn >= from)).length,
        minutes: days.reduce((n, d) => n + d.minutes, 0), max: Math.max(...days.map(d => d.total)), shifts: exporting ? inMonth(shifts, from, to) : undefined
      })
    }
  }
  return rows
}
async function detail(id: number, month?: string, me?: StaffPrincipal, lang?: string) {
  const s = await prisma.student.findFirst({ where: { id, deletedAt: null, ...(me && scopeWhere(me)) }, select: person })
  if (!s) throw notFound()
  const p = policy(s), today = p.today
  month ??= today.slice(0, 7)
  const from = month + '-01', to = endOf(month)
  const shifts = await prisma.partTimeShift.findMany({ where: { studentId: id, OR: [{ date: { gte: plus(from, -7), lte: to } }, { date: { gte: plus(today, -7), lte: today } }] }, orderBy: [{ date: 'asc' }, { startMin: 'asc' }] })
  const days = calculate(shifts, p, from, to), current = calculate(shifts, p, today, today)[0]!
  const remaining = current.vacation ? p.daily - current.minutes : p.weekly - current.regular
  return {
    month, today, name: s.name, status: p.status, permit: permit(p, today), limited: limited(p), weekly: p.weekly, daily: p.daily, used: current.total, vacation: current.vacation, remaining: Math.max(0, remaining), days,
    shifts: inMonth(shifts, from, to).map(({ staffId, ...r }) => r), jobs: await prisma.partTimeJob.findMany({ where: { studentId: id } }),
    report: await prisma.partTimeReport.findUnique({ where: { studentId_month: { studentId: id, month } } }),
    ...(me && { alerts: localized(await prisma.partTimeAlert.findMany({ where: { studentId: id }, orderBy: { id: 'desc' } }), lang), logs: await prisma.operationLog.findMany({ where: { entity: 'PartTime', entityId: String(id) }, select: { action: true, detail: true, createdAt: true, user: { select: { name: true } } }, orderBy: { id: 'desc' } }) })
  }
}
export default async function(app: FastifyInstance) {
  app.addHook('preHandler', async req => {
    if (!RULES.residenceEnabled || !RULES.workHoursEnabled || (req.routeOptions.url?.includes('/portal/') && !RULES.residencePortal)) throw forbidden('功能未启用')
  })
  registerWrites(app, true)
  registerWrites(app, false)
  app.get('/', view, async req => {
    const q = parse(query, req.query), rows = await list(staff(req), q), { skip, take } = pageArgs(q)
    return paged(rows.slice(skip, skip + take), rows.length, q)
  })
  app.get('/export', manage, async (req, reply) => {
    const q = parse(query, req.query), rows = await list(staff(req), q, true)
    const wb = new ExcelJS.Workbook(), totals = wb.addWorksheet('汇总'), shifts = wb.addWorksheet('班次明细')
    totals.addRow(['学号', '姓名', '月份', '在留资格', '资格外活动许可', '单位数', '本月合计（小时）', '最大连续 7 天（小时）', '未处理预警', '月度申报'])
    shifts.addRow(['学号', '姓名', '单位', '日期', '开始', '结束', '休息（分钟）', '0 点后休息（分钟）', '工作时间（小时）', '本月计入（小时）'])
    for (const r of rows) {
      totals.addRow([r.studentNo, r.name, r.month, r.status ?? '未登记', PERMITS[r.permit], r.jobs, hours(r.minutes), hours(r.max), r.alerts, r.report == null ? '未申报' : r.report ? '已申报' : '没有打工'])
      for (const d of r.shifts ?? []) shifts.addRow([r.studentNo, r.name, d.employer, d.date, clock(d.startMin), (d.endMin > 1440 ? '次日 ' : '') + clock(d.endMin === 1440 ? 1440 : d.endMin % 1440), d.breakMinutes, d.breakNext, hours(d.endMin - d.startMin - d.breakMinutes - d.breakNext), hours(d.monthMinutes)])
    }
    for (const sheet of wb.worksheets) sheet.columns.forEach(c => { c.width = 22 })
    await audit(req, 'export', 'PartTime', null, { ...q, count: rows.length })
    return reply.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('Content-Disposition', 'attachment; filename="worktime.xlsx"').send(await workbookBuffer(wb))
  })
  const monthQuery = z.object({ month: monthSchema.optional() })
  app.get('/students/:id', view, async req => detail(parse(zIdParam, req.params).id, parse(monthQuery, req.query).month, staff(req), req.headers['accept-language']))
  app.get('/portal/me', { preHandler: studentOnly }, async req => detail(student(req).id, parse(monthQuery, req.query).month))
  app.get('/alerts', view, async req => {
    const q = parse(pageQuery.extend({ status: z.enum(['OPEN', 'CLOSED']).optional(), kind: z.enum(['WEEK', 'DAY', 'CHECK', 'PERMIT']).optional(), campusId: zId.optional() }), req.query)
    const where = { status: q.status, kind: q.kind, student: { AND: [scopeWhere(staff(req)), { deletedAt: null, campusId: q.campusId }] } }
    const rows = await prisma.partTimeAlert.findMany({ where, ...pageArgs(q), orderBy: { id: 'desc' }, include: { student: { select: { studentNo: true, name: true } } } })
    return paged(localized(rows, req.headers['accept-language']), await prisma.partTimeAlert.count({ where }), q)
  })
  app.post('/alerts/:id/close', manage, async req => {
    const { id } = parse(zIdParam, req.params), { record, updatedAt } = parse(z.object({ record: z.string().trim().min(1).max(4000), updatedAt: zVersion }), req.body)
    const where = { id, student: { deletedAt: null, ...scopeWhere(staff(req)) } }
    const row = await prisma.partTimeAlert.findFirst({ where })
    if (!row) throw notFound()
    if (!updatedAt) throw stale()
    const user = staff(req)
    await withStudent(row.studentId, scopeWhere(user), async tx => {
      const result = await tx.partTimeAlert.updateMany({ where: { ...where, status: 'OPEN', updatedAt }, data: { record, status: 'CLOSED', handledAt: new Date(), handledById: user.id } })
      if (!result.count) throw stale()
      await tx.operationLog.create({ data: { action: 'close', entity: 'PartTime', entityId: String(row.studentId), userId: user.id, ip: req.ip, detail: JSON.stringify({ id, record }) } })
    })
    return { ok: true }
  })
  app.get('/vacations', view, async req => {
    const { campusId } = parse(z.object({ campusId: zId.optional() }), req.query)
    return prisma.partTimeVacation.findMany({ where: { AND: [scopeWhere(staff(req)), { campusId, campus: { deletedAt: null } }] }, include: { campus: { select: { name: true } } }, orderBy: { fromOn: 'desc' } })
  })
  for (const method of ['POST', 'PUT', 'DELETE'] as const) app.route({
    method, url: '/vacations' + (method === 'POST' ? '' : '/:id'), ...manage, handler: async req => {
      const me = staff(req), id = method === 'POST' ? undefined : parse(zIdParam, req.params).id
      const before = id ? await prisma.partTimeVacation.findFirst({ where: { id, ...scopeWhere(me) } }) : null
      if (id && !before) throw notFound()
      const data = method === 'DELETE' ? before! : parse(z.object({ campusId: zId, name: z.string().trim().min(1).max(100), fromOn: z.iso.date(), toOn: z.iso.date() }), req.body)
      const { campusId, fromOn, toOn } = data
      if (!inCampus(me, campusId) || (before && before.campusId !== campusId)) throw forbidden()
      if (fromOn > toOn) throw badRequest('请检查休业日期')
      const result = await prisma.$transaction(async tx => {
        if (!(await tx.campus.updateMany({ where: { id: campusId, deletedAt: null }, data: { sort: { increment: 0 } } })).count) throw notFound()
        if (method === 'DELETE') return tx.partTimeVacation.delete({ where: { id } })
        if (await tx.partTimeVacation.count({ where: { campusId, ...(id && { id: { not: id } }), fromOn: { lte: toOn }, toOn: { gte: fromOn } } })) throw badRequest('长期休业日期不能重叠')
        return id ? tx.partTimeVacation.update({ where: { id }, data }) : tx.partTimeVacation.create({ data })
      })
      await audit(req, { POST: 'create', PUT: 'update', DELETE: 'delete' }[method], 'PartTimeVacation', result.id, { before, result })
      const ranges = [result, ...(before ? [before] : [])].map(v => ({ date: { gte: plus(v.fromOn, -7), lte: plus(v.toOn, 6) } }))
      const affected = await prisma.student.findMany({ where: { campusId, deletedAt: null, partTimeJobs: { some: { shifts: { some: { OR: ranges } } } } }, select: { id: true } })
      await refresh(affected.map(s => s.id), campusId, new Date(), me)
      return result
    }
  })
}
