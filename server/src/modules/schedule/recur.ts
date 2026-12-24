import { z } from 'zod'
import type { Prisma, Session } from '../../generated/prisma/client'
import type { Tx } from '../../lib/prisma'
import { zId } from '../../lib/http'
import { holidays } from '../../lib/holidays'
import { dayjs } from '../../lib/time'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors'
import { assertCampus, hasPerm, type StaffPrincipal } from '../../plugins/auth'
import { RULES } from '../../dict'
import { recordChanges } from './notices'
import {
  adjustHours, assertRange, campusTz, canEditSession, cancelSession, durationHours, expandDates,
  findConflicts, isOwnOnly, loadBookablePackage, localParts, remainingOf, reserveHours, round2, zHHmm, zoned,
} from './service'

const zHours = z.coerce.number().min(0, '课时不能为负').max(12, '单节课时不能超过 12h')
const zKind = z.enum(['CLASS', 'VIP', 'OTHER'])
export const zScope = z.enum(['one', 'following', 'all']).default('one')

const zSessionBase = z.object({
  kind: zKind,
  campusId: zId.optional().nullable(),
  title: z.string().trim().max(100).optional().nullable(),
  roomId: zId.optional().nullable(),
  teacherId: zId.optional().nullable(),
  classGroupId: zId.optional().nullable(),
  vipPackageId: zId.optional().nullable(),
  hours: zHours.optional().nullable(),
  note: z.string().trim().max(1000).optional().nullable(),
  force: z.boolean().optional(),
  /** false = 这次改动不通知学员和老师 */
  notify: z.boolean().optional(),
})
type SessionBase = z.infer<typeof zSessionBase>

interface Resolved {
  kind: string
  campusId: number
  tz: string
  title: string
  roomId: number | null
  teacherId: number | null
  classGroupId: number | null
  vipPackageId: number | null
  /** 单节课时（VIP 扣除；班课记录时长；其他占用为 0） */
  hours: number
  note: string | null
}

async function resolveInput(tx: Tx, me: StaffPrincipal, b: SessionBase, duration: number, preview = false, existing = false): Promise<Resolved> {
  let campusId = b.campusId ?? null
  /** 校区优先级：显式传入 > 教室所在校区 > 班级 / 学员所在校区 */
  let fallbackCampus: number | null = null
  let title = b.title || ''
  let teacherId = b.teacherId ?? null
  let roomId = b.roomId ?? null
  let hours = 0

  if (existing) {
    hours = b.kind === 'OTHER' ? 0 : b.hours ?? duration
    if (b.kind === 'VIP' && round2(hours) <= 0) throw badRequest('VIP 课时必须大于 0')
  } else if (b.kind === 'CLASS' && (!preview || b.classGroupId)) {
    if (!b.classGroupId) throw badRequest('请选择班课')
    const cg = await tx.classGroup.findFirst({ where: { id: b.classGroupId, deletedAt: null } })
    if (!cg) throw badRequest('班课不存在')
    if (cg.status !== 'ACTIVE') throw badRequest('该班课已结课，不能再排课')
    // 班课默认只能由教务排；教师需要「为本人任课的班级排班课」权限
    if (isOwnOnly(me) && !hasPerm(me, 'schedule.class_own')) throw forbidden('没有排班课的权限，班课请由教务安排')
    // 教师只能给自己任课的班级排课（否则可借此取得其他班级的点名、成绩等访问权）
    if (isOwnOnly(me) && cg.teacherId !== me.id && !(await tx.session.count({ where: { classGroupId: cg.id, teacherId: me.id } })))
      throw forbidden('只能为本人任课的班级排课')
    fallbackCampus = cg.campusId
    title ||= cg.name
    if (b.teacherId === undefined) teacherId = cg.teacherId
    if (b.roomId === undefined) roomId = cg.defaultRoomId
    hours = b.hours ?? duration
  } else if (b.kind === 'VIP' && (!preview || b.vipPackageId)) {
    if (!b.vipPackageId) throw badRequest('请选择 VIP 课时包')
    const pkg = await loadBookablePackage(tx, b.vipPackageId)
    fallbackCampus = pkg.student.campusId
    title ||= `VIP ${pkg.student.name}`
    if (b.teacherId === undefined && pkg.teachers.length === 1) teacherId = pkg.teachers[0].teacherId
    if (isOwnOnly(me) && !pkg.teachers.some((t) => t.teacherId === me.id)) throw forbidden('您不是该 VIP 学生的任课老师')
    hours = b.hours ?? duration
    if (round2(hours) <= 0) throw badRequest('VIP 课时必须大于 0')
  } else {
    if (!preview && !title) throw badRequest('请填写占用事由（标题）')
    hours = 0
  }

  if (roomId) {
    const room = await tx.room.findUnique({ where: { id: roomId } })
    if (!room || !room.active) throw badRequest('教室不存在或已停用')
    if (campusId && room.campusId !== campusId) throw badRequest('所选教室不属于该校区')
    if (b.kind === 'VIP' && !room.allowVip) throw badRequest(`教室「${room.name}」不可用于 VIP 课`)
    campusId = room.campusId
  }
  else if (!preview && RULES.sessionRoomRequired) throw badRequest('请选择教室')
  campusId ??= fallbackCampus
  if (!campusId) throw badRequest('请选择校区')
  if (teacherId) {
    const t = await tx.user.findFirst({ where: { id: teacherId, deletedAt: null }, select: { id: true } })
    if (!t) throw badRequest('老师不存在')
  }
  if ((!preview || teacherId) && isOwnOnly(me) && teacherId !== me.id) throw forbidden('教师只能为自己安排课次')
  // 教务：数据范围不是「全部」时只能在本校区排课
  if (!existing && !isOwnOnly(me)) assertCampus(me, campusId, '只能在本校区排课')

  return {
    kind: b.kind, campusId, tz: await campusTz(tx, campusId), title, roomId, teacherId,
    classGroupId: b.kind === 'CLASS' ? b.classGroupId! : null,
    vipPackageId: b.kind === 'VIP' ? b.vipPackageId! : null,
    hours: round2(hours), note: b.note || null,
  }
}

