import { prisma, type Tx } from './prisma'
import { withLock } from './lock'
import { stale } from './version-guard'
import { badRequest } from './errors'
import { fmtZoned } from './time'
import { inPeriod } from './attslots'

export { inPeriod, type Period } from './attslots'
export type MembershipSource = 'UPGRADE' | 'MANUAL' | 'IMPORT' | 'INTAKE' | 'REGISTRATION' | 'TRANSFER'
type Change = { classGroupId: number; studentIds: number[]; at?: Date; source: MembershipSource; reason?: string | null; by?: number | null }

export const activeAt = (at: Date) => ({ startAt: { lte: at }, OR: [{ endAt: null }, { endAt: { gt: at } }] })

export async function pendingMembership(db: Tx, studentId: number) {
  const now = new Date()
  const rows = await db.classMembership.findMany({ where: { studentId, classGroup: { deletedAt: null, section: null },
    OR: [{ startAt: { gt: now } }, { endAt: { gt: now } }] },
    select: { startAt: true, endAt: true, classGroup: { select: { name: true, campusId: true, campus: { select: { timezone: true } } } } } })
  return rows.map(p => ({ group: p.classGroup, at: p.startAt > now ? p.startAt : p.endAt! })).sort((a, b) => +a.at - +b.at)[0]
}

// v1.7 的课次详情和计薪直接数当前名单；未发生变动的升级记录保留该口径。
export function countedMember(p: { source: string; startAt: Date; endAt: Date | null }, s: { startAt: Date; endAt: Date }) {
  return p.source === 'UPGRADE' && !p.endAt || inPeriod(p, s)
}

let nextCheck = 0, checkedThrough = 0
let checking: Promise<void> | undefined
export function noteBoundary(at?: Date | null) {
  if (at && +at > Date.now()) nextCheck = Math.min(nextCheck, +at)
}

/** 到 now 为止还没处理的入班 / 离班，以及下一次边界。其他进程的写入最多一分钟可见 */
async function due(db: Tx) {
  const now = new Date(), window = { gt: new Date(checkedThrough), lte: now }
  const rows = await db.classMembership.findMany({ where: { OR: [{ startAt: window }, { endAt: window }] }, select: { classGroupId: true, studentId: true } })
  const start = await db.classMembership.aggregate({ where: { startAt: { gt: now } }, _min: { startAt: true } })
  const end = await db.classMembership.aggregate({ where: { endAt: { gt: now } }, _min: { endAt: true } })
  // 生效时刻都是某地零点，落在整刻钟上：到点必查一次，其他进程刚登记的预约也不会晚
  const quarter = (Math.floor(+now / 900_000) + 1) * 900_000
  return { now, rows, next: Math.min(+now + 60_000, quarter, start._min.startAt?.getTime() ?? Infinity, end._min.endAt?.getTime() ?? Infinity) }
}

// 启动时完整对账；之后仅处理越过的边界。每个请求都会经过这里：没有到期的就不碰排课锁，免得排课忙时全站跟着等。
export async function ensureMembers() {
  while (Date.now() >= nextCheck) {
    checking ??= due(prisma).then(async seen => !seen.rows.length ? seen : withLock('schedule', async tx => {
      const { now, rows, next } = await due(tx)
      const groups = new Map<number, Set<number>>()
      for (const p of rows) {
        if (!groups.has(p.classGroupId)) groups.set(p.classGroupId, new Set())
        groups.get(p.classGroupId)!.add(p.studentId)
      }
      for (const [id, set] of groups) {
        const ids = [...set]
        for (let i = 0; i < ids.length; i += 500) await refreshMembers(tx, id, ids.slice(i, i + 500), now)
      }
      return { now, next }
    })).then(({ now, next }) => { checkedThrough = +now; nextCheck = next }).finally(() => { checking = undefined })
    await checking
  }
}

