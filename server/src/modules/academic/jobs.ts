import { runChanges } from '../registrar/status'
import type { FastifyInstance } from 'fastify'
import { RULES } from '../../dict'
import { prisma } from '../../lib/prisma'
import { createClassNotice } from '../../lib/classnotice'
import { fmtZoned } from '../../lib/time'
import { atomic } from './shared'
import { noticeState } from './state'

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
    const key = row.classGroupId + ':' + fmtZoned(row.startAt, 'YYYY-MM-DD', row.campus.timezone)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(row)
  }
  let count = 0
  for (const batch of groups.values()) {
    if (!RULES.academicEnabled) break
    // 条件认领：借用十分钟静默期阻止并发发送。若进程中断，下一轮仍能重试。
    const claimed = await atomic(async tx => {
      const result: typeof rows = []
      for (const s of batch) {
        const changed = await tx.session.updateMany({ where: { id: s.id, updatedAt: s.updatedAt, noticeState: s.noticeState },
          data: { updatedAt: now } })
        if (changed.count) result.push(s)
      }
      return result
    })
    if (!claimed.length) continue
    const first = claimed[0]
    const tz = first.campus.timezone
    const date = fmtZoned(first.startAt, 'YYYY-MM-DD', tz)
    const content = claimed.map(s => {
      const action = s.status === 'CANCELLED' ? '休讲' : !s.termSlot && !s.noticeState ? '补讲' : s.noticeState === 'CANCELLED' ? '恢复上课' : '变更'
      return `${action}：${fmtZoned(s.startAt, 'HH:mm', tz)}–${fmtZoned(s.endAt, 'HH:mm', tz)} · ${s.room?.name ?? '教室待定'}`
    }).join('\n')
    if (!RULES.academicEnabled) break
    const notice = await createClassNotice({ classGroupId: first.classGroupId!, title: `讲义通知：${first.classGroup!.name} · ${date}`,
      content, notify: true, link: '/portal/academic/timetable?termId=' + first.classGroup!.section!.termId })
    if (!notice) continue
    await atomic(async tx => {
      for (const s of claimed) {
        // 记录实际发出的版本。发送期间另有改课时，保留新修改的时间戳和下一轮通知资格。
        const done = await tx.session.updateMany({ where: { id: s.id, noticeState: s.noticeState, updatedAt: now },
          data: { noticeState: noticeState(s), updatedAt: s.updatedAt } })
        if (!done.count) await tx.session.updateMany({ where: { id: s.id, noticeState: s.noticeState }, data: { noticeState: noticeState(s) } })
      }
    })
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
