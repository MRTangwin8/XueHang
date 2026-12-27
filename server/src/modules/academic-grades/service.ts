import { claimVersion, zVersion, stale } from '../../lib/version-guard'
import { z } from 'zod'
import type { CourseGrade } from '../../generated/prisma/client'
import { badRequest, conflict, forbidden } from '../../lib/errors'
import { letterFor, SCALE_PRESETS, scaleSchema, type ScaleStep } from '../../lib/gradescale'
import { zId } from '../../lib/http'
import { prisma, type Tx } from '../../lib/prisma'
import { hasPerm, perm, type StaffPrincipal } from '../../plugins/auth'
import { atomic, label, scope, setting } from '../academic/shared'
import { grid } from '../gradebook/service'

export const review = { preHandler: perm('academic.grade') }
export const settingsKey = 'academic.grading'
export const reason = z.string().trim().min(1, '请填写理由').max(1000)
export const presets = {
  japanese: SCALE_PRESETS.japanese,
  sabcf: SCALE_PRESETS.sabcf.map((s, i) => ({ ...s, gp: 4 - i })),
  passFail: SCALE_PRESETS.passFail,
}
export const settingsSchema = z.object({
  includeFailed: z.boolean(), retake: z.enum(['latest', 'best']),
  scale: scaleSchema.refine(steps => new Set(steps.map(s => s.letter)).size === steps.length,
    '等级名称不能重复').refine(steps => steps.every(s => s.pass !== undefined) && steps.some(s => s.pass),
    '请标明各等级是否及格，且至少要有一个及格等级').refine(steps =>
    steps.every(s => s.gp !== undefined && s.gp <= 100) || (steps.length === 2 && steps[0].pass && !steps[1].pass && steps.every(s => s.gp === undefined)),
    '除合格制外，每级都须设置 0 到 100 的绩点'),
})
export const grading = (tx: Tx) => setting<z.infer<typeof settingsSchema>>(tx, settingsKey,
  { scale: presets.japanese, includeFailed: true, retake: 'latest' })

export const markBody = z.object({ updatedAt: zVersion, mark: z.enum(['W','INC']).optional(), score: z.number().min(0).max(100).nullish(), letter: z.string().trim().min(1).max(4).nullish(),
  reason: reason.optional() }).refine(b => [b.mark,b.score,b.letter].filter(x => x != null).length === 1, '请填写分数或选择等级，二选一')
export const reviewBody = z.object({ versions: z.array(z.object({ id: zId, updatedAt: zVersion })).optional(), gradeIds: z.array(zId).min(1).max(500).optional(), reason: reason.optional() })

export function mark(scale: ScaleStep[], score: number | null, manual?: string | null) {
  if (score != null && (score < 0 || score > 100)) throw badRequest('成绩须在 0 到 100 分之间')
  const letter = manual ?? letterFor(score, scale)
  const step = scale.find(s => s.letter === letter)
  if (letter && !step) throw badRequest('请选择当前刻度中的等级')
  return { mark:null, score, letter, gp: step?.gp ?? null, passed: !!step?.pass, countsInGpa: step?.gp != null }
}

export async function sections(tx: Tx, me: StaffPrincipal, id?: number, pending = false) {
  const canReview = hasPerm(me, 'academic.grade')
  const rows = await tx.academicSection.findMany({
    where: { id, ...(pending && { grades: { some: { status: 'SUBMITTED', kind: 'GRADE', student: { ...scope(me), deletedAt: null } } } }),
      term: { ...scope(me), deletedAt: null, campus: { deletedAt: null } }, course: { deletedAt: null },
      classGroup: { ...scope(me), deletedAt: null, ...(!canReview && { teacherId: me.id }) } },
    select: { id: true, classGroup: { select: { ...label, teacherId: true, campusId: true } },
      term: { select: { ...label, campusId: true } }, course: { select: { ...label, code: true, credits: true, campusId: true } } },
    orderBy: [{ term: { startDate: 'desc' } }, { id: 'desc' }],
  })
  return rows.filter(s => s.classGroup.campusId === s.term.campusId && (!s.course.campusId || s.course.campusId === s.term.campusId))
    .map(s => ({ ...s, canTeach: s.classGroup.teacherId === me.id, canReview }))
}

export async function roster(tx: Tx, me: StaffPrincipal, id: number) {
  const [section] = await sections(tx, me, id)
  if (!section) throw forbidden()
  const [students, grades, { scale }] = await Promise.all([
    tx.courseRegistration.findMany({ where: { sectionId: id, termId: section.term.id, status: 'CONFIRMED',
      student: { deletedAt: null, campusId: section.term.campusId } }, select: { student: { select: { ...label, studentNo: true } } },
      orderBy: { student: { studentNo: 'asc' } } }),
    tx.courseGrade.findMany({ where: { sectionId: id, kind: 'GRADE' }, include: { attempts: { where: { type: { not: 'ORIGINAL' } }, orderBy: { id: 'desc' }, take: 1, select: { type: true, rawScore: true } } } }), grading(tx),
  ])
  const existing = new Map(grades.map(({ attempts, ...g }) => [g.studentId, g]))
  const attempts = new Map(grades.map(g => [g.studentId, g.attempts[0]]))
  return { section, scale, rows: students.map(({ student }) => ({ student, attempt: attempts.get(student.id), grade: existing.get(student.id) ?? null })) }
}

