import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { z } from 'zod'
import { DICTS, RULES } from '../../dict'
import { digest, stale, zVersion } from '../../lib/version-guard'
import { audit } from '../../lib/audit'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { workbookBuffer } from '../../lib/excel'
import { pageArgs, paged, pageQuery, parse, zId, zIdParam } from '../../lib/http'
import { prisma } from '../../lib/prisma'
import { fmtZoned } from '../../lib/time'
import { hasPerm, inCampus, perm, scopeWhere, staff, staffOnly, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import { autoClosed } from '../rollcall/cases'
import { aggregate, attendance, dateOnly, historyMonths, offsetMonth, remaining, type Monthly } from '../learning/residence'
import { comparison, savedMissing, visibleClasses, archive, calculate, confirmedMonths, confirmMonth, countHeaders, internalNote, monthCampuses, monthStamp, otherConfirmations, preview, previousIndex, exportSnapshot } from './month'
import { periods } from '../../lib/membership'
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
  updatedAt: z.string().optional(),
  live: z.enum(['0','1']).optional(),
  q: z.string().trim().max(100).optional(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(), status: z.string().optional(), classId: zId.optional(),
  days: z.coerce.number().int().min(0).max(3650).optional(), low: z.coerce.number().min(0).max(100).optional(),
  period: z.enum(['current', 'previous', 'recent']).default('current'), sort: z.enum(['current', 'previous', 'recent', 'days', 'studentNo']).default('days'),
  desc: z.enum(['0', '1']).default('0')
})
const manage = { preHandler: perm('residence.manage') }
const view = { preHandler: perm('residence.view', 'residence.manage') }
const studentSelect = { leftAt: true, campusId: true, status: true, id: true, name: true, studentNo: true, nationality: true, enrolledAt: true, residence: true } as const
async function list(me: StaffPrincipal, q: z.infer<typeof filter>, kind?: 'month' | 'expiry' | 'low') {
  const lowExport = kind === 'low'
  const now = new Date()
  const campuses = await monthCampuses(me, now)
  const rows = [], versions = [], classes = new Map<number, string>()
  const live = q.live === '1'
  const archives = new Map<number, Awaited<ReturnType<typeof archive>>>()
  const priorArchives = new Map<string, Awaited<ReturnType<typeof archive>>>()
  const priorVersions = new Set<string>(), previousThresholds = new Set<number>()
  for (const c of campuses) {
    const month = q.month ?? fmtZoned(now, 'YYYY-MM', c.timezone)
    const saved = await archive(c.id, month)
    archives.set(c.id, saved)
    const prev = offsetMonth(month, -1)
    priorArchives.set(prev + ':' + c.id, await archive(c.id, prev))
  }
  for (const campus of campuses) {
    const { id, timezone } = campus
    const month = q.month ?? fmtZoned(now, 'YYYY-MM', timezone), prev = offsetMonth(month, -1)
    const current = archives.get(id), previous = priorArchives.get(prev + ':' + id)
    if (campus.deletedAt && !current) continue
    versions.push({ id, month, current: current?.version, previous: previous?.version,
      threshold: current?.rules.residenceThreshold, previousThreshold: previous?.rules.residenceThreshold })
    if (campus.deletedAt && live) continue
    const byId = new Map(current?.rows.map(r => [r.id, r]))
    const trial = current && !campus.deletedAt ? await calculate(prisma, campus, month, now) : null
    const priorTrial = previous && !campus.deletedAt ? await calculate(prisma, campus, prev, now) : null
    const actual = new Map(trial?.rows.map(r => [r.id, r])), priorActual = new Map(priorTrial?.rows.map(r => [r.id, r]))
    for (const g of visibleClasses(me, (live ? trial : current)?.summary.classes ?? [])) classes.set(g.id, g.name)
    const members = !current && q.classId ? new Set((await periods(prisma, { classGroupIds: [q.classId], from: now, to: new Date(+now + 1) })).map(p => p.studentId)) : null
    if (members && !await prisma.classGroup.count({ where: { id: q.classId, campusId: id, deletedAt: null } })) continue
    const selectedRows = current ? (live ? trial!.rows : current.rows) : null
    const students = await prisma.student.findMany({
      where: { ...scopeWhere(me), deletedAt: null, AND: selectedRows ? [{ id: { in: selectedRows.map(r => r.id) } }]
        : [{ campusId: id, status: { in: ['ENROLLED', 'SUSPENDED'] } }] },
      select: { ...studentSelect, residenceCases: lowExport && { where: { status: 'OPEN' }, select: { id: true }, take: 1 } }
    })
    const profiles = new Map(students.map(s => [s.id, s])), monthly = new Map<number, Monthly[]>()
    for (let i = 0; i < students.length; i += 250) {
      for (const [key, value] of await attendance(students.slice(i, i + 250), timezone, month, 3, now)) monthly.set(key, value)
    }
    const excluded = !current ? await otherConfirmations(prisma, id, month, students) : null
    const people = selectedRows ?? students.filter(s => {
      const owner = excluded?.get(s.id)
      return !owner || (kind === 'expiry' && (live || !inCampus(me, owner)))
    })
    const prior = await previousIndex(prev, people.map(s => s.id))
    for (const owner of new Set([...prior.values()].map(e => e.campusId))) {
      const key = prev + ':' + owner
      if (inCampus(me,owner) && !priorArchives.has(key)) priorArchives.set(key, await archive(owner, prev))
    }
    for (const person of people) {
      const s = profiles.get(person.id), info = s?.residence, m = monthly.get(person.id) ?? []
      const saved = byId.get(person.id), entry = prior.get(person.id), old = entry?.row, selected = live ? actual.get(person.id) : saved
      const owner = entry?.campusId ?? id, key = prev + ':' + owner
      if (entry) priorVersions.add(`${key}:${entry.version}`)
      const source = priorArchives.get(key)
      const priorStamp = source && (entry || live) ? { ...monthStamp(source), campusId: owner } : entry ? { version: entry.version, other: true } : null
      const groups = selected && visibleClasses(me, selected.classes)
      if (q.status && info?.status !== q.status) continue
      if (members && !members.has(person.id)) continue
      if (q.q && ![person.name, person.studentNo].some(v => v.toLowerCase().includes(q.q!.toLowerCase()))) continue
      if (current && q.classId && !groups?.some(g => g.id === q.classId)) continue
      const days = remaining(info?.expiresAt, now, timezone)
      if (q.days != null && (days == null || days > q.days)) continue
      const recent = aggregate(m), missing = m.reduce((n, r) => n + r.missing, 0)
      const chosen = selected ?? m[0]!, before = !live && entry ? old : m[1]
      const rates = { current: chosen.rate, previous: before?.rate ?? null, recent }
      const thresholds = { current: (!live && current ? current.rules.residenceThreshold : RULES.residenceThreshold),
        previous: (!live ? entry?.threshold ?? RULES.residenceThreshold : RULES.residenceThreshold), recent: RULES.residenceThreshold }
      previousThresholds.add(thresholds.previous)
      const rate = rates[q.period], low = q.low ?? (lowExport ? thresholds[q.period] : undefined)
      if (low != null && (rate == null || rate >= low) && !(lowExport && s?.residenceCases.length)) continue
      const stats = lowExport && q.period === 'recent' ? {
        month: `${offsetMonth(month, -2)} – ${month}`, rate,
        expected: m.reduce((n, r) => n + r.expected, 0), attended: m.reduce((n, r) => n + r.attended, 0),
        leave: m.reduce((n, r) => n + r.leave, 0), missing: m.reduce((n, r) => n + r.missing, 0)
      } : lowExport && q.period === 'previous' ? before ?? { month: prev, expected: 0, attended: 0, rate: null, missing: 0, leave: 0 } : chosen
      rows.push({
        id: person.id, canOpen: !!s, thresholds, name: person.name, studentNo: person.studentNo, suspended: RULES.academicEnabled && s?.status === 'SUSPENDED', nationality: s?.nationality, status: info?.status, days,
        expiresAt: dateOnly(info?.expiresAt), passportExpiresAt: dateOnly(info?.passportExpiresAt), workPermit: info?.workPermit, ...rates,
        stats: { month: stats.month, expected: stats.expected, attended: stats.attended, leave: stats.leave, missing: stats.missing, rate: stats.rate,
          ...('present' in stats && { present: stats.present, late: stats.late, early: stats.early, absent: stats.absent, excused: stats.excused }) },
        campusId: id, classes: groups?.map(g => g.name),
        stamps: { current: current && monthStamp(current), previous: priorStamp },
        changes: { current: trial ? comparison(saved, actual.get(person.id)) : undefined,
          previous: owner === id && priorTrial ? comparison(old, priorActual.get(person.id)) : undefined },
        missing: q.period === 'recent' ? missing : q.period === 'previous' ? before?.missing ?? 0 : chosen.missing
      })
    }
  }
  const updatedAt = digest([versions, [...priorVersions].sort()])
  if (kind && q.updatedAt !== undefined && q.updatedAt !== updatedAt) throw stale()
  rows.sort((a, b) => {
    const x = a[q.sort], y = b[q.sort]
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    return (x < y ? -1 : x > y ? 1 : a.id - b.id) * (q.desc === '1' ? -1 : 1)
  })
  return { rows, updatedAt, versions, previousThresholds: [...previousThresholds], classes: [...classes].map(([id,name]) => ({id,name})) }
}

