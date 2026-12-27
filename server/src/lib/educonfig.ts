/**
 * 教学配置（后台「成绩与档案设置」）：
 *   examTypes      学员档案里可录入的考试 / 证书类型（等级、总分、分科、可录回数、考试月份）
 *   gradeTemplates 成绩管理里新建考试时可选用的科目模板
 *   profileFields  学员档案字段：显示 / 隐藏、必填、自定义名称
 * 保存在 Setting 'edu'；未保存时使用默认行业模板（日本升学私塾）。
 * 与 RULES 一样，EDU 是可变对象，保存后原地更新，其他模块直接读取即可。
 */
import { z } from 'zod'
import { prisma, type Tx } from './prisma'
import { withLock } from './lock'
import { digest, stale } from './version-guard'
import { badRequest } from './errors'
import { DEFAULT_PRESET, findPreset } from './presets-data'

// ------------------------------------------------------------------
// 类型与校验
// ------------------------------------------------------------------

const code = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{1,30}$/, '代码只能包含字母、数字、下划线和短横线（1–30 位）')
  .refine((v) => !['__proto__', 'constructor', 'prototype'].includes(v), '该代码为保留字，请换一个')
const name = z.string().trim().min(1, '请填写名称').max(40, '名称最多 40 个字')

export const subjectSchema = z.object({
  key: code,
  name,
  max: z.coerce.number({ error: '满分必须是数字' }).positive('满分必须大于 0').max(100000),
  /** 及格线（空 = 满分的 60%） */
  pass: z.coerce.number().min(0).nullable().optional(),
  /** 在档案「成绩概览」中显示该科最高分（如 EJU 日语） */
  highlight: z.boolean().optional(),
  hidden: z.boolean().optional(),
})
export type SubjectDef = z.infer<typeof subjectSchema>

/** 总分算法：sum 各科相加；avg 各科平均（按 scoreStep 取整，如雅思 0.5）；manual 手动填写总分 */
export const TOTAL_MODES = ['sum', 'avg', 'manual'] as const
export type TotalMode = (typeof TOTAL_MODES)[number]

const uniqueKeys = (list: { key: string }[]) => new Set(list.map((s) => s.key.toLowerCase())).size === list.length

export const examTypeSchema = z
  .object({
    code,
    name,
    /** 档案中的分组标题（如「语言能力」「升学考试」），同组的简单考试并排显示 */
    group: z.string().trim().max(30).default(''),
    levels: z.array(z.string().trim().min(1).max(20)).max(30).default([]),
    /** 总分满分（无分科时使用；空 = 不限） */
    scoreMax: z.coerce.number().positive().nullable().default(null),
    scoreStep: z.coerce.number().positive().max(100).default(1),
    subjects: z.array(subjectSchema).max(30).default([]),
    totalMode: z.enum(TOTAL_MODES).default('sum'),
    /** 最多可录入几回（1 = 只录一次） */
    maxAttempts: z.coerce.number().int().min(1).max(20).default(1),
    /** 固定考试月份（如 JLPT 7 / 12 月）；为空则按年月自由选择 */
    months: z.array(z.coerce.number().int().min(1).max(12)).max(12).default([]),
    hidden: z.boolean().default(false),
  })
  .refine((e) => uniqueKeys(e.subjects), { message: '同一考试中的科目代码不能重复', path: ['subjects'] })
export type ExamTypeDef = z.infer<typeof examTypeSchema>

export const gradeTemplateSchema = z
  .object({
    id: code,
    name,
    subjects: z.array(subjectSchema).min(1, '至少一个科目').max(30),
    totalMode: z.enum(TOTAL_MODES).default('sum'),
    scoreStep: z.coerce.number().positive().max(100).default(1),
  })
  .refine((e) => uniqueKeys(e.subjects), { message: '同一模板中的科目代码不能重复', path: ['subjects'] })
export type GradeTemplate = z.infer<typeof gradeTemplateSchema>

