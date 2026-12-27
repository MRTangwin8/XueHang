import { z } from 'zod'
import type { Tx } from './prisma'
import { provider } from './sql'
import { conflict } from './errors'
import { digest } from './version-guard'

function businessContent(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(businessContent)
  if (value instanceof Date || !value || typeof value !== 'object') return value
  const fields = value as Record<string, unknown>
  return Object.fromEntries(Object.keys(fields).sort().filter(k => k !== 'requestId' && k !== 'updatedAt' && !/version$/i.test(k))
    .map(k => [k, businessContent(fields[k])]))
}

/** 前端为一次提交生成的标识（crypto.randomUUID），重试时沿用；不带则不去重 */
export const zRequestId = z.uuid().optional()

/**
 * 同一次提交只生效一次：响应丢失后重试、连点两下都返回第一次的结果。
 * 标识记在 Setting 里，和业务写入同一个事务；必须是事务的第一步（占住这一行，后来者等前一个提交）。
 * 返回第一次写入的记录 id；没有则执行 create。
 */
export async function once(tx: Tx, scope: string, requestId: string | undefined, body: unknown, create: () => Promise<number>): Promise<{ id: number; repeated: boolean }> {
  if (!requestId) return { id: await create(), repeated: false }
  const key = `once.${scope}.${requestId}`
  const hash = digest(businessContent(body))
  // 原生写入占住唯一键；MySQL 用当前读，不能在锁定业务父记录前建立一致性快照。
  let value: string
  if (provider === 'mysql') {
    await tx.$executeRaw`INSERT INTO \`Setting\` (\`key\`, \`value\`) VALUES (${key}, '') ON DUPLICATE KEY UPDATE \`value\` = \`value\``
    const [row] = await tx.$queryRaw<{ value: string }[]>`SELECT \`value\` FROM \`Setting\` WHERE \`key\` = ${key} FOR UPDATE`
    value = row.value
  } else {
    await tx.$executeRaw`INSERT INTO "Setting" ("key", "value") VALUES (${key}, '') ON CONFLICT ("key") DO UPDATE SET "value" = "Setting"."value"`
    value = (await tx.setting.findUniqueOrThrow({ where: { key } })).value
  }
  if (value) {
    const [, saved, original] = value.split(':')
    const id = Number(original)
    if (saved !== hash) throw conflict('上一次提交已经成功，请先核对原记录', { originalId: id })
    return { id, repeated: true }
  }
  const id = await create()
  await tx.setting.update({ where: { key }, data: { value: `${Date.now()}:${hash}:${id}` } })
  return { id, repeated: false }
}

export function cleanOnce(db: Tx, now = Date.now()) {
  return db.setting.deleteMany({ where: { key: { startsWith: 'once.' }, value: { lt: String(now - 7 * 86400000) } } })
}