export default async function(app: FastifyInstance) {
  app.addHook('onReady', upgrade)
  app.addHook('preHandler', async () => { if (!RULES.residenceEnabled) throw forbidden('该功能暂未开放') })
  const target = z.object({ campusId: zId, month: filter.shape.month.unwrap(), version: zId.optional() })
  app.get('/months/campuses', view, async req => monthCampuses(staff(req)))
  app.get('/months', view, async req => {
    const q = parse(target.extend({ compact: z.literal('1').optional(), studentId: zId.optional(), updatedAt: z.string().optional() }), req.query)
    return preview(staff(req), q.campusId, q.month, q.version, !!q.compact, q.studentId, q.updatedAt)
  })
  app.post('/months', manage, async req => {
    const q = parse(target.omit({ version: true }).extend({ base: z.number().int().nonnegative(), updatedAt: z.string().optional(), reason: z.string().trim().max(2000).optional() }), req.body)
    const result = await confirmMonth(staff(req), q)
    await audit(req, q.base ? 'correct' : 'confirm', 'AttendanceMonth', result.id, { campusId: q.campusId, month: q.month, version: result.version })
    return result
  })
  app.get('/months/export', manage, async (req, reply) => {
    const q = parse(target.extend({ live: z.enum(['1']).optional(), updatedAt: z.string().optional() }), req.query)
    const book = await exportSnapshot(staff(req), q)
    await audit(req, 'export', 'AttendanceMonth', null, q)
    return reply.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('Content-Disposition', `attachment; filename="attendance-${q.month}.xlsx"`).send(await workbookBuffer(book))
  })
  app.get('/portal/months', { preHandler: studentOnly }, async req => {
    if (!RULES.residencePortal) throw forbidden('该功能暂未开放')
    const s = await prisma.student.findFirst({ where: { id: student(req).id, deletedAt: null }, select: { id: true, enrolledAt: true, campus: { select: { timezone: true } } } })
    if (!s) throw notFound()
    const now = new Date(), tz = s.campus.timezone, month = fmtZoned(now, 'YYYY-MM', tz)
    const { months, live } = await confirmedMonths(s, tz, month, await historyMonths(s, tz, month, now), now)
    return { months, cumulative: aggregate(live) }
  })
  app.get('/portal/me', { preHandler: studentOnly }, async req => {
    if (!RULES.residencePortal) throw forbidden('该功能暂未开放')
    return await prisma.residenceInfo.findUnique({ where: { studentId: student(req).id }, select: { status: true, expiresAt: true, workPermit: true } }) ?? {}
  })
  app.get('/classes', view, async req => prisma.classGroup.findMany({ where: { ...scopeWhere(staff(req)), deletedAt: null }, select: { id: true, name: true } }))
  app.get('/students', view, async req => {
    const q = parse(filter, req.query), { rows, ...meta } = await list(staff(req), q), { skip, take } = pageArgs(q)
    return { ...paged(rows.slice(skip, skip + take), rows.length, q), ...meta }
  })
  app.get('/students/:id/missing', view, async req => {
    const { id } = parse(zIdParam, req.params), { monthId } = parse(z.object({ monthId: zId }), req.query)
    return savedMissing(staff(req), id, monthId)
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
    const { months, live } = await confirmedMonths(s, tz, month, count, now, prisma, true)
    const logs = await prisma.residenceLog.findMany({ where: { studentId: id }, orderBy: { id: 'desc' } })
    const actors = await prisma.user.findMany({ where: { id: { in: [...new Set(logs.map(l => l.actorId))] } }, select: { id: true, name: true } })
    return { info: s.residence, months: live, confirmed: months, cumulative: aggregate(live), logs: logs.map(l => ({ ...l, actor: actors.find(a => a.id === l.actorId)?.name })) }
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
    const { rows } = await list(staff(req), q, kind)
    const cases = kind === 'low' ? await prisma.residenceCase.findMany({ where: { studentId: { in: rows.filter(r => r.canOpen).map(r => r.id) }, student: { deletedAt: null, ...scopeWhere(staff(req)) } }, orderBy: { month: 'desc' } }) : []
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(kind, { views: [{ state: 'frozen', ySplit: 1 }] })
    ws.addRow(['学籍番号 / 学号', '氏名 / 姓名', '国籍 / 国籍', '在留資格 / 在留资格', '在留期限 / 在留期限', ...(kind === 'expiry' ? ['残日数 / 剩余天数'] : ['出席すべき時数 / 应出席课时', '出席時数 / 出席课时', '届出欠席時数 / 请假课时', '出席率 / 出席率', '未点呼 / 未点名课次', '対象月 / 月份']), ...(kind === 'low' ? ['指導記録 / 指导记录'] : [])]).font = { bold: true }
    if (kind !== 'expiry') {
      const sheet = wb.addWorksheet('校内確認・校内确认')
      sheet.getColumn(1).width = 100
      sheet.addRow([internalNote]).font = { size: 9, color: { argb: 'FF808080' } }
      if (kind === 'month') countHeaders.forEach((h, i) => { ws.getCell(1, 12 + i).value = h })
    }
    for (const r of rows) {
      const m = r.stats
      const stamp = r.stamps.current
      const row = ws.addRow([r.studentNo, r.name, r.nationality, r.status, r.expiresAt, ...(kind === 'expiry' ? [r.days] : [m.expected, m.attended, m.leave, m.rate == null ? null : m.rate / 100, m.missing, m.month]),
      ...(kind === 'low' ? [cases.filter(c => c.studentId === r.id).map(c => {
        const reopened = c.status === 'OPEN' && !c.handledById && c.record === autoClosed
        return `${c.month}: ${reopened ? '再開・対応待ち / 已恢复，待处理（履歴 / 历史：' + c.record + '）' : c.record ?? c.status}`
      }).join('\n')] : []),
      ...(kind === 'month' ? [r.classes?.join('、'), m.present, m.late, m.early, m.excused, m.absent, stamp && q.live !== '1' ? `v${stamp.version} · ${stamp.actor} · ${stamp.time}` : '試算 / 当前试算'] : [])])
      if (kind !== 'expiry' && m.rate != null && m.rate < r.thresholds[kind === 'low' ? q.period : 'current']) {
        row.getCell(9).font = { color: { argb: 'FFCC0000' } }
      }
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
