import { RULES } from '../../dict'
import ExcelJS from 'exceljs'
import { badRequest, notFound } from '../../lib/errors'
import { withLock } from '../../lib/lock'
import { prisma, type Tx } from '../../lib/prisma'
import { fmtZoned, zonedDateTime } from '../../lib/time'
import { digest, stale } from '../../lib/version-guard'
import { assertCampus, hasPerm, inCampus, scopeWhere, type StaffPrincipal } from '../../plugins/auth'
import { attendance, offsetMonth, type Lesson, type Monthly } from '../learning/residence'

type Campus = { id: number; timezone: string; name: string }
type Row = Monthly & { id: number; name: string; studentNo: string; classes: { id: number; name: string; campusId: number }[]; lessons: Lesson[] }
const rules = () => ({ residenceUnitMinutes: RULES.residenceUnitMinutes, residenceLeaveCounts: RULES.residenceLeaveCounts,
  residenceLateRule: RULES.residenceLateRule, residenceIncludeVip: RULES.residenceIncludeVip, residenceThreshold: RULES.residenceThreshold })
const selectCampus = { id: true, timezone: true, name: true, deletedAt: true }
export async function monthCampuses(me: StaffPrincipal, now = new Date()) {
  const campuses = await prisma.campus.findMany({ where: { OR: [{ deletedAt: null }, { attendanceMonths: { some: {} } }], ...scopeWhere(me, { campusField: 'id' }) }, select: selectCampus, orderBy: { id: 'asc' } })
  return campuses.sort((a,b) => Number(!!a.deletedAt) - Number(!!b.deletedAt)).map(c => ({ ...c, previous: offsetMonth(fmtZoned(now, 'YYYY-MM', c.timezone), -1) }))
}
async function campus(db: Tx, me: StaffPrincipal, id: number, history = false) {
  assertCampus(me, id)
  const c = await db.campus.findFirst({ where: { id, deletedAt: history ? undefined : null }, select: selectCampus })
  if (!c) throw notFound()
  return c
}
// 先选各校区最新版，再查学生。先按学生过滤会把更正时已移除的旧行重新选回来。
async function latestMonths(db: Tx, month: string) {
  return db.attendanceMonth.findMany({ where: { month }, distinct: ['campusId'], orderBy: [{ version: 'desc' }, { id: 'desc' }],
    select: { id: true, campusId: true, version: true, rules: true, confirmedAt: true } })
}
async function roster(db: Tx, c: Campus, month: string, id?: number) {
  const from = zonedDateTime(month + '-01', '00:00', c.timezone), to = zonedDateTime(offsetMonth(month, 1) + '-01', '00:00', c.timezone)
  const candidates = await db.student.findMany({ where: { id, campusId: c.id, deletedAt: null, enrolledAt: { lt: to }, OR: [{ leftAt: null }, { leftAt: { gte: from } }] },
    select: { id: true, name: true, studentNo: true, enrolledAt: true, leftAt: true }, orderBy: { id: 'asc' } })
  const excluded = await otherConfirmations(db, c.id, month, candidates)
  return { students: candidates.filter(s => !excluded.has(s.id)), excluded }
}
export async function otherConfirmations(db: Tx, campusId: number, month: string, candidates: { id: number }[]) {
  const others = (await latestMonths(db, month)).filter(b => b.campusId !== campusId)
  const owners = new Map(others.map(b => [b.id, b.campusId]))
  const excluded = new Map<number, number>()
  for (let i = 0; others.length && i < candidates.length; i += 500) {
    const rows = await db.attendanceMonthRow.findMany({ where: { monthId: { in: [...owners.keys()] }, studentId: { in: candidates.slice(i,i+500).map(s => s.id) } },
      select: { studentId: true, monthId: true } })
    for (const r of rows) excluded.set(r.studentId, owners.get(r.monthId)!)
  }
  return excluded
}

