import { activeAt } from '../../lib/membership'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { LinePush, LineBinding, Notification } from '../../generated/prisma/client'
import { prisma } from '../../lib/prisma'
import { getSmtp } from '../../lib/mail'
import { pickLang } from '../../i18n'
import { portalAllowed } from '../../plugins/auth'
import { hiddenNotices, noticePrefix } from '../common/notices'
import { category, change, push, settings, textFor, type Settings } from './service'

const minute = 60000, hour = 60 * minute
const account = {
  user: { select: { status: true, deletedAt: true, roles: { select: { role: { select: { readOnly: true } } } } } },
  student: { select: { status: true, deletedAt: true, portalEnabled: true } },
} as const
function active(b: { user: { status: string; deletedAt: Date | null; roles: { role: { readOnly: boolean } }[] } | null;
  student: { status: string; deletedAt: Date | null; portalEnabled: boolean } | null }) {
  return b.user ? !b.user.deletedAt && b.user.status === 'ACTIVE' && !b.user.roles.some(r => r.role.readOnly)
    : b.student && !b.student.deletedAt && b.student.portalEnabled && portalAllowed(b.student.status)
}
function eligible(s: Settings, b: LineBinding, n: Notification, now: Date) {
  // 停发期间（额度用完、密钥失效）积压超过一天的不再补发
  return b.userId === n.userId && b.studentId === n.studentId && n.createdAt >= b.boundAt && !n.readAt && +n.createdAt > +now - 24 * hour &&
    (!s.enabledSince || n.createdAt >= new Date(s.enabledSince)) &&
    (n.link?.startsWith(noticePrefix) || !hiddenNotices(b.userId ? 'staff' : 'student').includes(n.title)) && s.kinds.includes(category(n))
}
export async function enqueue(now = new Date()) {
  const s = await settings()
  const rows = await prisma.lineBinding.findMany({ include: account })
  const owners = new Map<string, LineBinding>()
  const invalid: number[] = []
  const key = (b: { userId: number | null; studentId: number | null }) => `${b.userId}:${b.studentId}`
  for (const b of rows) {
    if (active(b)) owners.set(key(b), b)
    else invalid.push(b.id)
  }
  if (invalid.length) await prisma.lineBinding.deleteMany({ where: { id: { in: invalid } } })
  if (!s.enabled || !owners.size) return
  let after = 0
  for (;;) {
    const notes = await prisma.notification.findMany({ where: { id: { gt: after }, createdAt: { gte: new Date(+now - 6 * hour), lte: now },
      readAt: null, OR: [{ user: { lineBinding: { isNot: null } } }, { student: { lineBinding: { isNot: null } } }] },
      orderBy: { id: 'asc' }, take: 400 })
    if (!notes.length) break
    const existing = new Set((await prisma.linePush.findMany({ where: { notificationId: { in: notes.map(n => n.id) } }, select: { notificationId: true } })).map(p => p.notificationId))
    const data = notes.flatMap(n => {
      const b = owners.get(key(n))
      return b && !existing.has(n.id) && eligible(s, b, n, now) ? [{ notificationId: n.id, bindingId: b.id, retryKey: randomUUID(), nextAt: now, createdAt: now }] : []
    })
    if (data.length) {
      try { await prisma.linePush.createMany({ data }) }
      catch (err) {
        if ((err as { code?: string }).code !== 'P2002') throw err
        for (const p of data) await prisma.linePush.upsert({ where: { notificationId: p.notificationId }, create: p, update: {} })
      }
    }
    if (notes.length < 400) break
    after = notes.at(-1)!.id
  }
}
export function blocked(s: Settings, now: Date) {
  return !s.enabled || Date.parse(s.authBlockedUntil ?? '') > +now || Date.parse(s.quotaBlockedUntil ?? '') > +now
}
export async function recordFailure(status: number, monthly: boolean, now: Date) {
  await change(async (s, tx) => {
    s.lastError = { at: now.toISOString(), code: monthly ? 'MONTHLY_LIMIT' : String(status || 'NETWORK') }
    if (status === 401 || status === 403) s.authBlockedUntil = new Date(+now + 10 * minute).toISOString()
    if (!monthly || Date.parse(s.quotaBlockedUntil ?? '') > +now) return
    const japan = new Date(+now + 9 * hour)
    s.quotaBlockedUntil = new Date(Date.UTC(japan.getUTCFullYear(), japan.getUTCMonth() + 1, 1) - 9 * hour).toISOString()
    const admins = await tx.user.findMany({ where: { deletedAt: null, status: 'ACTIVE', roles: { some: { role: {
      permissions: { some: { code: { in: ['*', 'system.line'] } } },
    } } } }, select: { id: true } })
    if (admins.length) await tx.notification.createMany({ data: admins.map(u => ({ userId: u.id, title: 'LINE 本月消息额度已用完', link: '/system/line' })) })
  })
}
async function send(p: LinePush, now: Date) {
  const { notificationId } = p
  const lease = new Date(+now + 2 * minute)
  const where = { notificationId, status: 'PENDING', nextAt: p.nextAt }
  if (!(await prisma.linePush.updateMany({ where, data: { nextAt: lease } })).count) return
  const finish = (status: string, error: string | null = null, nextAt = lease) => prisma.linePush.updateMany({
    where: { ...where, nextAt: lease }, data: { status, error, nextAt, ...(status === 'SENT' && { sentAt: now }) },
  })
  const [b, n, s, smtp] = await Promise.all([prisma.lineBinding.findUnique({ where: { id: p.bindingId }, include: account }),
    prisma.notification.findUnique({ where: { id: notificationId } }), settings(), getSmtp()])
  if (!b || !n || !active(b) || !eligible(s, b, n, now)) return finish('SKIPPED')
  const source = n.studentId && n.link?.match(/^\/portal\/(?:notices(?:\/|\?id=)|academic\/timetable\?termId=\d+&noticeId=)(\d+)(?:[&#]|$)/)
  if (source && !await prisma.notice.count({ where: {
    id: Number(source[1]), deletedAt: null, publishedAt: { lte: now },
    classGroup: { deletedAt: null, memberships: { some: { studentId: n.studentId!, ...activeAt(new Date()) } } },
  } })) return finish('SKIPPED')
  if (blocked(s, now) || !smtp.siteUrl) return finish('PENDING', p.error, p.nextAt)
  // 首次实际发送才起算重试窗口；进程中断也保留首次时间及同一个 retryKey。
  if (p.attempts >= 6 || (p.attempts && +now - +p.createdAt >= 23 * hour)) return finish('FAILED', 'EXPIRED')
  const attempt = await prisma.linePush.updateMany({ where: { ...where, nextAt: lease }, data: { attempts: { increment: 1 }, ...(!p.attempts && { createdAt: now }) } })
  if (!attempt.count) return
  const r = await push(s, b.lineUserId, textFor(n, pickLang(b.lang), smtp.siteUrl), p.retryKey)
  if (r.status === 200 || r.status === 409) return finish('SENT')
  const code = r.monthly ? 'MONTHLY_LIMIT' : String(r.status || 'NETWORK')
  await recordFailure(r.status, r.monthly, now)
  if (r.status === 401 || r.status === 403 || r.status === 429) {
    const delay = r.status === 429 ? minute : 10 * minute
    return finish('PENDING', code, new Date(+now + delay))
  }
  const retry = new Date(+now + minute * 2 ** p.attempts)
  if ((r.status === 0 || r.status >= 500) && p.attempts < 5 && (!p.attempts || +retry - +p.createdAt < 23 * hour)) return finish('PENDING', code, retry)
  return finish('FAILED', code)
}
export async function runLine(clock = () => new Date()) {
  const now = clock()
  await prisma.linePush.deleteMany({ where: { createdAt: { lt: new Date(+now - 720 * hour) } } })
  await prisma.lineBindCode.deleteMany({ where: { expiresAt: { lte: now } } })
  await enqueue(now)
  if (blocked(await settings(), now) || !(await getSmtp()).siteUrl) return
  const due = await prisma.linePush.findMany({ where: { status: 'PENDING', nextAt: { lte: now } }, orderBy: { nextAt: 'asc' }, take: 50 })
  for (let i = 0; i < due.length; i += 5) {
    if (blocked(await settings(), clock())) break
    const batch = await Promise.allSettled(due.slice(i, i + 5).map(p => send(p, clock())))
    for (const r of batch) if (r.status === 'rejected') throw r.reason
  }
}
export default function jobs(app: FastifyInstance) {
  let running = false
  const timer = setInterval(async () => {
    if (running) return
    running = true
    try { await runLine() } catch (err) { app.log.error(err, 'LINE 通知任务失败') } finally { running = false }
  }, 15000).unref()
  app.addHook('onClose', async () => clearInterval(timer))
}