export async function log(tx: Tx, byUserId: number, action: string, before: CourseGrade | null, after: CourseGrade, reason?: string) {
  await tx.courseGradeLog.create({ data: { gradeId: after.id, byUserId, action, reason,
    before: before ? JSON.stringify(before) : null, after: JSON.stringify(after) } })
}

export async function change(tx: Tx, me: StaffPrincipal, grade: CourseGrade, action: string, data: Partial<CourseGrade>, reason?: string) {
  // Excel 导入也通过这里写分，不能绕过锁定后的资格核定。
  if (action === 'UPDATE' && grade.sectionId && (data.score != null || data.letter != null)
    && await ineligible(tx, grade.sectionId, grade.studentId)) throw forbidden()
  const { count } = await tx.courseGrade.updateMany({ where: { id: grade.id, status: grade.status, updatedAt: grade.updatedAt }, data })
  if (count !== 1) throw conflict('成绩状态已变化，请刷新后重试')
  const updated = await tx.courseGrade.findUniqueOrThrow({ where: { id: grade.id } })
  await log(tx, me.id, action, grade, updated, reason)
  return updated
}

const ungraded = (mark:string) => ({ mark, score:null, letter:null, passed:false, countsInGpa:false, gp:null })
async function examStatus(tx: Tx, sectionId: number, studentId: number) {
  const section = await tx.academicSection.findUniqueOrThrow({
    where: { id: sectionId },
    select: { examLockedAt: true, eligibility: { where: { studentId }, select: { eligible: true } } },
  })
  return section.examLockedAt ? section.eligibility[0]?.eligible ?? null : true
}

export async function ineligible(tx: Tx, sectionId: number, studentId: number) {
  const eligible = await examStatus(tx, sectionId, studentId)
  if (eligible == null) throw badRequest('该学生尚未核定考试资格，请先解锁并重新锁定')
  return !eligible
}
// 只占父行，不改变资格或科目表单的版本。读版本后若有实际修改，重新开事务取最新值。
export async function lockedGrades<T>(target: number | number[], fn: (tx: Tx) => Promise<T>) {
  const retry = new Error()
  for (let i = 0; ; i++) {
    const select = { id: true, updatedAt: true }
    const heads = Array.isArray(target)
      ? await prisma.academicCourse.findMany({ where: { id: { in: target } }, select, orderBy: { id: 'asc' } })
      : await prisma.academicSection.findMany({ where: { id: target }, select })
    if (heads.length !== (Array.isArray(target) ? target.length : 1)) throw forbidden()
    try {
      return await atomic(async tx => {
        for (const where of heads) {
          const data = { updatedAt: where.updatedAt }
          const lock = Array.isArray(target) ? await tx.academicCourse.updateMany({ where, data }) : await tx.academicSection.updateMany({ where, data })
          if (!lock.count) throw retry
        }
        return fn(tx)
      })
    } catch (err) {
      if (err !== retry && (err as { code?: string }).code !== 'P2034') throw err
      if (i === 3) throw stale()
    }
  }
}

export async function generate(tx: Tx, me: StaffPrincipal, id: number, versions?: z.infer<typeof reviewBody>['versions']) {
  const { section, rows, scale } = await roster(tx, me, id)
  if (!section.canTeach) throw forbidden()
  const opened = new Map(versions?.map(v => [v.id, v.updatedAt]))
  const book = await grid(tx, section.classGroup)
  const totals = new Map(book.rows.map(r => [r.studentId, r.total]))
  let count = 0
  const skippedRows: { name: string; reason: string }[] = []
  for (const { student, grade } of rows) {
    if (grade && (grade.status !== 'DRAFT' || grade.mark === 'W' || await tx.courseGradeAttempt.count({where:{gradeId:grade.id}}))) continue
    const eligible = await examStatus(tx, id, student.id)
    if (eligible == null) {
      skippedRows.push({ name: student.name, reason: '该学生尚未核定考试资格，请先解锁并重新锁定' })
      continue
    }
    const blocked = !eligible
    if (!blocked && grade?.mark === 'INC') continue
    if (grade && versions && (!opened.has(grade.id) || (opened.get(grade.id) && Date.parse(opened.get(grade.id)!) !== +grade.updatedAt))) throw stale()
    const score = totals.get(student.id) ?? null
    if (!blocked && score != null && (!Number.isFinite(score) || score < 0 || score > 100)) {
      skippedRows.push({ name: student.name, reason: '成绩须在 0 到 100 分之间' })
      continue
    }
    const values = { ...(blocked ? ungraded('NE') : mark(scale, score)), credits: section.course.credits }
    if (grade) await change(tx, me, grade, 'UPDATE', values)
    else {
      const created = await tx.courseGrade.create({ data: { studentId: student.id, termId: section.term.id,
        courseId: section.course.id, sectionId: id, ...values } })
      await log(tx, me.id, 'CREATE', null, created)
    }
    count++
  }
  return { count, skipped: skippedRows.length, skippedRows }
}

