import { runChanges } from '../registrar/status'
import type { FastifyInstance } from 'fastify'
import { RULES } from '../../dict'
import { prisma } from '../../lib/prisma'
import { mailIfEnabled } from '../../lib/notify'
import { fmtZoned } from '../../lib/time'
import { atomic } from './shared'
import { legacyState, noticeState } from './state'

const interval = 10 * 60_000

export async function notifyLectures(now = new Date()) {
  if (!RULES.academicEnabled) return 0
  const rows = await prisma.session.findMany({
    where: { kind: 'CLASS', endAt: { gt: now }, updatedAt: { lt: new Date(+now - interval) },
      classGroup: { deletedAt: null, section: { isNot: null } } },
    select: { id: true, classGroupId: true, classGroup: { select: { name: true, section: { select: { termId: true } } } }, campus: { select: { timezone: true } },
      startAt: true, endAt: true, roomId: true, room: { select: { name: true } }, termSlot: true, status: true, noticeState: true, updatedAt: true },
    orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
  })
  const groups = new Map<string, typeof rows>()
  for (const row of rows) {
    if (row.noticeState === noticeState(row)) continue
    // 旧状态没有下课时间；只建立基线，不补发历史通知。
    if (row.noticeState === legacyState(row)) {
      await prisma.session.updateMany({ where: { id: row.id, updatedAt: row.updatedAt, noticeState: row.noticeState },
        data: { noticeState: noticeState(row), updatedAt: row.updatedAt } })
      continue
    }
    const key = row.classGroupId + ':' + fmtZoned(row.startAt, 'YYYY-MM-DD', row.campus.timezone)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(row)
  }
  let count = 0
  for (const batch of groups.values()) {
    if (!RULES.academicEnabled) break
    const sent = await atomic(async tx => {
      const claimed: typeof rows = []
      for (const s of batch) {
        const changed = await tx.session.updateMany({ where: { id: s.id, updatedAt: s.updatedAt, noticeState: s.noticeState },
          data: { noticeState: noticeState(s), updatedAt: s.updatedAt } })
        if (changed.count) claimed.push(s)
      }
      if (!claimed.length) return
      const first = claimed[0]
      const tz = first.campus.timezone
      const date = fmtZoned(first.startAt, 'YYYY-MM-DD', tz)
      const content = claimed.map(s => {
        const action = s.status === 'CANCELLED' ? '休讲' : !s.termSlot && !s.noticeState ? '补讲' : s.noticeState === 'CANCELLED' ? '恢复上课' : '变更'
        return `${action}：${fmtZoned(s.startAt, 'HH:mm', tz)}–${fmtZoned(s.endAt, 'HH:mm', tz)} · ${s.room?.name ?? '教室待定'}`
      }).join('\n')
      const group = await tx.classGroup.findFirst({ where: { id: first.classGroupId!, deletedAt: null },
        select: { campusId: true, students: { where: { student: { deletedAt: null } }, select: { studentId: true, student: { select: { email: true } } } } } })
      if (!group) return
      const title = `讲义通知：${first.classGroup!.name} · ${date}`
      const at = new Date()
      const notice = await tx.notice.create({ data: { campusId: group.campusId, classGroupId: first.classGroupId, audience: 'STUDENT', title, content,
        createdAt: at, publishedAt: at, dispatchedAt: at } })
      const link = `/portal/academic/timetable?termId=${first.classGroup!.section!.termId}&noticeId=${notice.id}`
      if (group.students.length) await tx.notification.createMany({ data: group.students.map(({ studentId }) => ({ studentId, title, link })) })
      return { title, link, students: group.students }
    })
    if (!sent) continue
    for (const { student } of sent.students) void mailIfEnabled(student.email, sent.title, { link: sent.link })
    count++
  }
  return count
}

export default function (app: FastifyInstance) {
  const tick = () => runChanges().catch(err => app.log.error(err))
  void tick()
  const changes = setInterval(tick, interval).unref()
  const timer = setInterval(() => notifyLectures().catch(err => app.log.error(err, '讲义通知发送失败')), interval).unref()
  app.addHook('onClose', async () => { clearInterval(timer); clearInterval(changes) })
}
