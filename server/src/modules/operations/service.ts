import { Prisma } from '../../generated/prisma/client'
import { prisma } from '../../lib/prisma'
import { campusLimit, hasPerm, scopeWhere, type StaffPrincipal } from '../../plugins/auth'
import { fmtZoned } from '../../lib/time'
import { ident as col, provider } from '../../lib/sql'
import { pageArgs, paged } from '../../lib/http'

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

type Query = { page: number; pageSize: number; q?: string; due?: string; hours?: number }
const sql = Prisma.sql

// 只在 Node 计算每个校区的本地日期，避免依赖数据库服务器时区或 MySQL 时区表。
async function localDates() {
  const now = new Date()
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
function renewalSource(me: StaffPrincipal, today: Prisma.Sql, q?: Query) {
  const hours = sql`p.${col('totalHours')} - p.${col('usedHours')} - p.${col('pendingHours')}`
  const rounded = provider === 'postgresql' ? sql`ROUND(CAST(${hours} AS numeric), 4)` : sql`ROUND(${hours}, 4)`
  return sql`SELECT p.id, ${rounded} AS hours, r.status,
    CASE WHEN (r.id IS NULL OR r.status = 'CONTACTED') AND
      (r.${col('nextDate')} <= ${today} OR (r.${col('nextDate')} IS NULL AND ${rounded} <= ${q?.hours ?? lowHours}))
      THEN 1 ELSE 0 END AS due
    FROM ${col('VipPackage')} p JOIN ${col('Student')} s ON s.id=p.${col('studentId')}
    JOIN ${col('Campus')} c ON c.id=s.${col('campusId')}
    LEFT JOIN ${col('RenewalContact')} r ON r.id=(SELECT MAX(rc.id) FROM ${col('RenewalContact')} rc WHERE rc.${col('vipPackageId')}=p.id)
    WHERE p.${col('deletedAt')} IS NULL AND p.status='ACTIVE' AND s.${col('deletedAt')} IS NULL AND s.status='ENROLLED'
      AND c.${col('deletedAt')} IS NULL AND ${financeScope(me,'renew')} ${keyword(q?.q, sql`p.name`)}`
}
function debtSource(me: StaffPrincipal, today: Prisma.Sql, q?: Query) {
  // 按到期日依次抵扣，逾期额等于已到期分期合计减已收；分期合计不符时暂停判定。
  const expired = sql`SUM(CASE WHEN i.${col('dueDate')} < ${today} THEN i.amount ELSE 0 END)`
  return sql`SELECT o.id, o.currency, o.${col('payableAmount')}-o.${col('paidAmount')} AS balance,
    CASE WHEN SUM(i.amount)=o.${col('payableAmount')} AND ${expired} > o.${col('paidAmount')}
      THEN ${expired}-o.${col('paidAmount')} ELSE 0 END AS overdue
    FROM ${col('Order')} o JOIN ${col('Student')} s ON s.id=o.${col('studentId')}
    JOIN ${col('Campus')} c ON c.id=o.${col('campusId')}
    ${q && !q.due ? sql`LEFT JOIN` : sql`JOIN`} ${col('OrderInstallment')} i ON i.${col('orderId')}=o.id
    WHERE o.${col('deletedAt')} IS NULL AND s.${col('deletedAt')} IS NULL AND c.${col('deletedAt')} IS NULL
      AND o.status IN ('UNPAID','PARTIAL') AND o.${col('payableAmount')}>o.${col('paidAmount')}
      AND ${financeScope(me,'debt')} ${keyword(q?.q, sql`o.${col('orderNo')}`)}
    GROUP BY o.id, o.currency, o.${col('payableAmount')}, o.${col('paidAmount')}, c.id`
}

export async function financeCounts(me: StaffPrincipal) {
  const today = await localDates()
  const [row] = await prisma.$queryRaw<{due: bigint; overdue: bigint}[]>`SELECT
    (SELECT COUNT(*) FROM (${renewalSource(me,today)}) r WHERE due=1) AS due,
    (SELECT COUNT(*) FROM (${debtSource(me,today)}) d WHERE overdue>0) AS overdue`
  return { due: Number(row.due), overdue: Number(row.overdue) }
}

export async function renewalList(me: StaffPrincipal, q: Query) {
  const source = renewalSource(me, await localDates(), q), { skip, take } = pageArgs(q)
  const [[stats], page] = await Promise.all([
    prisma.$queryRaw<{total: bigint; pending: bigint; renewed: bigint}[]>`SELECT COUNT(*) AS total,
      COUNT(CASE WHEN due=1 THEN 1 END) AS pending, COUNT(CASE WHEN status='RENEWED' THEN 1 END) AS renewed FROM (${source}) r`,
    prisma.$queryRaw<{id: number; due: number; hours: number}[]>`SELECT id,due,hours FROM (${source}) r ${q.due ? sql`WHERE due=1` : Prisma.empty}
      ORDER BY due DESC,hours,id LIMIT ${take} OFFSET ${skip}`,
  ])
  const rows = await prisma.vipPackage.findMany({ where: { ...packages(me), id: { in: page.map(r=>Number(r.id)) } },
    select: { id: true, name: true, totalHours: true, usedHours: true, pendingHours: true, expireAt: true,
      student: { select: { id: true, name: true, studentNo: true, sales: { select: { name: true } } } },
      renewals: { orderBy: { id: 'desc' }, take: 1, select: { id: true, status: true, nextDate: true } } } })
  const byId = new Map(rows.map(({renewals,...r})=>[r.id,{...r,latest:renewals[0]}]))
  const items = page.flatMap(p => {
    const row = byId.get(Number(p.id))
    return row ? [{ ...row, hours: Number(p.hours), due: !!Number(p.due) }] : []
  })
  const pending = Number(stats.pending)
  return { ...paged(items, q.due ? pending : Number(stats.total), q), pending, renewed: Number(stats.renewed) }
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
      student: { select: { name: true, studentNo: true } }, installments: { orderBy: { dueDate: 'asc' } } } })
  const byId = new Map(rows.map(r=>[r.id,r]))
  const items = page.flatMap(p => {
    const row = byId.get(Number(p.id))
    if (!row) return []
    const { campus, ...order } = row
    return [{ ...order, ...allocation(row), today: fmtZoned(new Date(), 'YYYY-MM-DD', campus.timezone), overdue: Number(p.overdue) }]
  })
  const totals = Object.fromEntries(groups.map(g=>[g.currency,{balance:Number(g.balance),overdue:Number(g.overdue)}]))
  return { ...paged(items,groups.reduce((n,g)=>n+Number(g.total),0),q), totals }
}