import { workbookBuffer } from '../../lib/excel'
import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import { syncWageLater } from './wage-rules'
import ExcelJS from 'exceljs'
import { prisma } from '../../lib/prisma'
import { parse, pageQuery, pageArgs, paged, zId } from '../../lib/http'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { stale } from '../../lib/version-guard'
import { audit } from '../../lib/audit'
import { fmtZoned } from '../../lib/time'
import { andCampus, assertCampus, perm, staff, hasPerm, scopeWhere, type StaffPrincipal } from '../../plugins/auth'
import { DICTS, RULES } from '../../dict'
import { dateFilter } from './util'
import { isExpected } from '../../lib/attslots'
import { recomputeLater } from '../learning/alerts'
import { assertNotTermSection } from '../../lib/termsection'

const ATT_STATUSES = ['PRESENT', 'ABSENT', 'LEAVE', 'LATE', 'EARLY_LEAVE'] as const
/** 计入「出勤次数」的状态 */
const ATTENDED = new Set(['PRESENT', 'LATE', 'EARLY_LEAVE'])
const attLabel = (v: string) => DICTS.attendanceStatuses.find((o) => o.value === v)?.label ?? v

/** 教师只有 attendance.manage 而无 schedule.edit：只看自己的课次 */
const onlyOwn = (me: StaffPrincipal) => !hasPerm(me, 'schedule.edit')

const canBackfill = (me: StaffPrincipal) => me.dataScope === 'ALL' || hasPerm(me, '*') || !onlyOwn(me) || me.identity === 'STAFF'

export function sessionScope(me: StaffPrincipal): Prisma.SessionWhereInput {
  if (onlyOwn(me)) return { teacherId: me.id }
  return scopeWhere(me) as Prisma.SessionWhereInput
}

// 在留统计可选计入 VIP。确认扣时不等于出席，仍由老师按实际情况点名。
function rollCallScope(me: StaffPrincipal): Prisma.SessionWhereInput {
  const classes = { kind: 'CLASS', classGroupId: { not: null } }
  if (!RULES.residenceEnabled || !RULES.residenceIncludeVip) return { ...classes, ...sessionScope(me) }
  return { ...sessionScope(me), OR: [classes, {
    kind: 'VIP', ...scopeWhere(me), vipPackage: { deletedAt: null, student: { deletedAt: null, ...scopeWhere(me) } },
  }] }
}

/** 能否管理某个班课的名单 */
async function assertClassAccess(me: StaffPrincipal, classGroupId: number) {
  const cg = await prisma.classGroup.findFirst({ where: { id: classGroupId, deletedAt: null }, include: { section: { select: { id: true } } } })
  if (!cg) throw notFound('班课不存在')
  if (onlyOwn(me) && !hasPerm(me, 'class.manage')) {
    const own = cg.teacherId === me.id || (await prisma.session.count({ where: { classGroupId, teacherId: me.id } })) > 0
    if (!own) throw forbidden('只能管理本人任课班级的名单')
  } else {
    assertCampus(me, cg.campusId)
  }
  return cg
}

const statsQuery = z.object({
  classGroupId: z.coerce.number().int().optional(),
  studentId: z.coerce.number().int().optional(),
  productId: z.coerce.number().int().optional(),
  campusId: z.coerce.number().int().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
})
type StatsQuery = z.infer<typeof statsQuery>

interface StudentStat {
  studentId: number
  studentNo: string
  name: string
  classNames: string[]
  total: number
  present: number
  absent: number
  leave: number
  late: number
  earlyLeave: number
  unrecorded: number
  attended: number
  rate: number | null
}

