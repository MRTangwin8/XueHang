import { prisma, type Tx } from '../../lib/prisma'
import { RULES } from '../../dict'

async function once(key: string, work: (tx: Tx) => Promise<void>) {
  // 唯一键只在事务提交后生效，失败回滚时下一实例仍能接手。
  let claimed = false
  try {
    await prisma.$transaction(async tx => {
      await tx.setting.create({ data: { key, value: new Date().toISOString() } })
      claimed = true
      await work(tx)
    }, { timeout: 60000, maxWait: 60000 })
  } catch (e) {
    if (!claimed && (e as { code?: string }).code === 'P2002') return
    throw e
  }
}

export async function migrateVisa() {
  // 手工建档抢先写入时，整笔回滚后重新过滤，连已有记录的 updatedAt 也不修改。
  // PostgreSQL 的唯一键冲突会中止当前事务，不能在事务内捕获后继续写入。
  for (let retry = 0; ; retry++) {
    try {
      return await once('migrated.residence.v1', async tx => {
        const rows = await tx.student.findMany({ where: { visaStatus: { not: null }, residence: null }, select: { id: true, visaStatus: true } })
        const data = rows.filter(s => s.visaStatus?.trim()).map(s => ({ studentId: s.id, status: s.visaStatus!.trim() }))
        if (data.length) await tx.residenceInfo.createMany({ data })
      })
    } catch (e) {
      if (retry >= 3 || (e as { code?: string }).code !== 'P2002') throw e
    }
  }
}

export async function upgrade() {
  await once('migrated.residencePerms.v1', async tx => {
    const roles = await tx.role.findMany({ where: { readOnly: false }, include: { permissions: true } })
    for (const role of roles) {
      const codes = new Set(role.permissions.map(p => p.code))
      if (!codes.has('*') && !(codes.has('student.all') && codes.has('student.edit') && codes.has('attendance.manage'))) continue
      for (const code of ['residence.view', 'residence.manage']) {
        if (!codes.has(code)) await tx.rolePermission.create({ data: { roleId: role.id, code } })
      }
    }
  })
  if (RULES.residenceEnabled) await migrateVisa()
}
