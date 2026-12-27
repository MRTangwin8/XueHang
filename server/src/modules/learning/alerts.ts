/**
 * 学员预警：连续缺席 / 作业逾期 / 出勤率低。
 *
 * 计算（computeAlerts）：后台每小时全量一次；点名、学生签到、交作业、免交 / 延期之后，对受影响的学员延迟几秒重算一次（recomputeLater）。
 * 批量查询 + 内存计算，每批 400 名学员，只写有变化的记录。
 *
 * 生命周期（同一学员同一类型最多一条未解除的记录）：
 *   - 条件成立且没有未解除记录 → 新建，提醒担当老师。
 *   - 未知悉：出现新的触发项（新的缺席课次 / 逾期作业）→ 更新详情，距上次提醒满 24 小时再提醒。
 *   - 已知悉：snoozeUntil（7 天）之前不提醒；之后只有出现「知悉后新增、且还没提醒过」的触发项才提醒一次。
 *   - 触发项减少（补交、改为请假、免交）只更新详情，不提醒；条件不再成立 → 写 resolvedAt（自动解除）。
 *   - 担当老师换人：未静默的预警给新担当提醒一次。没有担当老师的只在列表里显示。
 *   - 同一位老师一轮里的所有提醒合并成一条通知。
 */
import { prisma } from '../../lib/prisma'
import { notifyUser } from '../../lib/notify'
import { RULES } from '../../dict'
import { groupPeriods, ATTENDED_STATUSES, isExpected } from '../../lib/attslots'

export const ALERT_KINDS = ['ABSENCE', 'HOMEWORK', 'LOW_RATE'] as const
export type AlertKind = (typeof ALERT_KINDS)[number]
export const SNOOZE_DAYS = 7
const DAY = 86_400_000
const BATCH = 400

export interface AbsenceDetail { classes: { classGroupId: number; name: string; dates: string[] }[] }
export interface HomeworkDetail { items: { id: number; title: string; dueAt: string }[] }
export interface LowRateDetail { rate: number; attended: number; recorded: number; unrecorded: number }

interface Found { kind: AlertKind; itemIds: number[]; detail: AbsenceDetail | HomeworkDetail | LowRateDetail }

const parseIds = (s: string | null | undefined): number[] => {
  try {
    const v = JSON.parse(s || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'number') : []
  } catch {
    return []
  }
}
const sameIds = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i])

let lastRun: Date | null = null
export const alertsLastRun = () => lastRun