export async function edit(tx: Tx, me: StaffPrincipal, id: number, body: z.infer<typeof markBody>) {
  await claimVersion(body.updatedAt, updatedAt => tx.courseGrade.updateMany({ where: { id, updatedAt }, data: { updatedAt: new Date() } }))
  if (!body.updatedAt) await tx.courseGrade.updateMany({ where: { id }, data: { updatedAt: new Date() } })
  const target = await tx.courseGrade.findFirst({ where: { id, kind: 'GRADE' }, select: { sectionId: true } })
  if (!target?.sectionId) throw forbidden()
  const { section, rows, scale } = await roster(tx, me, target.sectionId)
  const grade = rows.find(r => r.grade?.id === id)?.grade
  if (!grade) throw forbidden()
  const confirmed = grade.status === 'CONFIRMED'
  if (!(confirmed ? section.canReview : section.canTeach)) throw forbidden()
  if (grade.status === 'SUBMITTED') throw conflict('已提交的成绩须先退回才能修改')
  if (confirmed && !body.reason) throw badRequest('修改已确认的成绩必须填写理由')
  if (body.mark && body.mark !== 'W' && await ineligible(tx, target.sectionId, grade.studentId)) throw forbidden()
  const last = await tx.courseGradeAttempt.findFirst({where:{gradeId:id,type:{not:'ORIGINAL'}},orderBy:{id:'desc'}})
  if (last && !body.mark && body.score == null) throw badRequest('参数错误')
  const score = last?.type === 'RESIT' && body.score != null ? Math.min(body.score,scale.filter(s => s.pass).at(-1)!.min) : body.score ?? null
  const values = body.mark ? ungraded(body.mark) : mark(scale,score,body.letter)
  if (last) await tx.courseGradeAttempt.update({where:{id:last.id},data:{
    rawScore:body.score ?? undefined,score:values.score,letter:values.letter,mark:values.mark,byUserId:me.id,createdAt:new Date(),
  }})
  return change(tx,me,grade,'UPDATE',values,body.reason)
}

export async function transition(tx: Tx, me: StaffPrincipal, id: number, action: 'submit' | 'confirm' | 'return',
  body: z.infer<typeof reviewBody>) {
  const { section, rows, scale } = await roster(tx, me, id)
  if (!(action === 'submit' ? section.canTeach : section.canReview)) throw forbidden()
  if (action === 'return' && !body.reason) throw badRequest('退回成绩必须填写理由')
  const status = action === 'submit' ? 'DRAFT' : 'SUBMITTED'
  const ids = body.gradeIds && new Set(body.gradeIds)
  const grades = rows.flatMap(({ grade: g }) => g?.status === status && (!ids || ids.has(g.id)) ? [g] : [])
  if (!grades.length || (ids && grades.length !== ids.size)) throw conflict('成绩状态已变化，请刷新后重试')
  const versions = new Map(body.versions?.map(v => [v.id, v.updatedAt]))
  if (body.versions && (versions.size !== grades.length || grades.some(g => !versions.has(g.id) ||
    (versions.get(g.id) && Date.parse(versions.get(g.id)!) !== g.updatedAt.getTime())))) throw stale()
  const now = new Date()
  for (const g of grades) {
    if (action === 'return') {
      await change(tx, me, g, 'REOPEN', { status: 'DRAFT', submittedAt: null, submittedById: null, note: body.reason }, body.reason)
      continue
    }
    if (g.mark !== 'W' && (g.mark === 'NE') !== await ineligible(tx,id,g.studentId)) throw conflict('记录已变化，请刷新后重试')
    if (!g.letter && !g.mark) throw badRequest('请先补齐所有学员的分数或等级')
    if (!g.mark && g.score!=null) {
      const last=await tx.courseGradeAttempt.findFirst({where:{gradeId:g.id},orderBy:{id:'desc'}})
      if (last?.type==='RESIT' && g.score!==Math.min(last.rawScore ?? g.score,scale.filter(s=>s.pass).at(-1)!.min))
        throw conflict('等级刻度已变化，请重新核对草稿后提交')
    }
    const values = g.mark ? ungraded(g.mark) : mark(scale, g.score, g.score == null ? g.letter : null)
    if (values.letter !== g.letter || values.passed !== g.passed || values.gp !== g.gp)
      throw conflict('等级刻度已变化，请重新核对草稿后提交')
    if (action === 'submit') {
      await change(tx, me, g, 'SUBMIT', { status: 'SUBMITTED', submittedAt: now, submittedById: me.id, note: null })
    } else {
      await change(tx, me, g, 'CONFIRM', { ...values, credits: section.course.credits, status: 'CONFIRMED', confirmedAt: now, confirmedById: me.id })
    }
  }
  return { count: grades.length, studentIds: grades.map(g => g.studentId), course: section.course.name }
}
