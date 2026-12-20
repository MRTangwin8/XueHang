import { conflict } from '../../lib/errors'
import { prisma, type Tx } from '../../lib/prisma'

// 在事务外取版本；事务内先执行条件写，避免 MySQL 在等待行锁前建立旧读快照。
export async function customerVersion(id: number, campusId: number) {
  const c = await prisma.customer.findFirst({ where: { id, campusId, deletedAt: null }, select: { id: true, campusId: true, updatedAt: true, studentId: true } })
  if (!c) throw conflict('记录已变更，请刷新后重试')
  return c
}

export async function lockCustomer(tx: Tx, c: { id: number; campusId: number; updatedAt: Date }) {
  const updatedAt = new Date(Math.max(Date.now(), c.updatedAt.getTime() + 1))
  const result = await tx.customer.updateMany({
    where: { id: c.id, campusId: c.campusId, updatedAt: c.updatedAt, deletedAt: null, studentId: null },
    data: { updatedAt },
  })
  if (!result.count) throw conflict('记录已变更，请刷新后重试')
}
