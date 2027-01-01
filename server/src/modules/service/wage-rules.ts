import { countedMember } from '../../lib/membership'
/**
 * 工资规则与「上课自动生成工资」。
 *
 * 规则（Setting key = 'wage'）分两种：
 *   基础规则：按顺序匹配，第一条命中的生效
 *   加价规则：在基础金额之上叠加，所有命中的都生效（按基础金额的百分比，或按小时 / 节 / 人数另算一笔）
 *   条件：课次类型、校区、老师、班课、人数区间、日期类型（平日 / 周末 / 节假日）、开始时间段、生效日期
 *   计算：按小时 / 按节 / 按人数 × 小时；单价为固定金额，或「老师个人时薪 × 倍率」
 *   基础规则都没命中时：老师个人时薪 × 小时（没设个人时薪则金额为 0，并在计算说明里提示）
 * 计薪时长：按排课时长（VIP 按扣除课时），或按老师签到 / 签退的实际时长（没签到签退的仍按排课）
 *
 * 只在课次「已确认」时生成（复用现有的教务确认 / 学生确认 / 下课自动确认）：
 *   - 每个课次 × 老师一条（autoKey 唯一）；被驳回后不再自动生成
 *   - 待审核的：课次变化时重新计算；课次取消时作废
 *   - 已通过的：不改原记录，另生成一条差额记录（ADJUST）进入审核
 *   - 交通费按「老师 × 当地日期」单独一条：当天有已确认的课就有，当天的课都取消了就作废 / 冲回
 * 计算说明（calcNote）随记录保存，以后改规则不影响已生成的记录。
 */
import { z } from 'zod'
import type { Prisma } from '../../generated/prisma/client'
import { withLock } from '../../lib/lock'
import { ATTENDED_STATUSES } from '../../lib/attslots'
import { digest, stale } from '../../lib/version-guard'
import { badRequest } from '../../lib/errors'
import { parse } from '../../lib/http'
import { prisma, type Tx } from '../../lib/prisma'
import { DEFAULT_TZ, fmtZoned, zonedDateTime } from '../../lib/time'
import { DICTS } from '../../dict'

export const KINDS = ['CLASS', 'VIP', 'OTHER'] as const

export const wageRuleSchema = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1, '请填写规则名称').max(50),
  enabled: z.boolean().default(true),
  kinds: z.array(z.enum(KINDS)).max(3).default([]),
  campusIds: z.array(z.number().int().positive()).max(100).default([]),
  teacherIds: z.array(z.number().int().positive()).max(500).default([]),
  classGroupIds: z.array(z.number().int().positive()).max(500).default([]),
  minStudents: z.number().int().min(0).max(1000).nullable().default(null),
  maxStudents: z.number().int().min(0).max(1000).nullable().default(null),
  /** hour 按小时 | lesson 按节 | studentHour 按人数 × 小时 */
  mode: z.enum(['hour', 'lesson', 'studentHour']).default('hour'),
  /** fixed 固定单价 | teacher 老师个人时薪 × 倍率 */
  rateType: z.enum(['fixed', 'teacher']).default('fixed'),
  rate: z.number().min(0).max(10_000_000),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  /** any 不限 | weekday 平日（周一至周五且非节假日）| weekend 周六日 | holiday 节假日 | offday 周末或节假日 */
  days: z.enum(['any', 'weekday', 'weekend', 'holiday', 'offday']).default('any'),
  /** 课次开始时间（当地）在 [timeFrom, timeTo) 内；timeFrom > timeTo 表示跨零点 */
  timeFrom: z.string().regex(/^\d{2}:\d{2}$/).nullable().default(null),
  timeTo: z.string().regex(/^\d{2}:\d{2}$/).nullable().default(null),
  /** base 基础规则 | bonus 加价规则 */
  role: z.enum(['base', 'bonus']).default('base'),
  /** 加价方式：percent 基础金额 × rate% | amount 按 mode / rateType 另算一笔 */
  bonusType: z.enum(['percent', 'amount']).default('percent'),
})
export type WageRule = z.infer<typeof wageRuleSchema>

