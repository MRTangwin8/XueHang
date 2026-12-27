import type { FastifyInstance } from 'fastify'
import { digest } from '../../lib/version-guard'
import { RULES } from '../../dict'
import { prisma } from '../../lib/prisma'
import { fmtZoned } from '../../lib/time'
import { offsetMonth } from '../learning/residence'
import { load, policy, recompute, withStudent } from './alerts'
import { permit } from './service'

export async function runParttime(now = new Date()) {
  if (!RULES.residenceEnabled || !RULES.workHoursEnabled) return
  for (const { id: campusId, timezone, partTimeVacations } of await prisma.campus.findMany({ where: { deletedAt: null }, include: { partTimeVacations: { orderBy: { id: 'asc' } } } })) {
    const today = fmtZoned(now, 'YYYY-MM-DD', timezone), month = offsetMonth(today.slice(0, 7), -1)
    // 每校区保留成功运行的时间游标。停机后补算期间到期的预定和在留变更。
    const cursor = 'parttime.last.' + campusId
    const last = await prisma.setting.findUnique({ where: { key: cursor } })
    const key = 'parttime.rules.' + campusId
    const rules = digest([RULES.workHoursWeekly, RULES.workHoursDaily, timezone, partTimeVacations])
    const changed = (await prisma.setting.findUnique({ where: { key } }))?.value !== rules
    const since = last ? new Date(last.value) : new Date(0)
    const previous = fmtZoned(since, 'YYYY-MM-DD', timezone)
    const students = await prisma.student.findMany({
      where: {
        campusId, deletedAt: null, partTimeJobs: { some: {} }, OR: changed ? undefined : [
          { partTimeJobs: { some: { shifts: { some: { date: { gt: previous, lte: today } } } } } },
          { partTimeAlerts: { some: { status: 'OPEN', fromOn: { gt: previous, lte: today } } } },
          { statusChanges: { some: { appliedAt: { gte: since } } } },
          { residence: { updatedAt: { gte: since } } }
        ]
      }, select: { id: true, residence: { select: { updatedAt: true, updatedById: true } } }
    })
    for (const s of students) {
      if (!RULES.residenceEnabled || !RULES.workHoursEnabled) return
      const r = s.residence
      const actor = r?.updatedById && r.updatedAt >= since && previous === today ? { type: 'staff' as const, id: r.updatedById } : undefined
      await withStudent(s.id, { campusId }, async tx => recompute(tx, await load(tx, s.id), actor, now))
    }
    if (changed) await prisma.setting.upsert({ where: { key }, create: { key, value: rules }, update: { value: rules } })
    const value = now.toISOString()
    await prisma.setting.upsert({ where: { key: cursor }, create: { key: cursor, value }, update: { value } })
    if (!RULES.workHoursReport || +today.slice(-2) > 10 || +fmtZoned(now, 'HH', timezone) < 9) continue
    const title = '请确认上个月的打工情况'
    const candidates = await prisma.student.findMany({ where: { campusId, deletedAt: null, status: 'ENROLLED', residence: { workPermit: true }, partTimeReports: { none: { month } } }, select: { id: true } })
    for (const { id: studentId } of candidates) {
      if (!RULES.residenceEnabled || !RULES.workHoursEnabled || !RULES.workHoursReport) return
      const key = { studentId, title, content: month }
      if (await prisma.notification.findFirst({ where: key })) continue
      await withStudent(studentId, { campusId }, async tx => {
        const s = await load(tx, studentId), p = policy(s, now)
        if (s.status !== 'ENROLLED' || permit(p, today) !== 'VALID' || await tx.partTimeReport.findFirst({ where: { studentId, month } })) return
        if (!await tx.notification.findFirst({ where: key })) await tx.notification.create({ data: { ...key, link: '/portal/worktime' } })
      })
    }
  }
}
export default function(app: FastifyInstance) {
  let running = false
  async function tick() {
    if (running) return
    running = true
    try { await runParttime() } catch (e) { app.log.error(e) } finally { running = false }
  }
  const timer = setInterval(tick, 3600000).unref()
  void tick()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