/** 可配置的学员档案字段（exams / admissions 为整块区域） */
export const PROFILE_FIELDS = [
  'nameAlt', 'gender', 'birthday', 'nationality', 'phone', 'phoneCn', 'wechat', 'qq', 'email', 'address', 'visaStatus',
  'emergency', 'arrivedAt', 'enrollTerm', 'channel', 'organization',
  'education', 'graduatedSchool', 'graduatedMajor', 'graduatedAt', 'languageSchool', 'subjectCategory',
  'targetUniversity', 'targetMajor', 'targetDegree', 'researchTheme',
  'exams', 'admissions',
] as const
export type ProfileField = (typeof PROFILE_FIELDS)[number]
/** 不支持「必填」的字段（整块区域 / 单选） */
export const NO_REQUIRED: ProfileField[] = ['exams', 'admissions', 'gender']

const fieldConfSchema = z.object({
  hidden: z.boolean().optional(),
  required: z.boolean().optional(),
  label: z.string().trim().max(30).optional(),
})
export type FieldConf = z.infer<typeof fieldConfSchema>

/** 自定义档案字段：机构自己添加的字段（值存在 Student.customFields） */
export const CUSTOM_FIELD_TYPES = ['text', 'textarea', 'number', 'date', 'select', 'boolean'] as const
export const customFieldSchema = z
  .object({
    /** 字段代码：保存后不要再改（学员已填的值按代码保存） */
    key: z.string().trim().regex(/^[a-z][a-z0-9_]{0,29}$/, '字段代码只能是小写字母开头的字母、数字、下划线（最多 30 位）'),
    label: z.string().trim().min(1, '请填写字段名称').max(30),
    type: z.enum(CUSTOM_FIELD_TYPES),
    /** 下拉选项（type = select） */
    options: z.array(z.string().trim().min(1).max(50)).max(50).default([]),
    /** 显示在档案的哪一栏：basic 基本信息 / education 院校信息 */
    section: z.enum(['basic', 'education']).default('basic'),
    required: z.boolean().default(false),
    hidden: z.boolean().default(false),
  })
  .refine((f) => f.type !== 'select' || f.options.length > 0, { message: '下拉字段至少需要一个选项', path: ['options'] })
export type CustomField = z.infer<typeof customFieldSchema>

export const eduSchema = z
  .object({
    preset: z.string().trim().max(30).optional(),
    examTypes: z.array(examTypeSchema).max(50),
    gradeTemplates: z.array(gradeTemplateSchema).max(50),
    profileFields: z.partialRecord(z.enum(PROFILE_FIELDS), fieldConfSchema).default({}),
    customFields: z.array(customFieldSchema).max(50).default([]),
  })
  .refine((c) => new Set(c.customFields.map((f) => f.key)).size === c.customFields.length, {
    message: '自定义字段代码不能重复',
    path: ['customFields'],
  })
  .refine((c) => new Set(c.examTypes.map((e) => e.code.toUpperCase())).size === c.examTypes.length, {
    message: '考试类型代码不能重复',
    path: ['examTypes'],
  })
  .refine((c) => new Set(c.gradeTemplates.map((e) => e.id.toLowerCase())).size === c.gradeTemplates.length, {
    message: '模板代码不能重复',
    path: ['gradeTemplates'],
  })
export type EduConfig = z.infer<typeof eduSchema>

// ------------------------------------------------------------------
// 当前配置
// ------------------------------------------------------------------

/** 未保存配置时使用默认行业模板 */
export function defaultEdu(): EduConfig {
  return { preset: DEFAULT_PRESET, customFields: [], ...structuredClone(findPreset(DEFAULT_PRESET)!.edu) }
}
const defaults = defaultEdu

export const EDU: EduConfig = defaultEdu()

