import { joinClass, leaveClass } from '../../lib/membership'
import { startOfZonedDay } from '../../lib/time'
import { createHash, randomBytes } from 'node:crypto'
import type { AcademicTerm } from '../../generated/prisma/client'
import { RULES } from '../../dict'
import { badRequest, conflict, forbidden } from '../../lib/errors'
import { withLock } from '../../lib/lock'
import { stale } from '../../lib/version-guard'
import type { Tx } from '../../lib/prisma'
import type { StaffPrincipal, StudentPrincipal } from '../../plugins/auth'
import { prerequisites } from './catalog'
import { scope, slotsOf } from './shared'

type Actor = StaffPrincipal | StudentPrincipal
export type Priority = { kind: 'RANDOM' | 'YEAR' | 'PROGRAM'; programId?: number }
type Candidate = { studentId: number; academicYear: number | null; programId: number | null }
export const algorithm = 'sha256-sort-v1'
export const active = ['APPLIED', 'CONFIRMED', 'WAITLIST']
export const studentFields = { id: true, name: true, studentNo: true, programId: true, academicYear: true } as const

/** 将优先级的依据也保存在抽签记录中；日后改学科、升年级不影响复算。 */
export function drawOrder(seed: string, priority: Priority, candidates: Candidate[]) {
  return candidates.map(c => ({
    ...c, weight: priority.kind === 'YEAR' ? c.academicYear ?? 0 : Number(priority.kind === 'PROGRAM' && priority.programId === c.programId),
    key: createHash('sha256').update(`${algorithm}:${seed}:${c.studentId}`).digest('hex'),
  })).sort((a, b) => b.weight - a.weight || (a.key < b.key ? -1 : a.key > b.key ? 1 : a.studentId - b.studentId))
    .map(({ studentId, academicYear, programId }) => ({ studentId, academicYear, programId }))
}

export function phase(t: Pick<AcademicTerm, 'status' | 'regStart' | 'regEnd' | 'changeEnd'>, now = new Date()) {
  if (t.status === 'CLOSED' || !t.regStart || !t.regEnd || now < t.regStart) return 'CLOSED'
  if (now < t.regEnd) return 'OPEN'
  return t.changeEnd && now < t.changeEnd ? 'CHANGE' : 'CLOSED'
}
export const cap = (t: Pick<AcademicTerm, 'creditCap'>) => t.creditCap ?? RULES.academicCreditCap

/** 座位更新与选课校验共享同一次串行化读写；遇到写冲突时重新读取最新的座位、班级、学分和候补队列。 */
export async function transaction<T>(fn: (tx: Tx) => Promise<T>) {
  for (let i = 0; ; i++) {
    if (!RULES.academicEnabled) throw forbidden('学期制教务未开启')
    try {
      return await withLock('schedule', fn, { isolationLevel: 'Serializable' })
    } catch (err) {
      // 首次发号可能并发插入同一序列。等事务回滚后重试（PG 冲突后原事务已中止）。
      const { code } = err as { code?: string }
      if (code !== 'P2034' && code !== 'P2002') throw err
      if (i === 3 && code === 'P2002') throw err
      if (code === 'P2034') throw conflict('选课记录已变化，请刷新后重试') // withLock 里已经重试过
      await new Promise(resolve => setTimeout(resolve, (i + 1) * 20))
    }
  }
}

export async function sectionFor(tx: Tx, me: Actor, id: number, dropping = false) {
  const campus = me.type === 'staff' ? scope(me) : dropping ? {} : { campusId: me.campusId }
  const s = await tx.academicSection.findFirst({ where: { id, term: { ...campus, deletedAt: null, campus: { deletedAt: null } },
    classGroup: { ...campus, deletedAt: null }, course: { deletedAt: null } },
    include: { term: true, course: true, classGroup: { select: { campusId: true, name: true, status: true, campus: { select: { timezone: true } } } } } })
  if (!s || s.term.campusId !== s.classGroup.campusId || (s.course.campusId && s.course.campusId !== s.term.campusId)) throw forbidden()
  return s
}
type Section = Awaited<ReturnType<typeof sectionFor>>

