import type { FastifyInstance } from 'fastify'
import { RULES } from '../../dict'
import { prisma } from '../../lib/prisma'
import { fmtZoned } from '../../lib/time'
import { mailIfEnabled } from '../../lib/notify'
import { active, notifyGuardians } from '../guardian/service'
import { attendance, dateOnly, offsetMonth, remaining } from '../learning/residence'

async function claim(write: () => Promise<unknown>) {
  try { await write(); return true } catch (e) {
    if ((e as { code?: string }).code === 'P2002') return false
    throw e
  }
}
export async function runResidence(now = new Date()) {
  if (!RULES.residenceEnabled) return
  const users = await prisma.user.findMany({
    where: { deletedAt: null, status: 'ACTIVE', roles: { none: { role: { readOnly: true } } } }, select: {
      id: true, campusId: true, email: true, manageCampuses: true,
      roles: { select: { role: { select: { dataScope: true, permissions: { select: { code: true } } } } } }
    }
  })
  const campuses = await prisma.campus.findMany({ where: { deletedAt: null }, select: { id: true, timezone: true } })
  for (const { id: campusId, timezone: tz } of campuses) {
    const staff = users.filter(u => u.campusId === campusId || u.manageCampuses.some(c => c.campusId === campusId) || u.roles.some(r => r.role.dataScope === 'ALL' || r.role.permissions.some(p => p.code === '*')))
    const managers = staff.filter(u => u.roles.some(r => r.role.permissions.some(p => ['*', 'residence.manage'].includes(p.code))))
    if (RULES.academicEnabled && managers.length) {
      const today = fmtZoned(now,'YYYY-MM-DD',tz)
      const { plus } = await import('../registrar/status')
      const due = await prisma.immigrationFiling.findMany({where:{student:{campusId,deletedAt:null},cancelled:false,filedOn:null,dueOn:{in:[today,plus(today,3)]}},include:{student:{select:{studentNo:true}}}})
      for (const f of due) await prisma.$transaction(async tx => {
        if (!(await tx.immigrationFiling.updateMany({where:{id:f.id,cancelled:false,filedOn:null,OR:[{notifiedOn:null},{notifiedOn:{not:today}}]},data:{notifiedOn:today}})).count) return
        for (const u of managers) await tx.notification.create({data:{userId:u.id,title:'入管届出',content:f.student.studentNo+' · '+f.dueOn,link:'/academic/filings'}})
      })
    }
    // 只对已经结束的自然月建案；没有课程的月份打断连续性。
    const month = offsetMonth(fmtZoned(now, 'YYYY-MM', tz), -1)
    const students = await prisma.student.findMany({
      where: { ...active, campusId }, select: {
        status: true, id: true, name: true, studentNo: true, email: true, enrolledAt: true, mainTeacherId: true,
        residenceCases: { where: { month }, select: { id: true } },
        residence: { select: { expiresAt: true, passportExpiresAt: true, reminders: { select: { kind: true, expiresAt: true, threshold: true } } } },
      }
    })
    const stats = await attendance(students.filter(s => !s.residenceCases.length && (!RULES.academicEnabled || s.status === 'ENROLLED')), tz, month, RULES.residenceLowMonths, now)
    for (const s of students) {
      if (!RULES.residenceEnabled) return
      const studentId = s.id
      for (const kind of ['RESIDENCE', 'PASSPORT'] as const) {
        const visa = kind === 'RESIDENCE', expiresAt = visa ? s.residence?.expiresAt : s.residence?.passportExpiresAt
        if (!expiresAt) continue
        const days = remaining(expiresAt, now, tz)!
        const threshold = RULES.residenceRemindDays.filter(n => n >= days).sort((a, b) => a - b)[0]
        if (!threshold || days < 0) continue
        if (s.residence?.reminders.some(r => r.kind === kind && r.threshold === threshold && +r.expiresAt === +expiresAt)) continue
        const recipients = new Set(managers)
        if (visa) for (const u of staff) if (u.id === s.mainTeacherId) recipients.add(u)
        const title = visa ? '在留期限提醒' : '护照期限提醒'
        const opts = { content: `${s.studentNo} ${s.name} · ${dateOnly(expiresAt)}`, link: `/students/${studentId}?tab=residence` }
        const portal = visa && RULES.residencePortal
        const sent = await claim(() => prisma.$transaction(async tx => {
          await tx.residenceReminder.create({ data: { studentId, kind, threshold, expiresAt } })
          for (const u of recipients) await tx.notification.create({ data: { userId: u.id, title, ...opts } })
          if (portal) await tx.notification.create({ data: { studentId, title, content: dateOnly(expiresAt), link: '/portal/residence' } })
        }))
        if (!sent) continue
        for (const u of recipients) void mailIfEnabled(u.email, title, opts)
        if (portal) void mailIfEnabled(s.email, title, { content: dateOnly(expiresAt)!, link: '/portal/residence' })
        if (visa && threshold === 60) await notifyGuardians('expiry', now, studentId)
      }
      const rows = stats.get(studentId)
      if (rows?.every(r => r.rate != null && r.rate < RULES.residenceThreshold)) {
        const created = await claim(() => prisma.residenceCase.create({ data: { studentId, month, rate: rows[0]!.rate! } }))
        if (created) await notifyGuardians('low', now, studentId)
      }
    }
  }
}
export default function(app: FastifyInstance) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      await runResidence().catch(e => app.log.error(e))
      await notifyGuardians('monthly', new Date()).catch(e => app.log.error(e))
    } finally { running = false }
  }
  const timer = setInterval(tick, 30 * 60_000).unref()
  void tick()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
