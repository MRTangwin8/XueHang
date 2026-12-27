/**
 * 后台可配置的业务规则与下拉选项。
 *   Setting 'rules' : Partial<Rules>（只存与默认值不同的项也可以，读取时与默认值合并）
 *   Setting 'dicts' : { [dictKey]: { values: string[]; hidden: string[] } }
 * 启动时 loadSettings()；保存后原地更新 dict.ts 中的 RULES / DICTS / DICT_HIDDEN，其他模块无需改动即可读到新值。
 */
import { z } from 'zod'
import { prisma, type Tx } from './prisma'
import { withLock } from './lock'
import { digest, stale } from './version-guard'
import { badRequest } from './errors'
import { loadEdu } from './educonfig'
import { DEFAULT_RULES, DICT_HIDDEN, DICTS, EDITABLE_DICTS, RULES, type EditableDictKey, type Rules, PORTAL_HOME_SECTIONS, PORTAL_MODULES } from '../dict'

import { isIpRule } from './ipmatch'
import { setBusinessTimezone, timezoneSchema } from './time'

const HM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '时间格式应为 HH:mm')
const int = (min: number, max: number) =>
  z.coerce.number({ error: '请输入数字' }).int('必须是整数').min(min, `不能小于 ${min}`).max(max, `不能大于 ${max}`)