async function eligibility(tx: Tx, s: Section, studentId: number, force = false) {
  const enrolled = await tx.student.count({ where: { id: studentId, campusId: s.term.campusId, deletedAt: null, status: 'ENROLLED' } })
  if (!enrolled) return '请选择本校区在籍学员'
  const others = await tx.courseRegistration.findMany({
    where: { termId: s.termId, studentId, status: { in: active }, sectionId: { not: s.id } },
    select: { status: true, section: { select: { courseId: true, slots: true, course: { select: { credits: true } } } } },
  })
  if (others.some(r => r.section.courseId === s.courseId)) return '同一学期不能重复选同一科目'
  const key = (p: { weekday: number; period: number }) => `${p.weekday}:${p.period}`
  const occupied = new Set(slotsOf(s.slots).map(key))
  if (others.some(r => slotsOf(r.section.slots).some(p => occupied.has(key(p))))) return '与已选或已申请的科目时间冲突'
  const credits = others.reduce((sum, r) => sum + (r.status === 'WAITLIST' ? 0 : r.section.course.credits), s.course.credits)
  if (!force && cap(s.term) && credits > cap(s.term)) return '超出本学期的学分上限'
  const required = prerequisites(s.course.prerequisiteIds)
  const passed = await tx.courseGrade.findMany({ where: { studentId, courseId: { in: [s.courseId, ...required] }, status: 'CONFIRMED',
    OR: [{ passed: true }, { kind: 'TRANSFER' }] }, select: { courseId: true } })
  const completed = new Set(passed.map(g => g.courseId))
  if (completed.has(s.courseId) && !s.course.allowRetake) return '已通过该科目，不能重修'
  if (!force && required.some(id => !completed.has(id))) return '尚未通过全部先修科目'
  return null
}

async function log(tx: Tx, s: Section, me: Actor, studentId: number | null, action: string, detail: object) {
  await tx.registrationLog.create({ data: { sectionId: s.id, studentId, action, byUserId: me.type === 'staff' ? me.id : null,
    detail: JSON.stringify(detail) } })
}

/** 仅成功占座者能写入班级名单；后续任一步失败都回滚占座。 */
async function takeSeat(tx: Tx, s: Section, studentId: number) {
  const taken = await tx.academicSection.updateMany({ where: { id: s.id, capacity: s.capacity,
    ...(s.capacity != null && { seatsTaken: { lt: s.capacity } }) }, data: { seatsTaken: { increment: 1 } } })
  if (!taken.count) return false
  await joinClass(tx, { classGroupId: s.classGroupId, studentIds: [studentId], source: 'REGISTRATION', at: startOfZonedDay(new Date(), s.classGroup.campus.timezone) })
  if (s.examLockedAt) {
    const { addLockedEligibility } = await import('../registrar/exams')
    await addLockedEligibility(tx, s.id, studentId, s.examLockedAt, s.examRate, s.term.campusId)
  }
  return true
}

