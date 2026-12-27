import type { FastifyInstance } from 'fastify'
import { RULES } from '../../dict'
import { prisma } from '../../lib/prisma'
import { fmtZoned } from '../../lib/time'
import { mailIfEnabled } from '../../lib/notify'
import { active, notifyGuardians } from '../guardian/service'
import { migrateGuardianEvents } from './upgrade'
import { autoClosed, batchRows, caseRows, decision, escalationKey, markers, periodKey, retryWindow, week } from '../rollcall/cases'
import { dateOnly, offsetMonth, remaining } from '../learning/residence'

async function claim(write: () => Promise<unknown>) {
  try { return await write() !== false } catch (e) {
    if ((e as { code?: string }).code === 'P2002') return false
    throw e
  }
}
type Outbox = Map<string, () => Promise<unknown>>
async function drain(outbox: Outbox, budget = Infinity) {
  const until = performance.now() + budget
  async function worker() {
    while (outbox.size && performance.now() < until) {
      const [key, send] = outbox.entries().next().value!
      outbox.delete(key)
      await send()
    }
  }
  await Promise.allSettled(Array.from({length: Math.min(4, outbox.size)}, worker)).then(results => {
    for (const result of results) if (result.status === 'rejected') throw result.reason
  })
}
export async function runResidence(now = new Date(), mail?: Parameters<typeof notifyGuardians>[3], queue?: Outbox) {
  if (!RULES.residenceEnabled) return
  const outbox = queue ?? new Map()
  const sendLow = (id: number, month: string) => outbox.set(`low:${id}:${month}`, () => notifyGuardians('low', queue ? new Date() : now, id, mail, undefined, month))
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
        status: true, id: true, updatedAt: true, name: true, studentNo: true, email: true, enrolledAt: true, mainTeacherId: true,
        residenceCases: { where: { OR: [{ month }, { status: 'OPEN', heldAt: { not: null }, releasedAt: null },
          { releasedAt: { gt: new Date(+now - week) } },
          { status: 'CLOSED', record: autoClosed, handledById: null, interviewId: null }] },
          select: { id: true, status: true, month: true, heldAt: true, releasedAt: true, releasedById: true, handledById: true, handledAt: true, record: true, interviewId: true } },
        residence: { select: { expiresAt: true, passportExpiresAt: true, reminders: { select: { kind: true, expiresAt: true, threshold: true } } } },
      }
    })
    const cases = students.flatMap(s => s.residenceCases)
    const saved = await markers(cases.flatMap(c => [periodKey(c.id), escalationKey(c.id)]))
    const batches = new Map<string, { period: string; count: number; batch: typeof students }>()
    function add(s: typeof students[number], period: string, count: number) {
      const key = period + ':' + count
      if (!batches.has(key)) batches.set(key, { period, count, batch: [] })
      batches.get(key)!.batch.push(s)
    }
    const untouched = { handledById: null, interviewId: null, releasedById: null }
    for (const s of students) {
      if (!s.residenceCases.some(c => c.month === month) && (!RULES.academicEnabled || s.status === 'ENROLLED')) add(s, month, RULES.residenceLowMonths)
      for (const c of s.residenceCases) {
        if ((!c.heldAt && !saved.has(periodKey(c.id))) || c.releasedById || (c.status === 'CLOSED' && (c.record !== autoClosed || c.handledById || c.interviewId))) continue
        add(s, c.month, Number(saved.get(periodKey(c.id))) || RULES.residenceLowMonths)
      }
    }
    // 批量统计只筛候选；写入前先占学生行，再按同一判断期重算。
    for (const { period, count, batch } of batches.values()) {
      const current = await batchRows(batch, tz, period, count, now)
      for (const s of batch) {
        const c = s.residenceCases.find(r => r.month === period)
        const state = decision(current.get(s.id)!)
        const reopen = c?.status === 'CLOSED'
        const escalate = c?.heldAt && !c.releasedAt && +now - +c.heldAt >= week && managers.length && !saved.has(escalationKey(c.id))
        if (state === 'unknown' || (state === 'met' && (!c || reopen || c.handledById || c.interviewId || (c.record && c.record !== autoClosed)))) continue
        if (c && !reopen && (state === 'low' ? c.releasedAt : state === 'hold' && !escalate && !c.releasedAt)) continue
        const title = '低出席案件待核实', opts = { content: `${s.studentNo} ${s.name} · ${period}`, link: '/students/residence-cases' }
        let recipients: { id: number; email: string | null }[] = [], send = false
        const changed = await claim(() => prisma.$transaction(async tx => {
          const locked = await tx.student.updateMany({ where: { ...active, id: s.id, campusId, updatedAt: s.updatedAt }, data: { updatedAt: s.updatedAt } })
          if (!locked.count || !RULES.residenceEnabled) return false
          const rows = await caseRows(tx, s, tz, period, now, c?.id)
          if (decision(rows) !== state) return false
          const heldAt = state === 'hold' ? now : null
          if (!c) {
            const created = await tx.residenceCase.create({ data: { studentId: s.id, month: period, heldAt, releasedAt: heldAt ? null : now, rate: rows[0]!.rate! } })
            await tx.setting.create({ data: { key: periodKey(created.id), value: String(rows.length) } })
            send = !heldAt
            return true
          }
          const where = { id: c.id, status: c.status, heldAt: c.heldAt, releasedAt: c.releasedAt, releasedById: null }
          if (reopen) {
            const updated = await tx.residenceCase.updateMany({ where: { ...where, ...untouched, record: autoClosed, handledAt: c.handledAt },
              data: { status: 'OPEN', heldAt: now, releasedAt: heldAt ? null : now } })
            if (!updated.count) return false
            await tx.operationLog.create({ data: { action: 'reopen', entity: 'ResidenceCase', entityId: String(c.id), detail: JSON.stringify({ closedAt: c.handledAt, record: c.record }) } })
            send = !heldAt
          } else if (state === 'met') {
            return !!(await tx.residenceCase.updateMany({ where: { ...where, ...untouched, OR: [{ record: null, handledAt: null }, { record: autoClosed }] },
              data: { status: 'CLOSED', handledAt: now, record: autoClosed } })).count
          } else if (state === 'low' || c.releasedAt) {
            send = state === 'low'
            return !!(await tx.residenceCase.updateMany({ where, data: { releasedAt: send ? now : null, ...(!send && { heldAt: now }) } })).count
          } else {
            const key = escalationKey(c.id)
            if (!(await tx.residenceCase.updateMany({ where, data: { heldAt: c.heldAt } })).count || await tx.setting.findUnique({ where: { key } })) return false
            recipients = await tx.user.findMany({ where: { deletedAt: null, status: 'ACTIVE',
              roles: { none: { role: { readOnly: true } }, some: { role: { permissions: { some: { code: { in: ['*', 'residence.manage'] } } } } } },
              OR: [{ campusId }, { manageCampuses: { some: { campusId } } }, { roles: { some: { role: { OR: [{ dataScope: 'ALL' }, { permissions: { some: { code: '*' } } }] } } } }]
            }, select: { id: true, email: true } })
            if (!recipients.length) return false
            await tx.setting.create({ data: { key, value: now.toISOString() } })
            await tx.notification.createMany({ data: recipients.map(u => ({ userId: u.id, title, ...opts })) })
          }
          return true
        }))
        if (changed) for (const u of recipients) void mailIfEnabled(u.email, title, opts)
        if (changed && send) sendLow(s.id, period)
      }
    }
    for (const s of students) {
      if (!RULES.residenceEnabled) return
      const studentId = s.id
      for (const kind of ['RESIDENCE', 'PASSPORT'] as const) {
        const visa = kind === 'RESIDENCE', expiresAt = visa ? s.residence?.expiresAt : s.residence?.passportExpiresAt
        if (!expiresAt) continue
        const days = remaining(expiresAt, now, tz)!
        const threshold = RULES.residenceRemindDays.filter(n => n >= days).sort((a, b) => a - b)[0]
        if (!threshold || days < 0) continue
        // 家长端独立按联系人和到期日去重；站内已通知也要重试未成功的邮件。
        if (visa && threshold === 60) outbox.set(`expiry:${studentId}`, () => notifyGuardians('expiry', queue ? new Date() : now, studentId, mail, expiresAt))
        if (s.residence?.reminders.some(r => r.kind === kind && r.threshold === threshold && +r.expiresAt === +expiresAt)) continue
        const recipients = new Set(managers)
        if (visa) for (const u of staff) if (u.id === s.mainTeacherId) recipients.add(u)
        const title = visa ? '在留期限提醒' : '护照期限提醒'
        const opts = { content: `${s.studentNo} ${s.name} · ${dateOnly(expiresAt)}`, link: `/students/${studentId}?tab=residence` }
        const portal = visa && RULES.residencePortal
        const sent = await claim(() => prisma.$transaction(async tx => {
          const locked = await tx.student.updateMany({ where: { id: studentId, ...active, campusId, updatedAt: s.updatedAt }, data: { updatedAt: s.updatedAt } })
          if (!locked.count || !await tx.residenceInfo.count({ where: { studentId, ...(visa ? { expiresAt } : { passportExpiresAt: expiresAt }) } })) return false
          await tx.residenceReminder.create({ data: { studentId, kind, threshold, expiresAt } })
          for (const u of recipients) await tx.notification.create({ data: { userId: u.id, title, ...opts } })
          if (portal) await tx.notification.create({ data: { studentId, title, content: dateOnly(expiresAt), link: '/portal/residence' } })
          return true
        }))
        if (!sent) continue
        for (const u of recipients) void mailIfEnabled(u.email, title, opts)
        if (portal) void mailIfEnabled(s.email, title, { content: dateOnly(expiresAt)!, link: '/portal/residence' })
      }
      for (const c of s.residenceCases) if (retryWindow(c, now)) sendLow(studentId, c.month)
    }
  }
  if (!queue) await drain(outbox)
}
export default async function(app: FastifyInstance) {
  await migrateGuardianEvents()
  const outbox: Outbox = new Map()
  let running = false, sending = false, monthly = false
  const tick = () => {
    if (!monthly) {
      monthly = true
      void notifyGuardians('monthly', new Date()).catch(e => app.log.error(e)).finally(() => { monthly = false })
    }
    if (running) return
    running = true
    void runResidence(new Date(), undefined, outbox).catch(e => app.log.error(e)).finally(() => {
      running = false
      if (sending) return
      sending = true
      // 给下一轮复核留出时间，尚未开始的事件按原顺序留到下轮。
      void drain(outbox, 25 * 60_000).catch(e => app.log.error(e)).finally(() => { sending = false })
    })
  }
  const timer = setInterval(tick, 30 * 60_000).unref()
  void tick()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
