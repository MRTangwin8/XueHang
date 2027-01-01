/**
 * 月末核对：列出工资和课次对不上、需要人看一眼的地方。只查不改，旧数据也适用。
 *   failed     自动计算失败，还没补上
 *   unsettled  课次已取消或换了老师，自动生成的工资还没有作废或冲回
 *   claim      课次已取消或换了老师，本人申报仍然有效
 *   missing    已确认但没有工资记录（老师可能还没申报，不算错误）
 */
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { parse, pageQuery, zId } from '../../lib/http'
import { audit } from '../../lib/audit'
import { forbidden } from '../../lib/errors'
import { hasPerm, perm, staff } from '../../plugins/auth'
import { adjustmentBase, syncSessionWage } from './wage-rules'
import { reviewableUsers } from './wage-scope'
import { currentMonth, monthRange } from './util'

const TYPES = ['failed', 'unsettled', 'claim', 'missing'] as const
const sessionSelect = { id: true, title: true, startAt: true, endAt: true, status: true, teacher: { select: { id: true, name: true } } } satisfies Prisma.SessionSelect
const claimSelect = {
  id: true, source: true, status: true, hours: true, amount: true, transportFee: true,
  user: { select: { id: true, name: true } }, session: { select: sessionSelect },
} satisfies Prisma.WageClaimSelect
type Claim = Prisma.WageClaimGetPayload<{ select: typeof claimSelect }>

const reasonOf = (c: Claim) => c.session!.status === 'CANCELLED' ? 'cancelled' as const : c.session!.teacher?.id !== c.user.id ? 'teacher' as const : null
const brief = (c: Claim) => ({ id: c.id, status: c.status, total: c.amount + c.transportFee, user: c.user })

/** 已通过的自动工资，加上已通过和待审核的差额后应当归零；没归零就是没冲回 */
async function unsettled(rows: Claim[]) {
  const settled = new Map<number, { hours: number; total: number }>()
  const ids = [...new Set(rows.map(c => c.session!.id))]
  for (let i = 0; i < ids.length; i += 500) {
    const adjustments = await prisma.wageClaim.findMany({
      where: { deletedAt: null, source: 'ADJUST', status: { not: 'REJECTED' }, sessionId: { in: ids.slice(i, i + 500) } },
      select: { calcNote: true, hours: true, amount: true, transportFee: true },
    })
    for (const a of adjustments) {
      const base = adjustmentBase(a.calcNote)
      const sum = settled.get(base) ?? { hours: 0, total: 0 }
      sum.hours += a.hours
      sum.total += a.amount + a.transportFee
      settled.set(base, sum)
    }
  }
  return rows.filter(c => {
    if (c.status === 'PENDING') return true
    const sum = settled.get(c.id)
    return c.amount + c.transportFee + (sum?.total ?? 0) !== 0 || Math.abs(c.hours + (sum?.hours ?? 0)) > 0.001
  })
}

export default async function (app: FastifyInstance) {
  app.get('/wage/check', { preHandler: perm('wage.review') }, async (req) => {
    const q = parse(pageQuery.extend({
      type: z.enum(TYPES).default('failed'), month: z.string().regex(/^\d{4}-\d{2}$/).optional(), campusId: zId.optional(), userId: zId.optional(),
    }), req.query)
    const { start, end } = monthRange(q.month ?? currentMonth())
    // 审核范围放在 AND 里，筛选参数无法越出范围
    const user: Prisma.UserWhereInput = { AND: [await reviewableUsers(staff(req)), { campusId: q.campusId, id: q.userId }] }
    const inMonth = { startAt: { gte: start, lt: end } }

    const tasks = await prisma.wageSyncTask.findMany({ where: { attempts: { gt: 0 } }, orderBy: { id: 'asc' } })
    const failedTask = new Map(tasks.map(t => [t.sessionId, t]))
    const failed = await prisma.session.findMany({
      where: { ...inMonth, id: { in: [...failedTask.keys()] }, OR: [{ teacher: user }, { wageClaims: { some: { deletedAt: null, user } } }] },
      select: sessionSelect, orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
    })
    const stale = (await prisma.wageClaim.findMany({
      where: { deletedAt: null, source: { in: ['AUTO', 'MANUAL'] }, status: { not: 'REJECTED' }, user, session: inMonth },
      select: claimSelect, orderBy: [{ workDate: 'asc' }, { id: 'asc' }],
    })).filter(reasonOf)
    const auto = await unsettled(stale.filter(c => c.source === 'AUTO'))
    const claim = stale.filter(c => c.source === 'MANUAL')
    const missingWhere: Prisma.SessionWhereInput = { ...inMonth, status: 'CONFIRMED', teacher: user, wageClaims: { none: { deletedAt: null } } }
    const counts = { failed: failed.length, unsettled: auto.length, claim: claim.length, missing: await prisma.session.count({ where: missingWhere }) }

    const from = (q.page - 1) * q.pageSize
    const page = <T>(rows: T[]) => rows.slice(from, from + q.pageSize)
    const items = q.type === 'failed' ? page(failed).map(session => {
      const { attempts, nextAt } = failedTask.get(session.id)!
      return { session, attempts, nextAt }
    }) : q.type === 'missing'
      ? (await prisma.session.findMany({ where: missingWhere, select: sessionSelect, orderBy: [{ startAt: 'asc' }, { id: 'asc' }], skip: from, take: q.pageSize })).map(session => ({ session }))
      : page(q.type === 'unsettled' ? auto : claim).map(c => ({ session: c.session!, claim: brief(c), reason: reasonOf(c) }))
    return { items, total: counts[q.type], page: q.page, pageSize: q.pageSize, counts }
  })

  /** 重新计算选中的课次；涉及的老师必须都在审核范围内 */
  app.post('/wage/recalc', { preHandler: perm('wage.review') }, async (req) => {
    const me = staff(req)
    if (!hasPerm(me, 'wage.rules')) throw forbidden('重新计算需要「工资规则」权限')
    const ids = [...new Set(parse(z.object({ sessionIds: z.array(zId).min(1).max(100) }), req.body).sessionIds)]
    const user = await reviewableUsers(me)
    const allowed = new Set((await prisma.session.findMany({
      where: { id: { in: ids }, AND: [{ OR: [{ teacherId: null }, { teacher: user }] }, { wageClaims: { none: { deletedAt: null, NOT: { user } } } }],
        OR: [{ teacherId: { not: null } }, { wageClaims: { some: { deletedAt: null } } }] },
      select: { id: true },
    })).map(s => s.id))
    if (!allowed.size) throw forbidden('这些课涉及审核范围以外的老师，请联系能审核全部员工的同事')
    const failed: number[] = []
    for (const id of allowed) await syncSessionWage(id).catch(err => { failed.push(id); app.log.error(err, `课次 ${id} 重新计算工资失败`) })
    await audit(req, 'recalc', 'WageClaim', null, { sessionIds: [...allowed], failed })
    return { done: allowed.size - failed.length, failed: failed.length, skipped: ids.length - allowed.size }
  })
}