export async function apply(tx: Tx, me: Actor, sectionId: number, studentId: number, forceReason?: string) {
  const s = await sectionFor(tx, me, sectionId)
  const self = me.type === 'student'
  const stage = phase(s.term)
  if (self && (me.id !== studentId || forceReason)) throw forbidden()
  if (self && stage === 'CLOSED') throw badRequest('当前不在选课期或修改期')
  if (self && s.selectionMode === 'FIXED') throw badRequest('该科目只能由教务登记')
  if (self && s.classGroup.status !== 'ACTIVE') throw badRequest('该班已结课')
  const lottery = s.selectionMode === 'LOTTERY' && !s.lotteryAt
  if (self && lottery && stage !== 'OPEN') throw badRequest('请等待抽签结束后再选课')
  const key = { sectionId, studentId }
  const prev = await tx.courseRegistration.findUnique({ where: { sectionId_studentId: key } })
  if (prev && active.includes(prev.status)) throw badRequest('已有该科目的选课记录')
  const reason = await eligibility(tx, s, studentId, !!forceReason)
  if (reason) throw badRequest(reason)
  let status = 'APPLIED', rank: number | null = null
  const alerts: Alert[] = []
  if (!self || !lottery) {
    alerts.push(...await fillSeats(tx, me, s))
    const last = await tx.courseRegistration.findFirst({ where: { sectionId, status: 'WAITLIST' }, orderBy: { rank: 'desc' }, select: { rank: true } })
    if (await takeSeat(tx, s, studentId)) status = 'CONFIRMED'
    else if (self) { status = 'WAITLIST'; rank = (last?.rank ?? 0) + 1 }
    else return { status: 'FULL', rank, alerts } // 已递补的候补必须提交，不能随教务登记失败回滚。
  }
  const data = { status, rank, decidedAt: status === 'CONFIRMED' ? new Date() : null, source: self ? 'STUDENT' : 'STAFF' }
  if (prev) await tx.courseRegistration.update({ where: { id: prev.id }, data: { ...data, createdAt: new Date() } })
  else await tx.courseRegistration.create({ data: { termId: s.termId, ...key, ...data } })
  await log(tx, s, me, studentId, !self ? 'STAFF_ADD' : status === 'CONFIRMED' ? 'CONFIRM' : status === 'WAITLIST' ? 'WAITLIST' : 'APPLY',
    { before: prev?.status, status, rank, forceReason })
  return { status, rank, alerts }
}

export type Alert = { studentId: number; title: string; termId: number }
function alert(s: Section, studentId: number, text: string): Alert {
  return { studentId, termId: s.termId, title: `${s.classGroup.name}：${text}` }
}

/** 空位只给仍满足条件的最早候补者。已超学分等暂不符合条件的学员保留顺位。 */
export async function promote(tx: Tx, me: Actor, s: Section): Promise<Alert | null> {
  return (await fillSeats(tx, me, s, 1))[0] ?? null
}

export async function fillSeats(tx: Tx, me: Actor, s: Section, max = Infinity, skipped?: { studentId: number; reason: string }[]) {
  const alerts: Alert[] = []
  const free = Math.min(max, s.capacity == null ? Infinity : s.capacity - s.seatsTaken)
  if (free <= 0) return alerts
  const waiting = await tx.courseRegistration.findMany({ where: { sectionId: s.id, status: 'WAITLIST' },
    orderBy: [{ rank: 'asc' }, { id: 'asc' }], select: { id: true, studentId: true, rank: true } })
  for (const r of waiting) {
    const reason = await eligibility(tx, s, r.studentId)
    if (reason) { skipped?.push({ studentId: r.studentId, reason }); continue }
    if (!await takeSeat(tx, s, r.studentId)) break
    await tx.courseRegistration.update({ where: { id: r.id, status: 'WAITLIST' }, data: { status: 'CONFIRMED', decidedAt: new Date() } })
    await log(tx, s, me, r.studentId, 'PROMOTE', { rank: r.rank })
    alerts.push(alert(s, r.studentId, '候补已递补，选课成功'))
    if (alerts.length >= free) break
  }
  return alerts
}