const canForce = (me: StaffPrincipal, force?: boolean) => !!force && hasPerm(me, 'schedule.edit')

/** 系列中参与批量操作的课次 */
export async function seriesTargets(tx: Tx, target: { id: number; seriesId: number | null; startAt: Date }, scope: 'one' | 'following' | 'all') {
  if (scope === 'one' || !target.seriesId) return null
  return tx.session.findMany({
    where: { seriesId: target.seriesId, status: 'SCHEDULED', ...(scope === 'following' ? { startAt: { gte: target.startAt } } : {}) },
    orderBy: { startAt: 'asc' },
  })
}

export async function updateSession(tx: Tx, me: StaffPrincipal, id: number, b: z.infer<typeof zUpdate>) {
  if (b.repeat) return saveRepeat(tx, me, b, id)
  if (b.teacherId !== undefined && isOwnOnly(me) && b.teacherId !== me.id) throw forbidden('教师只能把课次安排给自己')

  const target = await tx.session.findUnique({ where: { id } })
  if (!target) throw notFound('课次不存在')
  if (!canEditSession(me, target)) throw forbidden('只能修改自己的课次')
  if (target.status === 'CANCELLED') throw badRequest('已取消的课次不能修改')

  // ---- 已确认：只允许改备注；VIP 课时修正需 vip.delete_confirmed ----
  if (target.status === 'CONFIRMED') {
    const tz = await campusTz(tx, target.campusId)
    const st = localParts(target.startAt, tz), et = localParts(target.endAt, tz)
    const changed =
      (b.title !== undefined && b.title !== target.title) ||
      (b.roomId !== undefined && b.roomId !== target.roomId) ||
      (b.teacherId !== undefined && b.teacherId !== target.teacherId) ||
      (b.date !== undefined && b.date !== st.date) ||
      (b.startTime !== undefined && b.startTime !== st.time) ||
      (b.endTime !== undefined && b.endTime !== et.time)
    if (changed) throw badRequest('已确认的课次只能修改备注')
    const hoursChanged = b.hours !== undefined && Math.abs(b.hours - target.hours) > 1e-6
    if (hoursChanged) {
      if (target.kind !== 'VIP') throw badRequest('已确认的课次只能修改备注')
      if (!hasPerm(me, 'vip.delete_confirmed')) throw forbidden('修改已确认 VIP 课次的课时需要「删除已确认的 VIP 课次」权限')
    }
    const saved = await tx.session.updateMany({ where: { id, status: 'CONFIRMED', updatedAt: target.updatedAt },
      data: { note: b.note === undefined ? undefined : b.note || null, hours: hoursChanged ? round2(b.hours!) : undefined } })
    if (!saved.count) throw conflict('课次状态已变化，请刷新后重试')
    if (hoursChanged && target.vipPackageId) await adjustHours(tx, target.vipPackageId, round2(b.hours! - target.hours), 'used')
    return { updated: 1, skipped: 0, hoursDelta: hoursChanged ? round2(b.hours! - target.hours) : 0 }
  }

  // ---- 待确认：可改全部字段 ----
  const scope = target.seriesId ? b.scope : 'one'
  if (scope !== 'one' && b.date) throw badRequest('批量修改只能修改时刻，不能修改日期（请选择「仅本次」）')
  const group = scope === 'one' ? null : await editableGroup(tx, me, target, scope)
  const targets = group?.targets ?? [target]
  if (!targets.some((t) => t.id === target.id) && scope === 'one') throw forbidden()

  let newRoom: { id: number; campusId: number; allowVip: boolean; name: string } | null = null
  if (b.roomId) {
    const room = await tx.room.findUnique({ where: { id: b.roomId } })
    if (!room || !room.active) throw badRequest('教室不存在或已停用')
    newRoom = room
  }
  if (b.teacherId) {
    const t = await tx.user.findFirst({ where: { id: b.teacherId, deletedAt: null }, select: { id: true } })
    if (!t) throw badRequest('老师不存在')
  }

  const tzCache = new Map<number, string>()
  const tzOf = async (cid: number) => tzCache.get(cid) ?? (tzCache.set(cid, await campusTz(tx, cid)), tzCache.get(cid)!)
  const timeTouched = b.date !== undefined || b.startTime !== undefined || b.endTime !== undefined

  const plans: { t: (typeof targets)[number]; data: Prisma.SessionUncheckedUpdateInput; startAt: Date; endAt: Date; roomId: number | null; teacherId: number | null; hours: number; moved: boolean }[] = []
  for (const t of targets) {
    if (newRoom && newRoom.campusId !== t.campusId) throw badRequest('所选教室不属于该校区')
    if (newRoom && t.kind === 'VIP' && !newRoom.allowVip) throw badRequest(`教室「${newRoom.name}」不可用于 VIP 课`)
    const campusId = t.campusId
    let startAt = t.startAt, endAt = t.endAt
    if (timeTouched) {
      const tz = await tzOf(campusId)
      const s0 = localParts(t.startAt, tz), e0 = localParts(t.endAt, tz)
      const date = scope === 'one' && b.date ? b.date : s0.date
      startAt = zoned(date, b.startTime ?? s0.time, tz)
      endAt = zoned(date, b.endTime ?? e0.time, tz)
      assertRange(startAt, endAt)
    }
    const roomId = b.roomId !== undefined ? b.roomId : t.roomId
    const teacherId = b.teacherId !== undefined ? b.teacherId : t.teacherId
    const hours = t.kind === 'OTHER' ? 0 : round2(b.hours ?? t.hours)
    if (t.kind === 'VIP' && hours <= 0) throw badRequest('VIP 课时必须大于 0')
    // 规则「排课必须选择教室」：把教室清空，或移动一节没有教室的课次时都要求补上教室（只改标题 / 备注不受影响）
    if (RULES.sessionRoomRequired && !roomId && (b.roomId !== undefined || timeTouched || (b.teacherId !== undefined && b.teacherId !== t.teacherId)))
      throw badRequest('请选择教室')
    const moved = startAt.getTime() !== t.startAt.getTime() || endAt.getTime() !== t.endAt.getTime() || roomId !== t.roomId || teacherId !== t.teacherId
    plans.push({
      t, startAt, endAt, roomId, teacherId, hours, moved,
      data: { detached: scope === 'one' && t.seriesId && moved ? true : undefined, title: group ? undefined : b.title, roomId, teacherId, campusId, startAt, endAt, hours, note: b.note === undefined ? undefined : b.note || null },
    })
  }

  // 冲突检测：同批一起移动的课次互相排除
  const movedPlans = plans.filter((p) => p.moved)
  const excludeIds = plans.map((p) => p.t.id)
  const conflicts = await findConflicts(
    tx,
    movedPlans.map((p) => ({ roomId: p.roomId, teacherId: p.teacherId, vipPackageId: p.t.vipPackageId, startAt: p.startAt, endAt: p.endAt, excludeIds })), me,
  )
  const bad = movedPlans.map((p, k) => ({ sessionId: p.t.id, date: localParts(p.startAt, tzCache.get(p.t.campusId) ?? 'Asia/Tokyo').date, conflicts: conflicts[k] })).filter((x) => x.conflicts.length)
  if (bad.length && !canForce(me, b.force)) {
    throw conflict(scope === 'one' ? '时间冲突' : `有 ${bad.length} 节课次存在时间冲突`, scope === 'one' ? bad[0].conflicts : bad)
  }

  // 写入 + VIP 课时差额（全部是 SCHEDULED → pending）
  const delta = new Map<number, number>()
  for (const p of plans) {
    const saved = await tx.session.updateMany({ where: { id: p.t.id, status: 'SCHEDULED', updatedAt: p.t.updatedAt }, data: p.data })
    if (!saved.count) throw conflict('课次状态已变化，请刷新后重试')
    if (p.t.kind === 'VIP' && p.t.vipPackageId) delta.set(p.t.vipPackageId, (delta.get(p.t.vipPackageId) ?? 0) + (p.hours - p.t.hours))
  }
  await recordChanges(tx, movedPlans.map(p => ({ id: p.t.id, before: p.t })), { id: me.id, notify: b.notify })
  let hoursDelta = 0
  for (const [pkgId, d] of delta) {
    await adjustHours(tx, pkgId, round2(d), 'pending')
    hoursDelta += d
  }
  if (group && plans.length && (b.startTime || b.endTime)) {
    const times = { startTime: b.startTime ?? group.rule.startTime, endTime: b.endTime ?? group.rule.endTime }
    if (scope === 'all') await tx.sessionSeries.update({ where: { id: group.rule.id }, data: times })
    else if (times.startTime !== group.rule.startTime || times.endTime !== group.rule.endTime) {
      const { id: oldId, createdAt, ...rule } = group.rule
      const startDate = localParts(target.startAt, rule.timezone).date
      const next = await tx.sessionSeries.create({ data: { ...rule, ...times, startDate, createdById: me.id } })
      await tx.session.updateMany({ where: { id: { in: excludeIds } }, data: { seriesId: next.id } })
      await endSeries(tx, group.rule, startDate)
    }
  }
  return { updated: plans.length, skipped: group?.kept ?? 0, hoursDelta: round2(hoursDelta), forced: bad.length > 0 }
}

