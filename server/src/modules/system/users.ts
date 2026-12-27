import type { FastifyInstance } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { hashPassword, zStrongPassword } from '../../lib/password'
import { z } from 'zod'
import { claimVersion, digest, stale, zVersion } from '../../lib/version-guard'
import { prisma, type Tx } from '../../lib/prisma'
import { pageArgs, pageQuery, paged, parse, zIdParam, zOptStr } from '../../lib/http'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors'
import { andCampus, assertCampus, scopeWhere, hasPerm, inCampus, invalidatePrincipal, perm, staff, campusLimit, type StaffPrincipal } from '../../plugins/auth'
import { audit } from '../../lib/audit'
import { maskIp } from '../../lib/ipmatch'
import { canAssign, effectiveSuperAdmins } from './roles'

const P = perm('system.user')

const zIds = z.array(z.coerce.number().int().positive())
const zOptInt = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((v, ctx) => {
    if (v == null || v === '') return null
    const n = Number(v)
    if (!Number.isFinite(n) || n < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: '请输入非负数字' })
      return z.NEVER
    }
    return Math.round(n)
  })

const userBase = z.object({
  staffNo: z.string().trim().min(1, '请填写工号').max(30),
  name: z.string().trim().min(1, '请填写姓名').max(50),
  phone: zOptStr,
  email: zOptStr,
  identity: z.enum(['TEACHER', 'STAFF', 'OTHER']).default('STAFF'),
  campusId: z.coerce.number().int().positive().nullable().optional(),
  roleIds: zIds.default([]),
  subjectIds: zIds.default([]),
  /** 除所属校区外，额外可管理的校区（数据范围为「本校区」时生效） */
  manageCampusIds: zIds.default([]),
  hourlyWage: zOptInt,
  transportFee: zOptInt,
  bankName: zOptStr,
  bankBranch: zOptStr,
  bankAccount: zOptStr,
  bankHolder: zOptStr,
  note: zOptStr,
  sort: z.coerce.number().int().default(50),
})
const zPassword = zStrongPassword

const roleSelect = { id: true, name: true, isSystem: true, dataScope: true, permissions: { select: { code: true } } } as const
const userRoles = { include: { role: { select: roleSelect } } } as const
const wageReviewScope = { select: {
  mode: true, campuses: { select: { campusId: true } }, users: { select: { user: { select: { campusId: true } } } },
} } as const
const userInclude = {
  wageReviewScope,
  campus: { select: { id: true, name: true } },
  manageCampuses: { include: { campus: { select: { id: true, name: true } } } },
  roles: userRoles,
  subjects: { include: { subject: { select: { id: true, name: true, category: true, active: true } } } },
} satisfies Prisma.UserInclude

type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>

function allowedRole(me: StaffPrincipal, role: UserRow['roles'][number]['role']) {
  return canAssign(me, role.dataScope, role.permissions.map(p => p.code))
}

/** 账号管理用的关联数据（配合 assertManage） */
export const accountAccess = { roles: userRoles, wageReviewScope, manageCampuses: { select: { campusId: true } } } as const
type Access = Prisma.UserGetPayload<{ include: typeof accountAccess }>

/** 对方额外管理的校区也要在自己的范围内，否则重置密码就能拿到那些校区的权限 */
function coversCampuses(me: StaffPrincipal, u: Access) {
  const lim = campusLimit(me)
  if (!lim) return true
  if (!u.manageCampuses.every(c => lim.includes(c.campusId))) return false
  const scope = u.wageReviewScope
  if (!scope || scope.mode === 'CAMPUS') return true
  return scope.mode === 'CUSTOM' && scope.campuses.every(c => lim.includes(c.campusId)) &&
    scope.users.every(({ user }) => inCampus(me, user.campusId))
}

export function canManageAccount(me: StaffPrincipal, u: Access) {
  return inCampus(me, u.campusId) && coversCampuses(me, u) && u.roles.every(r => allowedRole(me, r.role))
}

export function assertManage(me: StaffPrincipal, u: Access) {
  assertCampus(me, u.campusId)
  if (!coversCampuses(me, u)) throw forbidden('该账号还管理其他校区，请由更高权限的管理员操作')
  if (u.roles.some(r => !allowedRole(me, r.role))) throw forbidden()
}