/** 计算一批学员当前成立的预警 */
async function evaluate(studentIds: number[], now: Date): Promise<Map<number, Found[]>> {
  const since = new Date(now.getTime() - RULES.alertWindowDays * DAY)
  const out = new Map<number, Found[]>()
  const push = (sid: number, f: Found) => (out.get(sid) ?? out.set(sid, []).get(sid)!).push(f)

  // ---- 出勤：现名单 + 窗口内有点名记录的课次 ----
  const links = await prisma.classMembership.findMany({
    where: { studentId: { in: studentIds }, classGroup: { deletedAt: null } },
    select: { studentId: true, classGroupId: true, startAt: true, endAt: true },
  })
  const atts = await prisma.attendance.findMany({
    where: { studentId: { in: studentIds }, session: { kind: 'CLASS', status: { not: 'CANCELLED' }, startAt: { gte: since, lte: now } } },
    select: { studentId: true, sessionId: true, status: true },
  })
  const groupIds = [...new Set(links.map((l) => l.classGroupId))]
  const sessions = await prisma.session.findMany({
    where: {
      kind: 'CLASS', status: { not: 'CANCELLED' }, startAt: { gte: since, lte: now },
      OR: [{ classGroupId: { in: groupIds } }, { id: { in: [...new Set(atts.map((a) => a.sessionId))] } }],
    },
    select: { id: true, classGroupId: true, startAt: true, endAt: true, classGroup: { select: { name: true } } },
    orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
  })
  const attMap = new Map(atts.map((a) => [`${a.sessionId}:${a.studentId}`, a.status]))
  const linkMap = groupPeriods(links, l => `${l.classGroupId}:${l.studentId}`)
  const hasAtt = new Set(atts.map((a) => `${a.studentId}:${a.sessionId}`))

  for (const sid of studentIds) {
    // 这名学员应出席的课次（新 → 旧）
    const mine = sessions.filter((s) => s.classGroupId != null && isExpected(hasAtt.has(`${sid}:${s.id}`), linkMap.get(`${s.classGroupId}:${sid}`), s))
    // 连续缺席：同一班课，按上课时间从新到旧，请假 / 未点名跳过，出勤 / 迟到 / 早退打断
    const byClass = new Map<number, typeof mine>()
    for (const s of mine) (byClass.get(s.classGroupId!) ?? byClass.set(s.classGroupId!, []).get(s.classGroupId!)!).push(s)
    const absClasses: AbsenceDetail['classes'] = []
    const absIds: number[] = []
    for (const [cg, list] of byClass) {
      const streak: typeof list = []
      for (const s of list) {
        const st = attMap.get(`${s.id}:${sid}`)
        if (!st || st === 'LEAVE') continue
        if (st === 'ABSENT') streak.push(s)
        else break
      }
      if (streak.length >= RULES.alertAbsenceStreak) {
        absClasses.push({ classGroupId: cg, name: streak[0].classGroup?.name ?? '', dates: streak.map((s) => s.startAt.toISOString()) })
        absIds.push(...streak.map((s) => s.id))
      }
    }
    if (absClasses.length) push(sid, { kind: 'ABSENCE', itemIds: absIds.sort((a, b) => a - b), detail: { classes: absClasses } })

    // 低出勤预警：请假不计入样本，未点名单独显示
    if (RULES.alertLowRate > 0) {
      let recorded = 0, attended = 0, unrecorded = 0
      const missed: number[] = []
      for (const s of mine) {
        const st = attMap.get(`${s.id}:${sid}`)
        if (!st) { unrecorded++; continue }
        if (st === 'LEAVE') continue
        recorded++
        if (ATTENDED_STATUSES.has(st)) attended++
        else missed.push(s.id)
      }
      if (recorded >= RULES.alertLowRateMin) {
        const rate = Math.round((attended / recorded) * 1000) / 10
        if (rate < RULES.alertLowRate) push(sid, { kind: 'LOW_RATE', itemIds: missed.sort((a, b) => a - b), detail: { rate, attended, recorded, unrecorded } })
      }
    }
  }

  // ---- 作业逾期：已发布 / 已结束、在应交名单、未免交、实际截止（个人延期优先）在窗口内且已过、一次都没交 ----
  const targets = await prisma.assignmentTarget.findMany({
    where: {
      studentId: { in: studentIds }, exempt: false,
      assignment: { deletedAt: null, status: { in: ['PUBLISHED', 'CLOSED'] } },
      OR: [{ dueAt: { gte: since, lt: now } }, { dueAt: null, assignment: { dueAt: { gte: since, lt: now } } }],
    },
    select: { studentId: true, assignmentId: true, dueAt: true, assignment: { select: { title: true, dueAt: true } } },
  })
  if (targets.length) {
    const subs = await prisma.submission.findMany({
      where: { studentId: { in: studentIds }, assignmentId: { in: [...new Set(targets.map((t) => t.assignmentId))] } },
      select: { studentId: true, assignmentId: true },
      distinct: ['studentId', 'assignmentId'],
    })
    const done = new Set(subs.map((s) => `${s.studentId}:${s.assignmentId}`))
    const per = new Map<number, HomeworkDetail['items']>()
    for (const t of targets) {
      if (done.has(`${t.studentId}:${t.assignmentId}`)) continue
      const due = t.dueAt ?? t.assignment.dueAt
      ;(per.get(t.studentId) ?? per.set(t.studentId, []).get(t.studentId)!).push({ id: t.assignmentId, title: t.assignment.title, dueAt: due.toISOString() })
    }
    for (const [sid, items] of per) {
      if (items.length < RULES.alertOverdueCount) continue
      items.sort((a, b) => a.dueAt.localeCompare(b.dueAt))
      push(sid, { kind: 'HOMEWORK', itemIds: items.map((i) => i.id).sort((a, b) => a - b), detail: { items } })
    }
  }
  return out
}

interface Notice { studentName: string; kind: AlertKind }

/**
 * 计算并同步预警。studentIds 为空 = 全部在读学员。
 * 返回本轮的统计，便于测试与日志。
 */
let chain: Promise<unknown> = Promise.resolve()
export function computeAlerts(opts: { studentIds?: number[]; now?: Date } = {}) {
  // 同一进程里串行执行（每小时全量和事件触发的重算不会同时写同一条预警）
  const run = chain.then(() => computeAlertsNow(opts))
  chain = run.catch(() => undefined)
  return run
}

