import type { FastifyInstance } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { pageArgs, pageQuery, paged, parse } from '../../lib/http'
import { maskIp } from '../../lib/ipmatch'
import { campusLimit, perm, staff, type StaffPrincipal } from '../../plugins/auth'

const P = perm('system.log')

function logScope(me: StaffPrincipal): Prisma.OperationLogWhereInput {
  const limit = campusLimit(me)
  // 预约转班的双向关联仅供撤销使用，实际操作另有班级审计记录。
  return { NOT: { entity: 'ClassTransfer' }, ...(limit && { user: { campusId: { in: limit } } }) }
}

export default async function logRoutes(app: FastifyInstance) {
  /** 操作日志：?userId&entity&action&from&to&q（q 匹配对象 ID / 详情） */
  app.get('/logs', { preHandler: P }, async (req) => {
    const hideIp = staff(req).readOnly
    const q = parse(
      pageQuery.extend({
        userId: z.coerce.number().int().optional(),
        entity: z.string().trim().optional(),
        action: z.string().trim().optional(),
        from: z.coerce.date().optional(),
        to: z.coerce.date().optional(),
        q: z.string().trim().optional(),
      }),
      req.query,
    )
    const where = logScope(staff(req))
    if (q.userId) where.userId = q.userId
    if (q.entity) where.entity = q.entity
    if (q.action) where.action = q.action
    if (q.from || q.to) where.createdAt = { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lt: q.to } : {}) }
    if (q.q) where.OR = [{ entityId: q.q }, hideIp ? { detail: { contains: q.q }, entity: { not: 'Rules' } } : { detail: { contains: q.q } },
      // 只读账号看不到完整 IP，也不能靠搜索试出来
      ...(hideIp ? [] : [{ ip: { contains: q.q } }])]
    const [items, total] = await Promise.all([
      prisma.operationLog.findMany({
        where,
        include: { user: { select: { id: true, name: true, staffNo: true } } },
        ...pageArgs(q),
        orderBy: { id: 'desc' },
      }),
      prisma.operationLog.count({ where }),
    ])
    return paged(hideIp ? items.map((l) => ({ ...l, ip: maskIp(l.ip), detail: l.detail?.replace(/("studentCheckInIps":")[^"]+/, '$1**') ?? null })) : items, total, q)
  })

  /** 筛选下拉用：可见日志中的操作人、对象类型与动作 */
  app.get('/logs/facets', { preHandler: P }, async (req) => {
    const where = logScope(staff(req))
    const [entities, actions, operators] = await Promise.all([
      prisma.operationLog.groupBy({ where, by: ['entity'], orderBy: { entity: 'asc' } }),
      prisma.operationLog.groupBy({ where, by: ['action'], orderBy: { action: 'asc' } }),
      prisma.user.findMany({
        where: { operationLogs: { some: where } },
        select: { id: true, name: true, staffNo: true },
        orderBy: { id: 'asc' },
      }),
    ])
    return {
      entities: entities.map(e => e.entity),
      actions: actions.map(a => a.action),
      operators,
    }
  })
}
