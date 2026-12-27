/**
 * VIP 课时自动确认：下课 RULES.vipAutoConfirmHours 小时后仍未确认的 VIP 课次，
 * 自动确认（confirmedBy='AUTO'）并结转课时 pending → used，然后通知学生。
 * 服务启动时立即跑一次，之后每 10 分钟一次。
 */
import { withLock } from '../../lib/lock'
import type { FastifyInstance } from 'fastify'
import { prisma } from '../../lib/prisma'
import { notifyStudent } from '../../lib/notify'
import { fmtZoned } from '../../lib/time'
import { RULES } from '../../dict'
import { confirmSession } from './service'
import { syncWageLater } from '../service/wage-rules'
import { extendWeeklyClasses } from './extend'
import { startNotices } from './notices'

const INTERVAL_MS = 10 * 60_000

export async function autoConfirmVip(log?: FastifyInstance['log']): Promise<number> {
  // 后台「业务规则」可关闭自动确认
  if (!RULES.vipAutoConfirmEnabled) return 0
  const deadline = new Date(Date.now() - RULES.vipAutoConfirmHours * 3_600_000)
  const due = await prisma.session.findMany({
    // 规则「先填课堂记录才能确认」开启时，没有课堂记录的课次不自动确认
    where: { kind: 'VIP', status: 'SCHEDULED', endAt: { lte: deadline }, ...(RULES.vipRecordRequired ? { lessonRecord: { isNot: null } } : {}) },
    select: { id: true },
    orderBy: { endAt: 'asc' },
    take: 500,
  })
  let n = 0
  for (const { id } of due) {
    try {
      const s = await withLock('schedule', async tx => {
        if (!RULES.vipAutoConfirmEnabled) return null
        const hours = RULES.vipAutoConfirmHours
        const row = await tx.session.findFirst({
          where: { id, kind: 'VIP', status: 'SCHEDULED', endAt: { lte: new Date(Date.now() - hours * 3_600_000) },
            ...(RULES.vipRecordRequired ? { lessonRecord: { isNot: null } } : {}) },
          include: { campus: { select: { timezone: true } }, vipPackage: { select: { studentId: true, name: true } } },
        })
        return row && await confirmSession(tx, id, 'AUTO', row.updatedAt) ? { ...row, delay: hours } : null
      })
      if (!s) continue
      n++
      syncWageLater([s.id], log)
      if (s.vipPackage) {
        await notifyStudent(s.vipPackage.studentId, `VIP 课时已自动确认：${fmtZoned(s.startAt, 'MM/DD HH:mm', s.campus.timezone)} ${s.hours}h`, {
          content: `「${s.vipPackage.name}」${fmtZoned(s.startAt, 'YYYY-MM-DD HH:mm', s.campus.timezone)} 的课次已于下课 ${s.delay} 小时后自动确认。`,
          link: '/portal/vip',
        })
      }
    } catch (e) {
      log?.error({ err: e, sessionId: id }, 'VIP 自动确认失败')
    }
  }
  if (n) log?.info(`VIP 自动确认 ${n} 节`)
  return n
}

export default function (app: FastifyInstance) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      await autoConfirmVip(app.log)
    } catch (e) {
      app.log.error(e, 'VIP 自动确认任务异常')
    } finally {
      running = false
    }
  }
  void tick()
  setInterval(tick, INTERVAL_MS).unref()

  startNotices(app)

  // 班课按周自动续排（业务规则 → 排课看板）：启动后跑一次，之后每 30 分钟检查一次（已排过的不会重复排）
  let extending = false
  const extendTick = async () => {
    if (extending || RULES.classAutoExtendWeeks <= 0) return
    extending = true
    try {
      const r = await extendWeeklyClasses(RULES.classAutoExtendWeeks, (m) => app.log.info(m), true)
      if (r.created) app.log.info(`班课自动续排：${r.classes} 个班课共 ${r.created} 节（跳过冲突 ${r.skippedConflicts}）`)
    } catch (e) {
      app.log.error(e, '班课自动续排失败')
    } finally {
      extending = false
    }
  }
  setTimeout(extendTick, 30_000).unref()
  setInterval(extendTick, 30 * 60_000).unref()
}
