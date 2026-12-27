import { z } from 'zod'
import type { OrderItem, VipPackage } from '../../generated/prisma/client'
import { DICTS } from '../../dict'
import { badRequest, conflict } from '../../lib/errors'
import { zId, zOptStr } from '../../lib/http'
import type { Tx } from '../../lib/prisma'
import { fmtZoned } from '../../lib/time'

export const MAX = 2147483647
export const money = z.number().int().min(0).max(MAX)
export const line = z.object({
  id: zId.optional(), productId: zId.nullish(), kind: z.enum(['GENERAL','VIP']), name: z.string().trim().min(1).max(191, '名称过长'),
  price: money, quantity: z.number().int().min(1).max(999), amount: money,
  hours: z.number().positive().max(99999).refine(v => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, '课时最多两位小数').nullish(),
  subject: z.string().trim().max(191, '科目名称过长').nullish().transform(v => v || null), teacherIds: z.array(zId).max(20).nullish(), expireAt: z.coerce.date().nullish(),
}).refine(i => i.kind !== 'VIP' || (i.quantity === 1 && !!i.hours), 'VIP 数量须为 1，请填写课时')
export const lines = z.array(line).min(1).max(50)
export const plan = z.array(z.object({ dueDate: z.iso.date(), amount: money.positive() })).max(36)
export const pricing = z.object({ items: lines, currency: z.enum(['JPY','CNY']).default('JPY'),
  discountAmount: money.default(0), discountReason: zOptStr, installments: plan.default([]), note: zOptStr })
export const changed = () => conflict('记录已变更，请刷新后重试')
export function readJson<T>(s: string | null, schema: z.ZodType<T[]>) {
  try { return schema.safeParse(JSON.parse(s ?? '[]')).data ?? [] } catch { return [] }
}
export const teachers = (i: Pick<OrderItem,'teacherIds'>) => readJson(i.teacherIds, z.array(zId)).sort((a,b) => a-b)
/** 订单内容：收费明细的名称；没有明细的旧订单用套餐名 */
export const orderTitle = (o?: { items: { name: string }[]; package: { name: string } | null }) =>
  o?.items.map((i) => i.name).join('、') || o?.package?.name || ''
export const subtotal = (i: OrderItem) => i.amount ?? i.price * i.quantity
export function totals(sum: number, discount: number, reason?: string | null, rows?: z.infer<typeof plan>) {
  if (sum > MAX) throw badRequest('合计金额超出范围')
  if (discount > sum) throw badRequest('优惠金额不能超过应收金额')
  if (discount && !reason) throw badRequest('有优惠金额时请选择优惠原因')
  if (reason && !(DICTS.discountReasons as readonly string[]).includes(reason)) throw badRequest('优惠原因无效')
  const payableAmount = sum - discount
  if (rows?.length && (new Set(rows.map(r => r.dueDate)).size !== rows.length || rows.reduce((s,r) => s+r.amount,0) !== payableAmount))
    throw badRequest('分期日期不能重复，合计须等于订单应收')
  return { discountAmount: discount, discountReason: reason ?? null, payableAmount }
}

type Input = z.infer<typeof line>
export async function prepare(tx: Tx, campusId: number, input: Input[],
  old: (Pick<OrderItem,'id'|'kind'|'productId'> & Partial<Pick<OrderItem,'listPrice'|'teacherIds'>>)[] = [], legacy: VipPackage[] = []) {
  const products = await tx.courseProduct.findMany({ where: { id: { in: input.flatMap(i => i.productId ? [i.productId] : []) } } })
  const ids = new Set<number>(), teacherSet = new Set<number>(), subjects = new Set<string>()
  const reductions: { productId: number; originalPrice: number; amount: number }[] = []
  let packageId: number | null = null, vipHours = 0, list = 0, sum = 0
  const items = input.map((i, sort) => {
    const prev = old.find(o => o.id === i.id)
    if (i.id && (!prev || ids.has(i.id) || prev.kind !== i.kind)) throw badRequest('订单明细编号或类型无效')
    if (i.id) ids.add(i.id)
    const vip = i.kind === 'VIP'
    const teacherIds = vip ? [...new Set(i.teacherIds)].sort((a,b) => a-b) : []
    // 原行已有的老师离职后仍可保留，新增的才要求在职
    const kept = teachers({ teacherIds: prev?.teacherIds ?? null })
    teacherIds.filter(id => !kept.includes(id)).forEach(id => teacherSet.add(id))
    if (vip) {
      vipHours += i.hours!
      if (i.subject) subjects.add(i.subject)
    }
    const p = products.find(p => p.id === i.productId)
    const same = !!p && prev?.productId === p.id // 原行的商品停用或删除后仍可保留
    if (i.productId && (!p || (!same && (!p.active || p.deletedAt || (p.campusId != null && p.campusId !== campusId)))))
      throw badRequest('商品不存在、已停用或不属于当前校区')
    if (p?.type === 'PACKAGE') packageId ??= p.id
    const listPrice = p ? (same ? prev?.listPrice : null) ?? p.originalPrice ?? p.price : null
    const originalPrice = listPrice == null ? i.amount : Math.round(listPrice * (vip ? i.hours! : i.quantity))
    list += originalPrice
    sum += i.amount
    if (p && originalPrice > i.amount) reductions.push({ productId: p.id, originalPrice, amount: i.amount })
    return { ...i, sort, productId: p?.id ?? null, listPrice, hours: vip ? i.hours! : null,
      subject: vip ? i.subject ?? null : null, expireAt: vip ? i.expireAt ?? null : null, teacherIds }
  })
  if (list > MAX || sum > MAX) throw badRequest('合计金额超出范围')
  if (teacherSet.size && await tx.user.count({ where: { id: { in: [...teacherSet] }, identity: 'TEACHER', status: 'ACTIVE', deletedAt: null } }) !== teacherSet.size)
    throw badRequest('请选择在职老师')
  for (const v of legacy) {
    vipHours += v.totalHours
    if (v.subject) subjects.add(v.subject)
  }
  const classMode = vipHours ? (items.some(i => i.kind === 'GENERAL') ? 'BOTH' : 'VIP') : 'CLASS'
  return { items, reductions, sum, summary: { packageId, classMode, vipHours: vipHours || null,
    vipContent: [...subjects].join('、') || null, listAmount: Math.max(sum, list) } }
}

