/**
 * 日历订阅：老师和学员各有一条私人链接，Outlook / Google / 苹果日历按它自动同步课表（iCalendar，RFC 5545）。
 *
 * 链接 = 持有人 + 签名。签名由 JWT_SECRET 和随机数算出，数据库只存随机数：可以随时再次查看链接，
 * 数据库泄露也推不出链接；重置（换随机数）或关闭后旧链接立即失效。
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { prisma } from '../../lib/prisma'
import { forbidden, notFound } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { anyUser, portalAllowed } from '../../plugins/auth'
import { RULES } from '../../dict'
import { readConfig } from '../site/routes'

const PAST_DAYS = 30, FUTURE_DAYS = 365, MAX_EVENTS = 3000
const DAY = 86_400_000

const sign = (owner: string, nonce: string) =>
  createHmac('sha256', process.env.JWT_SECRET ?? 'dev-only-change-me').update(`calendar:${owner}:${nonce}`).digest('base64url')
const pathOf = (owner: string, nonce: string) => `/api/schedule/calendar/${owner}-${sign(owner, nonce)}.ics`

// ---------------- iCalendar 文本 ----------------
const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[;,]/g, c => '\\' + c).replace(/[\u0000-\u001f\u007f]/g, '')
/** 每行最多 75 字节，续行以空格开头；不能从多字节字符中间断开 */
export function fold(line: string) {
  const out: string[] = []
  let current = '', size = 0
  for (const ch of line) {
    const n = Buffer.byteLength(ch)
    if (size + n > 75) { out.push(current); current = ' '; size = 1 }
    current += ch
    size += n
  }
  return [...out, current].join('\r\n')
}
const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '')

interface Event { id: number; title: string; startAt: Date; endAt: Date; createdAt: Date; updatedAt: Date; location: string; description: string }
export function toIcs(name: string, events: Event[]) {
  const now = stamp(new Date())
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Xuehang//Timetable//ZH', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${escape(name)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H']
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:session-${e.id}@xuehang`, `DTSTAMP:${now}`, `LAST-MODIFIED:${stamp(e.updatedAt)}`,
      // 改动次数没有单独记录，用距创建的秒数代替：每次改动只增不减
      `SEQUENCE:${Math.max(0, Math.floor((+e.updatedAt - +e.createdAt) / 1000))}`,
      `DTSTART:${stamp(e.startAt)}`, `DTEND:${stamp(e.endAt)}`, `SUMMARY:${escape(e.title)}`)
    if (e.location) lines.push(`LOCATION:${escape(e.location)}`)
    if (e.description) lines.push(`DESCRIPTION:${escape(e.description)}`)
    lines.push('END:VEVENT')
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}

// ---------------- 链接管理 ----------------
const timetableOn = () => RULES.portalModules.includes('timetable')
function ownerOf(req: FastifyRequest) {
  if (!RULES.calendarFeedEnabled || (req.user.type === 'student' && !timetableOn())) throw forbidden('该功能暂未开放')
  return (req.user.type === 'staff' ? 'u' : 's') + req.user.id
}

/** 持有人仍可使用系统时返回姓名和可见的课次范围，否则返回 null（链接随账号停用而失效） */
async function subject(owner: string): Promise<{ name: string; student: boolean; where: Prisma.SessionWhereInput } | null> {
  const id = Number(owner.slice(1))
  if (owner[0] === 'u') {
    const u = await prisma.user.findFirst({ where: { id, deletedAt: null, status: 'ACTIVE' }, select: { name: true } })
    return u && { name: u.name, student: false, where: { teacherId: id } }
  }
  if (!timetableOn()) return null
  const s = await prisma.student.findFirst({ where: { id, deletedAt: null, portalEnabled: true }, select: { name: true, status: true } })
  return s && portalAllowed(s.status) ? { name: s.name, student: true, where: { OR: [
    { kind: 'CLASS', classGroup: { deletedAt: null, students: { some: { studentId: id } } } },
    { kind: 'VIP', vipPackage: { studentId: id, deletedAt: null } },
  ] } } : null
}

export default async function (app: FastifyInstance) {
  app.get('/calendar', { preHandler: anyUser }, async req => {
    const owner = ownerOf(req)
    const feed = await prisma.calendarFeed.findUnique({ where: { owner } })
    return { path: feed ? pathOf(owner, feed.nonce) : null, lastUsedAt: feed?.lastUsedAt ?? null }
  })

  /** 开启，或重置为新链接（旧链接立即失效） */
  app.post('/calendar', { preHandler: anyUser }, async req => {
    const owner = ownerOf(req), nonce = randomBytes(18).toString('base64url')
    await prisma.calendarFeed.upsert({ where: { owner }, create: { owner, nonce }, update: { nonce, lastUsedAt: null } })
    if (req.user.type === 'staff') await audit(req, 'reset', 'CalendarFeed', owner)
    return { path: pathOf(owner, nonce), lastUsedAt: null }
  })

  app.delete('/calendar', { preHandler: anyUser }, async req => {
    const owner = ownerOf(req)
    await prisma.calendarFeed.deleteMany({ where: { owner } })
    if (req.user.type === 'staff') await audit(req, 'delete', 'CalendarFeed', owner)
    return { path: null, lastUsedAt: null }
  })

  /** 日历软件来取课表：无需登录，凭链接里的签名识别。logLevel：链接等同凭证，不写进访问日志 */
  app.get('/calendar/:file', { logLevel: 'warn' }, async (req, reply) => {
    reply.header('Cache-Control', 'private, no-cache').header('X-Robots-Tag', 'noindex')
    const m = /^([us][1-9]\d{0,9})-([\w-]{43})\.ics$/.exec((req.params as { file: string }).file)
    const feed = m && RULES.calendarFeedEnabled ? await prisma.calendarFeed.findUnique({ where: { owner: m[1]! } }) : null
    const who = feed && timingSafeEqual(Buffer.from(sign(feed.owner, feed.nonce)), Buffer.from(m![2]!)) ? await subject(feed.owner) : null
    if (!feed || !who) throw notFound('链接无效或已停用')
    const now = Date.now()
    const rows = await prisma.session.findMany({
      where: { AND: [who.where, { status: { not: 'CANCELLED' }, startAt: { gte: new Date(now - PAST_DAYS * DAY), lt: new Date(now + FUTURE_DAYS * DAY) } }] },
      orderBy: { startAt: 'asc' }, take: MAX_EVENTS,
      select: { id: true, title: true, startAt: true, endAt: true, createdAt: true, updatedAt: true, campus: { select: { name: true } },
        room: { select: { name: true, building: true } }, teacher: { select: { name: true } } },
    })
    if (!feed.lastUsedAt || now - +feed.lastUsedAt > 10 * 60_000)
      await prisma.calendarFeed.updateMany({ where: { owner: feed.owner, nonce: feed.nonce }, data: { lastUsedAt: new Date(now) } })
    return reply.type('text/calendar; charset=utf-8').header('Content-Disposition', 'inline; filename="timetable.ics"').send(toIcs(`${(await readConfig()).siteName} · ${who.name}`, rows.map(s => ({
      ...s, location: [s.campus.name, s.room?.building, s.room?.name].filter(Boolean).join(' '), description: who.student ? s.teacher?.name ?? '' : '',
    }))))
  })
}
