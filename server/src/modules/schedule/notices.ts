import { inPeriod } from '../../lib/membership'
/**
 * 课次变动通知与课前提醒。
 *
 * 改课时不立即发送：先在 SessionNotice 记下学员和老师「最后知道的安排」，静默两分钟后与当前安排比较，
 * 按人合并成一条。因此连续改几次只发最后结果，改回原样则不发；批量改一组课也只收到一条。
 * 同一位操作人还在改别的课时先等着，好一起发，最多等十分钟。
 */
import { withLock } from '../../lib/lock'
import type { FastifyInstance } from 'fastify'
import type { Prisma, Session } from '../../generated/prisma/client'
import type { Tx } from '../../lib/prisma'
import { prisma } from '../../lib/prisma'
import { mailIfEnabled } from '../../lib/notify'
import { fmtZoned } from '../../lib/time'
import { RULES } from '../../dict'
import { translate, type Lang } from '../../i18n'
import { legacyState, noticeState } from '../academic/state'

const QUIET_MS = 2 * 60_000, MAX_WAIT_MS = 10 * 60_000
/** 一条通知最多列出几节课 */
const MAX_LINES = 10

export type Known = Pick<Session, 'status' | 'startAt' | 'endAt' | 'roomId' | 'teacherId'>
/** 谁改的（不通知本人）；notify = false 表示这次不通知 */
export interface ChangeBy { id?: number; notify?: boolean }

const known = (s: Known) => ({ status: s.status, startAt: s.startAt, endAt: s.endAt, roomId: s.roomId, teacherId: s.teacherId })

/** 记下一批课次改动前的安排（before 为空 = 新排的课）。须与改动在同一事务内调用 */
export async function recordChanges(tx: Tx, rows: { id: number; before: Known | null }[], by: ChangeBy = {}) {
  if (by.notify === false) return RULES.academicEnabled ? skipLectureNotice(tx, rows) : undefined
  // 旧状态没有下课时间，改课时先补上原下课时间，避免定时任务把新时间当成基线。
  if (RULES.academicEnabled) for (const { id, before } of rows) {
    if (!before || !('noticeState' in before) || before.noticeState !== legacyState(before) || before.status === 'CANCELLED') continue
    await tx.session.updateMany({ where: { id, noticeState: before.noticeState }, data: { noticeState: noticeState(before) } })
  }
  if (!RULES.scheduleNotice || !rows.length) return
  // 同一批用同一时刻，发送时不会被静默期切成两条
  const actorId = by.id ?? null, updatedAt = new Date()
  const where = { sessionId: { in: rows.map(r => r.id) } }
  const waiting = await tx.sessionNotice.findMany({ where, select: { sessionId: true, actorId: true } })
  const kept = new Set<number>()
  for (const w of waiting) {
    // 已有待发记录：保留最初的安排，只重新计时。两个人先后改过时，两人都通知
    const r = await tx.sessionNotice.updateMany({ where: { sessionId: w.sessionId }, data: { actorId: w.actorId === actorId ? actorId : null, updatedAt } })
    if (r.count) kept.add(w.sessionId)
  }
  const fresh = rows.filter(r => !kept.has(r.id))
  if (fresh.length) await tx.sessionNotice.createMany({ data: fresh.map(r => ({ sessionId: r.id, actorId, updatedAt, ...(r.before ? known(r.before) : {}) })) })
}

/** 选了「不通知」的学期制课次：讲义通知也当作已发；之前还有没发出的变动时不处理，照常发最后结果 */
async function skipLectureNotice(tx: Tx, rows: { id: number; before: Known | null }[]) {
  const before = new Map(rows.map(r => [r.id, r.before]))
  const now = await tx.session.findMany({ where: { id: { in: rows.map(r => r.id) }, classGroup: { section: { isNot: null } } },
    select: { id: true, status: true, startAt: true, endAt: true, roomId: true, noticeState: true, updatedAt: true } })
  for (const s of now) {
    const old = before.get(s.id)
    // 升级前存的状态不含下课时间
    if (s.noticeState !== (old ? noticeState(old) : null) && !(old && s.noticeState === legacyState(old))) continue
    await tx.session.updateMany({ where: { id: s.id }, data: { noticeState: noticeState(s), updatedAt: s.updatedAt } })
  }
}