/** 出勤统计：总课次 = 该生所在班已开始且未取消的课次；出勤次数 = 出勤 + 迟到 + 早退 */
async function computeStats(me: StaffPrincipal, q: StatsQuery) {
  const cgWhere: Prisma.ClassGroupWhereInput = { deletedAt: null }
  if (q.classGroupId) cgWhere.id = q.classGroupId
  if (q.productId) cgWhere.productId = q.productId
  if (q.campusId) cgWhere.campusId = q.campusId
  const active = { kind: 'CLASS', status: { not: 'CANCELLED' }, startAt: { lte: new Date(), ...dateFilter(q.from, q.to) } }
  if (q.studentId) cgWhere.AND = [{ OR: [
    { students: { some: { studentId: q.studentId } } },
    { sessions: { some: { ...active, attendances: { some: { studentId: q.studentId } } } } },
  ] }]
  if (onlyOwn(me)) cgWhere.OR = [{ teacherId: me.id }, { sessions: { some: { teacherId: me.id } } }]
  else Object.assign(cgWhere, scopeWhere(me))

  const groups = await prisma.classGroup.findMany({
    where: cgWhere,
    select: { id: true, name: true, students: { select: { joinedAt: true, student: { select: { id: true, name: true, studentNo: true, deletedAt: true } } } } },
    orderBy: { id: 'desc' },
  })
  const groupIds = groups.map((g) => g.id)
  const sessionWhere: Prisma.SessionWhereInput = {
    classGroupId: { in: groupIds },
    ...active,
  }
  const sessions = await prisma.session.findMany({
    where: sessionWhere,
    select: { id: true, classGroupId: true, startAt: true, endAt: true, title: true, teacher: { select: { name: true } } },
    orderBy: { startAt: 'asc' },
  })
  const sessionIds = sessions.map((s) => s.id)
  const atts = await prisma.attendance.findMany({
    where: { sessionId: { in: sessionIds }, ...(q.studentId ? { studentId: q.studentId } : {}) },
    include: { student: { select: { id: true, name: true, studentNo: true } } },
  })

  const sessionsByClass = new Map<number, number[]>()
  const endOf = new Map<number, Date>()
  for (const s of sessions) {
    const arr = sessionsByClass.get(s.classGroupId!) ?? []
    arr.push(s.id)
    sessionsByClass.set(s.classGroupId!, arr)
    endOf.set(s.id, s.endAt)
  }
  const attMap = new Map<string, string>() // `${sessionId}:${studentId}` → status
  for (const a of atts) attMap.set(`${a.sessionId}:${a.studentId}`, a.status)

  const studentStats = new Map<number, StudentStat>()
  const byClass: { classGroupId: number; name: string; students: number; sessions: number; slots: number; attended: number; absent: number; leave: number; rate: number | null }[] = []

  for (const g of groups) {
    const sIds = sessionsByClass.get(g.id) ?? []
    // 名单成员 + 有出勤记录但已移出班级的学生
    const members = new Map<number, { id: number; name: string; studentNo: string }>()
    const joined = new Map<number, { joinedAt: Date }>()
    for (const l of g.students) if (!l.student.deletedAt) {
      members.set(l.student.id, l.student)
      joined.set(l.student.id, l)
    }
    for (const a of atts) if (sIds.includes(a.sessionId) && !members.has(a.studentId)) members.set(a.studentId, a.student)
    if (q.studentId) for (const id of [...members.keys()]) if (id !== q.studentId) members.delete(id)

    const cls = { classGroupId: g.id, name: g.name, students: members.size, sessions: sIds.length, slots: 0, attended: 0, absent: 0, leave: 0, rate: null as number | null }
    for (const st of members.values()) {
      let row = studentStats.get(st.id)
      if (!row) {
        row = { studentId: st.id, studentNo: st.studentNo, name: st.name, classNames: [], total: 0, present: 0, absent: 0, leave: 0, late: 0, earlyLeave: 0, unrecorded: 0, attended: 0, rate: null }
        studentStats.set(st.id, row)
      }
      row.classNames.push(g.name)
      for (const sid of sIds) {
        const status = attMap.get(`${sid}:${st.id}`)
        // 插班前的课、退班后没有记录的课不计入（口径见 lib/attslots）
        if (!isExpected(!!status, joined.get(st.id), endOf.get(sid)!)) continue
        row.total++
        cls.slots++
        if (!status) row.unrecorded++
        else if (status === 'PRESENT') row.present++
        else if (status === 'ABSENT') row.absent++
        else if (status === 'LEAVE') row.leave++
        else if (status === 'LATE') row.late++
        else if (status === 'EARLY_LEAVE') row.earlyLeave++
        if (status && ATTENDED.has(status)) cls.attended++
        if (status === 'ABSENT') cls.absent++
        if (status === 'LEAVE') cls.leave++
      }
    }
    cls.rate = cls.slots ? Math.round((cls.attended / cls.slots) * 1000) / 10 : null
    byClass.push(cls)
  }
  const students = [...studentStats.values()].map((r) => {
    r.attended = r.present + r.late + r.earlyLeave
    r.rate = r.total ? Math.round((r.attended / r.total) * 1000) / 10 : null
    return r
  })
  students.sort((a, b) => a.studentNo.localeCompare(b.studentNo))

  const totalSlots = students.reduce((s, r) => s + r.total, 0)
  const totalAttended = students.reduce((s, r) => s + r.attended, 0)
  const summary = {
    classes: groups.length,
    sessions: sessions.length,
    students: students.length,
    slots: totalSlots,
    attended: totalAttended,
    rate: totalSlots ? Math.round((totalAttended / totalSlots) * 1000) / 10 : null,
  }
  return { students, byClass, summary, sessions, atts, groups }
}

