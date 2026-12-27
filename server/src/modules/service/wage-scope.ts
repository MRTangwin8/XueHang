/**
 * 薪资审核范围：每位审核人可单独配置能审核哪些员工的申报。
 *   ALL     全部员工
 *   CAMPUS  审核人所在校区的员工
 *   CUSTOM  自定义：若干校区的全部员工 + 单独指定的员工（取并集）
 * 未配置的审核人：角色数据范围为 ALL 时看全部，否则看本校区（与旧行为一致）。
 * 超级管理员（*）始终不受限。除超级管理员外，任何人不能审核自己的申报。
 */
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import { prisma, type Tx } from '../../lib/prisma'
import { parse, zId, zIdParam } from '../../lib/http'
import { badRequest, forbidden } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { withLock } from '../../lib/lock'
import { stale, zVersion } from '../../lib/version-guard'
import { campusLimit, hasPerm, perm, staff, type StaffPrincipal } from '../../plugins/auth'
import { accountAccess, assertManage, canManageAccount } from '../system/users'

export const REVIEW_MODES = ['ALL', 'CAMPUS', 'CUSTOM'] as const
const NOTHING: Prisma.UserWhereInput = { id: -1 }

/** 审核人能看到 / 审核的员工范围（作用在 WageClaim.user 上） */
export async function reviewableUsers(me: StaffPrincipal, tx: Tx = prisma): Promise<Prisma.UserWhereInput> {
  if (hasPerm(me, '*')) return {}
  const cfg = await tx.wageReviewScope.findUnique({ where: { reviewerId: me.id }, include: { campuses: true, users: true } })
  const mode = cfg?.mode ?? (me.dataScope === 'ALL' ? 'ALL' : 'CAMPUS')
  if (mode === 'ALL') return {}
  if (mode === 'CAMPUS') return me.campusId ? { campusId: me.campusId } : NOTHING
  const campusIds = cfg?.campuses.map((c) => c.campusId) ?? []
  const userIds = cfg?.users.map((u) => u.userId) ?? []
  const or: Prisma.UserWhereInput[] = []
  if (campusIds.length) or.push({ campusId: { in: campusIds } })
  if (userIds.length) or.push({ id: { in: userIds } })
  return or.length ? { OR: or } : NOTHING
}

/** 是否可以审核本人的申报（只有超级管理员可以） */
export const canReviewOwn = (me: StaffPrincipal) => hasPerm(me, '*')

/** 用于说明当前审核范围（前端提示） */
async function describe(reviewerId: number, tx: Tx = prisma) {
  const cfg = await tx.wageReviewScope.findUnique({
    where: { reviewerId },
    include: {
      campuses: { include: { campus: { select: { id: true, name: true } } } },
      users: { include: { user: { select: { id: true, name: true, staffNo: true } } } },
    },
  })
  return cfg
    ? { configured: true, mode: cfg.mode, campuses: cfg.campuses.map((c) => c.campus), users: cfg.users.map((u) => u.user), updatedAt: cfg.updatedAt }
    : { configured: false, mode: null, campuses: [], users: [], updatedAt: null }
}

/** 审核范围等同于权限：非超级管理员不能改自己的，也不能改自己管不到的账号 */
async function target(me: StaffPrincipal, id: number) {
  const u = await prisma.user.findFirst({ where: { id, deletedAt: null }, include: accountAccess })
  if (!u) throw badRequest('员工不存在')
  if (!hasPerm(me, '*')) {
    if (id === me.id) throw forbidden('不能修改自己的审核范围')
    assertManage(me, u)
  }
  return u
}

/** 数据范围为「本校区」的人只能新增自己校区内的审核范围；原来就有的保留 */
async function assertScope(tx: Tx, me: StaffPrincipal, id: number, mode: string, campusIds: number[], userIds: number[]) {
  const lim = campusLimit(me)
  if (!lim) return
  const old = await tx.wageReviewScope.findUnique({ where: { reviewerId: id }, include: { campuses: true, users: true } })
  if (mode === 'ALL' && old?.mode !== 'ALL') throw forbidden('只能指定自己可管理范围内的校区')
  if (campusIds.some((c) => !lim.includes(c) && !old?.campuses.some((x) => x.campusId === c))) throw forbidden('只能指定自己可管理范围内的校区')
  const added = userIds.filter((u) => !old?.users.some((x) => x.userId === u))
  if (added.length && (await tx.user.count({ where: { id: { in: added }, campusId: { in: lim } } })) !== added.length) throw forbidden('只能指定自己校区的员工')
}

