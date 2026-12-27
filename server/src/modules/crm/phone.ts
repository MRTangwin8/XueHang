import type { Prisma } from '../../generated/prisma/client'
import type { Tx } from '../../lib/prisma'

export function phoneKey(phone: string) {
  return phone.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\s()‐‑‒–—―−ー-]/g, '').replace(/^\+810?/, '0').replace(/^\+/, '')
}

// 旧号码的末四位也可能混用全半角、夹有分隔符。按数字缩小范围，分批精确比对后再限条数。
export async function phoneMatches(tx: Tx, phone: string, scope: Prisma.CustomerWhereInput, order: 'asc' | 'desc', limit: number) {
  const key = phoneKey(phone)
  const digits = [...new Set(key.match(/\d/g)?.slice(-4))]
  if (!digits.length) return { phone }
  const filters = digits.map(d => ({ OR: [{ phone: { contains: d } }, { phone: { contains: String.fromCharCode(d.charCodeAt(0) + 0xfee0) } }] }))
  const ids: number[] = []
  let after: number | undefined
  while (ids.length < limit) {
    const rows: { id: number; phone: string | null }[] = await tx.customer.findMany({
      where: { AND: [scope, ...filters], id: after === undefined ? undefined : order === 'asc' ? { gt: after } : { lt: after } },
      select: { id: true, phone: true }, take: 100, orderBy: { id: order },
    })
    for (const row of rows) if (row.phone && phoneKey(row.phone) === key) ids.push(row.id)
    if (rows.length < 100) break
    after = rows[rows.length - 1].id
  }
  return { id: { in: ids.slice(0, limit) } }
}

export async function customerSearch(tx: Tx, text: string, scope: Prisma.CustomerWhereInput) {
  const contains = text
  const OR: Prisma.CustomerWhereInput[] = [{ name: { contains } }, { phone: { contains } }, { wechat: { contains } }, { qq: { contains } }, { email: { contains } }]
  if (/^\d{7,}$/.test(phoneKey(text))) OR.push(await phoneMatches(tx, text, scope, 'desc', Infinity))
  return { OR }
}
