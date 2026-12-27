import { withLock } from './lock'
import { backfillMembers } from './membership'
import type { Tx } from './prisma'

async function backfill(tx: Tx) {
  let after: { classGroupId: number; studentId: number } | undefined
  for (;;) {
    const rows: { classGroupId: number; studentId: number; joinedAt: Date }[] = await tx.classGroupStudent.findMany({
      ...(after && { cursor: { classGroupId_studentId: after }, skip: 1 }),
      orderBy: [{ classGroupId: 'asc' }, { studentId: 'asc' }], take: 400,
    })
    if (!rows.length) break
    // 安装向导可能已经写入带期间的演示数据。
    await backfillMembers(tx, rows)
    const { classGroupId, studentId } = rows.at(-1)!
    after = { classGroupId, studentId }
  }
}

export async function runUpgrades() {
  for (const [number, step] of [[1, backfill]] as const) {
    const key = `upgrade.${number}`
    try {
      await withLock('schedule', async tx => {
        if (await tx.setting.findUnique({ where: { key } })) return
        await step(tx)
        await tx.setting.create({ data: { key, value: new Date().toISOString() } })
      }, { timeout: 600_000 })
    } catch (err) {
      console.error(`数据升级第 ${number} 步失败，已回滚，停止启动`, err)
      throw err
    }
  }
}