// 总数始终由在留统计计算。另存逐课依据，补点、改课或转班后仍能解释旧版的差异。
export async function calculate(db: Tx, c: Campus, month: string, now: Date, studentId?: number, counts?: Map<number,number>) {
  const tz = c.timezone, config = rules(), { students, excluded } = await roster(db, c, month, studentId)
  if (counts) for (const id of excluded.values()) counts.set(id, (counts.get(id) ?? 0) + 1)
  const list: Row[] = [], groups = new Map<number, Row['classes'][number] & { count: number }>()
  const issues = new Map<number, Pick<Lesson, 'id' | 'campusId' | 'teacherId' | 'time' | 'title' | 'pending'> & { missing: number }>()
  for (let i = 0; i < students.length; i += 250) {
    const batch = students.slice(i, i + 250), evidence = new Map<number, Lesson[]>()
    const stats = await attendance(batch, tz, month, 1, now, db, evidence)
    for (const { id, studentNo, name } of batch) {
      const m = stats.get(id)![0]!
      if (!m.expected) continue
      const lessons = evidence.get(id)!, classes = new Map<number, Row['classes'][number]>()
      for (const l of lessons) {
        const { id, campusId, teacherId, time, title, pending, classId } = l
        if (classId && !classes.has(classId)) {
          const group = { id: classId, name: l.group, campusId }
          classes.set(classId, group)
          if (!groups.has(classId)) groups.set(classId, { ...group, count: 0 })
          groups.get(classId)!.count++
        }
        if (!l.mark || pending) {
          if (!issues.has(id)) issues.set(id, { id, campusId, teacherId, time, title, pending, missing: 0 })
          if (!l.mark) issues.get(id)!.missing++
        }
      }
      list.push({ id, studentNo, name, ...m, classes: [...classes.values()], lessons })
    }
  }
  if (digest(config) !== digest(rules())) throw stale()
  const lessons = [...issues.values()].sort((a,b) => a.time.localeCompare(b.time) || a.id - b.id)
  const summary = { campus: c.name, timezone: tz, total: list.length, low: list.filter(r => r.rate != null && r.rate < config.residenceThreshold).length,
    missing: list.reduce((n, r) => n + r.missing, 0), unmarked: lessons.filter(s => s.missing).length, pending: lessons.filter(s => s.pending).length, lessons,
    classes: [...groups.values()] }
  return { rows: list, summary, rules: config }
}