export const wageConfigSchema = z.object({
  /** 上课（课次确认）后自动生成工资申报 */
  autoEnabled: z.boolean().default(false),
  /** 按人数计费时：enrolled 班级名单人数 | present 实际出勤（出勤 / 迟到 / 早退；未点名时按名单） */
  studentBasis: z.enum(['enrolled', 'present']).default('enrolled'),
  /** 每天有课时自动加一次老师的默认交通费 */
  transportEnabled: z.boolean().default(true),
  /** 金额取整到 1 / 10 / 100（四舍五入） */
  rounding: z.union([z.literal(1), z.literal(10), z.literal(100)]).default(1),
  rules: z.array(wageRuleSchema).max(100).default([]),
  /** 节假日（当地日期），供「节假日」条件使用 */
  holidays: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(500).default([]),
  /** 计薪时长：scheduled 按排课 | actual 按签到签退（没有签到签退的按排课） */
  hoursBasis: z.enum(['scheduled', 'actual']).default('scheduled'),
  /** 实际时长按 N 分钟向下取整 */
  actualRoundMin: z.union([z.literal(1), z.literal(5), z.literal(10), z.literal(15), z.literal(30)]).default(1),
})
export type WageConfig = z.infer<typeof wageConfigSchema>

export async function getWageConfig(tx: Tx = prisma): Promise<WageConfig> {
  const row = await tx.setting.findUnique({ where: { key: 'wage' } })
  try {
    return wageConfigSchema.parse(row ? JSON.parse(row.value) : {})
  } catch {
    return wageConfigSchema.parse({})
  }
}
const configPatch = z.object({
  changes: z.record(z.string(), z.unknown()),
  before: z.record(z.string(), z.unknown()),
  edits: z.array(z.object({ id: z.string(), changes: z.record(z.string(), z.unknown()), before: z.record(z.string(), z.unknown()) })).default([]),
})

export async function saveWageConfig(body: unknown) {
  return withLock('setting', async (tx) => {
    const current = await getWageConfig(tx)
    const next = { ...current }
    if (body && typeof body === 'object' && 'changes' in body) {
      const patch = parse(configPatch, body)
      const merge = (row: Record<string, unknown>, { changes, before }: Pick<typeof patch, 'changes' | 'before'>) => {
        for (const [key, value] of Object.entries(changes)) {
          if (!Object.hasOwn(row, key) || key === 'rules' || key === 'id') throw stale()
          if (digest(row[key]) !== digest(before[key]) && digest(row[key]) !== digest(value)) throw stale()
          row[key] = value
        }
      }
      const rules = new Map(current.rules.map(r => [r.id, r]))
      const order = current.rules.map(r => r.id)
      const fields = { ...next, order }
      merge(fields, patch)
      for (const edit of patch.edits) {
        const rule = rules.get(edit.id)
        if (!rule) {
          if (Object.keys(edit.before).length) throw stale()
          rules.set(edit.id, parse(wageRuleSchema, { ...edit.changes, id: edit.id }))
        } else if (!Object.keys(edit.changes).length) {
          if (digest(rule) !== digest(edit.before)) throw stale()
          rules.delete(edit.id)
        } else merge(rule, edit)
      }
      const ids = parse(z.array(z.string()).max(100), fields.order)
      if (ids.length !== rules.size || ids.some(id => !rules.has(id))) throw stale()
      Object.assign(next, fields, { rules: ids.map(id => rules.get(id)) })
    } else Object.assign(next, parse(wageConfigSchema, body))
    const c = parse(wageConfigSchema, next)
    if (new Set(c.rules.map((r) => r.id)).size !== c.rules.length) throw badRequest('规则编号重复')
    const value = JSON.stringify(c)
    await tx.setting.upsert({ where: { key: 'wage' }, create: { key: 'wage', value }, update: { value } })
    return c
  })
}

// ------------------------------------------------------------------
// 计算
// ------------------------------------------------------------------

const sessionInclude = {
  campus: { select: { timezone: true } },
  teacher: { select: { id: true, name: true, hourlyWage: true, transportFee: true } },
  classGroup: { select: { id: true, name: true, memberships: { select: { studentId: true, startAt: true, endAt: true, createdAt: true, source: true } } } },
  attendances: { select: { studentId: true, status: true, recordedAt: true } },
} satisfies Prisma.SessionInclude
type SessionForWage = Prisma.SessionGetPayload<{ include: typeof sessionInclude }>

export interface WageCalc {
  ruleName: string | null
  hours: number
  students: number
  unitRate: number
  amount: number
  /** 存入 WageClaim.hourlyRate：按小时 / 人数×小时时为单价；按节时为折算的每小时金额 */
  hourlyRate: number
  /** 叠加的加价 */
  bonuses: { name: string; amount: number }[]
  note: string
}