function apply(saved: unknown) {
  const r = saved ? eduSchema.safeParse(saved) : null
  const next = r?.success ? r.data : defaults()
  EDU.preset = next.preset
  EDU.examTypes = next.examTypes
  EDU.gradeTemplates = next.gradeTemplates
  EDU.profileFields = next.profileFields
  EDU.customFields = next.customFields
}

export async function loadEdu() {
  const row = await prisma.setting.findUnique({ where: { key: 'edu' } })
  let saved: unknown = null
  try {
    saved = row ? JSON.parse(row.value) : null
  } catch {
    saved = null
  }
  apply(saved)
}

/** 正在被学员档案使用的考试类型代码（不可删除，只能隐藏） */
export async function examCodesInUse(tx: Tx = prisma): Promise<string[]> {
  const rows = await tx.studentExam.groupBy({ by: ['examType'] })
  return rows.map((r) => r.examType)
}

const fields = ['preset', 'examTypes', 'gradeTemplates', 'profileFields', 'customFields'] as const
export function eduVersions(conf: EduConfig) {
  const normalized = eduSchema.parse(conf)
  return Object.fromEntries(fields.map(k => [k, digest(normalized[k])]))
}

export async function updateEdu(build: (current: EduConfig, tx: Tx) => Promise<EduConfig>) {
  const saved = await withLock('setting', async tx => {
    const row = await tx.setting.findUnique({ where: { key: 'edu' } })
    let current = eduSchema.parse(defaultEdu())
    if (row) {
      try { current = eduSchema.parse(JSON.parse(row.value)) } catch { /* 与 loadEdu 的历史配置回退一致 */ }
    }
    const next = await build(current, tx)
    const value = JSON.stringify(next)
    await tx.setting.upsert({ where: { key: 'edu' }, create: { key: 'edu', value }, update: { value } })
    return next
  })
  apply(saved)
  return saved
}

export async function saveEdu(body: unknown) {
  const input = z.object({ updatedAt: z.record(z.string(), z.string()).optional() }).passthrough().safeParse(body)
  if (!input.success) throw badRequest('参数错误')
  const { updatedAt, ...patch } = input.data
  return updateEdu(async (current, tx) => {
    const parsed = eduSchema.safeParse({ ...current, ...patch })
    if (!parsed.success) {
      const i = parsed.error.issues[0]
      throw badRequest(`参数错误（${i?.path.map(String).join('.')}）：${i?.message ?? ''}`, parsed.error.issues)
    }
    const next = parsed.data
    for (const key of fields) {
      if (Object.hasOwn(patch, key) && updatedAt?.[key] && updatedAt[key] !== digest(current[key]) && digest(next[key]) !== digest(current[key])) throw stale()
    }
    if (patch.examTypes) {
      const used = await examCodesInUse(tx)
      const removed = used.filter(code => !next.examTypes.some(e => e.code === code))
      if (removed.length) throw badRequest(`以下考试类型已有学员成绩，不能删除（可设为隐藏）：${removed.join('、')}`)
      for (const def of next.examTypes.filter(e => used.includes(e.code))) {
        const old = current.examTypes.find(e => e.code === def.code)
        if (!old) continue
        if (old.subjects.some(s => !def.subjects.some(n => n.key === s.key))) throw badRequest('已有成绩的考试类型不能删除分科')
        if (def.maxAttempts < old.maxAttempts) {
          const records = await tx.studentExam.groupBy({ by: ['studentId'], where: { examType: def.code }, _count: true, _max: { attempt: true } })
          if (records.some(r => r._count > def.maxAttempts || (r._max.attempt ?? 0) > def.maxAttempts)) throw badRequest('考试次数上限不能低于已有记录')
        }
      }
    }
    return next
  })
}

export async function writeEdu(conf: EduConfig) {
  await updateEdu(async () => conf)
}

// ------------------------------------------------------------------
// 工具
// ------------------------------------------------------------------

export const findExamType = (c: string) => EDU.examTypes.find((e) => e.code === c)