const include = {
  campus: { select: { timezone: true } },
  room: { select: { name: true } },
  teacher: { select: { id: true, name: true } },
  vipPackage: { select: { studentId: true } },
  classGroup: { select: { section: { select: { id: true } }, memberships: { select: { studentId: true, startAt: true, endAt: true } } } },
} satisfies Prisma.SessionInclude
type Row = Prisma.SessionGetPayload<{ include: typeof include }>

/** TAKEN：课还在，但不再由这位老师上（只发给原来的老师） */
type Kind = 'NEW' | 'CANCEL' | 'CHANGE' | 'TAKEN'
interface Item { kind: Kind; at: Date; line: string; brief: string }
const TITLE: Record<Kind, string> = { NEW: '新排课程', CANCEL: '课程取消', CHANGE: '课程调整', TAKEN: '课程不再由你授课' }
const LINE: Record<Kind, string> = { NEW: '新增', CANCEL: '取消', CHANGE: '调整', TAKEN: '不再由你授课' }

/** 收件人：u12 = 教职工，s34 = 学员 */
class Outbox {
  private readonly map = new Map<string, Item[]>()
  add(to: string, item: Item) {
    this.map.set(to, [...(this.map.get(to) ?? []), item])
  }
  /** 写入站内提醒；返回事务提交后要发的邮件 */
  async write(tx: Tx, compose: (items: Item[]) => { title: string; content: string }) {
    const pick = (kind: string) => [...this.map.keys()].filter(k => k[0] === kind).map(k => Number(k.slice(1)))
    const [users, students] = await Promise.all([
      tx.user.findMany({ where: { id: { in: pick('u') }, deletedAt: null, status: 'ACTIVE' }, select: { id: true, email: true, roles: { select: { role: { select: { permissions: { select: { code: true } } } } } } } }),
      tx.student.findMany({ where: { id: { in: pick('s') }, deletedAt: null, status: 'ENROLLED' }, select: { id: true, email: true } }),
    ])
    const portal = RULES.portalModules.includes('timetable') ? '/portal/timetable' : undefined
    const mails: { email: string | null; title: string; content: string; link?: string }[] = []
    const data: Prisma.NotificationCreateManyInput[] = []
    const staffLink = (u: (typeof users)[number]) => {
      const codes = new Set(u.roles.flatMap(r => r.role.permissions.map(p => p.code)))
      return codes.has('*') || codes.has('schedule.own') ? '/teacher/schedule' : codes.has('schedule.view') ? '/schedule/timetable' : undefined
    }
    const people = [...users.map(u => ({ ...u, key: 'u', field: 'userId', link: staffLink(u) })), ...students.map(s => ({ ...s, key: 's', field: 'studentId', link: portal }))]
    for (const { id, key, field, link, email } of people) {
      const message = compose(this.map.get(key + id)!.sort((a, b) => +a.at - +b.at))
      data.push({ [field]: id, ...message, link })
      mails.push({ email, ...message, link })
    }
    if (data.length) await tx.notification.createMany({ data })
    return mails
  }
}

const studentsOf = (s: Row, slot: Pick<Row, 'startAt' | 'endAt'> = s) => s.vipPackage ? [s.vipPackage.studentId] : [...new Set(s.classGroup?.memberships.filter(p => inPeriod(p, slot)).map(x => x.studentId))]
/** 学期制的开讲科目：时间、教室、取消由「讲义通知」告诉学员（academic/jobs.ts），这里只补它不管的换老师 */
const lecture = (s: Row) => RULES.academicEnabled && !!s.classGroup?.section

function compose(items: Item[]) {
  const kinds = new Set(items.map(i => i.kind))
  const title = items.length === 1 ? `${TITLE[items[0]!.kind]}：${items[0]!.brief}`
    : `${kinds.size === 1 ? TITLE[items[0]!.kind] : '课程变动'}：共 ${items.length} 节`
  const lines = items.slice(0, MAX_LINES).map(i => `${LINE[i.kind]}：${i.line}`)
  if (items.length > MAX_LINES) lines.push(`另有 ${items.length - MAX_LINES} 节，请在课表中查看`)
  return { title, content: lines.join('\n') }
}

/** 站内提醒按读者的界面语言显示：标题和正文每一行分别套用译文 */
const OURS = new RegExp(`^(${[...Object.values(TITLE), '课程变动', '课前提醒'].join('|')})：`)
export const localizeNotice = <T extends { title: string; content: string | null }>(n: T, lang: Lang): T => !OURS.test(n.title) ? n
  : { ...n, title: translate(n.title, lang), content: n.content && (n.title.startsWith('课前提醒') ? n.content : n.content.split('\n').map(line => translate(line, lang)).join('\n')) }