const r2 = (n: number) => Math.round(n * 100) / 100
const KIND_LABEL: Record<string, string> = { CLASS: '班课', VIP: 'VIP', OTHER: '其他' }

export const scheduledHours = (s: { kind: string; hours: number; startAt: Date; endAt: Date }) =>
  r2(s.kind === 'VIP' && s.hours > 0 ? s.hours : (s.endAt.getTime() - s.startAt.getTime()) / 3_600_000)

/** 计薪时长与说明（按签到签退时，按 N 分钟向下取整） */
function payHours(c: WageConfig, s: SessionForWage, tz: string, legacy: boolean) {
  if (c.hoursBasis === 'actual' && s.checkInAt && s.checkOutAt && s.checkOutAt > s.checkInAt) {
    const min = Math.floor((s.checkOutAt.getTime() - s.checkInAt.getTime()) / 60_000 / c.actualRoundMin) * c.actualRoundMin
    return { hours: r2(min / 60), minutes: min, basisNote: `实际授课 ${fmtZoned(s.checkInAt, 'HH:mm', tz)}–${fmtZoned(s.checkOutAt, 'HH:mm', tz)}${c.actualRoundMin > 1 ? `（按 ${c.actualRoundMin} 分钟取整）` : ''}` }
  }
  const min = Math.round((+s.endAt - +s.startAt) / 60_000)
  const hours = scheduledHours(s)
  const custom = s.kind === 'VIP' && s.hours > 0 && hours !== r2(min / 60)
  return { hours: legacy || custom ? hours : r2(min / 60), minutes: custom ? null : min, basisNote: c.hoursBasis === 'actual' ? '未签到签退，按排课时长' : '' }
}

interface Ctx { students: number; day: string; dow: number; hhmm: string; holiday: boolean }
function ruleMatches(r: WageRule, s: SessionForWage, x: Ctx) {
  const off = x.dow === 0 || x.dow === 6
  const dayOk = r.days === 'any'
    || (r.days === 'weekday' && !off && !x.holiday)
    || (r.days === 'weekend' && off)
    || (r.days === 'holiday' && x.holiday)
    || (r.days === 'offday' && (off || x.holiday))
  const timeOk = !r.timeFrom && !r.timeTo ? true
    : r.timeFrom && r.timeTo && r.timeFrom > r.timeTo ? x.hhmm >= r.timeFrom || x.hhmm < r.timeTo
    : (!r.timeFrom || x.hhmm >= r.timeFrom) && (!r.timeTo || x.hhmm < r.timeTo)
  return r.enabled
    && (!r.kinds.length || r.kinds.includes(s.kind as (typeof KINDS)[number]))
    && (!r.campusIds.length || r.campusIds.includes(s.campusId))
    && (!r.teacherIds.length || (!!s.teacherId && r.teacherIds.includes(s.teacherId)))
    && (!r.classGroupIds.length || (!!s.classGroupId && r.classGroupIds.includes(s.classGroupId)))
    && (r.minStudents == null || x.students >= r.minStudents)
    && (r.maxStudents == null || x.students <= r.maxStudents)
    && (!r.effectiveFrom || x.day >= r.effectiveFrom)
    && (!r.effectiveTo || x.day <= r.effectiveTo)
    && dayOk && timeOk
}

function studentCount(s: SessionForWage, basis: WageConfig['studentBasis']) {
  if (s.kind === 'VIP') return 1
  if (s.kind !== 'CLASS') return 0
  if (basis === 'present' && s.attendances.length) return s.attendances.filter((a) => ATTENDED_STATUSES.has(a.status)).length
  return new Set(s.classGroup?.memberships.filter(p => countedMember(p, s)).map(p => p.studentId)).size
}

function ctxOf(c: WageConfig, s: SessionForWage, tz: string): Ctx {
  const day = fmtZoned(s.startAt, 'YYYY-MM-DD', tz)
  return { students: studentCount(s, c.studentBasis), day, dow: new Date(`${day}T00:00:00Z`).getUTCDay(), hhmm: fmtZoned(s.startAt, 'HH:mm', tz), holiday: c.holidays.includes(day) }
}
export function matchRule(c: WageConfig, s: SessionForWage, x: Ctx): WageRule | null {
  return c.rules.find((r) => r.role !== 'bonus' && ruleMatches(r, s, x)) ?? null
}