const dateField = z.iso.date()
const clock = z.string().regex(zHHmm)
const dates = z.array(dateField).max(367)
const repeatField = z.object({
  interval: z.number().int().min(1).max(8),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1, '请至少选择一个星期').max(7),
  end: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('UNTIL'), date: dateField }),
    z.object({ mode: z.literal('COUNT'), count: z.number().int().min(1).max(200) }),
    z.object({ mode: z.literal('HOURS') }),
  ]),
  /** includeDates：节假日照排；forceDates：明知有冲突仍要排（两者分开，确认后才出现的冲突不会被悄悄放行） */
  skipHolidays: z.boolean().default(true), excludeDates: dates.default([]), includeDates: dates.default([]), forceDates: dates.default([]),
})
const localTime = { date: dateField, startTime: clock, endTime: clock }
const recurrence = { repeat: repeatField.optional(), expected: dates.optional() }
export const zPlan = zSessionBase.extend({ ...localTime, ...recurrence, scope: zScope, sessionId: zId.optional(), focusDate: dateField.optional() })
export const zCreate = zSessionBase.extend({ ...localTime, ...recurrence, scope: zScope, startAt: z.coerce.date(), endAt: z.coerce.date() })
  .partial({ date: true, startTime: true, endTime: true, startAt: true, endAt: true })