/** 每项规则的校验与取值范围（前端表单同样按此范围限制） */
export const rulesSchema = z
  .object({
    timezone: timezoneSchema,
    vipAutoConfirmEnabled: z.boolean(),
    vipAutoConfirmHours: int(1, 720),
    vipStudentConfirm: z.boolean(),
    vipRecordRequired: z.boolean(),
    sessionRoomRequired: z.boolean(),
    classAutoExtendWeeks: int(0, 26),
    scheduleNotice: z.boolean(), lessonRemindHours: int(0, 72), calendarFeedEnabled: z.boolean(),
    teacherCheckIn: z.boolean(),
    studentCheckIn: z.boolean(),
    studentCheckInLateMinutes: int(0, 120),
    studentCheckInIps: z.string().trim().max(1000).refine((v) => !v || v.split(/[\s,，]+/).filter(Boolean).every(isIpRule), 'IP 格式不对，请填写如 203.0.113.10 或 203.0.113.0/24'),
    makeupStatuses: z.array(z.enum(['ABSENT', 'LEAVE', 'LATE', 'EARLY_LEAVE'])).min(1, '至少选择一种点名状态').max(4),
    makeupDays: int(1, 90),
    academicEnabled: z.boolean(),
    graduatePortal: z.boolean(), examEligibilityRate: z.coerce.number().min(0).max(100), examLateRule: int(0,100),
    diplomaLabel: z.string().trim().min(1).max(50),
    diplomaNoFormat: z.string().max(80).regex(/^(?=.*\{FY\})(?=.*\{PROGRAM\})(?=.*\{SEQ:[1-9]\})(?:[A-Za-z0-9_.-]|\{FY\}|\{PROGRAM\}|\{SEQ:[1-9]\})+$/),
    certificateNoFormat: z.string().max(80).regex(/^(?=.*\{FY\})(?=.*\{SEQ:[1-9]\})(?:[A-Za-z0-9_.-]|\{FY\}|\{SEQ:[1-9]\})+$/),
    intakeEnabled: z.boolean(), intakeLinkDays: int(1,365), intakeUploadMB: int(1,100), intakeDailyUploads: int(1,1000), intakeCoeMonths: int(1,60),
    intakeDocRemindDays: int(0,365), intakeTuitionRemindDays: int(0,365), intakeCoeExpireRemindDays: int(0,365), intakeArrivalRemindDays: int(0,365), intakeRetentionMonths: int(1,120),
    residenceEnabled: z.boolean(), residencePortal: z.boolean(),
    residenceRemindDays: z.array(int(1, 730)).min(1).max(12).transform(days => [...new Set(days)].sort((a,b) => b-a)),
    residenceUnitMinutes: int(1, 240), residenceLeaveCounts: z.boolean(), residenceLateRule: int(0, 100),
    residenceIncludeVip: z.boolean(), residenceThreshold: int(0, 100), residenceLowMonths: int(1, 36),
    workHoursEnabled: z.boolean(), workHoursWeekly: int(1, 80), workHoursDaily: int(1, 24), workHoursReport: z.boolean(),
    lessonHoursYear: int(1, 5000), lessonHoursWeeks: int(1, 53), lessonHoursWeekly: int(1, 80), lessonBreakMinutes: int(0, 60),
    billingEnabled: z.boolean(), billingPortal: z.boolean(), billingRemindBefore: int(0, 60), billingRemindLate: int(0, 60),
    logKeepMonths: int(0, 120), noticeKeepMonths: int(0, 120),
    guardianEnabled: z.boolean(), guardianMinorCanOptOut: z.boolean(), guardianLinkDays: int(1, 365),
    academicCreditCap: int(0, 200),
    alertEnabled: z.boolean(),
    alertAbsenceStreak: int(2, 10),
    alertOverdueCount: int(1, 20),
    alertLowRate: int(0, 100),
    alertLowRateMin: int(1, 50),
    alertWindowDays: int(7, 120),
    interviewCancelLockHours: int(0, 168),
    interviewConfirmText: z.string().trim().max(200),
    documentEditHours: int(0, 720),
    documentMaxEdits: int(0, 10),
    documentReturnDays: int(1, 60),
    documentRulesText: z.string().trim().max(3000),
    printPriceBW: int(0, 100000),
    printPriceColor: int(0, 100000),
    printCutoff: HM,
    printReadyTime: HM,
    printGuideText: z.string().trim().max(3000),
    printCurrency: z.string().trim().min(1, '请选择货币').max(12, '货币文字最多 12 个字'),
    wageCurrency: z.string().trim().min(1, '请选择货币').max(12, '货币文字最多 12 个字'),
    maxAdmissions: int(1, 20),
    boardStartHour: int(0, 23),
    boardEndHour: int(1, 24),
    customerRecycleEnabled: z.boolean(),
    customerRecycleDays: int(1, 365),
    studentNoPrefix: z.string().trim().regex(/^[A-Za-z0-9-]{0,10}$/, '前缀只能包含字母、数字和短横线，最多 10 位'),
    orderNoPrefix: z.string().trim().regex(/^[A-Za-z0-9-]{0,10}$/, '前缀只能包含字母、数字和短横线，最多 10 位'),
    uploadMaxMB: int(1, 100),
    loginLockEnabled: z.boolean(),
    loginMaxFailures: int(3, 20),
    loginIpMaxFailures: int(5, 200),
    loginLockMinutes: int(1, 1440),
    sessionDays: int(1, 30),
    readOnlyCanSchedule: z.boolean(),
    portalModules: z.array(z.enum(PORTAL_MODULES)).max(PORTAL_MODULES.length),
    portalHomeSections: z.array(z.enum(PORTAL_HOME_SECTIONS)).max(PORTAL_HOME_SECTIONS.length)
      .refine((a) => new Set(a).size === a.length, '首页板块不能重复'),
    portalWelcomeTitle: z.string().trim().max(60),
    portalWelcomeText: z.string().trim().max(200),
    portalHomeShowFiles: z.boolean(),
    portalQuizPractice: z.boolean(),
    portalGradeShowRank: z.boolean(),
    portalGradeShowAverage: z.boolean(),
    portalGradeShowBest: z.boolean(),
    printFileTypes: z.array(z.enum(['pdf', 'jpg', 'png', 'word', 'excel', 'ppt'])).min(1, '至少选择一种文件格式'),
    timetableExportTitle: z.string().trim().max(60),
    timetableExportFooter: z.string().trim().max(120),
    timetableExportShowTeacher: z.boolean(),
    timetableExportShowRoom: z.boolean(),
  })
  .refine((r) => r.boardEndHour > r.boardStartHour, { message: '看板结束时刻必须晚于开始时刻', path: ['boardEndHour'] })

export const dictSchema = z.object({
  values: z.array(z.string().trim().min(1).max(50)).min(1, '至少保留一个选项').max(100),
  hidden: z.array(z.string().trim()).max(100).default([]),
})

async function readJson<T>(key: string, db: Tx = prisma): Promise<T | null> {
  const row = await db.setting.findUnique({ where: { key } })
  if (!row) return null
  try {
    return JSON.parse(row.value) as T
  } catch {
    return null
  }
}
async function writeJson(key: string, value: unknown, db: Tx) {
  const v = JSON.stringify(value)
  await db.setting.upsert({ where: { key }, create: { key, value: v }, update: { value: v } })
}

/** 默认下拉选项（首次加载时记录，用于「恢复默认」） */
const DEFAULT_DICTS = Object.fromEntries(EDITABLE_DICTS.map((k) => [k, [...(DICTS[k] as readonly string[])]])) as Record<EditableDictKey, string[]>

