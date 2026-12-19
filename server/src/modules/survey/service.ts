import { z } from 'zod'
import type { Prisma, Survey, SurveyQuestion } from '../../generated/prisma/client'
import { prisma, type Tx } from '../../lib/prisma'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { zId } from '../../lib/http'
import { campusLimit, inCampus, type StaffPrincipal } from '../../plugins/auth'

const text = (n: number) => z.string().trim().max(n).nullish().transform(v => v || null)
const ids = z.array(zId).max(500).default([]).transform(v => [...new Set(v)])
export const definition = z.object({
  kind: z.enum(['GENERAL', 'EVAL', 'PUBLIC']), title: z.string().trim().min(1, '请填写名称').max(120),
  description: text(3000), thanksText: text(500), campusId: zId.nullish(), anonymous: z.boolean().default(false),
  openAt: z.coerce.date().nullish(), closeAt: z.coerce.date().nullish(),
  publicToLead: z.boolean().default(false), channelId: zId.nullish(), shareWithTeacher: z.boolean().default(true),
  minShow: z.number().int().min(3).max(500).default(3), assignAll: z.boolean().default(false),
  classGroupIds: ids, studentIds: ids,
  questions: z.array(z.object({
    type: z.enum(['SINGLE', 'MULTI', 'RATING', 'TEXT']), title: z.string().trim().min(1, '请填写题干').max(500),
    help: text(1000), required: z.boolean().default(true), scale: z.union([z.literal(5), z.literal(10)]).default(5),
    options: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
  })).min(1).max(60),
})
export const questions = { orderBy: { sort: 'asc' } } as const
export const answerBody = z.object({ answers: z.record(z.string(), z.unknown()) })
export const options = (q: SurveyQuestion): string[] => q.options ? JSON.parse(q.options) : []
export const dto = (q: SurveyQuestion) => ({ id: q.id, type: q.type, title: q.title, help: q.help, required: q.required, scale: q.scale, options: options(q) })

export function scope(me: StaffPrincipal) {
  const campuses = campusLimit(me)
  return { deletedAt: null, ...(campuses && { campusId: { in: campuses } }), ...(campuses && me.dataScope === 'SELF' && { createdById: me.id }) }
}
export async function managed(me: StaffPrincipal, id: number) {
  const s = await prisma.survey.findFirst({ where: { id, ...scope(me) }, include: { questions, targets: true } })
  if (!s) throw notFound()
  return s
}

export function state(s: Pick<Survey, 'status' | 'openAt' | 'closeAt'>, now = new Date()) {
  if (s.status === 'DRAFT') return 'DRAFT'
  if (s.status === 'CLOSED' || (s.closeAt && s.closeAt <= now)) return 'CLOSED'
  if (s.openAt && s.openAt > now) return 'WAITING'
  return 'OPEN'
}
export function assertOpen(s: Survey) {
  if (s.deletedAt || state(s) !== 'OPEN') throw badRequest('问卷未开放或已结束')
}

export async function draft(me: StaffPrincipal, b: z.infer<typeof definition>) {
  if (!inCampus(me, b.campusId)) throw forbidden('只能选择可管理的校区')
  if (b.campusId && !await prisma.campus.count({ where: { id: b.campusId, deletedAt: null } })) throw badRequest('只能选择可管理的校区')
  if (b.closeAt && b.openAt && b.closeAt <= b.openAt) throw badRequest('截止时间必须晚于开始时间')
  const assignAll = b.kind === 'GENERAL' && b.assignAll
  const publicToLead = b.kind === 'PUBLIC' && b.publicToLead
  if (publicToLead && (b.anonymous || !b.campusId)) throw badRequest('转为线索须选择校区并关闭匿名')
  if (publicToLead && b.channelId && !await prisma.channel.count({ where: { id: b.channelId, active: true } })) throw badRequest('参数错误')
  const classIds = b.kind === 'PUBLIC' || assignAll ? [] : b.classGroupIds
  const studentIds = b.kind === 'GENERAL' && !assignAll ? b.studentIds : []
  const campusId = b.campusId ?? null
  const where = { deletedAt: null, ...(campusId && { campusId }) }
  if (classIds.length && await prisma.classGroup.count({ where: { ...where, id: { in: classIds } } }) !== classIds.length) {
    throw badRequest('班课不存在，或不在您的数据范围内')
  }
  if (studentIds.length && await prisma.student.count({ where: { ...where, id: { in: studentIds }, status: 'ENROLLED' } }) !== studentIds.length) {
    throw badRequest('部分学员不存在，或不在您的数据范围内')
  }
  return {
    kind: b.kind, title: b.title, description: b.description, thanksText: b.thanksText, campusId, anonymous: b.anonymous,
    openAt: b.openAt ?? null, closeAt: b.closeAt ?? null, assignAll, publicToLead, channelId: publicToLead ? b.channelId ?? null : null,
    shareWithTeacher: b.kind === 'EVAL' && b.shareWithTeacher, minShow: b.minShow,
    targets: { create: [...classIds.map(classGroupId => ({ classGroupId })), ...studentIds.map(studentId => ({ studentId }))] },
    questions: { create: b.questions.map(({ options, ...q }, sort) => {
      const choice = q.type === 'SINGLE' || q.type === 'MULTI'
      if (choice && (options.length < 2 || new Set(options).size !== options.length)) throw badRequest('请至少填写两个不同的选项')
      return { ...q, sort, options: choice ? JSON.stringify(options) : null }
    }) },
  }
}