async function computeAlertsNow(opts: { studentIds?: number[]; now?: Date }) {
  const now = opts.now ?? new Date()
  const stats = { students: 0, created: 0, updated: 0, resolved: 0, notified: 0 }
  if (!RULES.alertEnabled) {
    // 关闭后解除全部未解除的预警（重新开启时重新计算）
    const r = await prisma.studentAlert.updateMany({ where: { resolvedAt: null, ...(opts.studentIds ? { studentId: { in: opts.studentIds } } : {}) }, data: { resolvedAt: now } })
    stats.resolved = r.count
    lastRun = now
    return stats
  }
  const notices = new Map<number, Notice[]>() // 老师 → 提醒
  let cursor = 0
  for (;;) {
    const students = await prisma.student.findMany({
      where: { deletedAt: null, ...(opts.studentIds ? { id: { in: opts.studentIds } } : { id: { gt: cursor } }) },
      select: { id: true, name: true, status: true, mainTeacherId: true },
      orderBy: { id: 'asc' },
      take: opts.studentIds ? undefined : BATCH,
    })
    if (!students.length) break
    stats.students += students.length
    const enrolled = students.filter((s) => s.status === 'ENROLLED')
    const found = enrolled.length ? await evaluate(enrolled.map((s) => s.id), now) : new Map<number, Found[]>()
    const active = await prisma.studentAlert.findMany({ where: { studentId: { in: students.map((s) => s.id) }, resolvedAt: null } })
    const activeMap = new Map(active.map((a) => [`${a.studentId}:${a.kind}`, a]))
    const byId = new Map(students.map((s) => [s.id, s]))

    for (const st of students) {
      for (const f of found.get(st.id) ?? []) {
        const key = `${st.id}:${f.kind}`
        const cur = activeMap.get(key)
        activeMap.delete(key)
        const detail = JSON.stringify(f.detail)
        const teacher = st.mainTeacherId
        if (!cur) {
          const notify = teacher != null
          await prisma.studentAlert.create({
            data: {
              studentId: st.id, kind: f.kind, itemIds: JSON.stringify(f.itemIds), detail, firstAt: now,
              ...(notify ? { notifiedIds: JSON.stringify(f.itemIds), notifiedAt: now, notifiedUserId: teacher } : {}),
            },
          })
          stats.created++
          if (notify) (notices.get(teacher) ?? notices.set(teacher, []).get(teacher)!).push({ studentName: st.name, kind: f.kind })
          continue
        }
        const snoozed = !!cur.snoozeUntil && cur.snoozeUntil > now
        const notified = parseIds(cur.notifiedIds)
        const base = cur.ackAt ? new Set([...parseIds(cur.ackIds), ...notified.filter(() => !!cur.notifiedAt && cur.notifiedAt > cur.ackAt!)]) : new Set(notified)
        const fresh = f.itemIds.filter((id) => !base.has(id))
        let notify = false
        if (teacher != null && !snoozed) {
          if (cur.notifiedUserId !== teacher) notify = true // 换了担当老师
          // 每天最多一次；知悉之后的第一次不受限
          else if (fresh.length) notify = !cur.notifiedAt || (!!cur.ackAt && cur.notifiedAt <= cur.ackAt) || now.getTime() - cur.notifiedAt.getTime() >= DAY
        }
        const changed = !sameIds(parseIds(cur.itemIds), f.itemIds) || cur.detail !== detail
        if (!changed && !notify) continue
        await prisma.studentAlert.update({
          where: { id: cur.id },
          data: {
            itemIds: JSON.stringify(f.itemIds), detail,
            ...(notify ? { notifiedIds: JSON.stringify(f.itemIds), notifiedAt: now, notifiedUserId: teacher } : {}),
          },
        })
        stats.updated++
        if (notify && teacher != null) (notices.get(teacher) ?? notices.set(teacher, []).get(teacher)!).push({ studentName: byId.get(st.id)!.name, kind: f.kind })
      }
    }
    // 剩下的：条件不再成立（含已不在读的学员）→ 自动解除
    const gone = [...activeMap.values()].map((a) => a.id)
    if (gone.length) {
      await prisma.studentAlert.updateMany({ where: { id: { in: gone } }, data: { resolvedAt: now } })
      stats.resolved += gone.length
    }
    if (opts.studentIds) break
    cursor = students[students.length - 1].id
  }

  const KIND_TEXT: Record<AlertKind, string> = { ABSENCE: '连续缺席', HOMEWORK: '作业逾期', LOW_RATE: '出勤率低' }
  for (const [uid, list] of notices) {
    const names = [...new Set(list.map((n) => n.studentName))]
    const title = names.length === 1 ? `学员预警：${names[0]}（${[...new Set(list.map((n) => KIND_TEXT[n.kind]))].join('、')}）` : `学员预警：${names.length} 名学员需要关注`
    const content = list.slice(0, 10).map((n) => `${n.studentName}：${KIND_TEXT[n.kind]}`).join('\n') + (list.length > 10 ? `\n……共 ${list.length} 条` : '')
    await notifyUser(uid, title, { content, link: '/teacher/alerts' }).catch(() => undefined)
    stats.notified++
  }
  lastRun = now
  return stats
}

// ---------------- 事件触发的重算（点名、签到、交作业、免交 / 延期之后） ----------------
const pending = new Set<number>()
let timer: NodeJS.Timeout | null = null
export function recomputeLater(studentIds: number[], delayMs = 3000) {
  for (const id of studentIds) pending.add(id)
  if (timer || !pending.size) return
  timer = setTimeout(async () => {
    const ids = [...pending]
    pending.clear()
    timer = null
    try {
      await computeAlerts({ studentIds: ids })
    } catch (e) {
      console.error('[alerts] 重算失败：', (e as Error).message)
    }
  }, delayMs)
  timer.unref?.()
}
