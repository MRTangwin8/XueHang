import { prisma, type Tx } from './prisma'

/** 仍由工资设置维护；使用校区当地日历日，不转换为 UTC。 */
export async function holidays(tx: Tx = prisma): Promise<Set<string>> {
  const row = await tx.setting.findUnique({ where: { key: 'wage' } })
  const dates = row && JSON.parse(row.value).holidays
  return new Set(Array.isArray(dates) ? dates : [])
}
