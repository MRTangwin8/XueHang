import { Prisma } from '../../generated/prisma/client'
import { prisma } from '../../lib/prisma'
import { campusLimit, hasPerm, scopeWhere, type StaffPrincipal } from '../../plugins/auth'
import { fmtZoned } from '../../lib/time'
import { ident as col, provider } from '../../lib/sql'
import { pageArgs, paged } from '../../lib/http'
import { studentAccess } from '../students/service'
import { visibleOrders } from '../orders/service'

export function customers(me: StaffPrincipal): Prisma.CustomerWhereInput {
  return { deletedAt: null, campus: { deletedAt: null }, ownerId: { not: null },
    ...(hasPerm(me, 'crm.customer.all') ? scopeWhere(me) : { ownerId: me.id }) }
}

export function orders(me: StaffPrincipal): Prisma.OrderWhereInput {
  return { deletedAt: null, campus: { deletedAt: null }, student: { deletedAt: null }, status: { in: ['UNPAID', 'PARTIAL'] },
    ...(hasPerm(me, 'order.all') ? scopeWhere(me) : { salesId: me.id }) }
}

export function packages(me: StaffPrincipal): Prisma.VipPackageWhereInput {
  const scope = hasPerm(me, 'order.all') ? scopeWhere(me) : { salesId: me.id }
  return { deletedAt: null, status: 'ACTIVE', student: { deletedAt: null, status: 'ENROLLED', campus: { deletedAt: null }, ...scope } }
}

// 计划覆盖整张订单，应收或优惠发生变化后暂缓逾期判定，等待财务重新分配。
export function allocation(o: { payableAmount: number; paidAmount: number; installments: { amount: number; dueDate: string }[] }) {
  const stale = !!o.installments.length && o.installments.reduce((n, i) => n + i.amount, 0) !== o.payableAmount
  let paid = o.paidAmount
  const installments = o.installments.map(i => {
    const unpaid = Math.max(0, i.amount - paid)
    paid = Math.max(0, paid - i.amount)
    return { ...i, unpaid }
  })
  return { installments, stale, balance: Math.max(0, o.payableAmount - o.paidAmount) }
}

export const lowHours = 3

type Query = { page: number; pageSize: number; q?: string; due?: string; hours?: number; campusId?: number }
const sql = Prisma.sql

// 只在 Node 计算每个校区的本地日期，避免依赖数据库服务器时区或 MySQL 时区表。
async function localDates(now = new Date()) {
  const campuses = await prisma.campus.findMany({ where: { deletedAt: null }, select: { id: true, timezone: true } })
  if (!campuses.length) return sql`NULL`
  const days = campuses.map(c => sql`WHEN ${c.id} THEN ${fmtZoned(now, 'YYYY-MM-DD', c.timezone)}`)
  return sql`CASE c.id ${Prisma.join(days, ' ')} END`
}