async function deliver(mails: { email: string | null; title: string; content: string; link?: string }[]) {
  for (const { email, title, ...opts } of mails) await mailIfEnabled(email, title, opts)
}

/** 发送静默期已过的课次变动 */
export async function sendChanges(now = new Date()): Promise<number> {
  const quiet = new Date(+now - QUIET_MS)
  const busy = await prisma.sessionNotice.findMany({ where: { updatedAt: { gt: quiet }, actorId: { not: null } }, select: { actorId: true }, distinct: ['actorId'] })
  const due = await prisma.sessionNotice.findMany({ where: { updatedAt: { lte: quiet },
    OR: [{ actorId: null }, { actorId: { notIn: busy.map(b => b.actorId!) } }, { updatedAt: { lte: new Date(+now - MAX_WAIT_MS) } }] }, orderBy: { sessionId: 'asc' }, take: 500 })
  if (!due.length) return 0
  const { told, mails } = await prisma.$transaction(async tx => {
    // 先认领再发送：多实例或任务重叠时，同一条变动只有一方能删除成功
    const mine: typeof due = []
    for (const d of due) if ((await tx.sessionNotice.deleteMany({ where: { sessionId: d.sessionId, updatedAt: d.updatedAt } })).count) mine.push(d)
    if (!RULES.scheduleNotice || !mine.length) return { told: [], mails: [] }
    const rows = new Map((await tx.session.findMany({ where: { id: { in: mine.map(d => d.sessionId) } }, include })).map(s => [s.id, s]))
    const oldRooms = await tx.room.findMany({ where: { id: { in: mine.flatMap(d => d.roomId ?? []) } }, select: { id: true, name: true } })
    const oldTeachers = await tx.user.findMany({ where: { id: { in: mine.flatMap(d => d.teacherId ?? []) } }, select: { id: true, name: true } })
    const roomName = new Map(oldRooms.map(r => [r.id, r.name])), teacherName = new Map(oldTeachers.map(t => [t.id, t.name]))
    const box = new Outbox()
    const soon = new Date(+now + RULES.lessonRemindHours * 3_600_000), told: Row[] = []
    for (const d of mine) {
      const s = rows.get(d.sessionId)
      if (!s) continue
      const tz = s.campus.timezone
      const before = d.status && d.startAt && d.endAt ? { status: d.status, startAt: d.startAt, endAt: d.endAt, roomId: d.roomId, teacherId: d.teacherId } : null
      const time = (x: { startAt: Date; endAt: Date }) => `${fmtZoned(x.startAt, 'MM/DD HH:mm', tz)}–${fmtZoned(x.endAt, 'HH:mm', tz)}`
      const place = (time: string, ...rest: (string | null | undefined | false)[]) => [time, ...rest].filter(Boolean).join(' · ')
      const was = before && before.status !== 'CANCELLED' ? before : null
      const is = s.status !== 'CANCELLED' ? s : null
      const swapped = was && is && was.teacherId !== is.teacherId
      const notify = (to: string, was: Known | null, is: Known | null, student: boolean) => {
        // 只看还没结束的课：补录、修正过去的课次不打扰
        if (!(was && was.endAt > now) && !(is && is.endAt > now)) return false
        const moved = was && is && (+was.startAt !== +is.startAt || +was.endAt !== +is.endAt)
        const kind: Kind | null = !was ? 'NEW' : !is ? (!student && s.status !== 'CANCELLED' ? 'TAKEN' : 'CANCEL') : moved || was.roomId !== is.roomId || (student && swapped) ? 'CHANGE' : null
        if (!kind) return false
        const who = student && swapped
        // 改动里清空了教室或老师：用「—」占位，免得看不出来
        const gone = (a?: number | null, b?: number | null) => kind === 'CHANGE' && !a && b ? '—' : null
        const old = was && place(time(was), was.roomId ? roomName.get(was.roomId) : gone(was.roomId, is?.roomId),
          who && (was.teacherId ? teacherName.get(was.teacherId) : gone(was.teacherId, is?.teacherId)))
        const next = is && place(time(is), s.room?.name ?? gone(is.roomId, was?.roomId),
          who || (student && kind === 'NEW') ? s.teacher?.name ?? gone(is.teacherId, was?.teacherId) : null)
        const at = (is ?? was)!.startAt
        box.add(to, { kind, at, brief: `${s.title} ${fmtZoned(at, 'MM/DD HH:mm', tz)}`, line: `${s.title} ${kind === 'CHANGE' ? `${old} → ${next}` : next ?? old}` })
        return true
      }
      const sameSlot = was && is && +was.startAt === +is.startAt && +was.endAt === +is.endAt && was.roomId === is.roomId
      let all = !lecture(s) || !!sameSlot
      if (all) {
        const previous = new Set(was ? studentsOf(s, was) : []), current = new Set(is ? studentsOf(s) : [])
        for (const id of new Set([...previous, ...current])) all = notify('s' + id, previous.has(id) ? was : null, current.has(id) ? is : null, true) && all
      }
      for (const id of new Set([was?.teacherId, is?.teacherId])) {
        if (id && id !== d.actorId) all = notify('u' + id, was?.teacherId === id ? was : null, is?.teacherId === id ? is : null, false) && all
      }
      if (all && is && is.startAt > now && is.startAt <= soon) told.push(s)
    }
    return { told, mails: await box.write(tx, compose) }
  }, { timeout: 30_000 })
  // 人人都刚收到变动通知的课不再重复提醒。提交后再写：改课是先锁课次、再锁待发记录，事务里反着来会死锁
  for (const s of told) await markReminded(prisma, s)
  void deliver(mails)
  return mails.length
}

