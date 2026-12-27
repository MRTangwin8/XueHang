import { RULES } from '../../dict'
import { notFound } from '../../lib/errors'
import { stale } from '../../lib/version-guard'
import { prisma, type Tx } from '../../lib/prisma'
import { fmtZoned } from '../../lib/time'
import { dateOnly } from '../learning/residence'
import { calculate, intervals, overlaps, plus, type Policy } from './service'

import type { Prisma } from '../../generated/prisma/client'
export const person = {
  id: true, campusId: true, name: true, studentNo: true, mainTeacherId: true, status: true, leftAt: true,
  campus: { select: { timezone: true, partTimeVacations: true } },
  residence: { select: { status: true, workPermit: true, workPermitAt: true, expiresAt: true } },
  statusChanges: { where: { status: 'APPLIED', type: { in: ['LEAVE', 'RETURN'] } }, select: { type: true, effectiveOn: true, endOn: true } }
} satisfies Prisma.StudentSelect
export async function load(tx: Tx, id: number) {
  const s = await tx.student.findFirst({ where: { id, deletedAt: null }, select: person })
  if (!s) throw notFound()
  return s
}
type Person = Awaited<ReturnType<typeof load>>
export function policy(s: Person, now = new Date()): Policy {
  const tz = s.campus.timezone, r = s.residence
  return {
    today: fmtZoned(now, 'YYYY-MM-DD', tz), weekly: RULES.workHoursWeekly * 60, daily: RULES.workHoursDaily * 60,
    vacations: s.campus.partTimeVacations, status: r?.status, workPermit: r?.workPermit, permitAt: dateOnly(r?.workPermitAt), expires: dateOnly(r?.expiresAt),
    changes: s.statusChanges, suspended: s.status === 'SUSPENDED', left: s.leftAt && fmtZoned(s.leftAt, 'YYYY-MM-DD', tz)
  }
}
/** 事务外取版本，首条语句原值占行，避免预览和重算改动学员档案版本。 */
export async function withStudent<T>(id: number, scope: object, work: (tx: Tx) => Promise<T>) {
  const where = { id, deletedAt: null, ...scope }
  const row = await prisma.student.findFirst({ where, select: { updatedAt: true } })
  if (!row) throw notFound()
  return prisma.$transaction(async tx => {
    if (!(await tx.student.updateMany({ where: { ...where, updatedAt: row.updatedAt }, data: row })).count) throw stale()
    return work(tx)
  })
}
export type Actor = { type: 'staff' | 'student'; id: number }
async function recipients(tx: Tx, s: Person) {
  const users = await tx.user.findMany({
    where: { deletedAt: null, status: 'ACTIVE', roles: { none: { role: { readOnly: true } } } }, select: {
      id: true, campusId: true, manageCampuses: true, roles: { select: { role: { select: { dataScope: true, permissions: { select: { code: true } } } } } }
    }
  })
  return users.filter(u => {
    const codes = u.roles.flatMap(r => r.role.permissions.map(p => p.code))
    const visible = u.campusId === s.campusId || u.manageCampuses.some(c => c.campusId === s.campusId) || u.roles.some(r => r.role.dataScope === 'ALL') || codes.includes('*')
    return visible && (u.id === s.mainTeacherId || codes.includes('*') || codes.includes('residence.manage'))
  })
}
// 在学生锁内调用。按预定班次算出的未来超时先记 waiting，到了当天再通知老师。
export async function recompute(tx: Tx, s: Person, actor?: Actor, now = new Date()) {
  const p = policy(s, now), studentId = s.id, from = plus(p.today, -120)
  const shifts = await tx.partTimeShift.findMany({ where: { studentId, date: { gte: plus(from, -7) } }, orderBy: { date: 'desc' } })
  const end = shifts[0] && shifts[0].date > p.today ? shifts[0].date : p.today
  const segments = intervals(calculate(shifts, p, from, plus(end, 7)))
  const rows = await tx.partTimeAlert.findMany({ where: { studentId, toOn: { gte: from } }, orderBy: { id: 'asc' } })
  const open = new Set(rows.filter(r => r.status === 'OPEN'))
  const close = (id: number, record: string) => tx.partTimeAlert.update({ where: { id }, data: { status: 'CLOSED', record, handledById: null, handledAt: now } })
  let staff: Awaited<ReturnType<typeof recipients>> | undefined
  for (const item of segments) {
    const matches = [...open].filter(r => r.kind === item.kind && overlaps(r, item))
    const [first, ...rest] = matches
    for (const row of matches) open.delete(row)
    for (const row of rest) await close(row.id, `已并入 #${first!.id}`)
    if (!first && rows.some(r => r.status === 'CLOSED' && r.handledById != null && r.kind === item.kind && overlaps(r, item) && item.toOn <= r.toOn && item.minutes <= r.minutes)) continue
    const waiting = item.fromOn > p.today && (!first || first.waiting), data = { ...item, waiting }
    if (first) {
      // 定时重算没有改变核实依据时，保留老师打开的版本。
      const changed = first.fromOn !== item.fromOn || first.toOn !== item.toOn || first.peakOn !== item.peakOn || first.minutes !== item.minutes
      if (changed || first.waiting !== waiting) {
        const updatedAt = changed ? new Date(Math.max(Date.now(), +first.updatedAt + 1)) : first.updatedAt
        await tx.partTimeAlert.update({ where: { id: first.id }, data: { ...data, updatedAt } })
      }
    } else await tx.partTimeAlert.create({ data: { studentId, ...data } })
    const title = '打工时间超过上限', content = `${item.fromOn} – ${item.toOn} · ${+(item.minutes / 60).toFixed(2)} h`
    if (!first && actor?.type !== 'student') await tx.notification.create({ data: { title, studentId, content, link: '/portal/worktime' } })
    if (waiting || (first && !first.waiting)) continue
    staff ??= await recipients(tx, s)
    for (const u of staff) if (actor?.type !== 'staff' || actor.id !== u.id) await tx.notification.create({ data: { title, userId: u.id, content: `${s.studentNo} ${s.name} · ${content}`, link: '/students/worktime?tab=alerts' } })
  }
  for (const r of open) await close(r.id, '更正记录后不再超时')
}
export async function refresh(ids: number[], campusId: number, now: Date, actor?: Actor) {
  for (const id of ids) {
    if (!RULES.residenceEnabled || !RULES.workHoursEnabled) return
    await withStudent(id, { campusId }, async tx => recompute(tx, await load(tx, id), actor, now))
  }
}