const yen = (n: number) => Math.round(n).toLocaleString('en-US')

/** 每笔金额的十进制因子分别放大，最后才按取整单位四舍五入。 */
export function wageAmount(factors: number[], divisor = 1, rounding = 1) {
  let numerator = 1n, denominator = BigInt(divisor) * BigInt(rounding)
  for (const factor of factors) {
    const [mantissa, exponent = '0'] = String(factor).split('e')
    const [whole, fraction = ''] = mantissa.split('.')
    const scale = fraction.length - Number(exponent)
    numerator *= BigInt(whole + fraction)
    if (scale > 0) denominator *= 10n ** BigInt(scale)
    else if (scale < 0) numerator *= 10n ** BigInt(-scale)
  }
  return Number((numerator * 2n + denominator) / (2n * denominator)) * rounding
}

/** 按一条规则（按小时 / 节 / 人数 × 小时）算金额 */
function ruleAmount(rule: WageRule, own: number | null, duration: string, students: number, round: (n: number) => number, timed: (rate: number) => number, exact?: number) {
  const unit = rule.rateType === 'teacher' ? (own ?? 0) * rule.rate : rule.rate
  const unitText = rule.rateType === 'teacher' ? `个人时薪 ${yen(own ?? 0)} × ${rule.rate}` : yen(unit)
  if (rule.mode === 'lesson') return { unit, amount: exact ?? round(unit), formula: `按节 ${unitText}` }
  if (rule.mode === 'studentHour') return { unit, amount: exact ?? timed(unit * students), formula: `${students} 人 × ${duration} × ${unitText}` }
  return { unit, amount: exact ?? timed(unit), formula: `${duration} × ${unitText}` }
}

export function calcWage(c: WageConfig, s: SessionForWage, legacy = false): WageCalc {
  const tz = s.campus.timezone || DEFAULT_TZ
  const x = ctxOf(c, s, tz)
  const { hours, minutes, basisNote } = payHours(c, s, tz, legacy)
  const byAttendance = s.kind === 'CLASS' && c.studentBasis === 'present'
  const present = byAttendance && s.attendances.length > 0
  if (legacy && present) x.students = s.attendances.filter(a => a.status === 'PRESENT' || a.status === 'LATE').length
  const students = x.students
  const rule = matchRule(c, s, x)
  const own = s.teacher?.hourlyWage ?? null
  const round = (n: number) => Math.round(n / c.rounding) * c.rounding
  // 说明可以写小时；只有旧算法和自定 VIP 课时直接乘小时。
  const byMinute = !legacy && minutes != null && Math.round(hours * 100) * 60 !== minutes * 100
  const timed = (rate: number) => legacy ? round(rate * hours) : wageAmount([rate, minutes ?? hours], minutes == null ? 1 : 60, c.rounding)
  function calculate(r: WageRule) {
    if (legacy) return ruleAmount(r, own, duration, students, round, timed)
    const factors = r.rateType === 'teacher' ? [own ?? 0, r.rate] : [r.rate]
    if (r.mode === 'studentHour') factors.push(students)
    if (r.mode !== 'lesson') factors.push(minutes ?? hours)
    const amount = wageAmount(factors, r.mode !== 'lesson' && minutes != null ? 60 : 1, c.rounding)
    return ruleAmount(r, own, duration, students, round, timed, amount)
  }
  const duration = byMinute ? `(${minutes} 分钟 ÷ 60)` : `${hours} 小时`
  const prefix = (basisNote ? `${basisNote}；` : '') + (!legacy && (byMinute || basisNote.startsWith('实际授课')) ? `计薪 ${minutes} 分钟；` : '')
    + (byAttendance && !legacy ? (present ? `实际出勤 ${students} 人（出勤、迟到、早退）；` : `未点名，按名单 ${students} 人；`) : '')

  let base: number
  let unitRate: number
  let note: string
  if (!rule) {
    base = own != null ? timed(own) : 0
    unitRate = own ?? 0
    note = own != null ? `未命中规则，按个人时薪：${duration} × ${yen(own)} = ${yen(base)}` : '未命中任何工资规则，且该老师未设置个人时薪，金额为 0，请审核时处理'
  } else {
    const r = calculate(rule)
    base = r.amount
    unitRate = r2(r.unit)
    const warn = rule.rateType === 'teacher' && own == null ? '（该老师未设置个人时薪，按 0 计算）' : ''
    note = `规则「${rule.name}」：${r.formula} = ${yen(base)}${warn}`
  }

  // 加价：所有命中的加价规则叠加
  const bonuses: WageCalc['bonuses'] = []
  for (const b of c.rules.filter((r) => r.role === 'bonus' && ruleMatches(r, s, x))) {
    if (b.bonusType === 'percent') {
      const amount = legacy ? round((base * b.rate) / 100) : wageAmount([base, b.rate], 100, c.rounding)
      bonuses.push({ name: b.name, amount })
      note += `；加价「${b.name}」：${yen(base)} × ${b.rate}% = ${yen(amount)}`
    } else {
      const r = calculate(b)
      bonuses.push({ name: b.name, amount: r.amount })
      note += `；加价「${b.name}」：${r.formula} = ${yen(r.amount)}`
    }
  }
  const amount = base + bonuses.reduce((t, b) => t + b.amount, 0)
  if (bonuses.length) note += `；合计 ${yen(amount)}`
  return {
    ruleName: rule?.name ?? null, hours, students, unitRate, amount, bonuses,
    hourlyRate: Math.round(!bonuses.length && (!rule || rule.mode === 'hour') ? unitRate : byMinute && minutes ? amount * 60 / minutes : hours ? amount / hours : 0),
    note: prefix + note,
  }
}

