/**
 * 学习档案与预警、学生自助签到。挂在 /api/learning。
 *   GET  /students/:id                 学习概况（担当 / 签约老师、数据范围内的教务）
 *   GET  /alerts                       学员预警列表；POST /alerts/:id/ack 已知悉（可写跟进备注，7 天内不再提醒）
 *   GET  /checkin/sessions/:id         老师端签到状态（含当前口令）；POST 同路径 {action: open|extend|close}
 *   GET  /portal/checkin               学生端：今天本人班课的签到状态；POST /portal/checkin 提交口令
 */
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import { prisma, type Tx } from '../../lib/prisma'
import { withLock } from '../../lib/lock'
import { attendanceEligibility, isExpected } from '../../lib/attslots'
import { pageArgs, pageQuery, parse, zIdParam } from '../../lib/http'
import { dayjs, DEFAULT_TZ, startOfZonedDay } from '../../lib/time'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { ipAllowed } from '../../lib/ipmatch'
import { hasPerm, perm, staff, staffOnly, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import { RULES } from '../../dict'
import { loadStudentOr404 } from '../students/service'
import { sessionScope } from '../service/attendance'
import { syncWageLater } from '../service/wage-rules'
import { ALERT_KINDS, SNOOZE_DAYS, recomputeLater } from './alerts'
import { alertDto, alertStudentWhere, canViewLearning, learningProfile } from './service'
import { AFTER_MS, OPEN_MS, addFailure, assertNotBlocked, checkinState, codeMatches, newSecret, openWindow } from './checkin'

const DAY = 86_400_000

export default async function (app: FastifyInstance) {
  const alertGuard = { preHandler: perm('teacher.students', 'student.all') }

  // ---------------- 学习概况 ----------------
  app.get('/students/:id', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const q = parse(z.object({ days: z.coerce.number().int().refine((d) => d === 30 || d === 90, '只支持 30 或 90 天').default(30) }), req.query)
    const s = await loadStudentOr404(id)
    if (!canViewLearning(me, s)) throw forbidden('无权查看该学员的学习概况')
    return learningProfile(id, q.days)
  })

  // ---------------- 学员预警 ----------------
  app.get('/alerts', alertGuard, async (req) => {
    const me = staff(req)
    const q = parse(
      pageQuery.extend({
        kind: z.enum(ALERT_KINDS).optional(),
        status: z.enum(['open', 'acked', 'all']).default('open'),
        mine: z.coerce.boolean().optional(),
        q: z.string().trim().max(50).optional(),
      }),
      req.query,
    )
    const where = alertStudentWhere(me)
    if (!where) return { rows: [], counts: { open: 0, acked: 0 }, enabled: RULES.alertEnabled }
    const now = new Date()
    const studentWhere: Prisma.StudentWhereInput = {
      AND: [where, ...(q.mine ? [{ mainTeacherId: me.id }] : []), ...(q.q ? [{ OR: [{ name: { contains: q.q } }, { studentNo: { contains: q.q } }] }] : [])],
    }
    const base: Prisma.StudentAlertWhereInput = { resolvedAt: null, student: studentWhere, ...(q.kind ? { kind: q.kind } : {}) }
    const openWhere: Prisma.StudentAlertWhereInput = { OR: [{ snoozeUntil: null }, { snoozeUntil: { lte: now } }] }
    const ackedWhere: Prisma.StudentAlertWhereInput = { snoozeUntil: { gt: now } }
    const [rows, open, acked] = await Promise.all([
      prisma.studentAlert.findMany({
        where: { ...base, ...(q.status === 'open' ? openWhere : q.status === 'acked' ? ackedWhere : {}) },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(q),
        include: {
          student: {
            select: {
              id: true, name: true, studentNo: true, phone: true, wechat: true, email: true, emergencyName: true, emergencyRelation: true, emergencyPhone: true,
              mainTeacher: { select: { id: true, name: true } }, organization: { select: { name: true } }, campus: { select: { name: true } },
            },
          },
        },
      }),
      prisma.studentAlert.count({ where: { ...base, ...openWhere } }),
      prisma.studentAlert.count({ where: { ...base, ...ackedWhere } }),
    ])
    const ackers = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.ackById).filter((x): x is number => !!x) } }, select: { id: true, name: true } })
    const names = new Map(ackers.map((u) => [u.id, u.name]))
    return { rows: rows.map((r) => ({ ...alertDto(r, now, names), student: r.student })), counts: { open, acked }, enabled: RULES.alertEnabled }
  })

  app.post('/alerts/:id/ack', alertGuard, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ note: z.string().trim().max(200).optional().nullable() }), req.body ?? {})
    const where = alertStudentWhere(me)
    const a = where ? await prisma.studentAlert.findFirst({ where: { id, resolvedAt: null, student: where } }) : null
    if (!a) throw notFound('预警不存在或已解除')
    const now = new Date()
    await prisma.studentAlert.update({
      where: { id },
      data: { ackAt: now, ackById: me.id, ackNote: b.note || null, ackIds: a.itemIds, snoozeUntil: new Date(now.getTime() + SNOOZE_DAYS * DAY) },
    })
    await audit(req, 'ack', 'StudentAlert', id, { note: b.note || null })
    return { ok: true }
  })

  // ---------------- 学生自助签到：老师端 ----------------
  async function loadCheckinSession(me: StaffPrincipal, id: number) {
    if (!RULES.studentCheckIn) throw forbidden('未开启学生自助签到（业务规则）')
    if (!hasPerm(me, 'attendance.manage')) throw forbidden('需要点名权限')
    const s = await prisma.session.findFirst({
      where: { id, kind: 'CLASS', ...sessionScope(me) },
      select: { id: true, startAt: true, endAt: true, status: true, classGroupId: true, title: true, classGroup: { select: { name: true } } },
    })
    if (!s) throw notFound('课次不存在或无权操作')
    return s
  }

  app.get('/checkin/sessions/:id', { preHandler: staffOnly }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const s = await loadCheckinSession(staff(req), id)
    return { session: { id: s.id, title: s.title || s.classGroup?.name || '', startAt: s.startAt, endAt: s.endAt }, ...(await checkinState(s)) }
  })

  app.post('/checkin/sessions/:id', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ action: z.enum(['open', 'extend', 'close']) }), req.body)
    const s = await loadCheckinSession(me, id)
    const now = new Date()
    const win = openWindow(s)
    const latest = new Date(s.endAt.getTime() + AFTER_MS)
    const cur = await prisma.sessionCheckin.findUnique({ where: { sessionId: id } })
    if (b.action === 'open') {
      if (s.status === 'CANCELLED') throw badRequest('该课次已取消')
      if (now < win.from || now > win.to) throw badRequest('只能在上课前 30 分钟到下课后 15 分钟之间开启签到')
      const expiresAt = new Date(Math.min(now.getTime() + OPEN_MS, latest.getTime()))
      const data = { secret: newSecret(), openedById: me.id, openedAt: now, expiresAt, closedAt: null }
      await prisma.sessionCheckin.upsert({ where: { sessionId: id }, create: { sessionId: id, ...data }, update: data })
    } else if (b.action === 'extend') {
      if (!cur || cur.closedAt) throw badRequest('签到还没有开启')
      if (now > latest) throw badRequest('已经超过下课后 15 分钟，不能再延长')
      const expiresAt = new Date(Math.min(Math.max(now.getTime(), cur.expiresAt.getTime()) + OPEN_MS, latest.getTime()))
      await prisma.sessionCheckin.update({ where: { sessionId: id }, data: { expiresAt } })
    } else if (cur && !cur.closedAt) {
      await prisma.sessionCheckin.update({ where: { sessionId: id }, data: { closedAt: now } })
    }
    await audit(req, `checkin.${b.action}`, 'Session', id)
    return { session: { id: s.id, title: s.title || s.classGroup?.name || '', startAt: s.startAt, endAt: s.endAt }, ...(await checkinState(s)) }
  })

  // ---------------- 学生自助签到：学生端 ----------------
  /** 本人今天的班课及跨日仍开放签到的课次 */
  async function todaySessions(studentId: number, now: Date, onlyOpen = false, db: Tx = prisma) {
    const from = startOfZonedDay(now)
    const to = dayjs(now).tz(DEFAULT_TZ).add(1, 'day').startOf('day').toDate()
    const rows = await db.session.findMany({
      where: {
        kind: 'CLASS', status: { not: 'CANCELLED' },
        classGroup: { deletedAt: null, memberships: { some: { studentId } } },
        OR: [{ checkin: { closedAt: null, expiresAt: { gt: now } } }, ...(onlyOpen ? [] : [{ startAt: { gte: from, lt: to } }])],
      },
      orderBy: { startAt: 'asc' },
      select: {
        id: true, title: true, startAt: true, endAt: true, room: { select: { name: true } },
        classGroup: { select: { name: true, memberships: { where: { studentId }, select: { startAt: true, endAt: true } } } },
        checkin: { select: { secret: true, expiresAt: true, closedAt: true } },
        attendances: { where: { studentId }, select: { status: true, source: true, checkedInAt: true } },
      },
    })
    const eligible = await attendanceEligibility(db, [studentId])
    return rows.filter(s => eligible(studentId, s, !!s.attendances.length) && isExpected(!!s.attendances.length, s.classGroup?.memberships, s))
  }

  app.get('/portal/checkin', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    if (!RULES.studentCheckIn) return { enabled: false, sessions: [] }
    const now = new Date()
    const rows = await todaySessions(me.id, now)
    return {
      enabled: true,
      sessions: rows.map((s) => ({
        id: s.id, title: s.title || s.classGroup?.name || '', startAt: s.startAt, endAt: s.endAt, room: s.room?.name ?? null,
        open: !!s.checkin && !s.checkin.closedAt && s.checkin.expiresAt > now,
        mine: s.attendances[0] ?? null,
      })),
    }
  })

  app.post('/portal/checkin', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    if (!RULES.studentCheckIn) throw forbidden('学生自助签到未开启')
    const b = parse(
      z.object({
        sessionId: z.coerce.number().int().positive().optional().nullable(),
        code: z.string().trim().regex(/^\d{4}$/, '请输入 4 位数字口令'),
        device: z.string().max(200).optional().nullable(),
      }),
      req.body,
    )
    if (RULES.studentCheckInIps && !ipAllowed(req.ip, RULES.studentCheckInIps)) throw forbidden('请连接学校的网络（Wi-Fi）后再签到，或请老师手动点名')
    assertNotBlocked(`s:${me.id}`, 5, 10 * 60_000)
    assertNotBlocked(`ip:${req.ip}`, 60, 60_000)
    const now = new Date()
    let open = await todaySessions(me.id, now, true)
    if (b.sessionId) open = open.filter((s) => s.id === b.sessionId)
    if (!open.length) throw badRequest(b.sessionId ? '这节课现在没有开放签到，请看老师的屏幕或请老师手动点名' : '现在没有可以签到的课')
    const hit = open.find((s) => s.checkin && codeMatches(s.checkin.secret, b.code, now.getTime()))
    if (!hit) {
      addFailure(`s:${me.id}`)
      addFailure(`ip:${req.ip}`)
      throw badRequest('口令不对或已过期，请输入屏幕上最新的口令')
    }
    const existing = hit.attendances[0]
    const title = hit.title || hit.classGroup?.name || ''
    if (existing) return { sessionId: hit.id, title, status: existing.status, source: existing.source, checkedInAt: existing.checkedInAt, already: true }
    const late = now.getTime() > hit.startAt.getTime() + RULES.studentCheckInLateMinutes * 60_000
    const status = late ? 'LATE' : 'PRESENT'
    try {
      await withLock('schedule', async tx => {
        const fresh = new Date()
        const current = (await todaySessions(me.id, fresh, true, tx)).find(s => s.id === hit.id)
        if (!current?.checkin || !codeMatches(current.checkin.secret, b.code, +fresh) || +current.startAt !== +hit.startAt) throw badRequest('签到失败，请重试')
        await tx.attendance.create({
          data: { sessionId: hit.id, studentId: me.id, status, source: 'SELF', checkedInAt: now, checkinIp: req.ip, checkinDevice: b.device?.replace(/[^A-Za-z0-9-]/g, '').slice(0, 64) || null, recordedAt: now },
        })
      })
    } catch {
      // 并发：老师同时点了名，或重复提交
      const a = await prisma.attendance.findUnique({ where: { sessionId_studentId: { sessionId: hit.id, studentId: me.id } } })
      if (a) return { sessionId: hit.id, title, status: a.status, source: a.source, checkedInAt: a.checkedInAt, already: true }
      throw badRequest('签到失败，请重试')
    }
    recomputeLater([me.id])
    const sess = await prisma.session.findUnique({ where: { id: hit.id }, select: { status: true } })
    if (sess?.status === 'CONFIRMED') syncWageLater([hit.id], app.log)
    return { sessionId: hit.id, title, status, source: 'SELF', checkedInAt: now, already: false }
  })
}
