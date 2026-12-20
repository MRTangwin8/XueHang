import type { FastifyInstance } from 'fastify'
import { RULES } from '../../dict'
import { prisma } from '../../lib/prisma'
import { fmtZoned } from '../../lib/time'
import { mailIfEnabled } from '../../lib/notify'
import { dateOnly, remaining } from '../learning/residence'
import { cleanup } from './files'
import { retentionDue } from './documents'
import { stages } from './service'

export async function runIntake(now = new Date()) {
  if (!RULES.intakeEnabled)
    return
  await cleanup(+now)
  const users = await prisma.user.findMany({
    where: { deletedAt: null, status: 'ACTIVE' }, select: {
      id: true, campusId: true, email: true, manageCampuses: true, roles: { select: { role: { select: { dataScope: true, permissions: true, readOnly: true } } } }
    }
  })
  for (const campus of await prisma.campus.findMany({ where: { deletedAt: null } })) {
    const tz = campus.timezone
    const staff = users.filter(u => u.campusId === campus.id || u.manageCampuses.some(c => c.campusId === campus.id) || u.roles.some(r => r.role.dataScope === 'ALL' || r.role.permissions.some(p => p.code === '*')))
    const rows = await prisma.applicant.findMany({
      where: { campusId: campus.id, deletedAt: null, OR: [{ studentId: null }, { tuitionAt: null, coeResult: 'ISSUED' }] }, select: {
        id: true, name: true, ownerId: true, status: true, closedAt: true, issuedAt: true, expiresAt: true, tuitionAt: true, expectedAt: true, pickup: true, term: { select: { docsDue: true } }, docs: { select: { required: true, status: true, files: true } }, reminders: true
      }
    })
    for (const a of rows) {
      if (!RULES.intakeEnabled)
        return
      const rank = stages.indexOf(a.status), applicantId = a.id
      const recipients = staff.filter(u => u.id === a.ownerId || !u.roles.some(r => r.role.readOnly) && u.roles.some(r => r.role.permissions.some(p => ['*', 'intake.manage'].includes(p.code))))
      async function remind(kind: string, title: string, keyDate: string) {
        if (!recipients.length || a.reminders.some(r => r.kind === kind && r.keyDate === keyDate))
          return
        const opts = { content: `${a.name} · ${keyDate}`, link: `/intake/${applicantId}` }
        try {
          await prisma.$transaction(async (tx) => {
            await tx.intakeReminder.create({ data: { applicantId, kind, keyDate } })
            for (const u of recipients)
              await tx.notification.create({ data: { userId: u.id, title, ...opts } })
          })
        }
        catch (e) {
          if ((e as {
            code?: string
          }).code === 'P2002')
            return
          throw e
        }
        for (const u of recipients)
          void mailIfEnabled(u.email, title, opts)
      }
      if (a.closedAt) {
        if (retentionDue(a.closedAt, tz, now) && a.docs.some(d => d.files !== '[]'))
          await remind('RETENTION', '请删除到期入学材料', fmtZoned(a.closedAt, 'YYYY-MM-DD', tz))
        continue
      }
      const days = (d: Date) => remaining(d, now, tz)!
      if (rank < 2 && days(a.term.docsDue) <= RULES.intakeDocRemindDays && a.docs.some(d => d.required && !['CONFIRMED', 'NOT_NEEDED'].includes(d.status)))
        await remind('DOCS', '入学材料即将截止', dateOnly(a.term.docsDue)!)
      if (rank >= 5 && a.issuedAt && !a.tuitionAt && days(a.issuedAt) <= -RULES.intakeTuitionRemindDays)
        await remind('TUITION', '请确认学费', dateOnly(a.issuedAt)!)
      if (rank >= 5 && rank < 8 && a.expiresAt && days(a.expiresAt) <= RULES.intakeCoeExpireRemindDays)
        await remind('EXPIRY', 'COE 即将到期', dateOnly(a.expiresAt)!)
      if (rank < 8 && a.pickup && a.expectedAt && days(a.expectedAt) <= RULES.intakeArrivalRemindDays)
        await remind('PICKUP', '接机提醒', dateOnly(a.expectedAt)!)
    }
  }
}
export default function (app: FastifyInstance) {
  let running = false
  const tick = async () => {
    if (running || !RULES.intakeEnabled)
      return
    running = true
    try {
      await runIntake()
    }
    catch (e) {
      app.log.error(e)
    }
    finally {
      running = false
    }
  }
  const timer = setInterval(tick, 1800000).unref()
  void tick()
  app.addHook('onClose', async () => { clearInterval(timer); })
}