/** 试算：不写入，返回命中规则与金额 */
export async function previewSession(sessionId: number, config?: WageConfig) {
  const s = await prisma.session.findUnique({ where: { id: sessionId }, include: sessionInclude })
  if (!s) return null
  return {
    session: { id: s.id, kind: s.kind, title: s.title, startAt: s.startAt, endAt: s.endAt, teacher: s.teacher?.name ?? null, status: s.status, checkInAt: s.checkInAt, checkOutAt: s.checkOutAt },
    ...calcWage(config ?? (await getWageConfig()), s),
  }
}

// ------------------------------------------------------------------
// 同步：课次状态变化后调用
// ------------------------------------------------------------------

const sessionKey = (sessionId: number, teacherId: number) => `session:${sessionId}:${teacherId}`
const transportKey = (teacherId: number, day: string) => `transport:${teacherId}:${day}`
const ACTIVE: Prisma.WageClaimWhereInput = { deletedAt: null, status: { not: 'REJECTED' } }

/** 用相同出勤口径比较审核前后，避免把原有早退或改备注当成新增人数。 */
async function countAtReview(tx: Tx, s: SessionForWage, at: Date, basis: WageConfig['studentBasis']) {
  if (basis === 'present') {
    const before = new Map(s.attendances.filter(a => a.recordedAt <= at).map(a => [a.studentId, a.status]))
    if (before.size) {
      const changes = await tx.attendanceChange.findMany({
        where: { sessionId: s.id, at: { gt: at } }, select: { studentId: true, fromStatus: true }, orderBy: [{ at: 'desc' }, { id: 'desc' }],
      })
      for (const change of changes) if (before.has(change.studentId)) before.set(change.studentId, change.fromStatus)
      return [...before.values()].filter(status => ATTENDED_STATUSES.has(status)).length
    }
  }
  // 审核时整节未点名，按当时的名单回退，不能把补点人数再加一遍。
  return new Set(s.classGroup?.memberships.filter(p => countedMember(p, s) && (p.source === 'UPGRADE' ? p.startAt <= at : p.createdAt <= at)).map(p => p.studentId)).size
}