export default async function (app: FastifyInstance) {
  const guard = { preHandler: perm('attendance.manage') }

  /** 班课课次列表（点名入口） */
  app.get('/attendance/sessions', guard, async (req) => {
    const me = staff(req)
    const q = parse(
      pageQuery.extend({
        classGroupId: z.coerce.number().int().optional(),
        teacherId: z.coerce.number().int().optional(),
        progress: z.enum(['pending', 'future', 'all']).optional(),
        campusId: z.coerce.number().int().optional(),
        from: z.coerce.date().optional(),
        to: z.coerce.date().optional(),
      }),
      req.query,
    )
    const where: Prisma.SessionWhereInput = { status: { not: 'CANCELLED' }, ...rollCallScope(me) }
    if (q.classGroupId) where.classGroupId = q.classGroupId
    if (q.teacherId && !onlyOwn(me)) where.teacherId = q.teacherId
    andCampus(where, q.campusId)
    const df = dateFilter(q.from, q.to)
    const pending = q.progress === 'pending'
    const now = new Date()
    if (pending) where.startAt = { ...df, lte: now }
    else if (q.progress === 'future') where.startAt = { ...df, gt: now }
    else if (df) where.startAt = df
    const fetchRows = (skip: number, take: number) => prisma.session.findMany({
      where, skip, take,
      orderBy: [{ startAt: q.progress === 'future' ? 'asc' : 'desc' }, { id: 'desc' }],
      include: {
        classGroup: { select: { id: true, name: true, students: { where: { student: { deletedAt: null } }, select: { studentId: true, joinedAt: true } } } },
        room: { select: { id: true, name: true } },
        teacher: { select: { id: true, name: true } },
        attendances: { select: { studentId: true, status: true } },
      },
    })
    type Row = Awaited<ReturnType<typeof fetchRows>>[number]
    const summarize = ({ attendances, classGroup, ...s }: Row) => ({
      ...s,
      classGroup: classGroup ? { id: classGroup.id, name: classGroup.name } : null,
      expected: s.kind === 'VIP' ? 1 : new Set([...attendances.map(a => a.studentId),
        ...(classGroup?.students ?? []).filter(m => isExpected(false, m, s.endAt)).map(m => m.studentId)]).size,
      recorded: attendances.length,
      attended: attendances.filter((a) => ATTENDED.has(a.status)).length,
      absent: attendances.filter((a) => a.status === 'ABSENT').length,
      leave: attendances.filter((a) => a.status === 'LEAVE').length,
    })
    const { skip, take } = pageArgs(q)
    if (!pending) {
      const [rows, total] = await Promise.all([fetchRows(skip, take), prisma.session.count({ where })])
      return paged(rows.map(summarize), total, q)
    }
    // 按同一套入班时间和历史点名口径筛选，再分页。分批读，避免清空日期时载入全部花名册。
    const ongoing: ReturnType<typeof summarize>[] = []
    const ended: ReturnType<typeof summarize>[] = []
    let total = 0
    const batch = 250
    for (let offset = 0; ; offset += batch) {
      const rows = await fetchRows(offset, batch)
      for (const row of rows) {
        const item = summarize(row)
        if (item.recorded >= item.expected) continue
        const group = item.endAt > now ? ongoing : ended
        if (group.length < skip + take) group.push(item)
        total++
      }
      if (rows.length < batch) break
    }
    return paged(ongoing.concat(ended).slice(skip, skip + take), total, q)
  })

  /** 点名表：该班全部学生 + 当前出勤状态 */
  app.get('/attendance/sessions/:sessionId', guard, async (req) => {
    const me = staff(req)
    const { sessionId } = parse(z.object({ sessionId: zId }), req.params)
    const s = await prisma.session.findFirst({
      where: { id: sessionId, ...rollCallScope(me) },
      include: {
        vipPackage: { select: { student: { select: { id: true, name: true, studentNo: true, nameAlt: true } } } },
        classGroup: { select: { id: true, name: true, students: { include: { student: { select: { id: true, name: true, studentNo: true, nameAlt: true, deletedAt: true } } } } } },
        room: { select: { name: true } },
        teacher: { select: { name: true } },
        attendances: { include: { student: { select: { id: true, name: true, studentNo: true, nameAlt: true } } } },
      },
    })
    if (!s) throw notFound('课次不存在或无权查看')
    const { beforeJoin } = parse(z.object({ beforeJoin: z.literal('1').optional() }), req.query)
    const backfill = s.kind === 'CLASS' && canBackfill(me)
    const att = new Map(s.attendances.map((a) => [a.studentId, a]))
    // 有「当时还没入班」的学员才显示补录开关
    const hasEarlier = (s.classGroup?.students ?? []).some((l) => !l.student.deletedAt && !isExpected(att.has(l.studentId), l, s.endAt))
    const deviceCount = new Map<string, number>()
    for (const a of s.attendances) if (a.checkinDevice) deviceCount.set(a.checkinDevice, (deviceCount.get(a.checkinDevice) ?? 0) + 1)
    const roster = new Map<number, { id: number; name: string; studentNo: string; nameAlt: string | null }>()
    for (const l of s.classGroup?.students ?? []) if (!l.student.deletedAt &&
      ((backfill && beforeJoin) || isExpected(att.has(l.studentId), l, s.endAt))) roster.set(l.student.id, l.student)
    if (s.kind === 'VIP' && s.vipPackage) roster.set(s.vipPackage.student.id, s.vipPackage.student)
    else for (const a of s.attendances) if (!roster.has(a.studentId)) roster.set(a.studentId, a.student)
    const students = [...roster.values()]
      .sort((a, b) => a.studentNo.localeCompare(b.studentNo))
      .map((st) => {
        const a = att.get(st.id)
        return {
          ...st, status: a?.status ?? null, note: a?.note ?? null, recordedAt: a?.recordedAt ?? null,
          source: a?.source ?? null, checkedInAt: a?.checkedInAt ?? null,
          // 同一台设备给多名学员签到（可能是代签），只提示不拦截
          sameDevice: !!a?.checkinDevice && (deviceCount.get(a.checkinDevice) ?? 0) > 1,
        }
      })
    const changes = await prisma.attendanceChange.count({ where: { sessionId } })
    const { attendances: _a, vipPackage: _vip, classGroup, ...rest } = s
    void _a
    return { backfill: backfill && (hasEarlier || !!beforeJoin), session: { ...rest, classGroup: classGroup ? { id: classGroup.id, name: classGroup.name } : null }, students, changes }
  })

  /** 保存点名（upsert） */
  app.put('/attendance/sessions/:sessionId', guard, async (req) => {
    const me = staff(req)
    const { sessionId } = parse(z.object({ sessionId: zId }), req.params)
    const body = parse(
      z.object({
        beforeJoin: z.boolean().optional(),
        records: z
          .array(z.object({ studentId: zId, status: z.enum(ATT_STATUSES), note: z.string().trim().max(500).nullish(), originalStatus: z.string().nullish(), originalNote: z.string().nullish() }))
          .min(1, '没有要保存的记录'),
      }),
      req.body,
    )
    const save = async () => {
      // 占锁时写回原来的 updatedAt：点名没有改排课，不能让打开着的排课表单误报冲突
      const head = await prisma.session.findUnique({ where: { id: sessionId }, select: { updatedAt: true } })
      if (!head) throw notFound('课次不存在或无权操作')
      return prisma.$transaction(async tx => {
        if (!(await tx.session.updateMany({ where: { id: sessionId, updatedAt: head.updatedAt }, data: { updatedAt: head.updatedAt } })).count) throw stale()
        const s = await tx.session.findFirst({
          where: { id: sessionId, ...rollCallScope(me) },
          include: {
            vipPackage: { select: { studentId: true } },
            classGroup: { select: { students: { where: { student: { deletedAt: null } }, select: { studentId: true, joinedAt: true } } } },
            attendances: { select: { studentId: true, status: true, note: true, source: true } },
          },
        })
        if (!s) throw notFound('课次不存在或无权操作')
        if (s.status === 'CANCELLED') throw badRequest('该课次已取消，不能点名')
        const prev = new Map(s.attendances.map(a => [a.studentId, a]))
        const allowed = new Set(s.kind === 'VIP' ? [s.vipPackage!.studentId] : prev.keys())
        const backfill = body.beforeJoin && canBackfill(me)
        for (const m of s.classGroup?.students ?? []) if (s.kind === 'CLASS' && (backfill || isExpected(false, m, s.endAt))) allowed.add(m.studentId)
        const touched: number[] = [], conflicts: number[] = []
        const now = new Date()
        let changedStatus = 0
        for (const r of body.records) {
          const { studentId } = r
          if (!allowed.delete(studentId)) throw badRequest('存在不属于该班级的学生，请先把学生加入班级名单')
          const old = prev.get(studentId)
          const changeStatus = r.status !== r.originalStatus
          const changeNote = r.note !== undefined && (r.originalNote === undefined || (r.note || null) !== (r.originalNote || null))
          const note = changeNote ? r.note || null : old?.note ?? null
          if ((changeStatus && r.originalStatus !== undefined && r.originalStatus !== (old?.status ?? null) && r.status !== old?.status) ||
              (changeNote && r.originalNote !== undefined && (r.originalNote || null) !== (old?.note || null) && note !== (old?.note || null))) {
            conflicts.push(studentId)
            continue
          }
          if (!old) {
            await tx.attendance.create({ data: { sessionId, studentId, status: r.status, note, recordedById: me.id, recordedAt: now } })
            changedStatus++
          } else {
            const statusChanged = changeStatus && old.status !== r.status
            if (!statusChanged && old.note === note) continue
            await tx.attendance.update({
              where: { sessionId_studentId: { sessionId, studentId } },
              // 保留首次点名时间，工资补差要区分审核前已有的考勤和审核后补录。
              data: { note, recordedById: me.id, ...(statusChanged ? { status: r.status, source: 'STAFF' } : {}) },
            })
            if (statusChanged) {
              changedStatus++
              await tx.attendanceChange.create({ data: { sessionId, studentId, fromStatus: old.status, toStatus: r.status, fromSource: old.source, byId: me.id, at: now } })
            }
          }
          touched.push(studentId)
        }
        return { touched, changedStatus, conflicts, confirmed: s.status === 'CONFIRMED' }
      }, { timeout: 30000 })
    }
    // 自助签到可能先插入同一行，或课次刚被改过：回滚后按最新记录重新合并。
    const { touched, changedStatus, conflicts, confirmed } = await save().catch(err => {
      if (err.code === 'P2002' || err.code === 'CONFLICT') return save()
      throw err
    })
    await audit(req, 'update', 'Attendance', sessionId, { saved: touched.length, changed: changedStatus })
    if (touched.length) recomputeLater(touched)
    // 按实际出勤人数计薪时，点名会影响自动生成的工资
    if (confirmed && changedStatus) syncWageLater([sessionId], app.log)
    return { ok: !conflicts.length, saved: touched.length, conflicts }
  })

  /** 点名修改记录 */
  app.get('/attendance/sessions/:sessionId/changes', guard, async (req) => {
    const me = staff(req)
    const { sessionId } = parse(z.object({ sessionId: zId }), req.params)
    const s = await prisma.session.findFirst({ where: { id: sessionId, ...rollCallScope(me) }, select: { id: true } })
    if (!s) throw notFound('课次不存在或无权查看')
    const rows = await prisma.attendanceChange.findMany({
      where: { sessionId },
      orderBy: { at: 'desc' },
      take: 200,
      include: { student: { select: { name: true, studentNo: true } } },
    })
    const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.byId).filter((x): x is number => !!x) } }, select: { id: true, name: true } })
    const names = new Map(users.map((u) => [u.id, u.name]))
    return rows.map((r) => ({ id: r.id, student: r.student, fromStatus: r.fromStatus, toStatus: r.toStatus, fromSource: r.fromSource, by: r.byId ? names.get(r.byId) ?? null : null, at: r.at }))
  })

  // ---------------- 班级名单 ----------------
  app.get('/attendance/classes/:classGroupId/students', guard, async (req) => {
    const me = staff(req)
    const { classGroupId } = parse(z.object({ classGroupId: zId }), req.params)
    const cg = await assertClassAccess(me, classGroupId)
    const manager = !onlyOwn(me) || hasPerm(me, 'class.manage')
    const links = await prisma.classGroupStudent.findMany({
      where: { classGroupId, student: { deletedAt: null } },
      include: { student: { select: { id: true, name: true, studentNo: true, nameAlt: true, status: true, phone: manager } } },
      orderBy: { joinedAt: 'asc' },
    })
    return { classGroup: { id: cg.id, name: cg.name, rosterLocked: !!cg.section }, items: links.map((l) => ({ ...l.student, phone: manager ? l.student.phone : null, joinedAt: l.joinedAt })) }
  })

  /** 添加学生：studentIds 选择，或 importText 粘贴学号/姓名（一行一个） */
  app.post('/attendance/classes/:classGroupId/students', guard, async (req) => {
    const me = staff(req)
    const { classGroupId } = parse(z.object({ classGroupId: zId }), req.params)
    const body = parse(z.object({ studentIds: z.array(zId).optional(), importText: z.string().optional() }), req.body)
    await assertClassAccess(me, classGroupId)
    await assertNotTermSection(classGroupId)

    const visible = { ...scopeWhere(me), deletedAt: null }
    const ids = new Set(body.studentIds ?? [])
    const matched: { line: string; studentId: number; name: string; studentNo: string }[] = []
    const unmatched: { line: string; reason: string }[] = []
    const lines = (body.importText ?? '')
      .split(/\r?\n/)
      .map((l) => l.split(/[\t,，]/)[0].trim())
      .filter(Boolean)
    for (const line of lines) {
      const byNo = await prisma.student.findFirst({ where: { ...visible, studentNo: line }, select: { id: true, name: true, studentNo: true } })
      if (byNo) {
        matched.push({ line, studentId: byNo.id, name: byNo.name, studentNo: byNo.studentNo })
        ids.add(byNo.id)
        continue
      }
      const byName = await prisma.student.findMany({ where: { ...visible, OR: [{ name: line }, { nameAlt: line }] }, select: { id: true, name: true, studentNo: true }, take: 3 })
      if (byName.length === 1) {
        matched.push({ line, studentId: byName[0].id, name: byName[0].name, studentNo: byName[0].studentNo })
        ids.add(byName[0].id)
      } else unmatched.push({ line, reason: byName.length ? '同名学员多于 1 人，请改用学号' : '未找到该学号 / 姓名' })
    }
    if (!ids.size) return { added: 0, existed: 0, matched, unmatched }
    const valid = await prisma.student.findMany({ where: { ...visible, id: { in: [...ids] } }, select: { id: true } })
    const existing = await prisma.classGroupStudent.findMany({ where: { classGroupId, studentId: { in: valid.map((v) => v.id) } }, select: { studentId: true } })
    const existSet = new Set(existing.map((e) => e.studentId))
    const toAdd = valid.map((v) => v.id).filter((id) => !existSet.has(id))
    if (toAdd.length) await prisma.classGroupStudent.createMany({ data: toAdd.map((studentId) => ({ classGroupId, studentId })) })
    await audit(req, 'create', 'ClassGroupStudent', classGroupId, { added: toAdd })
    return { added: toAdd.length, existed: existSet.size, matched, unmatched }
  })

  app.delete('/attendance/classes/:classGroupId/students/:studentId', guard, async (req) => {
    const me = staff(req)
    const { classGroupId, studentId } = parse(z.object({ classGroupId: zId, studentId: zId }), req.params)
    await assertClassAccess(me, classGroupId)
    await assertNotTermSection(classGroupId)
    const r = await prisma.classGroupStudent.deleteMany({ where: { classGroupId, studentId } })
    if (!r.count) throw notFound('该学生不在班级名单中')
    await audit(req, 'delete', 'ClassGroupStudent', classGroupId, { studentId })
    return { ok: true }
  })

  /** 筛选用：有班课关联的课程（单期课程） */
  app.get('/attendance/products', guard, async () =>
    prisma.courseProduct.findMany({
      where: { deletedAt: null, classGroups: { some: { deletedAt: null } } },
      select: { id: true, name: true },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    }),
  )

  // ---------------- 统计 / 导出 ----------------
  app.get('/attendance/stats', guard, async (req) => {
    const me = staff(req)
    const q = parse(statsQuery, req.query)
    const { students, byClass, summary } = await computeStats(me, q)
    return { students, byClass, summary, formula: '出勤率 = 出勤次数 ÷ 应出席课次 × 100%；出勤次数 = 出勤 + 迟到 + 早退；应出席课次 = 所在班级已开始且未取消的课次（插班前的不计入，退班后只计有点名记录的）' }
  })

  app.get('/attendance/export', guard, async (req, reply: FastifyReply) => {
    const me = staff(req)
    const q = parse(statsQuery, req.query)
    const { students, byClass, sessions, atts, groups } = await computeStats(me, q)
    const wb = new ExcelJS.Workbook()

    const ws1 = wb.addWorksheet('出勤统计')
    ws1.columns = [
      { header: '学号', key: 'studentNo', width: 14 },
      { header: '姓名', key: 'name', width: 12 },
      { header: '班级', key: 'classes', width: 30 },
      { header: '总课次', key: 'total', width: 8 },
      { header: '出勤', key: 'present', width: 8 },
      { header: '迟到', key: 'late', width: 8 },
      { header: '早退', key: 'earlyLeave', width: 8 },
      { header: '缺席', key: 'absent', width: 8 },
      { header: '请假', key: 'leave', width: 8 },
      { header: '未记录', key: 'unrecorded', width: 8 },
      { header: '出勤次数', key: 'attended', width: 10 },
      { header: '出勤率', key: 'rate', width: 10 },
    ]
    for (const r of students) ws1.addRow({ ...r, classes: r.classNames.join('、'), rate: r.rate == null ? '-' : `${r.rate}%` })
    ws1.addRow([])
    ws1.addRow(['口径：出勤率 = 出勤次数 ÷ 总课次 × 100%；出勤次数 = 出勤 + 迟到 + 早退'])

    const ws2 = wb.addWorksheet('出勤明细')
    ws2.columns = [
      { header: '日期', key: 'date', width: 18 },
      { header: '班级', key: 'cls', width: 26 },
      { header: '老师', key: 'teacher', width: 12 },
      { header: '学号', key: 'studentNo', width: 14 },
      { header: '姓名', key: 'name', width: 12 },
      { header: '状态', key: 'status', width: 10 },
      { header: '备注', key: 'note', width: 30 },
    ]
    const sessMap = new Map(sessions.map((s) => [s.id, s]))
    const clsName = new Map(groups.map((g) => [g.id, g.name]))
    const sorted = [...atts].sort((a, b) => +sessMap.get(a.sessionId)!.startAt - +sessMap.get(b.sessionId)!.startAt || a.student.studentNo.localeCompare(b.student.studentNo))
    for (const a of sorted) {
      const s = sessMap.get(a.sessionId)!
      ws2.addRow({ date: fmtZoned(s.startAt), cls: clsName.get(s.classGroupId!) ?? s.title, teacher: s.teacher?.name ?? '', studentNo: a.student.studentNo, name: a.student.name, status: attLabel(a.status), note: a.note ?? '' })
    }

    const ws3 = wb.addWorksheet('班级汇总')
    ws3.columns = [
      { header: '班级', key: 'name', width: 28 },
      { header: '学生数', key: 'students', width: 10 },
      { header: '课次数', key: 'sessions', width: 10 },
      { header: '应出勤人次', key: 'slots', width: 12 },
      { header: '出勤人次', key: 'attended', width: 12 },
      { header: '缺席', key: 'absent', width: 8 },
      { header: '请假', key: 'leave', width: 8 },
      { header: '出勤率', key: 'rate', width: 10 },
    ]
    for (const c of byClass) ws3.addRow({ ...c, rate: c.rate == null ? '-' : `${c.rate}%` })
    for (const ws of [ws1, ws2, ws3]) ws.getRow(1).font = { bold: true }

    const name = `出勤统计_${fmtZoned(new Date(), 'YYYYMMDD')}.xlsx`
    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
    return reply.send(await workbookBuffer(wb))
  })
}
