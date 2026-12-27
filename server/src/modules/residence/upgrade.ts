import { prisma, type Tx } from '../../lib/prisma'
import { RULES } from '../../dict'
import { fmtZoned } from '../../lib/time'
import { legacyEvent } from '../guardian/service'
import { dateOnly, offsetMonth, remaining } from '../learning/residence'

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

export async function migrateGuardianEvents(now = new Date()) {
  await once('migrated.guardianEvents.v1', async tx => {
    // 旧版先建提醒或指导案件，再签发链接；无法确认投递结果的旧事件也不补发。
    const skipped = new Set<string>()
    const events = new Map<number, { key: string; at: Date }[]>()
    function remember(id: number, key: string, at: Date) {
      skipped.add(legacyEvent(id, key))
      if (!events.has(id)) events.set(id, [])
      events.get(id)!.push({ key, at })
    }
    for (const r of await tx.residenceReminder.findMany({ where: { kind: 'RESIDENCE', threshold: 60 } })) {
      remember(r.studentId, 'expiry:' + dateOnly(r.expiresAt), r.createdAt)
    }
    for (const c of await tx.residenceCase.findMany({ where: { heldAt: null }, select: { studentId: true, month: true, createdAt: true } })) {
      remember(c.studentId, 'low:' + c.month, c.createdAt)
    }
    const profiles = await tx.residenceInfo.findMany({ where: { expiresAt: { not: null } }, select: {
      studentId: true, expiresAt: true, student: { select: { campus: { select: { timezone: true } } } }
    } })
    for (const r of profiles) {
      const days = remaining(r.expiresAt, now, r.student.campus.timezone)!
      if (days >= 0 && days <= 60) skipped.add(legacyEvent(r.studentId, 'expiry:' + dateOnly(r.expiresAt)))
    }
    if (skipped.size) await tx.setting.createMany({ data: [...skipped].map(key => ({ key, value: '1' })) })

    const links = await tx.guardianLink.findMany({ where: { month: null, OR: [{ revokedAt: null }, { viewCount: { gt: 0 } }] }, select: {
      id: true, contactId: true, createdAt: true, contact: { select: { studentId: true, student: { select: { campus: { select: { timezone: true } } } } } }
    } })
    const byId = new Map(links.map(link => [String(link.id), link]))
    if (!links.length) return
    const logs = await tx.operationLog.findMany({ where: { entity: 'GuardianLink', action: 'issue' }, select: { entityId: true, detail: true }, orderBy: { id: 'desc' } })
    for (const log of logs) {
      const link = byId.get(log.entityId ?? '')
      if (!link || !log.detail) continue
      let detail
      try { detail = JSON.parse(log.detail) } catch { continue }
      if (detail?.contactId !== link.contactId || !['low', 'expiry'].includes(detail.kind)) continue
      const tz = link.contact.student.campus.timezone, at = link.createdAt
      const matches = events.get(link.contact.studentId)?.filter(e => e.at <= at && +at - +e.at < 86400000 &&
        (detail.kind === 'low' ? e.key === 'low:' + offsetMonth(fmtZoned(at, 'YYYY-MM', tz), -1) : e.key.startsWith('expiry:')))
      if (matches?.length !== 1) continue
      const month = matches[0]!.key
      if (!await tx.guardianLink.count({ where: { contactId: link.contactId, month } })) {
        await tx.guardianLink.updateMany({ where: { id: link.id, month: null }, data: { month } })
      }
    }
  })
}

export async function upgrade() {
  await migrateGuardianEvents()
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