/** 记下已提醒的开始时间；不改动 updatedAt，避免影响改课的并发判断和讲义通知的静默期 */
async function markReminded(tx: Pick<Tx, 'session'>, s: { id: number; startAt: Date; updatedAt: Date }) {
  return (await tx.session.updateMany({ where: { id: s.id, updatedAt: s.updatedAt, status: 'SCHEDULED',
    OR: [{ remindedFor: null }, { remindedFor: { not: s.startAt } }] }, data: { remindedFor: s.startAt, updatedAt: s.updatedAt } })).count
}

/** 课前提醒：开始前 N 小时提醒学员和老师各一次；改期后按新时间重新提醒 */
export async function sendReminders(now = new Date()): Promise<number> {
  const hours = RULES.lessonRemindHours
  if (hours <= 0) return 0
  // 每分钟都会查，先只取两列挑出没提醒过的，再读名单
  const ids = (await prisma.session.findMany({
    where: { status: 'SCHEDULED', startAt: { gt: now, lte: new Date(+now + hours * 3_600_000) }, notice: null }, select: { id: true, startAt: true, remindedFor: true },
  })).filter(s => +s.startAt !== +(s.remindedFor ?? 0)).slice(0, 500).map(s => s.id)
  if (!ids.length) return 0
  const mails = await withLock('schedule', async tx => {
    const rows = await tx.session.findMany({ where: { id: { in: ids }, status: 'SCHEDULED', notice: null,
      startAt: { gt: now, lte: new Date(+now + RULES.lessonRemindHours * 3_600_000) } }, include, orderBy: { startAt: 'asc' } })
    const box = new Outbox()
    for (const s of rows) {
      if (!await markReminded(tx, s)) continue
      const tz = s.campus.timezone
      const time = `${fmtZoned(s.startAt, 'MM/DD HH:mm', tz)}–${fmtZoned(s.endAt, 'HH:mm', tz)}`
      for (const to of [...studentsOf(s).map(id => 's' + id), ...(s.teacherId ? ['u' + s.teacherId] : [])]) {
        const line = [`${s.title} ${time}`, s.room?.name, to[0] === 's' ? s.teacher?.name : null].filter(Boolean).join(' · ')
        box.add(to, { kind: 'NEW', at: s.startAt, line, brief: `${s.title} ${fmtZoned(s.startAt, 'MM/DD HH:mm', tz)}` })
      }
    }
    return box.write(tx, items => ({ title: `课前提醒：${items.length === 1 ? items[0]!.brief : `共 ${items.length} 节`}`, content: items.map(i => i.line).join('\n') }))
  }, { timeout: 30_000 })
  void deliver(mails)
  return mails.length
}

export function startNotices(app: FastifyInstance) {
  let running = false
  const timer = setInterval(async () => {
    if (running) return
    running = true
    try {
      await sendChanges()
      await sendReminders()
    } catch (e) {
      app.log.error(e, '课程通知发送失败')
    } finally {
      running = false
    }
  }, 60_000).unref()
  app.addHook('onClose', async () => clearInterval(timer))
}