export function periods(db: Tx, { classGroupIds, studentIds, from, to, excludeDeleted }: { classGroupIds?: number[]; studentIds?: number[]; from?: Date; to?: Date; excludeDeleted?: boolean }) {
  return db.classMembership.findMany({ where: {
    classGroupId: classGroupIds && { in: classGroupIds }, studentId: studentIds && { in: studentIds },
    student: excludeDeleted ? { deletedAt: null } : undefined,
    startAt: to && { lt: to }, OR: from && [{ endAt: null }, { endAt: { gt: from } }],
  }, orderBy: { startAt: 'asc' } })
}

// 所有写入口最外层先 withLock('schedule')，与排课、选课共用锁行；这里仅用传入的 tx，不再取锁。
export async function refreshMembers(tx: Tx, classGroupId: number, studentIds: number[], now = new Date()) {
  if (!studentIds.length) return
  const where = { classGroupId, studentId: { in: studentIds } }
  const rows = await tx.classMembership.findMany({ where: { ...where, ...activeAt(now) } })
  await tx.classGroupStudent.deleteMany({ where })
  if (rows.length) await tx.classGroupStudent.createMany({ data: rows.map(p => ({ classGroupId, studentId: p.studentId, joinedAt: p.startAt })) })
}

export async function joinClass(tx: Tx, c: Change): Promise<number[]> {
  const { classGroupId, studentIds, at = new Date() } = c
  const taken = new Set((await periods(tx, { classGroupIds: [classGroupId], studentIds, from: at })).map(p => p.studentId))
  const ids = [...new Set(studentIds)].filter(id => !taken.has(id))
  noteBoundary(at)
  if (ids.length) await tx.classMembership.createMany({ data: ids.map(studentId => ({ classGroupId, studentId, startAt: at, source: c.source, createdById: c.by, reason: c.reason })) })
  await refreshMembers(tx, classGroupId, ids)
  return ids
}

export async function assertDeparture(tx: Tx, classGroupId: number, rows: { studentId: number; startAt: Date }[], at: Date) {
  const zero = rows.filter(p => p.startAt >= at)
  if (zero.length) {
    const { campus } = await tx.classGroup.findUniqueOrThrow({ where: { id: classGroupId }, select: { campus: { select: { timezone: true } } } })
    const date = (d: Date) => fmtZoned(d, 'YYYY-MM-DD', campus.timezone)
    const marked = await tx.attendance.findMany({ where: { studentId: { in: zero.map(p => p.studentId) }, session: { classGroupId, endAt: { gt: at } } }, select: { studentId: true } })
    const recorded = new Set(marked.map(m => m.studentId))
    const invalid = zero.find(p => date(p.startAt) > date(at) || recorded.has(p.studentId))
    if (invalid) {
      const s = await tx.student.findUniqueOrThrow({ where: { id: invalid.studentId }, select: { name: true, studentNo: true } })
      throw badRequest(`${s.studentNo} ${s.name}：本次入班日为 ${date(invalid.startAt)}，不能提前离班或删除已有点名的期间，请在学员档案更正在班期间`, { studentIds: [invalid.studentId] })
    }
  }
}

export async function leaveClass(tx: Tx, c: Change): Promise<number[]> {
  const { classGroupId, studentIds, at = new Date() } = c
  const rows = (await periods(tx, { classGroupIds: [classGroupId], studentIds, from: at })).filter(p => !p.endAt)
  await assertDeparture(tx, classGroupId, rows, at)
  noteBoundary(at)
  const remove = rows.filter(p => p.startAt >= at).map(p => p.id)
  if (remove.length) await tx.classMembership.deleteMany({ where: { id: { in: remove } } })
  await tx.classMembership.updateMany({ where: { id: { in: rows.filter(p => p.startAt < at).map(p => p.id) } }, data: { endAt: at, endedById: c.by, reason: c.reason } })
  const ids = rows.map(p => p.studentId)
  await refreshMembers(tx, classGroupId, ids)
  return ids
}