export const zUpdate = zSessionBase.omit({ kind: true, campusId: true, classGroupId: true, vipPackageId: true }).extend({
  ...recurrence, scope: zScope, date: dateField.optional(), startTime: clock.optional(), endTime: clock.optional(),
  title: z.string().trim().min(1, '标题不能为空').max(100).optional(), hours: zHours.optional(),
})
type Input = z.infer<typeof zCreate> | z.infer<typeof zUpdate> | z.infer<typeof zPlan>
const shift = (date: string, days: number) => dayjs.utc(date).add(days, 'day').format('YYYY-MM-DD')

/** 旧的一组由新的接替：截止日期取剩余课次的最后一天，且不早于开始日期 */
async function endSeries(tx: Tx, rule: { id: number; startDate: string; timezone: string }, from: string) {
  const last = await tx.session.findFirst({ where: { seriesId: rule.id, status: { not: 'CANCELLED' } }, orderBy: { startAt: 'desc' }, select: { startAt: true } })
  const endDate = [rule.startDate, shift(from, -1), last ? localParts(last.startAt, rule.timezone).date : ''].sort().at(-1)!
  await tx.sessionSeries.update({ where: { id: rule.id }, data: { endDate, ended: true } })
}

/** 先取全组，再区分可移动课次与必须保留的日期。 */
async function editableGroup(tx: Tx, me: StaffPrincipal, target: Session, scope: 'following' | 'all') {
  const rule = await tx.sessionSeries.findUniqueOrThrow({ where: { id: target.seriesId! } })
  const rows = await tx.session.findMany({
    where: { seriesId: rule.id, ...(scope === 'following' ? { startAt: { gte: target.startAt } } : {}) },
    orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    include: { _count: true, lessonRecord: { select: { id: true } }, checkin: { select: { sessionId: true } }, makeupPack: { select: { sessionId: true } } },
  })
  // 旧版本批量改时间后没有更新规则：以规则或所选课次的时段为准，避免整组被当成「单独改过」
  const own = localParts(target.startAt, rule.timezone), ownEnd = localParts(target.endAt, rule.timezone).time
  const regular = (weekday: number, from: string, to: string) => [...rule.weekdays.split(','), String(own.weekday)].includes(String(weekday))
    && ((from === rule.startTime && to === rule.endTime) || (from === own.time && to === ownEnd))
  const locked = new Set<string>()
  const targets = rows.filter(s => {
    const start = localParts(s.startAt, rule.timezone)
    const keep = s.status !== 'SCHEDULED' || s.startAt <= new Date() || (s.detached && s.id !== target.id) || s.termSlot != null || !canEditSession(me, s)
      || s.checkInAt || s.checkOutAt || s.checkin || s.makeupPack || s.lessonRecord || Object.values(s._count).some(Boolean)
      || !regular(start.weekday, start.time, localParts(s.endAt, rule.timezone).time)
    // 所选课次当天只看它自己，不因同一天的其他课次被锁住
    if (keep && (s.id === target.id || start.date !== own.date)) locked.add(start.date)
    return !keep
  })
  return { rule, targets, locked, kept: rows.filter(s => s.status !== 'CANCELLED').length - targets.length }
}

