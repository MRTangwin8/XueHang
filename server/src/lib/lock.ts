import { prisma, type Tx } from './prisma'
import { AppError } from './errors'

/** 需要「先查后写」保持一致的业务：同一把锁内的写入依次执行 */
export type LockName = 'schedule' | 'wage' | 'setting' | 'campus' | 'interview' | 'grade'
const ready = new Set<LockName>()
const queue = new Map<LockName, Promise<unknown>>()

const code = (err: unknown) => (err as { code?: string }).code
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * 在事务里依次执行：先更新锁行再查询，因此后来者一定能看到前一个已提交的结果。
 * 锁行必须用 updateMany：MySQL 上 update 会先发一条 SELECT，可重复读快照就停在拿到锁之前。
 * 同一进程内先排队，锁行负责多个进程之间的互斥。
 * 同一事务内不要嵌套调用；不同的锁也不要互相嵌套，避免死锁。
 * Serializable 下写冲突会自动重试，fn 不要修改事务以外的状态。
 */
export function withLock<T>(name: LockName, fn: (tx: Tx) => Promise<T>, opts: { timeout?: number; isolationLevel?: 'Serializable' } = {}): Promise<T> {
  const result = (queue.get(name) ?? Promise.resolve()).then(() => locked(name, fn, opts))
  queue.set(name, result.catch(() => undefined))
  return result
}

async function locked<T>(name: LockName, fn: (tx: Tx) => Promise<T>, opts: { timeout?: number; isolationLevel?: 'Serializable' }): Promise<T> {
  const key = `lock.${name}`
  if (!ready.has(name)) {
    await prisma.setting.upsert({ where: { key }, create: { key, value: '0' }, update: {} }).catch((err) => {
      if (code(err) !== 'P2002') throw err // 另一个进程刚好先建了
    })
    ready.add(name)
  }
  for (let i = 0; ; i++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const row = await tx.setting.updateMany({ where: { key }, data: { value: String(Date.now()) } })
        if (!row.count) {
          ready.delete(name)
          throw new Error(`锁 ${key} 不存在`)
        }
        return fn(tx)
      }, { timeout: 30_000, maxWait: 15_000, ...opts })
    } catch (err) {
      // PostgreSQL 的 Serializable 事务等到别的进程放锁后会报写冲突，须整个重来
      if (err instanceof AppError || code(err) !== 'P2034' || !opts.isolationLevel || i === 5) throw err
      await wait(20 * 2 ** i + Math.random() * 20)
    }
  }
}
