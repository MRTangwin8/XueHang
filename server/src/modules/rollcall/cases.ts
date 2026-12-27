import { RULES } from '../../dict'
import { prisma, type Tx } from '../../lib/prisma'
import { attendance, type Monthly } from '../learning/residence'

export const autoClosed = '补点后不再符合低出席条件，系统自动关闭'
export const periodKey = (id: number) => `residence.period.${id}`
export const escalationKey = (id: number) => `residence.escalated.${id}`
export const failedKey = (id: number) => `residence.failed.${id}.`
export const week = 7 * 86400000
export function retryWindow(c: { status: string; releasedAt: Date | null; heldAt: Date | null }, now: Date) {
  return c.releasedAt ? +now - +c.releasedAt < week : c.status === 'OPEN' && !c.heldAt
}
type Learner = { id: number; enrolledAt: Date | null }

export async function markers(keys: string[]) {
  const result = new Map<string, string>()
  for (let i = 0; i < keys.length; i += 500) {
    for (const r of await prisma.setting.findMany({ where: { key: { in: keys.slice(i, i + 500) } } })) result.set(r.key, r.value)
  }
  return result
}

export async function caseRows(db: Tx, s: Learner, tz: string, month: string, now: Date, id?: number) {
  const saved = id && await db.setting.findUnique({ where: { key: periodKey(id) } })
  const count = saved ? Number(saved.value) : RULES.residenceLowMonths
  return (await attendance([s], tz, month, count, now, db)).get(s.id)!
}

export async function batchRows(students: Learner[], tz: string, month: string, count: number, now: Date) {
  const result = new Map<number, Monthly[]>()
  for (let i = 0; i < students.length; i += 250) {
    const rows = await attendance(students.slice(i, i + 250), tz, month, count, now)
    for (const [id, values] of rows) result.set(id, values)
  }
  return result
}

export function decision(rows: Monthly[]) {
  if (rows.some(r => r.rate != null && r.rate >= RULES.residenceThreshold)) return 'met'
  if (rows.some(r => r.rate == null)) return 'unknown'
  return rows.some(r => r.missing) ? 'hold' : 'low'
}