export async function plan(tx: Tx, me: StaffPrincipal, b: Input, id?: number, saving = false) {
  const target = id ? await tx.session.findUnique({ where: { id } }) : null
  if (id && !target) throw notFound('课次不存在')
  if (target && !canEditSession(me, target)) throw forbidden('只能修改自己的课次')
  const rep = b.repeat
  if (target && (target.status !== 'SCHEDULED' || (rep && (target.termSlot != null || (target.seriesId ? b.scope !== 'following' : b.scope !== 'one')))))
    throw badRequest('这节课不能设置重复')
  const group = target?.seriesId && b.scope !== 'one' ? await editableGroup(tx, me, target, b.scope) : null
  const old = group?.targets ?? (target ? [target] : [])
  const excludeIds = old.map(s => s.id)
  const tz = target && await campusTz(tx, target.campusId)
  const first = target && localParts(target.startAt, tz!)
  const date = (group ? first?.date : b.date) ?? first?.date
  const startTime = b.startTime ?? first?.time
  const endTime = b.endTime ?? (target && localParts(target.endAt, tz!).time)
  if (!date || !startTime || !endTime) throw badRequest('时间格式错误')
  const a = zoned(date, startTime, 'UTC'), e = zoned(date, endTime, 'UTC')
  assertRange(a, e)
  const base = target ? { ...target, ...b, kind: zKind.parse(target.kind), campusId: target.campusId, classGroupId: target.classGroupId,
    vipPackageId: target.vipPackageId, title: group ? target.title : b.title || target.title } : b as SessionBase
  const r = await resolveInput(tx, me, base, durationHours(a, e), !saving, !!target && !rep)
  const pkg = r.vipPackageId && await tx.vipPackage.findUniqueOrThrow({ where: { id: r.vipPackageId } })
  const available = pkg ? round2(remainingOf(pkg) + old.reduce((sum, s) => sum + s.hours, 0)) : undefined
  const end = rep?.end
  const until = end?.mode === 'UNTIL' ? end.date : shift(date, 366)
  if (until < date) throw badRequest('结束日期不能早于开始日期')
  if (until > shift(date, 366)) throw badRequest('日期区间不能超过一年')
  let limit = end?.mode === 'COUNT' ? end.count : 200
  if (end?.mode === 'HOURS') {
    if (r.kind !== 'VIP') throw badRequest('只有 VIP 可以排到课时用完')
    if (available != null) limit = Math.min(200, Math.floor((available + 1e-6) / r.hours))
    if (limit <= 0) throw badRequest('剩余课时不够排一节课')
  }
  const weekdays = [...new Set(rep?.weekdays)].sort().join(',')
  const sameRule = group && rep && end?.mode === 'UNTIL' && end.date === group.rule.endDate && rep.interval === group.rule.interval
    && weekdays === group.rule.weekdays && rep.skipHolidays === group.rule.skipHolidays && !rep.excludeDates.length && !rep.includeDates.length && !rep.forceDates.length
  const fixed = group && (!rep || sameRule)
  const expanded = rep ? expandDates(date, until, rep.weekdays) : []
  // 隔周从第一个符合星期的日期那一周算起
  const monday = dayjs.utc(expanded[0]?.date ?? date).startOf('isoWeek')
  const candidates = fixed ? old.map(s => localParts(s.startAt, r.tz)) : rep ? expanded
    .filter(d => dayjs.utc(d.date).diff(monday, 'week') % rep.interval === 0 && !group?.locked.has(d.date)
      && (!group || zoned(d.date, startTime, r.tz) > new Date()))
    : [{ date, weekday: dayjs.utc(date).isoWeekday() }]
  const slots = candidates.map(({ date, weekday }) => {
    const startAt = zoned(date, startTime, r.tz), endAt = zoned(date, endTime, r.tz)
    assertRange(startAt, endAt)
    return { date, weekday, startAt, endAt }
  })
  const focus = ('focusDate' in b && b.focusDate) || date
  const query = { roomId: r.roomId, teacherId: r.teacherId, vipPackageId: r.vipPackageId, excludeIds }
  const clashes = await findConflicts(tx, [...slots.map(s => ({ ...query, ...s })),
    { ...query, startAt: zoned(focus, '00:00', r.tz), endAt: zoned(shift(focus, 1), '00:00', r.tz) }], me)
  const busy = clashes.pop()!.map(c => ({ startAt: c.startAt, endAt: c.endAt, title: c.title, hidden: c.hidden, reasons: c.reasons, mine: c.teacher?.id === me.id }))
  const off = rep?.skipHolidays && !fixed ? await holidays(tx) : new Set<string>()
  // 已经排好的课不因为节假日被挪走或取消，只有新增的日期才避开
  const held = new Set(old.map(s => localParts(s.startAt, r.tz).date))
  const items: { date: string; weekday: number; status: string; included: boolean; conflicts: typeof clashes[number] }[] = []
  const selected = []
  for (const [i, slot] of slots.entries()) {
    const { date, weekday } = slot
    const original = fixed ? old[i] : !rep ? target : undefined
    const unchanged = original && original.roomId === r.roomId && original.teacherId === r.teacherId
      && +original.startAt === +slot.startAt && +original.endAt === +slot.endAt
    const conflicts = unchanged ? [] : clashes[i]
    const status = conflicts.length ? 'CONFLICT' : off.has(date) && !held.has(date) ? 'HOLIDAY' : 'OK'
    const force = !!rep?.forceDates.includes(date)
    if (force && conflicts.length && !hasPerm(me, 'schedule.edit')) throw forbidden()
    const included = !rep || (!rep.excludeDates.includes(date) && (status === 'OK' || (status === 'CONFLICT' ? force : rep.includeDates.includes(date))))
    items.push({ date, weekday, status, included, conflicts })
    if (included) selected.push(slot)
    if (end && end.mode !== 'UNTIL' && selected.length === limit) break
  }
  const count = selected.length, hours = round2(r.hours * count)
  if (count > 200 && rep) throw badRequest(`一次最多生成 200 节课次（当前 ${count} 节），请缩短日期区间`)
  const rooms = saving ? [] : await tx.room.findMany({
    where: { campusId: r.campusId, active: true, allowVip: r.kind === 'VIP' ? true : undefined },
    select: { id: true, sessions: { where: { id: { notIn: excludeIds }, status: { not: 'CANCELLED' },
      startAt: { lt: slots[items.length - 1]?.endAt ?? e }, endAt: { gt: slots[0]?.startAt ?? a } }, select: { startAt: true, endAt: true } } },
  })
  const availability = rooms.map(({ id, sessions }) => ({ id, busy: items.filter((item, i) =>
    !rep?.excludeDates.includes(item.date) && (item.status !== 'HOLIDAY' || item.included) && sessions.some(s => s.startAt < slots[i].endAt && slots[i].startAt < s.endAt)).length }))
  // 同日优先；其余按原顺序移动。单次转重复始终沿用第一节的 ID。
  const free = new Map(old.map(s => [s.id, s]))
  const byDate = new Map(old.map(s => [localParts(s.startAt, r.tz).date, s]))
  const pairs = selected.map(slot => {
    const match = group && byDate.get(slot.date)
    if (match) { free.delete(match.id); byDate.delete(slot.date) }
    return { ...slot, source: match || undefined }
  })
  const surplus = [...free.values()]
  for (const p of pairs) p.source ??= surplus.shift()
  const changes = target ? { moved: pairs.filter(p => p.source && (+p.source.startAt !== +p.startAt || +p.source.endAt !== +p.endAt)).length,
    created: pairs.filter(p => !p.source).length, cancelled: surplus.length, kept: group?.kept ?? 0 } : undefined
  const result = { items, count, hours, remaining: available == null ? undefined : round2(available - hours), endDate: selected.at(-1)?.date ?? null,
    short: end?.mode === 'COUNT' && count < limit ? count : undefined, rooms: availability, changes, day: { date: focus, busy }, timezone: r.tz }
  return { result, pairs, surplus, r, date, startTime, endTime, weekdays, group, sameRule, old }
}