export async function transfer(tx: Tx, c: Omit<Change, 'source'> & { targetId: number }) {
  const change = { ...c, at: c.at ?? new Date(), source: 'TRANSFER' as const }
  const ids = await leaveClass(tx, { ...change, reason: undefined })
  if (c.targetId === c.classGroupId || ids.length !== new Set(c.studentIds).size ||
    (await joinClass(tx, { ...change, classGroupId: c.targetId })).length !== ids.length) throw stale()
  // 两端均可撤销；明确关联两条期间，不能靠同一天的离班记录猜配对。
  if (change.at > new Date()) {
    const rows = await periods(tx, { classGroupIds: [c.classGroupId, c.targetId], studentIds: ids })
    const outgoing = new Map(rows.filter(p => p.classGroupId === c.classGroupId && p.endAt && +p.endAt === +change.at).map(p => [p.studentId, p]))
    const incoming = new Map(rows.filter(p => p.classGroupId === c.targetId && +p.startAt === +change.at).map(p => [p.studentId, p]))
    const log = []
    for (const studentId of ids) {
      const from = outgoing.get(studentId), to = incoming.get(studentId)
      if (!from || !to) throw stale()
      for (const [p, other] of [[from, to], [to, from]] as const) log.push({ entity: 'ClassTransfer', action: 'transfer', userId: c.by,
        entityId: String(p.id), detail: JSON.stringify({ other: other.id, at: change.at, version: other.updatedAt }) })
    }
    await tx.operationLog.createMany({ data: log })
  }
  return ids
}

// 旧版写入的名单没有期间；已有离班或预约记录的不能重新入班。每批最多 400 对。
export async function backfillMembers(tx: Tx, rows: { classGroupId: number; studentId: number; joinedAt: Date }[]) {
  const existing = await tx.classMembership.findMany({ where: { OR: rows.map(({ classGroupId, studentId }) => ({ classGroupId, studentId })) }, select: { classGroupId: true, studentId: true } })
  const keys = new Set(existing.map(p => `${p.classGroupId}:${p.studentId}`))
  const data = rows.filter(p => !keys.has(`${p.classGroupId}:${p.studentId}`)).map(({ joinedAt, ...p }) => ({ ...p, startAt: joinedAt, source: 'UPGRADE' }))
  if (data.length) await tx.classMembership.createMany({ data })
}

export async function syncMembers(at?: Date): Promise<void> {
  checkedThrough = await withLock('schedule', async tx => {
    const now = at ?? new Date()
    const current = await tx.classGroupStudent.findMany({ select: { classGroupId: true, studentId: true, joinedAt: true } })
    const key = (p: { classGroupId: number; studentId: number }) => `${p.classGroupId}:${p.studentId}`
    const old = new Map(current.map(p => [key(p), p]))
    const changed = new Map<number, number[]>()
    function mark(p: { classGroupId: number; studentId: number }) {
      if (!changed.has(p.classGroupId)) changed.set(p.classGroupId, [])
      changed.get(p.classGroupId)!.push(p.studentId)
    }
    for (const p of await tx.classMembership.findMany({ where: activeAt(now), select: { classGroupId: true, studentId: true, startAt: true } })) {
      if (old.get(key(p))?.joinedAt.getTime() !== +p.startAt) mark(p)
      old.delete(key(p))
    }
    const unmatched = [...old.values()]
    for (let i = 0; i < unmatched.length; i += 400) await backfillMembers(tx, unmatched.slice(i, i + 400))
    for (const p of unmatched) mark(p)
    for (const [id, ids] of changed) for (let i = 0; i < ids.length; i += 500) await refreshMembers(tx, id, ids.slice(i, i + 500), now)
    return +now
  })
  nextCheck = 0
}

export async function studentClasses(db: Tx, studentId: number) {
  return (await periods(db, { studentIds: [studentId] })).map(p => ({
    kind: 'CLASS', classGroupId: p.classGroupId, classGroup: { deletedAt: null },
    endAt: { gt: p.startAt }, startAt: { lt: p.endAt ?? undefined },
  }))
}