// 本人名下的业务授权可以越过所属校区。按页查越界账号，不把关联记录发给前端。
async function outsideAssignments(me: StaffPrincipal, ids: number[], db: Tx = prisma) {
  const lim = campusLimit(me)
  const blocked = new Set<number>()
  if (!lim || !ids.length) return blocked
  const campusId = { notIn: lim }
  const external = { campusId, deletedAt: null }
  const [users, applications, assignments, papers] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids }, OR: [
      { customersOwned: { some: external } }, { studentsAsSales: { some: external } },
      { studentsAsMainTeacher: { some: external } }, { studentsAsContractTeacher: { some: external } },
      { ordersAsSales: { some: external } }, { paymentsReceived: { some: { order: external } } },
      { classGroups: { some: external } }, { sessionsTaught: { some: { OR: [{ campusId }, { classGroup: external }] } } },
      { vipTeacherLinks: { some: { vipPackage: { deletedAt: null, student: external } } } },
      { documentsAssigned: { some: { deletedAt: null, student: external } } },
      { interviewSlots: { some: external } }, { assessmentsCreated: { some: external } },
    ] }, select: { id: true } }),
    db.application.findMany({ where: { approverId: { in: ids }, student: external }, select: { approverId: true }, distinct: ['approverId'] }),
    db.assignment.findMany({ where: { ...external, OR: [{ teacherId: { in: ids } }, { createdById: { in: ids } }] }, select: { teacherId: true, createdById: true } }),
    db.paper.findMany({ where: { ...external, createdById: { in: ids } }, select: { createdById: true }, distinct: ['createdById'] }),
  ])
  for (const u of users) blocked.add(u.id)
  for (const a of applications) if (a.approverId) blocked.add(a.approverId)
  for (const a of [...assignments, ...papers]) if (a.createdById) blocked.add(a.createdById)
  for (const a of assignments) if (a.teacherId) blocked.add(a.teacherId)
  return blocked
}

async function assertAccount(me: StaffPrincipal, u: Access, db: Tx = prisma) {
  assertManage(me, u)
  if ((await outsideAssignments(me, [u.id], db)).has(u.id)) throw forbidden('该账号还管理其他校区，请由更高权限的管理员操作')
}

function sameIds(a: number[], b: number[]) {
  const ids = new Set(a)
  return ids.size === new Set(b).size && b.every(id => ids.has(id))
}

function view(u: UserRow, me: StaffPrincipal, outside = false) {
  const { passwordHash: _ph, wageReviewScope: _scope, roles, subjects, manageCampuses, ...rest } = u
  return {
    ...rest,
    lastLoginIp: me.readOnly ? maskIp(rest.lastLoginIp) : rest.lastLoginIp,
    manageCampuses: manageCampuses.map((c) => c.campus),
    manageCampusIds: manageCampuses.map((c) => c.campusId),
    accessLocked: me.id === u.id && !hasPerm(me, '*'),
    canManage: !outside && canManageAccount(me, u),
    roles: roles.map(({ role: { id, name, isSystem } }) => ({ id, name, isSystem })),
    roleIds: roles.map((r) => r.role.id),
    subjects: subjects.map((s) => s.subject).sort((a, b) => a.id - b.id),
    subjectIds: subjects.map((s) => s.subject.id),
  }
}

/** 拥有「*」权限的角色 id */
async function superRoleIds(db: Tx = prisma): Promise<number[]> {
  const rows = await db.rolePermission.findMany({ where: { code: '*' }, select: { roleId: true } })
  return rows.map((r) => r.roleId)
}

/** 除 excludeUserId 外，仍然有效（未删除、未锁定）且拥有「*」的账号数 */
const otherSuperAdmins = (excludeUserId: number) => effectiveSuperAdmins({ excludeUserId })

async function ensureNotLastSuper(userId: number, what: string) {
  // 只读角色的持有者不算有效超级管理员；去掉该账号后一个不剩才拦截
  if ((await effectiveSuperAdmins()) > 0 && (await otherSuperAdmins(userId)) === 0)
    throw badRequest(`该账号是最后一个有效的超级管理员（拥有全部权限），不能${what}`)
}