async function saveRepeat(tx: Tx, me: StaffPrincipal, b: Input, id?: number) {
  const { result, pairs, surplus, r, date, startTime, endTime, weekdays, group, sameRule, old } = await plan(tx, me, b, id, true)
  const rep = b.repeat!
  if (b.expected?.join() !== pairs.map(p => p.date).join()) throw conflict('有时段刚被占用，请重新确认')
  if (!result.count) throw badRequest('所选日期区间内没有符合星期条件的日期')
  const { tz, ...data } = r
  const reuse = group && sameRule && startTime === group.rule.startTime && endTime === group.rule.endTime
  const rule = reuse ? group.rule : await tx.sessionSeries.create({ data: {
    startDate: date, endDate: rep.end.mode === 'UNTIL' ? rep.end.date : result.endDate!, weekdays, startTime, endTime,
    interval: rep.interval, skipHolidays: rep.skipHolidays, timezone: tz, createdById: me.id,
  } })
  const by = { id: me.id, notify: b.notify }
  for (const s of surplus) {
    if (!await cancelSession(tx, s.id, 'SCHEDULED', null, by)) throw conflict('课次状态已变化，请刷新后重试')
  }
  const fresh: Prisma.SessionCreateManyInput[] = []
  let previous = 0
  for (const { startAt, endAt, source } of pairs) {
    const row = { ...data, startAt, endAt, seriesId: rule.id, detached: false }
    if (!source) fresh.push({ ...row, createdById: me.id })
    else {
      previous += source.hours
      const updated = await tx.session.updateMany({ where: { id: source.id, status: 'SCHEDULED', updatedAt: source.updatedAt },
        data: { ...row, title: group ? source.title : row.title, note: b.note === undefined ? source.note : row.note } })
      if (!updated.count) throw conflict('课次状态已变化，请刷新后重试')
    }
  }
  if (fresh.length) await tx.session.createMany({ data: fresh })
  const changed = pairs.flatMap(({ startAt, endAt, source: s }) =>
    s && (+s.startAt !== +startAt || +s.endAt !== +endAt || s.roomId !== r.roomId || s.teacherId !== r.teacherId) ? [{ id: s.id, before: s }] : [])
  const added = fresh.length ? await tx.session.findMany({ select: { id: true },
    where: { seriesId: rule.id, status: 'SCHEDULED', startAt: { in: fresh.map(s => s.startAt as Date) }, id: { notIn: old.map(s => s.id) } } }) : []
  await recordChanges(tx, [...changed, ...added.map(s => ({ id: s.id, before: null }))], by)
  if (group && !reuse) await endSeries(tx, group.rule, date)
  if (r.vipPackageId) {
    if (id) await adjustHours(tx, r.vipPackageId, round2(result.hours - previous), 'pending')
    else await reserveHours(tx, r.vipPackageId, result.hours)
  }
  return { created: fresh.length, seriesId: rule.id, totalHours: result.hours, endDate: result.endDate, changes: result.changes,
    updated: pairs.length - fresh.length, skipped: result.changes?.kept ?? 0, hoursDelta: r.vipPackageId ? round2(result.hours - old.reduce((n,s) => n + s.hours, 0)) : 0 }
}