type Snapshot = Awaited<ReturnType<typeof calculate>>
type Summary = Snapshot['summary'] & { actor: string; time: string }
export async function archive(campusId: number, month: string, version?: number, studentId?: number) {
  const a = await prisma.attendanceMonth.findFirst({ where: { campusId, month, version }, orderBy: { version: 'desc' },
    include: { rows: { where: { studentId }, select: { detail: true }, orderBy: { studentId: 'asc' } } } })
  if (!a) {
    if (version) throw notFound()
    return null
  }
  const summary = JSON.parse(a.summary) as Summary
  return { version: a.version, reason: a.reason, summary, rules: JSON.parse(a.rules) as Snapshot['rules'], rows: a.rows.map(r => JSON.parse(r.detail) as Row) }
}
export const monthStamp = (a: NonNullable<Awaited<ReturnType<typeof archive>>>) => ({ version: a.version, actor: a.summary.actor, time: a.summary.time })
export async function previousIndex(month: string, ids: number[]) {
  const batches = await latestMonths(prisma, month)
  const latest = new Map(batches.map(b => [b.campusId, { ...b, threshold: JSON.parse(b.rules).residenceThreshold as number }]))
  const index = new Map<number, { campusId: number; version: number; threshold: number; row?: Row }>()
  if (!latest.size) return index
  for (let i = 0; i < ids.length; i += 500) {
    const rows = await prisma.attendanceMonthRow.findMany({ where: { studentId: { in: ids.slice(i,i+500) }, attendanceMonth: { month } },
      select: { studentId: true, monthId: true, attendanceMonth: { select: { campusId: true } } } })
    // 与 confirmedMonths 一致：仍有本人记录的批次优先；全部被移除时保留更正版的空值。
    const effective = new Set<number>()
    for (const r of rows) {
      const b = latest.get(r.attendanceMonth.campusId)
      if (!b) continue
      const hasRow = b.id === r.monthId, old = index.get(r.studentId)
      if (old) {
        const prev = latest.get(old.campusId)!
        const older = +b.confirmedAt < +prev.confirmedAt || (+b.confirmedAt === +prev.confirmedAt && b.id <= prev.id)
        if (hasRow === effective.has(r.studentId) ? older : !hasRow) continue
      }
      if (hasRow) effective.add(r.studentId)
      index.set(r.studentId, { campusId: b.campusId, version: b.version, threshold: b.threshold })
    }
    if (!effective.size) continue
    const details = await prisma.attendanceMonthRow.findMany({ where: { studentId: { in: [...effective] }, monthId: { in: batches.map(b => b.id) } },
      select: { studentId: true, monthId: true, detail: true } })
    for (const r of details) {
      const entry = index.get(r.studentId)!
      if (latest.get(entry.campusId)?.id === r.monthId) entry.row = JSON.parse(r.detail) as Row
    }
  }
  return index
}
export function visibleClasses<T extends { campusId?: number }>(me: StaffPrincipal, groups: T[]) {
  return groups.filter(g => g.campusId == null || inCampus(me, g.campusId))
}
export function comparison(saved?: Row, live?: Row) {
  if (JSON.stringify(saved) === JSON.stringify(live)) return
  return { saved: saved?.rate ?? null, live: live?.rate ?? null, ...(!saved && { added: true }), ...(!live && { removed: true }) }
}
export function canMark(me: StaffPrincipal, teacherId: number | null) {
  return !me.readOnly && hasPerm(me, 'attendance.manage') && (hasPerm(me, 'schedule.edit') || teacherId === me.id)
}
function display(me: StaffPrincipal, snap: Snapshot, compact: boolean) {
  const summary = { ...snap.summary, classes: visibleClasses(me, snap.summary.classes), lessons: snap.summary.lessons.map(({ teacherId, ...s }) => {
    if (s.campusId != null && !inCampus(me, s.campusId)) return { time: s.time.slice(0,10), other: true, missing: !!s.missing }
    return { ...s, canMark: canMark(me, teacherId), canConfirm: !me.readOnly && (hasPerm(me,'schedule.edit') && hasPerm(me,'schedule.view') || hasPerm(me,'schedule.own') && teacherId === me.id) }
  }) }
  const rows = snap.rows.map(({ classes, lessons, ...r }) => ({ ...r,
    classes: visibleClasses(me, classes), lessons: compact ? undefined : lessons.map(({ teacherId, ...l }) =>
      l.campusId != null && !inCampus(me, l.campusId) ? { time: l.time.slice(0,10), other: true } : l) }))
  return { ...snap, rows, summary }
}
export async function preview(me: StaffPrincipal, campusId: number, month: string, version?: number, compact = false, studentId?: number, expected?: string) {
  const c = await campus(prisma, me, campusId, true), now = new Date()
  const versions = await prisma.attendanceMonth.findMany({ where: { campusId, month }, select: { version: true }, orderBy: { version: 'desc' } })
  const base = versions[0]?.version ?? 0
  const saved = base ? await archive(campusId, month, version ?? base, studentId) : null
  if (version && !saved) throw notFound()
  const counts = new Map<number,number>()
  const live = c.deletedAt ? null : await calculate(prisma, c, month, now, studentId, counts), updatedAt = digest(studentId ? live?.rows[0] : live)
  if (expected && expected !== updatedAt) throw stale()
  const before = new Map(saved?.rows.map(r => [r.id, r])), after = new Map(live?.rows.map(r => [r.id, r]))
  const changes = saved && live && !studentId ? [...new Set([...before.keys(), ...after.keys()])].filter(id => comparison(before.get(id), after.get(id))) : []
  if (studentId) return { saved: saved && display(me, saved, false).rows[0], live: live && display(me, live, false).rows[0] }
  const visible = [...counts.keys()].filter(id => inCampus(me,id))
  const names = visible.length ? await prisma.campus.findMany({ where: { id: { in: visible } }, select: { id: true, name: true } }) : []
  const excluded = names.map(c => ({ campus: c.name, count: counts.get(c.id)! }))
  const hidden = [...counts].reduce((n,[id,count]) => inCampus(me,id) ? n : n + count, 0)
  return { live: live && display(me, live, compact), saved: saved && display(me, saved, compact), changes, excluded: [...excluded, ...(hidden ? [{ count: hidden }] : [])],
    rowVersions: compact && live ? Object.fromEntries([...new Set([...before.keys(), ...after.keys()])].map(id => [id, digest(after.get(id))])) : undefined,
    updatedAt, base, versions: versions.map(v => v.version), ended: !c.deletedAt && month < fmtZoned(now, 'YYYY-MM', c.timezone) }
}
export function confirmMonth(me: StaffPrincipal, q: { campusId: number; month: string; base: number; updatedAt?: string; reason?: string }) {
  return withLock('schedule', async tx => {
    const { campusId, month, base, reason } = q, c = await campus(tx, me, campusId), now = new Date()
    if (month >= fmtZoned(now, 'YYYY-MM', c.timezone)) throw badRequest('只能确认已结束的月份')
    const last = await tx.attendanceMonth.findFirst({ where: { campusId, month }, orderBy: { version: 'desc' }, select: { version: true } })
    if ((last?.version ?? 0) !== base) throw stale()
    const snap = await calculate(tx, c, month, now)
    const updatedAt = digest(snap)
    if (q.updatedAt !== undefined && q.updatedAt !== updatedAt) throw stale()
    if (!base && !snap.rows.length) throw badRequest('当月没有应出席的学生')
    if ((base || snap.summary.missing) && !reason) throw badRequest('请填写原因')
    const a = await tx.attendanceMonth.create({ data: { campusId, month, version: base + 1, confirmedAt: now, confirmedById: me.id, reason: reason || null,
      rules: JSON.stringify(snap.rules), summary: JSON.stringify({ ...snap.summary, actor: me.name, time: fmtZoned(now, 'YYYY-MM-DD HH:mm', c.timezone) }) } })
    for (let i = 0; i < snap.rows.length; i += 100) {
      await tx.attendanceMonthRow.createMany({ data: snap.rows.slice(i, i + 100).map(r => ({ monthId: a.id, studentId: r.id, expected: r.expected,
        attended: r.attended, rate: r.rate, unmarked: r.missing, detail: JSON.stringify(r) })) })
    }
    return { id: a.id, version: a.version, updatedAt }
  }, { timeout: 60000, isolationLevel: 'Serializable' })
}