// 与 packages / orders 一致：课包按学员，欠款按订单的校区和销售授权。
function financeScope(me: StaffPrincipal, kind: 'renew' | 'debt') {
  if (!hasPerm(me, 'order.all')) return kind === 'renew' ? sql`s.${col('salesId')} = ${me.id}` : sql`o.${col('salesId')} = ${me.id}`
  const limit = campusLimit(me)
  return limit ? sql`c.id IN (${Prisma.join(limit)})` : sql`1=1`
}
function keyword(q: string | undefined, field: Prisma.Sql) {
  if (!q) return Prisma.empty
  // 绑定转义字符，避免 MySQL 与 PostgreSQL 字符串字面量的反斜杠规则不同。
  const escape = '\\'
  const like = '%' + q.replace(/[\\%_]/g, c => escape + c) + '%'
  const match = (column: Prisma.Sql) => sql`LOWER(${column}) LIKE LOWER(${like}) ESCAPE ${escape}`
  return sql`AND (${match(field)} OR ${match(sql`s.name`)} OR ${match(sql`s.${col('studentNo')}`)})`
}
// 允许先开单、一周内补记跟进；标记后补单不设截止日，直到下一次跟进取代该标记。
function renewalOrder() {
  const since = provider === 'sqlite' ? sql`r.${col('createdAt')} - 604800000`
    : provider === 'mysql' ? sql`DATE_SUB(r.${col('createdAt')}, INTERVAL 7 DAY)` : sql`r.${col('createdAt')} - INTERVAL '7 days'`
  return sql`CASE WHEN r.status='RENEWED' THEN (SELECT o.id FROM ${col('Order')} o
    WHERE o.${col('studentId')}=s.id AND o.${col('deletedAt')} IS NULL AND o.status<>'CANCELLED'
      AND (p.${col('orderId')} IS NULL OR o.id<>p.${col('orderId')})
      AND o.${col('createdAt')}>p.${col('createdAt')} AND o.${col('createdAt')}>=${since}
      AND NOT EXISTS (SELECT 1 FROM ${col('OrderItem')} i WHERE i.${col('vipPackageId')}=p.id AND i.${col('orderId')}=o.id)
    ORDER BY o.${col('createdAt')} DESC,o.id DESC LIMIT 1) END AS matched,`
}
function renewalSource(me: StaffPrincipal, today: Prisma.Sql, q?: Query & { packageId?: number }) {
  const hours = sql`p.${col('totalHours')} - p.${col('usedHours')} - p.${col('pendingHours')}`
  const rounded = provider === 'postgresql' ? sql`ROUND(CAST(${hours} AS numeric), 4)` : sql`ROUND(${hours}, 4)`
  return sql`SELECT p.id, c.id AS campus, ${rounded} AS hours, r.status, ${q ? renewalOrder() : Prisma.empty}
    CASE WHEN (r.id IS NULL OR r.status = 'CONTACTED') AND
      (r.${col('nextDate')} <= ${today} OR (r.${col('nextDate')} IS NULL AND ${rounded} <= ${q?.hours ?? lowHours}))
      THEN 1 ELSE 0 END AS due
    FROM ${col('VipPackage')} p JOIN ${col('Student')} s ON s.id=p.${col('studentId')}
    JOIN ${col('Campus')} c ON c.id=s.${col('campusId')}
    LEFT JOIN ${col('RenewalContact')} r ON r.id=(SELECT MAX(rc.id) FROM ${col('RenewalContact')} rc WHERE rc.${col('vipPackageId')}=p.id)
    WHERE p.${col('deletedAt')} IS NULL AND p.status='ACTIVE' AND s.${col('deletedAt')} IS NULL AND s.status='ENROLLED'
      AND c.${col('deletedAt')} IS NULL AND ${financeScope(me,'renew')} ${q?.campusId ? sql`AND c.id=${q.campusId}` : Prisma.empty} ${keyword(q?.q, sql`p.name`)}
      ${q?.packageId ? sql`AND p.id=${q.packageId}` : Prisma.empty}`
}
function debtSource(me: StaffPrincipal, today: Prisma.Sql, q?: Query) {
  // 按到期日依次抵扣，逾期额等于已到期分期合计减已收；分期合计不符时暂停判定。
  const expired = sql`SUM(CASE WHEN i.${col('dueDate')} < ${today} THEN i.amount ELSE 0 END)`
  return sql`SELECT o.id, c.id AS campus, o.currency, o.${col('payableAmount')}-o.${col('paidAmount')} AS balance,
    CASE WHEN SUM(i.amount)=o.${col('payableAmount')} AND ${expired} > o.${col('paidAmount')}
      THEN ${expired}-o.${col('paidAmount')} ELSE 0 END AS overdue
    FROM ${col('Order')} o JOIN ${col('Student')} s ON s.id=o.${col('studentId')}
    JOIN ${col('Campus')} c ON c.id=o.${col('campusId')}
    ${q && !q.due ? sql`LEFT JOIN` : sql`JOIN`} ${col('OrderInstallment')} i ON i.${col('orderId')}=o.id
    WHERE o.${col('deletedAt')} IS NULL AND s.${col('deletedAt')} IS NULL AND c.${col('deletedAt')} IS NULL
      AND o.status IN ('UNPAID','PARTIAL') AND o.${col('payableAmount')}>o.${col('paidAmount')}
      AND ${financeScope(me,'debt')} ${q?.campusId ? sql`AND c.id=${q.campusId}` : Prisma.empty} ${keyword(q?.q, sql`o.${col('orderNo')}`)}
    GROUP BY o.id, o.currency, o.${col('payableAmount')}, o.${col('paidAmount')}, c.id`
}

export async function financeCounts(me: StaffPrincipal, now = new Date()) {
  const today = await localDates(now)
  const rows = await prisma.$queryRaw<{ campus: number; due: bigint; overdue: bigint }[]>`SELECT campus, COUNT(*) AS due, 0 AS overdue
    FROM (${renewalSource(me, today)}) r WHERE due=1 GROUP BY campus
    UNION ALL SELECT campus, 0 AS due, COUNT(*) AS overdue
    FROM (${debtSource(me, today)}) d WHERE overdue>0 GROUP BY campus`
  return rows.map(r => ({ campusId: Number(r.campus), due: Number(r.due), overdue: Number(r.overdue) }))
}