export async function createSession(tx: Tx, me: StaffPrincipal, b: z.infer<typeof zCreate>) {
  if (b.repeat) return saveRepeat(tx, me, b)
  let { startAt, endAt } = b
  let r: Resolved
  if (startAt && endAt) {
    assertRange(startAt, endAt)
    r = await resolveInput(tx, me, b, durationHours(startAt, endAt))
  } else {
    if (!b.date || !b.startTime || !b.endTime) throw badRequest('时间格式错误')
    r = await resolveInput(tx, me, b, durationHours(zoned(b.date, b.startTime, 'UTC'), zoned(b.date, b.endTime, 'UTC')))
    startAt = zoned(b.date, b.startTime, r.tz)
    endAt = zoned(b.date, b.endTime, r.tz)
    assertRange(startAt, endAt)
  }
  const [conflicts] = await findConflicts(tx, [{ ...r, startAt, endAt }], me)
  if (conflicts.length && !canForce(me, b.force)) throw conflict('时间冲突', conflicts)
  const { tz, ...data } = r
  const created = await tx.session.create({ data: { ...data, startAt, endAt, createdById: me.id } })
  if (r.vipPackageId) await reserveHours(tx, r.vipPackageId, r.hours)
  await recordChanges(tx, [{ id: created.id, before: null }], { id: me.id, notify: b.notify })
  return { created, forced: !!conflicts.length }
}