async function checkRefs(me: StaffPrincipal, campusId: number | null | undefined, roleIds: number[], subjectIds: number[], db: Tx = prisma) {
  assertCampus(me, campusId)
  if (campusId) {
    const c = await db.campus.findFirst({ where: { id: campusId, deletedAt: null } })
    if (!c) throw badRequest('校区不存在或已删除')
  }
  if (roleIds.length) {
    const roles = await db.role.findMany({ where: { id: { in: roleIds } }, select: roleSelect })
    if (roles.some(role => !allowedRole(me, role))) throw forbidden()
    if (roles.length !== new Set(roleIds).size) throw badRequest('包含不存在的职务角色')
  }
  if (subjectIds.length) {
    const n = await db.teachingSubject.count({ where: { id: { in: subjectIds } } })
    if (n !== new Set(subjectIds).size) throw badRequest('包含不存在的教授课程')
  }
}

/** 校验并规整「可管理校区」：必须存在；非全部范围的操作者只能在自己可管理的校区内指定 */
async function checkManageCampuses(me: StaffPrincipal, ids: number[], primary: number | null | undefined, db: Tx = prisma): Promise<number[]> {
  const list = [...new Set(ids)].filter((c) => c !== primary)
  if (!list.length) return []
  const n = await db.campus.count({ where: { id: { in: list }, deletedAt: null } })
  if (n !== list.length) throw badRequest('可管理校区中包含不存在的校区')
  const lim = campusLimit(me)
  if (lim && list.some((c) => !lim.includes(c))) throw forbidden('只能指定自己可管理范围内的校区')
  return list
}