// 对外仅投影本人统计，不返回确认人、原因、名单或逐课快照。新版移除的学生不能回退到旧版。
export async function confirmedMonths(s: { id: number; enrolledAt: Date | null }, tz: string, month: string, count: number, now: Date, db: Tx = prisma, staffView = false) {
  const live = (await attendance([s], tz, month, count, now, db)).get(s.id)!
  const history = await db.attendanceMonth.findMany({ where: { rows: { some: { studentId: s.id } }, month: { gte: offsetMonth(month, 1 - count), lte: month } },
    select: { campusId: true, month: true }, distinct: ['campusId', 'month'] })
  const batches = history.length ? await db.attendanceMonth.findMany({ where: { OR: history },
    orderBy: [{ confirmedAt: 'desc' }, { id: 'desc' }], select: { id: true, campusId: true, month: true, version: true, rows: { where: { studentId: s.id }, select: { detail: true } } } }) : []
  const latest = new Map<string, typeof batches[number]>()
  for (const b of batches) {
    const key = b.campusId + ':' + b.month
    if ((latest.get(key)?.version ?? 0) < b.version) latest.set(key, b)
  }
  const months = live.map(m => {
    const candidates = [...latest.values()].filter(b => b.month === m.month)
    const batch = candidates.find(b => b.rows.length) ?? candidates[0]
    if (!batch) return m
    const row = batch.rows[0], r = row && JSON.parse(row.detail) as Row
    return { month: m.month, version: batch.version, ...(staffView && { monthId: batch.id }), expected: r?.expected ?? 0, attended: r?.attended ?? 0, rate: r?.rate ?? null,
      present: r?.present ?? 0, late: r?.late ?? 0, early: r?.early ?? 0, absent: r?.absent ?? 0, excused: r?.excused ?? 0, leave: r?.leave ?? 0, missing: r?.missing ?? 0 }
  })
  return { months, live }
}

export async function savedMissing(me: StaffPrincipal, studentId: number, monthId: number) {
  const row = await prisma.attendanceMonthRow.findFirst({ where: { monthId, studentId, student: { deletedAt: null, ...scopeWhere(me) } },
    select: { detail: true, attendanceMonth: { select: { campusId: true } } } })
  if (!row) throw notFound()
  const missing = (JSON.parse(row.detail) as Row).lessons.filter(l => !l.mark)
  const sessions = await prisma.session.findMany({ where: { id: { in: missing.map(l => l.id) } }, select: { id: true, campusId: true, teacherId: true, status: true,
    attendances: { where: { studentId }, select: { id: true } } } })
  const current = new Map(sessions.map(s => [s.id, s]))
  return missing.map(l => {
    const s = current.get(l.id)
    if (!inCampus(me, l.campusId ?? row.attendanceMonth.campusId) || (s && !inCampus(me, s.campusId))) return { time: l.time.slice(0,10), other: true }
    return { id: l.id, name: l.title, time: l.time, filled: !!s?.attendances.length, canMark: !!s && s.status !== 'CANCELLED' && !s.attendances.length && canMark(me, s.teacherId) }
  })
}

