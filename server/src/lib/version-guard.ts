import { createHash } from 'node:crypto'
import { z } from 'zod'
import { conflict } from './errors'

/** 打开表单时拿到的 updatedAt，保存时原样带回。不带则不检查（兼容旧页面） */
export const zVersion = z.iso.datetime().optional()

export const stale = () => conflict('记录已变化，请刷新后重试')

/**
 * 旧表单保护：事务里的第一条语句，认领页面上看到的那个版本。
 * claim 是带 updatedAt 条件的 updateMany，例如
 *   await claimVersion(version, updatedAt => tx.student.updateMany({ where: { id, updatedAt }, data: { updatedAt: new Date() } }))
 */
export async function claimVersion(version: string | undefined, claim: (updatedAt: Date) => Promise<{ count: number }>) {
  if (version && !(await claim(new Date(version))).count) throw stale()
}

/** 没有 updatedAt 的配置（Setting 的 JSON）：用内容摘要当版本，在 withLock('setting') 里比较 */
export const digest = (value: unknown) => createHash('sha1').update(JSON.stringify(value ?? null)).digest('hex').slice(0, 16)