export async function renewalList(me: StaffPrincipal, q: Query & { packageId?: number; orderState?: 'marked' | 'ordered' }) {
  const source = renewalSource(me, await localDates(), q), { skip, take } = pageArgs(q)
  const filter = q.due ? sql`WHERE due=1` : q.orderState === 'marked' ? sql`WHERE status='RENEWED' AND matched IS NULL`
    : q.orderState === 'ordered' ? sql`WHERE matched IS NOT NULL` : Prisma.empty
  const [[stats], page] = await Promise.all([
    prisma.$queryRaw<{total: bigint; pending: bigint; renewed: bigint; ordered: bigint}[]>`SELECT COUNT(*) AS total,
      COUNT(CASE WHEN due=1 THEN 1 END) AS pending, COUNT(CASE WHEN status='RENEWED' THEN 1 END) AS renewed,
      COUNT(matched) AS ordered FROM (${source}) r`,
    prisma.$queryRaw<{id: number; due: number; hours: number; matched: number | null}[]>`SELECT id,due,hours,matched FROM (${source}) r ${filter}
      ORDER BY due DESC,hours,id LIMIT ${take} OFFSET ${skip}`,
  ])
  const orderIds = page.flatMap(p => p.matched == null ? [] : [Number(p.matched)])
  const visible = new Set(orderIds.length ? (await prisma.order.findMany({ where: { ...visibleOrders(me), id: { in: orderIds },
    deletedAt: null, status: { not: 'CANCELLED' } }, select: { id: true } })).map(o => o.id) : [])
  const rows = await prisma.vipPackage.findMany({ where: { ...packages(me), id: { in: page.map(r=>Number(r.id)) } },
    select: { id: true, name: true, totalHours: true, usedHours: true, pendingHours: true, expireAt: true,
      student: { select: { id: true, name: true, studentNo: true, campusId: true, salesId: true, mainTeacherId: true, contractTeacherId: true, sales: { select: { name: true } } } },
      renewals: { orderBy: { id: 'desc' }, take: 1, select: { id: true, status: true, nextDate: true } } } })
  const byId = new Map(rows.map(({renewals,student,...r}) => {
    const { id, name, studentNo, sales, campusId } = student
    return [r.id, { ...r, student: { id, name, studentNo, sales, campusId, canView: studentAccess(me, student).canView }, latest: renewals[0] }]
  }))
  const items = page.flatMap(p => {
    const row = byId.get(Number(p.id))
    const ordered = row?.latest?.status === 'RENEWED' && p.matched != null
    return row ? [{ ...row, hours: Number(p.hours), due: !!Number(p.due), ordered,
      orderId: ordered && visible.has(Number(p.matched)) ? Number(p.matched) : undefined }] : []
  })
  const pending = Number(stats.pending), renewed = Number(stats.renewed), ordered = Number(stats.ordered), marked = renewed - ordered
  const total = q.due ? pending : q.orderState === 'marked' ? marked : q.orderState === 'ordered' ? ordered : Number(stats.total)
  return { ...paged(items, total, q), pending, renewed, marked, ordered }
}

export async function debts(me: StaffPrincipal, q: Query) {
  const source = debtSource(me, await localDates(), q), { skip, take } = pageArgs(q)
  const from = sql`FROM (${source}) d ${q.due ? sql`WHERE overdue>0` : Prisma.empty}`
  const [groups, page] = await Promise.all([
    prisma.$queryRaw<{currency:string; total:bigint; balance:bigint; overdue:bigint}[]>`SELECT currency, COUNT(*) AS total,
      SUM(balance) AS balance, SUM(overdue) AS overdue ${from} GROUP BY currency`,
    prisma.$queryRaw<{id:number; overdue:number}[]>`SELECT id,overdue ${from} ORDER BY CASE WHEN overdue>0 THEN 0 ELSE 1 END, id DESC LIMIT ${take} OFFSET ${skip}`,
  ])
  const rows = await prisma.order.findMany({ where: { ...orders(me), id: { in: page.map(r=>Number(r.id)) } },
    select: { id: true, orderNo: true, campus: { select: { timezone: true } }, currency: true, payableAmount: true, paidAmount: true, updatedAt: true,
      student: { select: { id: true, name: true, studentNo: true, campusId: true, salesId: true, mainTeacherId: true, contractTeacherId: true } }, installments: { orderBy: { dueDate: 'asc' } } } })
  const byId = new Map(rows.map(r=>[r.id,r]))
  const items = page.flatMap(p => {
    const row = byId.get(Number(p.id))
    if (!row) return []
    const { campus, student, ...order } = row
    return [{ ...order, student: { name: student.name, studentNo: student.studentNo, id: studentAccess(me, student).canView ? student.id : undefined },
      ...allocation(row), today: fmtZoned(new Date(), 'YYYY-MM-DD', campus.timezone), overdue: Number(p.overdue) }]
  })
  const totals = Object.fromEntries(groups.map(g=>[g.currency,{balance:Number(g.balance),overdue:Number(g.overdue)}]))
  return { ...paged(items,groups.reduce((n,g)=>n+Number(g.total),0),q), totals }
}