export async function drop(tx: Tx, me: Actor, sectionId: number, studentId: number, automatic = false,
  expected: { expectedStatus?: string; updatedAt?: string } = {}) {
  if (me.type === 'student' && me.id !== studentId) throw forbidden()
  const row = await tx.courseRegistration.findFirst({ where: { sectionId, studentId, status: { in: active } } })
  const s = await sectionFor(tx, me, sectionId, !!row)
  if ((!automatic && !expected.expectedStatus && row?.status === 'CONFIRMED') ||
    (expected.expectedStatus && expected.expectedStatus !== row?.status) ||
    (expected.updatedAt && Date.parse(expected.updatedAt) !== row?.updatedAt.getTime())) throw stale()
  const stage = phase(s.term)
  if (me.type === 'student' && stage === 'CLOSED') throw badRequest('当前不在选课期或修改期')
  if (!row) throw badRequest('没有可取消的选课记录')
  if (automatic && me.type === 'staff') await tx.courseGrade.deleteMany({ where: { studentId, sectionId, status:'DRAFT', attempts:{none:{}} } })
  if (await tx.courseGrade.count({ where: { studentId, sectionId } })) throw badRequest('该学员已有科目成绩，不能取消选课')
  const changed = await tx.courseRegistration.updateMany({ where: { id: row.id, status: row.status, updatedAt: row.updatedAt }, data: { status: 'DROPPED', decidedAt: new Date() } })
  if (!changed.count) throw conflict('选课记录已变化，请刷新后重试')
  await log(tx, s, me, studentId, me.type === 'staff' ? 'STAFF_DROP' : 'DROP', { before: row.status })
  if (row.status !== 'CONFIRMED') return null
  const released = await tx.academicSection.updateMany({ where: { id: s.id, seatsTaken: { gt: 0 } }, data: { seatsTaken: { decrement: 1 } } })
  if (!released.count) throw conflict('选课记录已变化，请刷新后重试')
  await leaveClass(tx, { classGroupId: s.classGroupId, studentIds: [studentId], source: 'REGISTRATION', at: startOfZonedDay(new Date(), s.classGroup.campus.timezone) })
  if (stage === 'CHANGE' || (stage === 'OPEN' && s.selectionMode === 'FCFS')) return promote(tx, me, { ...s, seatsTaken: s.seatsTaken - 1 })
  return null
}

export async function lottery(tx: Tx, me: StaffPrincipal, id: number, priority: Priority) {
  const s = await sectionFor(tx, me, id)
  const now = new Date()
  if (s.selectionMode !== 'LOTTERY' || !s.term.regEnd || s.term.regEnd > now) throw badRequest('请在正式选课期结束后对抽签科目执行抽签')
  if (priority.kind === 'PROGRAM' && (!priority.programId || !await tx.program.count({ where: { id: priority.programId, active: true,
    deletedAt: null, OR: [{ campusId: s.term.campusId }, { campusId: null }] } }))) throw badRequest('请选择有效的优先学科')
  const locked = await tx.academicSection.updateMany({ where: { id, lotteryAt: null }, data: { lotteryAt: now } })
  if (!locked.count) throw badRequest('该科目已抽签')
  const pending = await tx.courseRegistration.findMany({ where: { sectionId: id, status: 'APPLIED' },
    select: { studentId: true, student: { select: { academicYear: true, programId: true } } } })
  const seed = randomBytes(24).toString('hex')
  const order = drawOrder(seed, priority, pending.map(r => ({ studentId: r.studentId, ...r.student })))
  const ranking = [], alerts: Alert[] = []
  for (const [i, c] of order.entries()) {
    const { studentId } = c
    const rank = i + 1
    const reason = await eligibility(tx, s, studentId)
    const status = reason ? 'LOST' : await takeSeat(tx, s, studentId) ? 'CONFIRMED' : 'WAITLIST'
    await tx.courseRegistration.update({ where: { sectionId_studentId: { sectionId: id, studentId }, status: 'APPLIED' },
      data: { status, rank, decidedAt: now } })
    ranking.push({ ...c, status, rank, reason })
    await log(tx, s, me, studentId, 'LOTTERY', { status, rank, reason })
    alerts.push(alert(s, studentId, reason ? `未中选（${reason}）` : status === 'CONFIRMED' ? '抽签中选' : '抽签后进入候补'))
  }
  const result = { seed, algorithm, priority, ranking, by: me.id, capacity: s.capacity, seatsBefore: s.seatsTaken }
  await tx.academicSection.update({ where: { id }, data: { lotteryLog: JSON.stringify(result) } })
  await log(tx, s, me, null, 'LOTTERY', { seed, algorithm, priority, total: ranking.length })
  return alerts
}