/** 课时包仍沿用订单原来的有效期（没有被单独改过），订单有效期变化时应一起变 */
const inherits = (v: VipPackage, order: { expireAt: Date | null; oldExpireAt?: Date | null }) =>
  order.oldExpireAt !== undefined && order.oldExpireAt?.getTime() !== order.expireAt?.getTime() &&
  (v.expireAt && order.oldExpireAt ? fmtZoned(v.expireAt,'YYYY-MM-DD') === fmtZoned(order.oldExpireAt,'YYYY-MM-DD') : v.expireAt === order.oldExpireAt)

/** 只改订单有效期、不改明细时，同步沿用订单有效期的课时包 */
export async function syncExpiry(tx: Tx, order: { expireAt: Date | null; oldExpireAt: Date | null }, items: OrderItem[], packages: VipPackage[]) {
  const ids = packages.filter(v => !v.deletedAt && inherits(v, order) && items.some(i => i.vipPackageId === v.id && !i.expireAt)).map(v => v.id)
  if (ids.length) await tx.vipPackage.updateMany({ where: { id: { in: ids } }, data: { expireAt: order.expireAt } })
}

export async function syncLines(tx: Tx, order: { id: number; studentId: number; expireAt: Date | null; oldExpireAt?: Date | null },
  rows: Awaited<ReturnType<typeof prepare>>['items'], old: OrderItem[], packages: VipPackage[]) {
  const orderId = order.id
  for (const prev of old) {
    if (rows.some(i => i.id === prev.id)) continue
    const v = packages.find(v => v.id === prev.vipPackageId)
    if (v && !v.deletedAt) {
      const removed = await tx.vipPackage.updateMany({ where: { id: v.id, usedHours: 0, pendingHours: 0,
        sessions: { none: { status: { not: 'CANCELLED' } } } }, data: { deletedAt: new Date() } })
      if (!removed.count) throw badRequest('课时包已使用或仍有课次，无法删除')
    }
    await tx.orderItem.delete({ where: { id: prev.id } })
  }
  for (const { id, teacherIds, ...row } of rows) {
    const prev = old.find(i => i.id === id)
    let vipPackageId = prev?.vipPackageId ?? null
    if (row.kind === 'VIP') {
      const create = teacherIds.map(teacherId => ({ teacherId }))
      const expireAt = row.expireAt ?? order.expireAt
      const v = packages.find(v => v.id === vipPackageId)
      if (!prev) {
        vipPackageId = (await tx.vipPackage.create({ data: { orderId, studentId: order.studentId, name: row.name,
          subject: row.subject, totalHours: row.hours!, expireAt, teachers: { create } } })).id
      } else if (!v || v.deletedAt) {
        if (prev.hours !== row.hours) throw badRequest('课时包已删除，不能修改课时')
      } else {
        const delta = row.hours! - prev.hours!
        if (v.totalHours + delta + 1e-8 < v.usedHours + v.pendingHours) throw badRequest('课时不能低于已用和待确认课时之和')
        const data = {
          ...(delta && { totalHours: { increment: delta } }),
          ...(row.name !== prev.name && { name: row.name }),
          ...(row.subject !== prev.subject && { subject: row.subject }),
          ...((row.expireAt?.getTime() !== prev.expireAt?.getTime() || (!row.expireAt && inherits(v, order))) && { expireAt }),
          ...(teacherIds.join() !== teachers(prev).join() && { teachers: { deleteMany: {}, create } }),
        }
        if (Object.keys(data).length) await tx.vipPackage.update({ where: { id: v.id, updatedAt: v.updatedAt, deletedAt: null }, data })
      }
    }
    const data = { ...row, vipPackageId, teacherIds: JSON.stringify(teacherIds) }
    if (id) await tx.orderItem.update({ where: { id }, data })
    else await tx.orderItem.create({ data: { ...data, orderId } })
  }
}
