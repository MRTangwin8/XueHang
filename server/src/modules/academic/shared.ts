import { z } from 'zod'
import { prisma, type Tx } from '../../lib/prisma'
import { forbidden } from '../../lib/errors'
import { assertCampus, campusLimit, perm, type StaffPrincipal } from '../../plugins/auth'
import { zHHmm } from '../schedule/service'

export const manage = { preHandler: perm('academic.manage') }
export const view = { preHandler: perm('academic.manage', 'schedule.view', 'schedule.own') }
export const label = { id: true, name: true } as const
export const campusInfo = { ...label, timezone: true } as const
export const periodList = z.array(z.object({
  no: z.number().int(), start: z.string().regex(zHHmm), end: z.string().regex(zHHmm),
})).max(10).refine(rows => rows.every((p, i) => p.no === i + 1 && p.end > p.start && (!i || rows[i - 1].end <= p.start)),
  '节次须从 1 连续编号，且时间依次递增、互不重叠')
export type Period = z.infer<typeof periodList>[number]
export interface Slot { id: string; weekday: number; period: number; roomId: number }
export const slotsOf = (json: string): Slot[] => JSON.parse(json)

export function scope(me: StaffPrincipal, campusId?: number) {
  if (campusId) {
    assertCampus(me, campusId)
    return { campusId }
  }
  const limit = campusLimit(me)
  return limit ? { campusId: { in: limit } } : {}
}

export async function termFor(tx: Tx, id: number, me: StaffPrincipal | number) {
  const term = await tx.academicTerm.findFirst({
    where: { id, deletedAt: null, campus: { deletedAt: null }, ...(typeof me === 'number' ? { campusId: me } : scope(me)) },
    include: { campus: { select: campusInfo } },
  })
  if (!term) throw forbidden()
  return term
}

export async function setting<T>(tx: Tx, key: string, fallback: T): Promise<T> {
  const row = await tx.setting.findUnique({ where: { key } })
  return row ? JSON.parse(row.value) : fallback
}
export async function saveSetting(tx: Tx, key: string, data: object) {
  const value = JSON.stringify(data)
  await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } })
}
export const periods = (tx: Tx) => setting<Record<number, Period[]>>(tx, 'academic.periods', {})
export async function config(tx: Tx) {
  return { categories: ['必修', '选修', '自由'], ...await setting(tx, 'academic.config', {}) }
}

// 科目代码、先修图、节次设置和课次幂等键都要在同一事务内查验和写入。
export function atomic<T>(fn: (tx: Tx) => Promise<T>) {
  return prisma.$transaction(fn, { isolationLevel: 'Serializable', timeout: 30000 })
}