/** 新增「学生端功能」/「首页板块」之前保存过规则的站点：这些是当时已有的项 */
const LEGACY_PORTAL_MODULES = ['timetable', 'grades', 'vip', 'interviews', 'documents', 'prints']
const LEGACY_HOME_SECTIONS = ['today', 'grade', 'vip', 'notices', 'interviews', 'documents', 'prints']
type StoredRules = Partial<Rules> & { portalModulesSeen?: string[]; portalHomeSectionsSeen?: string[] }

/**
 * 把没见过的新项加进已保存的列表：放在默认顺序里它前面最近的那一项之后（找不到就放最前），
 * 这样新的首页板块出现在默认位置，而不是总排在最后。
 */
export function addUnseen<T extends string>(list: T[], defaults: readonly T[], seen: readonly string[]): T[] {
  const out = [...list]
  defaults.forEach((m, i) => {
    if (seen.includes(m) || out.includes(m)) return
    let at = 0
    for (let j = i - 1; j >= 0; j--) {
      const k = out.indexOf(defaults[j])
      if (k >= 0) { at = k + 1; break }
    }
    out.splice(at, 0, m)
  })
  return out
}

/** 以后新增的学生端功能 / 首页板块默认开启：保存规则时记下当时已有的项，没见过的新项自动加入 */
function withNewPortalItems(saved: StoredRules | null): Partial<Rules> | null {
  if (!saved) return saved
  const { portalModulesSeen, portalHomeSectionsSeen, ...rest } = saved
  if (rest.portalModules) rest.portalModules = addUnseen(rest.portalModules, PORTAL_MODULES, portalModulesSeen ?? LEGACY_PORTAL_MODULES)
  if (rest.portalHomeSections) rest.portalHomeSections = addUnseen(rest.portalHomeSections, PORTAL_HOME_SECTIONS, portalHomeSectionsSeen ?? LEGACY_HOME_SECTIONS)
  return rest
}

function resolveRules(stored: StoredRules | null) {
  const saved = withNewPortalItems(stored)
  const merged = { ...structuredClone(DEFAULT_RULES), ...(saved ?? {}) }
  const r = rulesSchema.safeParse(merged)
  return r.success ? r.data : structuredClone(DEFAULT_RULES)
}

function applyRules(stored: StoredRules | null) {
  Object.assign(RULES, resolveRules(stored))
  setBusinessTimezone(RULES.timezone)
}

function applyDicts(saved: Partial<Record<EditableDictKey, { values: string[]; hidden: string[] }>> | null) {
  for (const k of EDITABLE_DICTS) {
    const arr = DICTS[k] as unknown as string[]
    const conf = saved?.[k]
    arr.length = 0 // 原地修改：其他模块持有的数组引用也能看到新值
    arr.push(...(conf?.values?.length ? conf.values : DEFAULT_DICTS[k]))
    DICT_HIDDEN[k] = conf?.hidden?.filter((v) => arr.includes(v)) ?? []
  }
}

export async function loadSettings() {
  applyRules(await readJson<StoredRules>('rules'))
  applyDicts(await readJson('dicts'))
  await loadEdu()
}

type DictConf = Record<string, { values: string[]; hidden: string[] }>
async function changeDicts(edit: (all: DictConf) => void) {
  const saved = await withLock('setting', async tx => {
    const all = await readJson<DictConf>('dicts', tx) ?? {}
    edit(all)
    await writeJson('dicts', all, tx)
    return all
  })
  applyDicts(saved)
}

// 模板先读取再替换指定组；锁内只合并模板改过的组，期间有编辑则提示重试。
const dictBases = new WeakMap<DictConf, DictConf>()
export async function readDictConfig(): Promise<DictConf> {
  const all = await readJson<DictConf>('dicts') ?? {}
  dictBases.set(all, structuredClone(all))
  return all
}
export async function applyDictConfig(all: DictConf) {
  const base = dictBases.get(all)
  await changeDicts(current => {
    for (const key of EDITABLE_DICTS) {
      if (digest(base?.[key]) === digest(all[key])) continue
      if (base && digest(base[key]) !== digest(current[key])) throw stale()
      const next = all[key]
      const extra = current[key]?.values?.filter(v => !next.values.includes(v)) ?? []
      const merged = { values: [...next.values, ...extra], hidden: [...next.hidden, ...extra] }
      if (!dictSchema.safeParse(merged).success) throw badRequest(`合并历史选项后下拉选项不符合要求：${key}`)
      current[key] = merged
    }
  })
}