/** 发布时生成名单。补加只写新增的行；已指派学员的授课老师保持不变。 */
export async function addRecipients(tx: Tx, s: Survey & { targets: { classGroupId: number | null; studentId: number | null }[] }) {
  const campus = s.campusId ? { campusId: s.campusId } : {}
  const eligible = { ...campus, status: 'ENROLLED', deletedAt: null }
  const classIds = s.targets.flatMap(t => t.classGroupId ? [t.classGroupId] : [])
  const studentIds = s.targets.flatMap(t => t.studentId ? [t.studentId] : [])
  const groups = await tx.classGroup.findMany({
    where: { ...campus, id: { in: classIds }, deletedAt: null },
    select: { id: true, teacherId: true, students: { where: { student: eligible }, select: { studentId: true } } },
  })
  if (groups.length !== classIds.length) throw badRequest('班课不存在，或不在您的数据范围内')
  const existing = await tx.surveyRecipient.findMany({ where: { surveyId: s.id }, select: { studentId: true, classGroupId: true, teacherId: true } })
  const seen = new Set(existing.map(r => `${r.studentId}:${r.classGroupId}`))
  const teachers = new Map(existing.map(r => [r.classGroupId, r.teacherId]))
  const rows: Prisma.SurveyRecipientCreateManyInput[] = []
  function add(studentId: number, classGroupId = 0, teacherId: number | null = null) {
    const key = `${studentId}:${classGroupId}`
    if (seen.has(key)) return
    seen.add(key)
    rows.push({ surveyId: s.id, studentId, classGroupId, teacherId })
  }
  for (const g of groups) {
    const teacherId = teachers.get(g.id) ?? g.teacherId
    if (s.kind === 'EVAL' && !teacherId) throw badRequest('授课评价需要班课主讲老师')
    for (const m of g.students) {
      if (s.kind === 'EVAL') add(m.studentId, g.id, teacherId)
      else add(m.studentId)
    }
  }
  if (s.assignAll || studentIds.length) {
    const students = await tx.student.findMany({ where: { ...eligible, ...(!s.assignAll && { id: { in: studentIds } }) }, select: { id: true } })
    for (const st of students) add(st.id)
  }
  if (!rows.length && !existing.length) throw badRequest('没有符合条件的在籍学员')
  if (rows.length) await tx.surveyRecipient.createMany({ data: rows })
  return [...new Set(rows.map(r => r.studentId))]
}

type Answer = string | number | number[]
export function checkAnswers(qs: SurveyQuestion[], data: Record<string, unknown>) {
  const out: Record<string, Answer> = {}
  if (Object.keys(data).some(k => !qs.some(q => String(q.id) === k))) throw badRequest('参数错误')
  for (const [i, q] of qs.entries()) {
    const v = data[q.id]
    const missing = v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && !v.length)
    if (missing && !q.required) continue
    const count = options(q).length
    const choice = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < count
    if (q.type === 'SINGLE' && choice(v)) out[q.id] = v
    else if (q.type === 'MULTI' && Array.isArray(v) && v.length > 0 && v.length <= count && v.every(choice) && new Set(v).size === v.length) out[q.id] = v
    else if (q.type === 'RATING' && typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= q.scale) out[q.id] = v
    else if (q.type === 'TEXT' && typeof v === 'string' && v.trim() && v.length <= 2000) out[q.id] = v.trim()
    else throw badRequest(`请检查第 ${i + 1} 题的回答`)
  }
  const json = JSON.stringify(out)
  if (Buffer.byteLength(json) > 65000) throw badRequest('回答内容过长')
  return json
}

export function summarize(qs: SurveyQuestion[], rows: { answers: string }[]) {
  const answers: Record<string, Answer>[] = rows.map(r => JSON.parse(r.answers))
  return qs.map(q => {
    const values = answers.map(a => a[q.id]).filter(v => v != null)
    const rating = q.type === 'RATING'
    const labels = rating ? Array.from({ length: q.scale }, (_, i) => String(i + 1)) : options(q)
    const counts = labels.map(() => 0)
    let sum = 0
    for (const v of values) {
      if (typeof v === 'number') { counts[rating ? v - 1 : v]++; sum += v }
      else if (Array.isArray(v)) for (const i of v) counts[i]++
    }
    return {
      ...dto(q), answered: values.length, labels, counts,
      average: rating && values.length ? Number((sum / values.length).toFixed(2)) : null,
      // 文本按内容排列，不暴露匿名回复的提交顺序或跨题对应关系。
      texts: values.filter((v): v is string => typeof v === 'string').sort(),
    }
  })
}