/** 差额记录针对的是哪一条工资 */
export const adjustmentBase = (note: string | null) => Number(note?.match(/^针对已通过的记录 #(\d+)：/)?.[1])

/** 只扣已通过净额，待审核差额始终只保留最新目标。 */
async function adjustApproved(tx: Tx, base: Prisma.WageClaimGetPayload<{}>, target: { amount: number; hours: number; transportFee: number; note?: string }, reason: string, legacy?: { config: WageConfig; session: SessionForWage; students: number }) {
  const adjustments = await tx.wageClaim.findMany({ where: { ...ACTIVE, source: 'ADJUST', calcNote: { startsWith: `针对已通过的记录 #${base.id}：` } }, orderBy: { id: 'desc' } })
  const approved = adjustments.filter(a => a.status === 'APPROVED')
  const pending = adjustments.filter(a => a.status === 'PENDING')
  const net = (k: 'amount' | 'hours' | 'transportFee') => base[k] + approved.reduce((s, a) => s + a[k], 0)
  let dAmount = target.amount - net('amount')
  let dHours = r2(target.hours - net('hours'))
  const dFee = target.transportFee - net('transportFee')
  // 老单没有计薪分钟和出勤口径。用旧算法核对已通过净额，仍走下面的待审差额清理。
  const last = approved[0] ?? base
  if (legacy && (dAmount || dHours) && !dFee && !/计薪 \d+ 分钟；|实际出勤 \d+ 人（出勤、迟到、早退）|未点名，按名单 \d+ 人；/.test(last.calcNote ?? '')) {
    const { config, session, students } = legacy
    const old = calcWage(config, session, true)
    if (old.amount === net('amount') && old.hours === r2(net('hours'))) {
      if (session.kind !== 'CLASS' || students === await countAtReview(tx, session, last.reviewedAt ?? last.updatedAt, config.studentBasis)) dAmount = dHours = 0
    }
  }
  const keep = dAmount || dHours || dFee ? pending.shift() : undefined
  if (pending.length) await tx.wageClaim.updateMany({ where: { id: { in: pending.map(a => a.id) } }, data: { deletedAt: new Date() } })
  if (!dAmount && !dHours && !dFee) return
  const data = { hours: dHours, amount: dAmount, transportFee: dFee, content: `差额调整：${reason}`, calcNote: `针对已通过的记录 #${base.id}：${reason}${target.note ? `；${target.note}` : ''}` }
  if (keep) {
    if (keep.amount !== dAmount || keep.hours !== dHours || keep.transportFee !== dFee || keep.calcNote !== data.calcNote)
      await tx.wageClaim.update({ where: { id: keep.id }, data: { ...data, updatedAt: new Date(Math.max(Date.now(), +keep.updatedAt + 1)) } })
  } else await tx.wageClaim.create({ data: { ...data, userId: base.userId, workDate: base.workDate, category: base.category, hourlyRate: base.hourlyRate, sessionId: base.sessionId, source: 'ADJUST' } })
}

/** 立即重算一节课的工资；成功后清掉它的待处理记录 */
export async function syncSessionWage(sessionId: number): Promise<void> {
  await processSession(sessionId, true)
}

/** 第 1～5 次失败后，隔多少分钟再试；再失败就等人工处理 */
const RETRY_MINUTES = [1, 5, 15, 60, 240]

/** 课次有影响工资的变化时，在同一个事务里登记。提交后调用 syncWageLater 立即处理，进程中断则由定时任务补上 */
export const queueWageSync = (tx: Tx, sessionId: number) => tx.wageSyncTask.create({ data: { sessionId, nextAt: new Date() } })

async function processSession(sessionId: number, force = false) {
  let tasks: { id: number; attempts: number }[] = []
  try {
    await withLock('wage', async (tx) => {
      // 先取待处理记录再算：处理期间新登记的不在其中，会再算一次
      tasks = await tx.wageSyncTask.findMany({ where: { sessionId }, select: { id: true, attempts: true } })
      if (!tasks.length && !force) return
      await syncSession(tx, sessionId)
      await tx.wageSyncTask.deleteMany({ where: { id: { in: tasks.map(t => t.id) } } })
    })
  } catch (err) {
    const attempts = Math.max(0, ...tasks.map(t => t.attempts)) + 1
    const delay = RETRY_MINUTES[attempts - 1]
    await prisma.wageSyncTask.updateMany({ where: { id: { in: tasks.map(t => t.id) } }, data: { attempts, nextAt: delay ? new Date(Date.now() + delay * 60_000) : null } })
    throw err
  }
}

type Log = { error: (o: unknown, m: string) => void }

/** 定时补处理：上次没处理完的、失败后到了重试时间的 */
export async function retryWageSync(log?: Log) {
  const due = await prisma.wageSyncTask.findMany({ where: { nextAt: { lte: new Date() } }, distinct: ['sessionId'], orderBy: { nextAt: 'asc' }, take: 50, select: { sessionId: true } })
  for (const { sessionId } of due) await processSession(sessionId).catch(err => log?.error(err, `课次 ${sessionId} 自动工资同步失败`))
}

/** 返回 false 表示补生成时发现不需要处理 */
async function syncSession(tx: Tx, sessionId: number, backfill = false): Promise<boolean> {
  const config = await getWageConfig(tx)
  const s = await tx.session.findUnique({ where: { id: sessionId }, include: sessionInclude })
  if (!s) return false
  if (backfill && (!config.autoEnabled || s.status !== 'CONFIRMED' || !s.teacherId || await tx.wageClaim.findFirst({ where: { sessionId, deletedAt: null } }))) return false
  const tz = s.campus.timezone || DEFAULT_TZ
  const day = fmtZoned(s.startAt, 'YYYY-MM-DD', tz)
  // 这个课次上已有的自动记录（可能换过老师）
  const autos = await tx.wageClaim.findMany({ where: { sessionId, source: 'AUTO', deletedAt: null } })
  const touchedTeachers = new Set<number>(autos.map((a) => a.userId))
  const payable = s.status === 'CONFIRMED' && !!s.teacherId

  for (const a of autos) {
    const stillValid = payable && a.userId === s.teacherId
    if (stillValid) continue
    // 课次取消 / 不再是这位老师的课：待审核的作废，已通过的冲回
    const reason = s.status === 'CANCELLED' ? '课次已取消' : '课次已不由该老师授课'
    if (a.status === 'PENDING') await tx.wageClaim.update({ where: { id: a.id }, data: { deletedAt: new Date(), reviewNote: reason } })
    else if (a.status === 'APPROVED') await adjustApproved(tx, a, { amount: 0, hours: 0, transportFee: 0 }, reason)
  }

  if (payable) {
    const teacherId = s.teacherId!
    touchedTeachers.add(teacherId)
    const calc = calcWage(config, s)
    const key = sessionKey(sessionId, teacherId)
    const existing = await tx.wageClaim.findUnique({ where: { autoKey: key } })
    const content = `${s.title}（${fmtZoned(s.startAt, 'HH:mm', tz)}-${fmtZoned(s.endAt, 'HH:mm', tz)}）`
    const category = (DICTS.wageCategories as readonly string[]).includes('授课') ? '授课' : (DICTS.wageCategories[0] ?? '授课')
    if (!existing && config.autoEnabled) {
      // 本人已手动申报过这节课：不再自动生成
      const manual = await tx.wageClaim.findFirst({ where: { ...ACTIVE, sessionId, userId: teacherId, source: 'MANUAL' } })
      if (!manual)
        await tx.wageClaim.create({
          data: {
            userId: teacherId, workDate: s.startAt, startAt: s.startAt, endAt: s.endAt, category, hours: calc.hours, hourlyRate: calc.hourlyRate,
            amount: calc.amount, transportFee: 0, content, sessionId, source: 'AUTO', autoKey: key, calcNote: calc.note,
          },
        })
    } else if (existing && !existing.deletedAt && existing.status === 'PENDING') {
      if (existing.amount !== calc.amount || existing.hours !== calc.hours || existing.calcNote !== calc.note)
        await tx.wageClaim.update({ where: { id: existing.id }, data: { hours: calc.hours, hourlyRate: calc.hourlyRate, amount: calc.amount, calcNote: calc.note, content } })
    } else if (existing && !existing.deletedAt && existing.status === 'APPROVED') {
      await adjustApproved(tx, existing, { amount: calc.amount, hours: calc.hours, transportFee: 0, note: calc.note }, '课次课时或人数变化，重新计算', { config, session: s, students: calc.students })
    }
    // existing 已被驳回或作废：不再自动生成
  }

  if (s.teacherId) touchedTeachers.add(s.teacherId)
  for (const t of touchedTeachers) await syncTransport(tx, t, day, tz, config.autoEnabled && config.transportEnabled, backfill)
  return true
}

/** 某老师某天的交通费：当天有已确认的课（自动或本人申报）→ 一条交通费；没有了 → 作废 / 冲回 */
async function syncTransport(tx: Tx, teacherId: number, day: string, tz: string, create: boolean, backfill: boolean) {
  const teacher = await tx.user.findUnique({ where: { id: teacherId }, select: { transportFee: true } })
  const fee = teacher?.transportFee ?? 0
  const key = transportKey(teacherId, day)
  const existing = await tx.wageClaim.findUnique({ where: { autoKey: key } })
  if (backfill && existing && !existing.deletedAt) return
  // 已有的记录按当时的金额，不随个人默认交通费的修改追溯
  const target = existing && !existing.deletedAt ? existing.transportFee : fee
  if (!create && (!existing || existing.deletedAt)) return
  // 当天（老师所在时区按课次校区计）还有没有有效的授课记录
  const start = new Date(`${day}T00:00:00Z`)
  const lessons = await tx.wageClaim.findMany({
    // 已取消的课次不算（已通过的记录会另有冲回的差额）
    where: { ...ACTIVE, userId: teacherId, OR: [{ source: 'MANUAL', transportFee: { gt: 0 } }, { session: { status: 'CONFIRMED', teacherId }, source: { in: ['AUTO', 'MANUAL'] } }], workDate: { gte: new Date(start.getTime() - 86_400_000), lt: new Date(start.getTime() + 2 * 86_400_000) } },
    select: { workDate: true, transportFee: true, source: true, session: { select: { campus: { select: { timezone: true } } } } },
  })
  const sameDay = lessons.filter((l) => fmtZoned(l.workDate, 'YYYY-MM-DD', l.session?.campus.timezone) === day)
  // 本人手动申报时已经填了交通费的，不再重复
  const manualFee = sameDay.some((l) => l.source === 'MANUAL' && l.transportFee > 0)
  const want = sameDay.length > 0 && !manualFee && target > 0
  if (want && !existing) {
    await tx.wageClaim.create({
      data: {
        userId: teacherId, workDate: zonedDateTime(day, '12:00', tz), category: '交通费', hours: 0, hourlyRate: 0, amount: 0, transportFee: fee,
        content: `交通费（${day} 有课）`, source: 'AUTO', autoKey: key, calcNote: `当天有已确认的课次，按个人默认交通费 ${fee}`,
      },
    })
  } else if (!want && existing && !existing.deletedAt) {
    if (existing.status === 'PENDING') await tx.wageClaim.update({ where: { id: existing.id }, data: { deletedAt: new Date(), reviewNote: '当天已没有有效课次' } })
    else if (existing.status === 'APPROVED') await adjustApproved(tx, existing, { amount: 0, hours: 0, transportFee: 0 }, '当天已没有有效课次，交通费冲回')
  } else if (create && want && existing && !existing.deletedAt && existing.status === 'APPROVED') {
    await adjustApproved(tx, existing, { amount: 0, hours: 0, transportFee: target }, '当天有有效课次，恢复交通费')
  } else if (want && existing && existing.deletedAt && existing.status === 'PENDING') {
    // 之前作废过、当天又有课了：恢复
    await tx.wageClaim.update({ where: { id: existing.id }, data: { deletedAt: null, reviewNote: null, transportFee: fee } })
  }
}

/** 提交后立即处理已登记的课次（失败只记日志并留待重试，不影响排课等主流程） */
export function syncWageLater(sessionIds: number[], log?: Log) {
  void (async () => {
    for (const id of sessionIds) await processSession(id).catch(err => log?.error(err, `课次 ${id} 自动工资同步失败`))
  })()
}

/** 为某月已确认、还没有工资记录的课次补生成（开启自动生成之前上过的课） */
export async function backfillMonth(start: Date, end: Date, log?: Log) {
  const sessions = await prisma.session.findMany({
    where: { status: 'CONFIRMED', teacherId: { not: null }, startAt: { gte: start, lt: end }, wageClaims: { none: { deletedAt: null } } },
    select: { id: true },
    orderBy: { startAt: 'asc' },
  })
  const result = { sessions: sessions.length, created: 0, skipped: 0, failed: 0 }
  for (const { id } of sessions) {
    try {
      const done = await withLock('wage', async tx => {
        const tasks = await tx.wageSyncTask.findMany({ where: { sessionId: id }, select: { id: true } })
        if (!await syncSession(tx, id, true)) return false
        await tx.wageSyncTask.deleteMany({ where: { id: { in: tasks.map(t => t.id) } } })
        return !!await tx.wageClaim.findFirst({ where: { sessionId: id, deletedAt: null }, select: { id: true } })
      })
      result[done ? 'created' : 'skipped']++
    } catch (err) {
      result.failed++
      log?.error(err, `课次 ${id} 补生成工资失败`)
    }
  }
  return result
}

export { KIND_LABEL }