export async function attendanceMonthTodos(me: StaffPrincipal, now = new Date()) {
  if (!RULES.residenceEnabled || !hasPerm(me, 'residence.manage') || me.readOnly) return []
  const links: string[] = []
  for (const c of await monthCampuses(me, now)) {
    if (c.deletedAt) continue
    const month = c.previous
    if (await prisma.attendanceMonth.count({ where: { campusId: c.id, month } })) continue
    const { students } = await roster(prisma, c, month)
    for (let i = 0; i < students.length; i += 250) {
      const rates = await attendance(students.slice(i, i + 250), c.timezone, month, 1, now)
      if ([...rates.values()].some(m => m[0]!.expected)) {
        links.push(`/students/residence-month?campusId=${c.id}&month=${month}`)
        break
      }
    }
  }
  return links.length ? [{ key: 'attendanceMonth', label: '上月出席未确认', count: links.length, link: links[0]!, tone: 'warning' as const, icon: 'Calendar' }] : []
}

export const internalNote = '校内確認用。入管への正式な提出書類ではありません。 / 仅供校内确认，不是向入管提交的正式文件。'
export const countHeaders = ['クラス / 班级', '出席 / 出勤', '遅刻 / 迟到', '早退', '届出欠席 / 请假', '欠席 / 缺席', '版 / 版本']
export async function exportSnapshot(me: StaffPrincipal, q: { campusId: number; month: string; version?: number; live?: string; updatedAt?: string }) {
  const c = await campus(prisma, me, q.campusId, !q.live)
  const saved = q.live ? null : await archive(c.id, q.month, q.version)
  if (c.deletedAt && !saved) throw notFound()
  const snap = saved ?? await calculate(prisma, c, q.month, new Date())
  if (!saved && q.updatedAt !== undefined && digest(snap) !== q.updatedAt) throw stale()
  const stamp = saved ? `v${saved.version} · ${saved.summary.actor} · ${saved.summary.time}` : '試算 / 当前试算'
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(q.month, { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.addRow(['学籍番号 / 学号', '氏名 / 姓名', '対象月 / 月份', '出席すべき時数 / 应出席课时', '出席時数 / 出席课时', '出席率', '未点呼 / 漏点', ...countHeaders]).font = { bold: true }
  for (const r of snap.rows) {
    const row = ws.addRow([r.studentNo, r.name, q.month, r.expected, r.attended, r.rate == null ? null : r.rate / 100, r.missing,
      visibleClasses(me, r.classes).map(g => g.name).join('、'), r.present, r.late, r.early, r.excused, r.absent, stamp])
    if (r.rate != null && r.rate < snap.rules.residenceThreshold) row.getCell(6).font = { color: { argb: 'FFCC0000' } }
  }
  ws.getColumn(6).numFmt = '0.00%'
  ws.columns.forEach(col => { col.width = 23; col.alignment = { wrapText: true } })
  const info = wb.addWorksheet('校内確認・校内确认')
  info.getColumn(1).width = 95
  info.addRow([internalNote]).font = { size: 9, color: { argb: 'FF808080' } }; info.addRow([`${snap.summary.campus} · ${q.month} · ${stamp}`])
  if (saved?.reason) info.addRow([saved.reason]).alignment = { wrapText: true }
  const r = snap.rules
  info.addRow([`単位時間 / 每课时分钟数: ${r.residenceUnitMinutes} · 遅刻・早退の控除 / 迟到早退扣减: ${r.residenceLateRule} · 基準 / 阈值: ${r.residenceThreshold}%`])
  info.addRow([`届出欠席を出席扱い / 请假算出席: ${r.residenceLeaveCounts ? 'はい / 是' : 'いいえ / 否'} · VIP: ${r.residenceIncludeVip ? 'はい / 是' : 'いいえ / 否'}`])
  return wb
}