export default async function userRoutes(app: FastifyInstance) {
  app.get('/users', { preHandler: P }, async (req) => {
    const q = parse(
      pageQuery.extend({
        q: z.string().trim().optional(),
        identity: z.string().optional(),
        campusId: z.coerce.number().int().optional(),
        roleId: z.coerce.number().int().optional(),
        subjectId: z.coerce.number().int().optional(),
        status: z.string().optional(),
        deleted: z.string().optional(),
      }),
      req.query,
    )
    const deleted = q.deleted === '1' || q.deleted === 'true'
    const where: Prisma.UserWhereInput = { ...scopeWhere(staff(req)), deletedAt: deleted ? { not: null } : null }
    if (q.identity) where.identity = q.identity
    andCampus(where, q.campusId)
    if (q.status) where.status = q.status
    if (q.roleId) where.roles = { some: { roleId: q.roleId } }
    if (q.subjectId) where.subjects = { some: { subjectId: q.subjectId } }
    if (q.q) where.OR = [{ name: { contains: q.q } }, { staffNo: { contains: q.q } }, { phone: { contains: q.q } }]
    const [items, total] = await Promise.all([
      prisma.user.findMany({
        where,
        include: userInclude,
        ...pageArgs(q),
        orderBy: deleted ? [{ deletedAt: 'desc' }] : [{ sort: 'asc' }, { id: 'asc' }],
      }),
      prisma.user.count({ where }),
    ])
    const outside = await outsideAssignments(staff(req), items.map(u => u.id))
    return paged(items.map((u) => view(u, staff(req), outside.has(u.id))), total, q)
  })

  app.get('/users/:id', { preHandler: P }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const u = await prisma.user.findUnique({ where: { id }, include: userInclude })
    if (!u) throw notFound('工号不存在')
    assertCampus(staff(req), u.campusId)
    return view(u, staff(req), (await outsideAssignments(staff(req), [id])).has(id))
  })

  app.post('/users', { preHandler: P }, async (req) => {
    const me = staff(req)
    const { roleIds, subjectIds, manageCampusIds, password, ...data } = parse(userBase.extend({ password: zPassword }), req.body)
    await checkRefs(me, data.campusId, roleIds, subjectIds)
    const manage = await checkManageCampuses(me, manageCampusIds, data.campusId)
    if (await prisma.user.findUnique({ where: { staffNo: data.staffNo } }))
      throw conflict('工号已存在（可能在回收站中，可恢复后使用）')
    const u = await prisma.user.create({
      data: {
        ...data,
        passwordHash: await hashPassword(password),
        roles: { create: [...new Set(roleIds)].map((roleId) => ({ roleId })) },
        subjects: { create: [...new Set(subjectIds)].map((subjectId) => ({ subjectId })) },
        manageCampuses: { create: manage.map((campusId) => ({ campusId })) },
      },
      include: userInclude,
    })
    await audit(req, 'create', 'User', u.id, { staffNo: u.staffNo, name: u.name, identity: u.identity, roleIds, subjectIds })
    return view(u, staff(req))
  })

  app.put('/users/:id', { preHandler: P }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { original, updatedAt, ...body } = parse(userBase.extend({
      roleIds: zIds.optional(), manageCampusIds: zIds.optional(), original: userBase.optional(), updatedAt: zVersion,
    }), req.body)
    const { u, data, newRoleIds, subjectIds, manage } = await prisma.$transaction(async (tx) => {
      const claim = (version?: Date) => tx.user.updateMany({ where: { id, deletedAt: null, updatedAt: version }, data: { updatedAt: new Date() } })
      if (!original && updatedAt) await claimVersion(updatedAt, claim)
      else if (!(await claim()).count) throw notFound('工号不存在')
      const old = await tx.user.findUniqueOrThrow({ where: { id }, include: userInclude })
      await assertAccount(me, old, tx)
      // 登录也会更新 updatedAt：只比较管理员实际修改的字段，关联列表忽略顺序。
      if (original) {
        const current = userBase.parse(view(old, me))
        const same = (a: unknown, b: unknown) => Array.isArray(a) && Array.isArray(b) ? sameIds(a, b) : digest(a) === digest(b)
        for (const key of Object.keys(current) as (keyof typeof current)[]) {
          if (body[key] === undefined || same(body[key], original[key])) Object.assign(body, { [key]: current[key] })
          else if (!same(current[key], original[key]) && !same(current[key], body[key])) throw stale()
        }
      }
      const oldRoleIds = old.roles.map(r => r.roleId)
      const oldCampuses = old.manageCampuses.map(c => c.campusId)
      const self = id === me.id && !hasPerm(me, '*')
      const { roleIds = self ? oldRoleIds : [], subjectIds, manageCampusIds = self ? oldCampuses : [], ...data } = body
      if (data.campusId === undefined) data.campusId = old.campusId
      await checkRefs(me, data.campusId, roleIds, subjectIds, tx)
      const manage = await checkManageCampuses(me, manageCampusIds, data.campusId, tx)
      if (self && (data.campusId !== old.campusId ||
        !sameIds(roleIds, oldRoleIds) || !sameIds(manage, oldCampuses))) {
        throw forbidden()
      }
      const dup = await tx.user.findFirst({ where: { staffNo: data.staffNo, id: { not: id } } })
      if (dup) throw conflict('工号已被其他账号使用')

      const sup = await superRoleIds(tx)
      const newRoleIds = [...new Set(roleIds)]
      // 有效超级管理员 = 有非只读的「*」角色且不持有只读角色；去掉「*」角色或加上只读角色都会使其失效
      const roleRows = await tx.role.findMany({ where: { id: { in: [...oldRoleIds, ...newRoleIds] } }, select: { id: true, readOnly: true } })
      const ro = new Set(roleRows.filter((r) => r.readOnly).map((r) => r.id))
      const effective = (ids: number[]) => ids.some((r) => sup.includes(r) && !ro.has(r)) && !ids.some((r) => ro.has(r))
      if (effective(oldRoleIds) && !effective(newRoleIds) && !old.deletedAt && old.status === 'ACTIVE' && (await effectiveSuperAdmins({ excludeUserId: id }, tx)) === 0)
        throw badRequest('该账号是最后一个有效的超级管理员，不能移除其超级管理员角色或为其添加只读角色')

      await tx.userRole.deleteMany({ where: { userId: id } })
      await tx.userSubject.deleteMany({ where: { userId: id } })
      await tx.userCampus.deleteMany({ where: { userId: id } })
      const u = await tx.user.update({
        where: { id },
        data: {
          ...data,
          roles: { create: newRoleIds.map((roleId) => ({ roleId })) },
          subjects: { create: [...new Set(subjectIds)].map((subjectId) => ({ subjectId })) },
          manageCampuses: { create: manage.map((campusId) => ({ campusId })) },
        },
        include: userInclude,
      })
      if (u.email !== old.email) await tx.passwordReset.updateMany({ where: { type: 'staff', accountId: id, usedAt: null }, data: { usedAt: new Date() } })
      return { u, data, newRoleIds, subjectIds, manage }
    })
    invalidatePrincipal('staff', id)
    await audit(req, 'update', 'User', id, { ...data, roleIds: newRoleIds, subjectIds, manageCampusIds: manage, bankAccount: data.bankAccount ? '***' : null })
    return view(u, staff(req))
  })

  app.post('/users/:id/reset-password', { preHandler: P }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const { password } = parse(z.object({ password: zPassword }), req.body)
    const u = await prisma.user.findUnique({ where: { id }, include: accountAccess })
    if (!u) throw notFound('工号不存在')
    await assertAccount(staff(req), u)
    const passwordHash = await hashPassword(password)
    await prisma.$transaction(async tx => {
      if (!(await tx.user.updateMany({ where: { id, passwordHash: u.passwordHash }, data: { passwordHash } })).count) throw stale()
      await assertAccount(staff(req), await tx.user.findUniqueOrThrow({ where: { id }, include: accountAccess }), tx)
      await tx.passwordReset.updateMany({ where: { type: 'staff', accountId: id, usedAt: null }, data: { usedAt: new Date() } })
    })
    invalidatePrincipal('staff', id)
    await audit(req, 'reset-password', 'User', id, { staffNo: u.staffNo })
    return { ok: true }
  })

  app.post('/users/:id/lock', { preHandler: P }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    if (id === me.id) throw badRequest('不能锁定自己的账号')
    const u = await prisma.user.findFirst({ where: { id, deletedAt: null }, include: accountAccess })
    if (!u) throw notFound('工号不存在或已删除')
    await assertAccount(staff(req), u)
    if (u.status === 'LOCKED') return { ok: true }
    await ensureNotLastSuper(id, '锁定')
    await prisma.user.update({ where: { id }, data: { status: 'LOCKED' } })
    invalidatePrincipal('staff', id)
    await audit(req, 'lock', 'User', id, { staffNo: u.staffNo })
    return { ok: true }
  })

  app.post('/users/:id/unlock', { preHandler: P }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const u = await prisma.user.findFirst({ where: { id, deletedAt: null }, include: accountAccess })
    if (!u) throw notFound('工号不存在或已删除')
    await assertAccount(staff(req), u)
    await prisma.user.update({ where: { id }, data: { status: 'ACTIVE' } })
    invalidatePrincipal('staff', id)
    await audit(req, 'unlock', 'User', id, { staffNo: u.staffNo })
    return { ok: true }
  })

  /** 软删除：UserRole / UserSubject 原样保留，恢复后角色与课程不变 */
  app.delete('/users/:id', { preHandler: P }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    if (id === me.id) throw badRequest('不能删除自己的账号')
    const u = await prisma.user.findFirst({ where: { id, deletedAt: null }, include: accountAccess })
    if (!u) throw notFound('工号不存在或已删除')
    await assertAccount(staff(req), u)
    await ensureNotLastSuper(id, '删除')
    await prisma.user.update({ where: { id }, data: { deletedAt: new Date() } })
    invalidatePrincipal('staff', id)
    await audit(req, 'delete', 'User', id, { staffNo: u.staffNo, name: u.name })
    return { ok: true }
  })

  app.post('/users/:id/restore', { preHandler: P }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const u = await prisma.user.findFirst({ where: { id, deletedAt: { not: null } }, include: accountAccess })
    if (!u) throw notFound('工号不存在或未删除')
    await assertAccount(staff(req), u)
    await prisma.user.update({ where: { id }, data: { deletedAt: null } })
    invalidatePrincipal('staff', id)
    await audit(req, 'restore', 'User', id, { staffNo: u.staffNo, name: u.name })
    return { ok: true }
  })
}