function validateRules(current: Rules, patch: Partial<Rules>, original?: Partial<Rules>) {
  for (const key of Object.keys(patch) as (keyof Rules)[]) {
    if (original && Object.hasOwn(original, key) && digest(current[key]) !== digest(original[key]) &&
      digest(current[key]) !== digest(patch[key])) throw stale()
  }
  const r = rulesSchema.safeParse({ ...current, ...patch })
  if (!r.success) {
    const first = r.error.issues[0]
    throw badRequest('参数错误（' + first?.path.map(String).join('.') + '）：' + (first?.message ?? ''), r.error.issues)
  }
  return r.data
}

export async function saveRules(patch: unknown, original?: Partial<Rules>): Promise<Rules> {
  const fields = (patch && typeof patch === 'object' ? patch : {}) as Partial<Rules>
  // 两项初始化自带事务，在设置锁外完成；写入前再按锁内最新值校验。
  if (fields.residenceEnabled || fields.academicEnabled) {
    const current = resolveRules(await readJson<StoredRules>('rules'))
    const next = validateRules(current, fields, original)
    if (next.residenceEnabled && !current.residenceEnabled) await (await import('../modules/residence/upgrade')).migrateVisa()
    if (next.academicEnabled && !current.academicEnabled) await (await import('../modules/application/presets')).ensureCertificate()
  }
  const stored = await withLock('setting', async tx => {
    const current = resolveRules(await readJson<StoredRules>('rules', tx))
    const data = validateRules(current, fields, original)
    const saved = { ...data, portalModulesSeen: [...PORTAL_MODULES], portalHomeSectionsSeen: [...PORTAL_HOME_SECTIONS] }
    await writeJson('rules', saved, tx)
    return saved
  })
  applyRules(stored)
  return structuredClone(RULES)
}

export async function resetRules(original?: Partial<Rules>): Promise<Rules> {
  await withLock('setting', async tx => {
    const current = resolveRules(await readJson<StoredRules>('rules', tx))
    validateRules(current, DEFAULT_RULES, original)
    await tx.setting.deleteMany({ where: { key: 'rules' } })
  })
  applyRules(null)
  return structuredClone(RULES)
}

/** 当前全部可维护的下拉选项：{ key, values, hidden, defaults } */
export function listEditableDicts() {
  return EDITABLE_DICTS.map((key) => ({
    key,
    values: [...(DICTS[key] as readonly string[])],
    hidden: [...(DICT_HIDDEN[key] ?? [])],
    defaults: DEFAULT_DICTS[key],
    version: digest([DICTS[key], DICT_HIDDEN[key] ?? []]),
  }))
}

function editDict(key: string, version: string | undefined, edit: (k: EditableDictKey, values: string[]) => DictConf[string] | null) {
  if (!(EDITABLE_DICTS as readonly string[]).includes(key)) throw badRequest('该选项不可修改')
  const k = key as EditableDictKey
  return changeDicts(all => {
    const values = all[k]?.values?.length ? all[k].values : DEFAULT_DICTS[k]
    const hidden = all[k]?.hidden?.filter(v => values.includes(v)) ?? []
    if (version && version !== digest([values, hidden])) throw stale()
    const next = edit(k, values)
    if (next) all[k] = next
    else delete all[k]
  })
}

export async function saveDict(key: string, body: unknown) {
  const parsed = dictSchema.extend({ version: z.string().optional() }).safeParse(body)
  if (!parsed.success) throw badRequest(parsed.error.issues[0]?.message ?? '参数错误')
  const values = [...new Set(parsed.data.values)]
  const hidden = [...new Set(parsed.data.hidden)].filter((v) => values.includes(v))
  if (hidden.length >= values.length) throw badRequest('至少保留一个可见选项')
  await editDict(key, parsed.data.version, (_, current) => {
    const removed = current.filter(v => !values.includes(v))
    if (removed.length) throw badRequest('已有选项不能删除，只能隐藏：' + removed.join('、'))
    return { values, hidden }
  })
}

export async function resetDict(key: string, version?: string) {
  await editDict(key, version, (k, current) => {
    // 恢复默认时保留历史选项，设为隐藏。
    const extra = current.filter(v => !DEFAULT_DICTS[k].includes(v))
    return extra.length ? { values: [...DEFAULT_DICTS[k], ...extra], hidden: extra } : null
  })
}