/** 字段配置（含默认：最终学历、语言学校默认必填） */
export function fieldConf(f: ProfileField): FieldConf {
  return EDU.profileFields[f] ?? {}
}

/**
 * 校验并规整自定义字段的值：只保留已定义的字段，按类型转换，检查必填与下拉选项。
 * 已删除或隐藏的字段：保留学员原来的值（old），不会因为改了设置而丢数据。
 */
export function cleanCustomFields(raw: unknown, old: Record<string, unknown> = {}): Record<string, string | number | boolean> {
  return cleanFieldValues(EDU.customFields, raw, old)
}

/** 也可传入提交时冻结的表单定义，不依赖或改写当前档案配置。 */
export function cleanFieldValues(fields: readonly CustomField[], raw: unknown, old: Record<string, unknown> = {}): Record<string, string | number | boolean> {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const out: Record<string, string | number | boolean> = {}
  // 先保留旧值中当前表单不会提交的字段（已删除 / 已隐藏）
  const active = new Set(fields.filter((f) => !f.hidden).map((f) => f.key))
  for (const [k, v] of Object.entries(old)) if (!active.has(k) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) out[k] = v
  for (const f of fields) {
    if (f.hidden) continue
    let v = input[f.key]
    if (typeof v === 'string') v = v.trim()
    const empty = v === undefined || v === null || v === '' || (f.type === 'boolean' && v === false && f.required)
    if (empty) {
      if (f.required) throw badRequest(`${f.label}为必填项`)
      continue
    }
    switch (f.type) {
      case 'number': {
        const n = typeof v === 'number' ? v : Number(v)
        if (!Number.isFinite(n)) throw badRequest(`${f.label}必须是数字`)
        out[f.key] = n
        break
      }
      case 'boolean':
        out[f.key] = v === true || v === 'true' || v === 1 || v === '1'
        break
      case 'date':
        if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw badRequest(`${f.label}的日期格式应为 YYYY-MM-DD`)
        out[f.key] = v
        break
      case 'select':
        if (typeof v !== 'string' || !f.options.includes(v)) throw badRequest(`${f.label}不在可选范围内`)
        out[f.key] = v
        break
      default:
        if (typeof v !== 'string') v = String(v)
        out[f.key] = (v as string).slice(0, f.type === 'textarea' ? 3000 : 200)
    }
  }
  return out
}

export function parseCustomFields(json: string | null | undefined): Record<string, string | number | boolean> {
  if (!json) return {}
  try {
    const v = JSON.parse(json)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

/** 按总分算法计算总分；没有任何分数时返回 null */
export function computeTotal(subjects: SubjectDef[], scores: Record<string, number>, mode: TotalMode, step = 1): number | null {
  const vals = subjects.map((s) => scores[s.key]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (!vals.length || mode === 'manual') return null
  const sum = vals.reduce((a, b) => a + b, 0)
  if (mode === 'sum') return Math.round(sum * 100) / 100
  const avg = sum / vals.length
  return Math.round(avg / step) * step
}

/** 校验并规整分科成绩：只保留配置中的科目，范围 0..满分 */
export function cleanScores(subjects: SubjectDef[], raw: Record<string, unknown> | null | undefined, label: string): Record<string, number> {
  const out: Record<string, number> = {}
  if (!raw) return out
  for (const s of subjects) {
    const v = Object.hasOwn(raw, s.key) ? raw[s.key] : undefined
    if (v === null || v === undefined || v === '') continue
    const n = Number(v)
    if (!Number.isFinite(n)) throw badRequest(`${label}「${s.name}」分数无效`)
    if (n < 0 || n > s.max) throw badRequest(`${label}「${s.name}」分数应在 0–${s.max} 之间`)
    out[s.key] = n
  }
  return out
}

export function parseScores(json: string | null | undefined): Record<string, number> {
  if (!json) return {}
  try {
    const v = JSON.parse(json)
    return v && typeof v === 'object' ? (v as Record<string, number>) : {}
  } catch {
    return {}
  }
}