export default async function (app: FastifyInstance) {
  const manage = { preHandler: perm('system.user', 'system.role') }

  /** 当前登录审核人的范围说明 */
  app.get('/wage/review-scope/me', { preHandler: perm('wage.review') }, async (req) => {
    const me = staff(req)
    const d = await describe(me.id)
    const effective = hasPerm(me, '*') ? 'ALL' : (d.mode ?? (me.dataScope === 'ALL' ? 'ALL' : 'CAMPUS'))
    return { ...d, effective, canReviewOwn: canReviewOwn(me) }
  })

  /** 所有拥有「薪资审核」权限的员工及其审核范围 */
  app.get('/wage/review-scopes', manage, async (req) => {
    const me = staff(req)
    const reviewers = await prisma.user.findMany({
      where: {
        deletedAt: null,
        roles: { some: { role: { permissions: { some: { code: { in: ['wage.review', '*'] } } } } } },
      },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      include: { ...accountAccess, campus: { select: { id: true, name: true } } },
    })
    return Promise.all(
      reviewers.map(async (u) => {
        const isSuper = u.roles.some((r) => r.role.permissions.some((p) => p.code === '*'))
        const roleAll = u.roles.some((r) => r.role.dataScope === 'ALL')
        const d = await describe(u.id)
        return {
          id: u.id,
          name: u.name,
          staffNo: u.staffNo,
          campus: u.campus,
          roleNames: u.roles.map((r) => r.role.name),
          isSuper,
          canManage: hasPerm(me, '*') || (u.id !== me.id && canManageAccount(me, u)),
          defaultMode: roleAll ? 'ALL' : 'CAMPUS',
          ...d,
        }
      }),
    )
  })

  /** 设置某位审核人的范围 */
  app.put('/wage/review-scopes/:id', manage, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const b = parse(
      z.object({
        mode: z.enum(REVIEW_MODES),
        updatedAt: zVersion.nullable(),
        campusIds: z.array(zId).max(50).default([]),
        userIds: z.array(zId).max(500).default([]),
      }),
      req.body,
    )
    const me = staff(req)
    const u = await target(me, id)
    if (b.mode === 'CUSTOM' && !b.campusIds.length && !b.userIds.length) throw badRequest('自定义范围请至少选择一个校区或员工')
    const campusIds = b.mode === 'CUSTOM' ? [...new Set(b.campusIds)] : []
    const userIds = b.mode === 'CUSTOM' ? [...new Set(b.userIds)] : []
    const result = await withLock('wage', async (tx) => {
      const old = await tx.wageReviewScope.findUnique({ where: { reviewerId: id } })
      if (b.updatedAt !== undefined && b.updatedAt !== (old?.updatedAt.toISOString() ?? null)) throw stale()
      await assertScope(tx, me, id, b.mode, campusIds, userIds)
      const updatedAt = new Date(Math.max(Date.now(), (old?.updatedAt.getTime() ?? 0) + 1))
      await tx.wageReviewScope.upsert({ where: { reviewerId: id }, create: { reviewerId: id, mode: b.mode, updatedAt }, update: { mode: b.mode, updatedAt } })
      await tx.wageReviewCampus.deleteMany({ where: { reviewerId: id } })
      await tx.wageReviewUser.deleteMany({ where: { reviewerId: id } })
      if (campusIds.length) await tx.wageReviewCampus.createMany({ data: campusIds.map((campusId) => ({ reviewerId: id, campusId })) })
      if (userIds.length) await tx.wageReviewUser.createMany({ data: userIds.map((userId) => ({ reviewerId: id, userId })) })
      return describe(id, tx)
    })
    await audit(req, 'update', 'WageReviewScope', id, { staffNo: u.staffNo, mode: b.mode, campusIds, userIds })
    return result
  })

  /** 清除配置，恢复按角色数据范围 */
  app.delete('/wage/review-scopes/:id', manage, async (req) => {
    const { id } = parse(zIdParam, req.params)
    await target(staff(req), id)
    const { updatedAt } = parse(z.object({ updatedAt: zVersion }), req.query)
    await withLock('wage', async tx => {
      const removed = await tx.wageReviewScope.deleteMany({ where: { reviewerId: id, updatedAt: updatedAt ? new Date(updatedAt) : undefined } })
      if (updatedAt && !removed.count) throw stale()
    })
    await audit(req, 'reset', 'WageReviewScope', id)
    return { ok: true }
  })
}
