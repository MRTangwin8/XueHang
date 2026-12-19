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
import { prisma } from '../../lib/prisma'
import { DEFAULT_TZ, fmtZoned } from '../../lib/time'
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
  /** 按人数计费时：enrolled 班级名单人数 | present 实际出勤（出勤 / 迟到；未点名时按名单） */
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

export async function getWageConfig(): Promise<WageConfig> {
  const row = await prisma.setting.findUnique({ where: { key: 'wage' } })
  try {
    return wageConfigSchema.parse(row ? JSON.parse(row.value) : {})
  } catch {
    return wageConfigSchema.parse({})
  }
}
export async function saveWageConfig(c: WageConfig) {
  const value = JSON.stringify(c)
  await prisma.setting.upsert({ where: { key: 'wage' }, create: { key: 'wage', value }, update: { value } })
}

// ------------------------------------------------------------------
// 计算
// ------------------------------------------------------------------

const sessionInclude = {
  campus: { select: { timezone: true } },
  teacher: { select: { id: true, name: true, hourlyWage: true, transportFee: true } },
  classGroup: { select: { id: true, name: true, _count: { select: { students: true } } } },
  attendances: { select: { status: true } },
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

/** 排课时长：VIP 按扣除的课时，其他按课次时长 */
const scheduledHours = (s: { kind: string; hours: number; startAt: Date; endAt: Date }) =>
  r2(s.kind === 'VIP' && s.hours > 0 ? s.hours : (s.endAt.getTime() - s.startAt.getTime()) / 3_600_000)

/** 计薪时长与说明（按签到签退时，按 N 分钟向下取整） */
function payHours(c: WageConfig, s: SessionForWage, tz: string): { hours: number; basisNote: string } {
  if (c.hoursBasis === 'actual' && s.checkInAt && s.checkOutAt && s.checkOutAt > s.checkInAt) {
    const min = Math.floor((s.checkOutAt.getTime() - s.checkInAt.getTime()) / 60_000 / c.actualRoundMin) * c.actualRoundMin
    return { hours: r2(min / 60), basisNote: `实际授课 ${fmtZoned(s.checkInAt, 'HH:mm', tz)}–${fmtZoned(s.checkOutAt, 'HH:mm', tz)}${c.actualRoundMin > 1 ? `（按 ${c.actualRoundMin} 分钟取整）` : ''}` }
  }
  return { hours: scheduledHours(s), basisNote: c.hoursBasis === 'actual' ? '未签到签退，按排课时长' : '' }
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
  if (basis === 'present' && s.attendances.length) return s.attendances.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length
  return s.classGroup?._count.students ?? 0
}

function ctxOf(c: WageConfig, s: SessionForWage, tz: string): Ctx {
  const day = fmtZoned(s.startAt, 'YYYY-MM-DD', tz)
  return { students: studentCount(s, c.studentBasis), day, dow: new Date(`${day}T00:00:00Z`).getUTCDay(), hhmm: fmtZoned(s.startAt, 'HH:mm', tz), holiday: c.holidays.includes(day) }
}
export function matchRule(c: WageConfig, s: SessionForWage, x: Ctx): WageRule | null {
  return c.rules.find((r) => r.role !== 'bonus' && ruleMatches(r, s, x)) ?? null
}

const yen = (n: number) => Math.round(n).toLocaleString('en-US')
/** 按一条规则（按小时 / 节 / 人数 × 小时）算金额 */
function ruleAmount(rule: WageRule, own: number | null, hours: number, students: number, round: (n: number) => number) {
  const unit = rule.rateType === 'teacher' ? (own ?? 0) * rule.rate : rule.rate
  const unitText = rule.rateType === 'teacher' ? `个人时薪 ${yen(own ?? 0)} × ${rule.rate}` : yen(unit)
  if (rule.mode === 'lesson') return { unit, amount: round(unit), formula: `按节 ${unitText}` }
  if (rule.mode === 'studentHour') return { unit, amount: round(unit * students * hours), formula: `${students} 人 × ${hours} 小时 × ${unitText}` }
  return { unit, amount: round(unit * hours), formula: `${hours} 小时 × ${unitText}` }
}

export function calcWage(c: WageConfig, s: SessionForWage): WageCalc {
  const tz = s.campus.timezone || DEFAULT_TZ
  const x = ctxOf(c, s, tz)
  const { hours, basisNote } = payHours(c, s, tz)
  const students = x.students
  const rule = matchRule(c, s, x)
  const own = s.teacher?.hourlyWage ?? null
  const round = (n: number) => Math.round(n / c.rounding) * c.rounding
  const prefix = basisNote ? `${basisNote}；` : ''

  let base: number
  let unitRate: number
  let note: string
  if (!rule) {
    base = own != null ? round(hours * own) : 0
    unitRate = own ?? 0
    note = own != null ? `未命中规则，按个人时薪：${hours} 小时 × ${yen(own)} = ${yen(base)}` : '未命中任何工资规则，且该老师未设置个人时薪，金额为 0，请审核时处理'
  } else {
    const r = ruleAmount(rule, own, hours, students, round)
    base = r.amount
    unitRate = r2(r.unit)
    const warn = rule.rateType === 'teacher' && own == null ? '（该老师未设置个人时薪，按 0 计算）' : ''
    note = `规则「${rule.name}」：${r.formula} = ${yen(base)}${warn}`
  }

  // 加价：所有命中的加价规则叠加
  const bonuses: WageCalc['bonuses'] = []
  for (const b of c.rules.filter((r) => r.role === 'bonus' && ruleMatches(r, s, x))) {
    if (b.bonusType === 'percent') {
      const amount = round((base * b.rate) / 100)
      bonuses.push({ name: b.name, amount })
      note += `；加价「${b.name}」：${yen(base)} × ${b.rate}% = ${yen(amount)}`
    } else {
      const r = ruleAmount(b, own, hours, students, round)
      bonuses.push({ name: b.name, amount: r.amount })
      note += `；加价「${b.name}」：${r.formula} = ${yen(r.amount)}`
    }
  }
  const amount = base + bonuses.reduce((t, b) => t + b.amount, 0)
  if (bonuses.length) note += `；合计 ${yen(amount)}`
  return {
    ruleName: rule?.name ?? null, hours, students, unitRate, amount, bonuses,
    hourlyRate: Math.round(!bonuses.length && (!rule || rule.mode === 'hour') ? unitRate : hours ? amount / hours : 0),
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

/** 已通过的记录 + 之前的差额记录 = 当前实际计入的金额；与新算出的金额不同时补一条差额 */
async function adjustApproved(base: { id: number; userId: number; workDate: Date; sessionId: number | null; autoKey: string | null; category: string }, target: { amount: number; hours: number; transportFee: number }, reason: string) {
  const adjustments = await prisma.wageClaim.findMany({ where: { ...ACTIVE, source: 'ADJUST', calcNote: { contains: `记录 #${base.id}：` } }, select: { amount: true, hours: true, transportFee: true } })
  const approved = await prisma.wageClaim.findUniqueOrThrow({ where: { id: base.id }, select: { amount: true, hours: true, transportFee: true, hourlyRate: true } })
  const net = (k: 'amount' | 'hours' | 'transportFee') => approved[k] + adjustments.reduce((s, a) => s + a[k], 0)
  const dAmount = target.amount - net('amount')
  const dHours = r2(target.hours - net('hours'))
  const dFee = target.transportFee - net('transportFee')
  if (!dAmount && !dHours && !dFee) return
  await prisma.wageClaim.create({
    data: {
      userId: base.userId, workDate: base.workDate, category: base.category, hours: dHours, hourlyRate: approved.hourlyRate, amount: dAmount,
      transportFee: dFee, content: `差额调整：${reason}`, sessionId: base.sessionId, source: 'ADJUST',
      calcNote: `针对已通过的记录 #${base.id}：${reason}`,
    },
  })
}

/** 课次确认 / 取消 / 改课时 / 点名后调用（失败只记日志，不影响业务） */
export async function syncSessionWage(sessionId: number): Promise<void> {
  const config = await getWageConfig()
  if (!config.autoEnabled) return
  const s = await prisma.session.findUnique({ where: { id: sessionId }, include: sessionInclude })
  if (!s) return
  const tz = s.campus.timezone || DEFAULT_TZ
  const day = fmtZoned(s.startAt, 'YYYY-MM-DD', tz)
  // 这个课次上已有的自动记录（可能换过老师）
  const autos = await prisma.wageClaim.findMany({ where: { sessionId, source: 'AUTO', deletedAt: null } })
  const touchedTeachers = new Set<number>(autos.map((a) => a.userId))
  const payable = s.status === 'CONFIRMED' && !!s.teacherId

  for (const a of autos) {
    const stillValid = payable && a.userId === s.teacherId
    if (stillValid) continue
    // 课次取消 / 不再是这位老师的课：待审核的作废，已通过的冲回
    const reason = s.status === 'CANCELLED' ? '课次已取消' : '课次已不由该老师授课'
    if (a.status === 'PENDING') await prisma.wageClaim.update({ where: { id: a.id }, data: { deletedAt: new Date(), reviewNote: reason } })
    else if (a.status === 'APPROVED') await adjustApproved(a, { amount: 0, hours: 0, transportFee: 0 }, reason)
  }

  if (payable) {
    const teacherId = s.teacherId!
    touchedTeachers.add(teacherId)
    const calc = calcWage(config, s)
    const key = sessionKey(sessionId, teacherId)
    const existing = await prisma.wageClaim.findUnique({ where: { autoKey: key } })
    const content = `${s.title}（${fmtZoned(s.startAt, 'HH:mm', tz)}-${fmtZoned(s.endAt, 'HH:mm', tz)}）`
    const category = (DICTS.wageCategories as readonly string[]).includes('授课') ? '授课' : (DICTS.wageCategories[0] ?? '授课')
    if (!existing) {
      // 本人已手动申报过这节课：不再自动生成
      const manual = await prisma.wageClaim.findFirst({ where: { ...ACTIVE, sessionId, userId: teacherId, source: 'MANUAL' } })
      if (!manual)
        await prisma.wageClaim.create({
          data: {
            userId: teacherId, workDate: s.startAt, startAt: s.startAt, endAt: s.endAt, category, hours: calc.hours, hourlyRate: calc.hourlyRate,
            amount: calc.amount, transportFee: 0, content, sessionId, source: 'AUTO', autoKey: key, calcNote: calc.note,
          },
        })
    } else if (!existing.deletedAt && existing.status === 'PENDING') {
      if (existing.amount !== calc.amount || existing.hours !== calc.hours || existing.calcNote !== calc.note)
        await prisma.wageClaim.update({ where: { id: existing.id }, data: { hours: calc.hours, hourlyRate: calc.hourlyRate, amount: calc.amount, calcNote: calc.note, content } })
    } else if (!existing.deletedAt && existing.status === 'APPROVED') {
      await adjustApproved(existing, { amount: calc.amount, hours: calc.hours, transportFee: 0 }, '课次课时或人数变化，重新计算')
    }
    // existing 已被驳回或作废：不再自动生成
  }

  if (config.transportEnabled) for (const t of touchedTeachers) await syncTransport(t, day, tz)
}

/** 某老师某天的交通费：当天有已确认的课（自动或本人申报）→ 一条交通费；没有了 → 作废 / 冲回 */
async function syncTransport(teacherId: number, day: string, tz: string) {
  const teacher = await prisma.user.findUnique({ where: { id: teacherId }, select: { transportFee: true } })
  const fee = teacher?.transportFee ?? 0
  const key = transportKey(teacherId, day)
  const existing = await prisma.wageClaim.findUnique({ where: { autoKey: key } })
  // 当天（老师所在时区按课次校区计）还有没有有效的授课记录
  const start = new Date(`${day}T00:00:00Z`)
  const lessons = await prisma.wageClaim.findMany({
    // 已取消的课次不算（已通过的记录会另有冲回的差额）
    where: { ...ACTIVE, userId: teacherId, sessionId: { not: null }, session: { status: { not: 'CANCELLED' } }, source: { in: ['AUTO', 'MANUAL'] }, workDate: { gte: new Date(start.getTime() - 86_400_000), lt: new Date(start.getTime() + 2 * 86_400_000) } },
    select: { workDate: true, transportFee: true, source: true, session: { select: { campus: { select: { timezone: true } } } } },
  })
  const sameDay = lessons.filter((l) => fmtZoned(l.workDate, 'YYYY-MM-DD', l.session?.campus.timezone || tz) === day)
  // 本人手动申报时已经填了交通费的，不再重复
  const manualFee = sameDay.some((l) => l.source === 'MANUAL' && l.transportFee > 0)
  const want = sameDay.length > 0 && !manualFee && fee > 0
  if (want && !existing) {
    await prisma.wageClaim.create({
      data: {
        userId: teacherId, workDate: new Date(`${day}T03:00:00Z`), category: '交通费', hours: 0, hourlyRate: 0, amount: 0, transportFee: fee,
        content: `交通费（${day} 有课）`, source: 'AUTO', autoKey: key, calcNote: `当天有已确认的课次，按个人默认交通费 ${fee}`,
      },
    })
  } else if (!want && existing && !existing.deletedAt) {
    if (existing.status === 'PENDING') await prisma.wageClaim.update({ where: { id: existing.id }, data: { deletedAt: new Date(), reviewNote: '当天已没有有效课次' } })
    else if (existing.status === 'APPROVED') await adjustApproved(existing, { amount: 0, hours: 0, transportFee: 0 }, '当天已没有有效课次，交通费冲回')
  } else if (want && existing && existing.deletedAt && existing.status === 'PENDING') {
    // 之前作废过、当天又有课了：恢复
    await prisma.wageClaim.update({ where: { id: existing.id }, data: { deletedAt: null, reviewNote: null, transportFee: fee } })
  }
}

/** 课次变化后同步工资（吞掉错误，不影响排课等主流程） */
export function syncWageLater(sessionIds: number[], log?: { error: (o: unknown, m: string) => void }) {
  void (async () => {
    for (const id of sessionIds) {
      try {
        await syncSessionWage(id)
      } catch (e) {
        log?.error(e, `课次 ${id} 自动工资同步失败`)
      }
    }
  })()
}

/** 为某月已确认、还没有工资记录的课次补生成（开启自动生成之前上过的课） */
export async function backfillMonth(start: Date, end: Date): Promise<number> {
  const sessions = await prisma.session.findMany({
    where: { status: 'CONFIRMED', teacherId: { not: null }, startAt: { gte: start, lt: end }, wageClaims: { none: { deletedAt: null } } },
    select: { id: true },
    orderBy: { startAt: 'asc' },
  })
  for (const s of sessions) await syncSessionWage(s.id)
  return sessions.length
}

export { KIND_LABEL }
