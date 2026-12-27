/**
 * 学生自助签到。
 *   - 老师在班课课次上「开启学生签到」（课前 30 分钟到下课后 15 分钟之间），默认开放 5 分钟，可延长，最晚到下课后 15 分钟。
 *   - 口令：每 30 秒滚动的 4 位数字，由随机 secret + 时间步 HMAC 计算，不落库；接受当前和上一步（最长约 60 秒）。二维码带同一口令。
 *   - 学生端提交口令（可带课次 id）。只在本人所在班课、签到开放中的课次里匹配。
 *   - 只对「口令错误」限流：每名学员 10 分钟内最多错 5 次，每个 IP 每分钟最多错 60 次（整班共用学校 Wi-Fi 出口也不会误伤）。
 *   - 已有点名记录（老师点过名或已签到）不改动。超过「迟到分钟数」记为迟到。
 */
import { createHmac, randomBytes } from 'node:crypto'
import { prisma } from '../../lib/prisma'
import { attendanceEligibility, isExpected } from '../../lib/attslots'
import { periods } from '../../lib/membership'
import { AppError } from '../../lib/errors'

export const STEP_MS = 30_000
export const OPEN_MS = 5 * 60_000
export const BEFORE_MS = 30 * 60_000
export const AFTER_MS = 15 * 60_000

export const newSecret = () => randomBytes(16).toString('hex')
export const stepOf = (t: number) => Math.floor(t / STEP_MS)
export function codeAt(secret: string, step: number) {
  const h = createHmac('sha256', secret).update(String(step)).digest()
  return String(h.readUInt32BE(0) % 10000).padStart(4, '0')
}
export const codeMatches = (secret: string, code: string, now: number) => {
  const s = stepOf(now)
  return code === codeAt(secret, s) || code === codeAt(secret, s - 1)
}

/** 能开启签到的时间窗口 */
export const openWindow = (s: { startAt: Date; endAt: Date }) => ({ from: new Date(s.startAt.getTime() - BEFORE_MS), to: new Date(s.endAt.getTime() + AFTER_MS) })

// ---------------- 只记失败次数的限流 ----------------
const fails = new Map<string, number[]>()
export function assertNotBlocked(key: string, max: number, windowMs: number) {
  const now = Date.now()
  const list = (fails.get(key) ?? []).filter((t) => now - t < windowMs)
  fails.set(key, list)
  if (list.length >= max) throw new AppError(429, '口令错误次数太多，请稍后再试，或请老师手动点名', 'TOO_MANY_REQUESTS')
}
export function addFailure(key: string) {
  const list = fails.get(key) ?? []
  list.push(Date.now())
  fails.set(key, list)
}
setInterval(() => {
  const now = Date.now()
  for (const [k, v] of fails) if (!v.some((t) => now - t < 3_600_000)) fails.delete(k)
}, 10 * 60_000).unref()

/** 课次的签到状态（老师端）；open 时附当前口令 */
export async function checkinState(session: { id: number; startAt: Date; endAt: Date; classGroupId: number | null }, now = new Date()) {
  const c = await prisma.sessionCheckin.findUnique({ where: { sessionId: session.id } })
  const open = !!c && !c.closedAt && c.expiresAt > now
  const win = openWindow(session)
  const roster = session.classGroupId ? await periods(prisma, { classGroupIds: [session.classGroupId], excludeDeleted: true }) : []
  const records = await prisma.attendance.findMany({
    where: { sessionId: session.id, studentId: { in: [...new Set(roster.map(r => r.studentId))] } }, select: { studentId: true, status: true, source: true },
  })
  const recorded = new Set(records.map(r => r.studentId))
  const eligible = await attendanceEligibility(prisma, roster.map(r => r.studentId))
  const expected = new Set(roster.filter(r => eligible(r.studentId, session, recorded.has(r.studentId)) && isExpected(recorded.has(r.studentId), r, session)).map(r => r.studentId))
  const step = stepOf(now.getTime())
  return {
    now,
    open,
    openedAt: c?.openedAt ?? null,
    expiresAt: c && !c.closedAt ? c.expiresAt : null,
    code: open ? codeAt(c!.secret, step) : null,
    nextRotateAt: open ? new Date((step + 1) * STEP_MS) : null,
    selfCount: records.filter((r) => r.source === 'SELF').length,
    presentCount: records.filter((r) => r.status === 'PRESENT' || r.status === 'LATE' || r.status === 'EARLY_LEAVE').length,
    recordedCount: records.length,
    total: expected.size,
    canOpen: now >= win.from && now <= win.to,
    windowFrom: win.from,
    windowTo: win.to,
  }
}
