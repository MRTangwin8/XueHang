/**
 * 公海自动回收：开启后，每小时把「超过 N 天没有跟进」的客户退回公海，并提醒原负责人。
 * 仅处理新客户和跟进中客户。创建、分配、最近跟进均须超过保护期。
 * 开关与天数见「业务规则 → 客户公海」。
 */
import type { FastifyInstance } from 'fastify'
import { prisma } from '../../lib/prisma'
import { mailIfEnabled } from '../../lib/notify'
import { RULES } from '../../dict'

export async function recycleIdleCustomers(log?: FastifyInstance['log']): Promise<number> {
  if (!RULES.customerRecycleEnabled) return 0
  const cutoff = new Date(Date.now() - RULES.customerRecycleDays * 86_400_000)
  const eligible = {
    deletedAt: null, studentId: null, status: { in: ['NEW', 'FOLLOWING'] }, createdAt: { lt: cutoff },
    AND: [
      { OR: [{ assignedAt: null }, { assignedAt: { lt: cutoff } }] },
      { OR: [{ lastFollowAt: null }, { lastFollowAt: { lt: cutoff } }] },
    ],
    followUps: { none: { createdAt: { gte: cutoff } } },
    // 已约课和刚参加试听的客户仍由原负责人跟进。取消、未到场不延长保护期。
    trials: { none: { status: { in: ['BOOKED','ATTENDED'] }, session: { endAt: { gte: cutoff }, status: { not: 'CANCELLED' } } } },
  }
  const idle = await prisma.customer.findMany({
    where: { ...eligible, ownerId: { not: null } },
    select: { id: true, ownerId: true }, orderBy: { id: 'asc' }, take: 500,
  })
  if (!idle.length) return 0
  const byOwner = new Map<number, number[]>()
  for (const c of idle) byOwner.set(c.ownerId!, [...(byOwner.get(c.ownerId!) ?? []), c.id])
  let count = 0
  for (const [userId, all] of byOwner) for (let i = 0; i < all.length; i += 50) {
    const ids = all.slice(i, i + 50)
    const result = await prisma.$transaction(async tx => {
      // 逐条复核归属与保护期，回收、通知和日志只记录实际更新成功的客户。
      const rows = await tx.customer.findMany({ where: { ...eligible, ownerId: userId, id: { in: ids } }, select: { id: true, name: true } })
      if (!rows.length) return null
      const moved = []
      for (const row of rows) {
        const r = await tx.customer.updateMany({ where: { ...eligible, ownerId: userId, id: row.id }, data: { ownerId: null, assignedAt: null } })
        if (r.count) moved.push(row)
      }
      if (!moved.length) return null
      const title = `${moved.length} 位客户超过 ${RULES.customerRecycleDays} 天未跟进，已退回公海`
      const opts = { content: moved.slice(0, 20).map(c => c.name).join('、'), link: '/crm/pool' }
      const notice = await tx.notification.create({ data: { userId, title, ...opts }, select: { user: { select: { email: true } } } })
      await tx.operationLog.create({ data: { action: 'recycle', entity: 'Customer', entityId: moved.map(c => c.id).join(',').slice(0, 180),
        detail: JSON.stringify({ count: moved.length, days: RULES.customerRecycleDays, ownerId: userId, ids: moved.map(c => c.id) }) } })
      return { email: notice.user?.email, title, opts, count: moved.length }
    }, { timeout: 30000 })
    if (!result) continue
    count += result.count
    void mailIfEnabled(result.email, result.title, result.opts)
  }
  log?.info({ count }, '公海自动回收')
  return count
}

export default function start(app: FastifyInstance) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      await recycleIdleCustomers(app.log)
    } catch (e) {
      app.log.error(e, '公海自动回收任务异常')
    } finally {
      running = false
    }
  }
  void tick()
  const timer = setInterval(tick, 60 * 60_000).unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
