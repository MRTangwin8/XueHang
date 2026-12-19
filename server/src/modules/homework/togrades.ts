/**
 * 作业成绩 → 成绩管理。
 * 作业在考试里是一个科目（key = hw<作业ID>，满分 = 作业满分），可以：
 *   - 新建一场考试（只有这一个科目）；或
 *   - 并入已有的考试，作为新的一列（一学期多次作业合成一张成绩表）
 * 每位学员取最新一次提交、且已批改打分的分数；未交、未批改、退回重交的不写（不会记 0 分或缺考）。
 * 再次转入时更新同一场考试的这一列。
 */
import { prisma } from '../../lib/prisma'
import { badRequest, notFound } from '../../lib/errors'
import { DICTS } from '../../dict'
import { computeTotal, parseScores } from '../../lib/educonfig'
import type { StaffPrincipal } from '../../plugins/auth'
import { assessmentScope, readSubjects } from '../grades/service'
import { latestByStudent } from './service'

type Asg = { id: number; title: string; campusId: number; classGroupId: number | null; maxScore: number | null; assessmentId: number | null; session: { classGroupId?: number | null } | null }

export async function gradedScores(assignmentId: number): Promise<Map<number, number>> {
  const subs = await prisma.submission.findMany({
    where: { assignmentId, student: { deletedAt: null } },
    select: { studentId: true, version: true, status: true, score: true },
  })
  const out = new Map<number, number>()
  for (const [sid, s] of latestByStudent(subs)) if (s.status === 'GRADED' && s.score != null) out.set(sid, s.score)
  return out
}

/** 已转入且还在的考试（这一列还在） */
export async function currentTarget(a: Asg) {
  if (!a.assessmentId) return null
  const t = await prisma.assessment.findFirst({ where: { id: a.assessmentId, deletedAt: null } })
  if (!t || !readSubjects(t.subjects).subjects.some((s) => s.key === `hw${a.id}`)) return null
  return t
}

export async function homeworkToGrades(
  me: StaffPrincipal,
  a: Asg,
  opts: { mode: 'new' | 'append'; assessmentId?: number | null; kind: string; examDate: Date; publish: boolean },
): Promise<{ assessmentId: number; students: number; created: boolean }> {
  if (!a.maxScore) throw badRequest('这份作业不打分，不能转入成绩')
  const scores = await gradedScores(a.id)
  if (!scores.size) throw badRequest('还没有已批改并打分的提交')
  const key = `hw${a.id}`
  const subject = { key, name: a.title.slice(0, 30), max: a.maxScore }
  let target = await currentTarget(a)
  let created = false
  if (!target && opts.mode === 'append') {
    if (!opts.assessmentId) throw badRequest('请选择要并入的考试')
    target = await prisma.assessment.findFirst({ where: { id: opts.assessmentId, deletedAt: null, AND: [assessmentScope(me)] } })
    if (!target) throw notFound('考试不存在或无权查看')
    if (target.campusId !== a.campusId) throw badRequest('只能并入同一校区的考试')
  }
  if (!target) {
    if (!(DICTS.assessmentKinds as readonly string[]).includes(opts.kind)) throw badRequest('考试类别不在可选范围内')
    target = await prisma.assessment.create({
      data: {
        name: a.title.slice(0, 60), kind: opts.kind, examDate: opts.examDate, campusId: a.campusId, classGroupId: a.classGroupId ?? a.session?.classGroupId ?? null,
        subjects: JSON.stringify({ subjects: [subject], totalMode: 'sum', scoreStep: 1 }), published: opts.publish,
        note: `由作业「${a.title}」转入`, createdById: me.id,
      },
    })
    created = true
  }
  const conf = readSubjects(target.subjects)
  const at = conf.subjects.findIndex((s) => s.key === key)
  if (at < 0) conf.subjects.push(subject)
  else conf.subjects[at] = { ...conf.subjects[at]!, name: subject.name, max: subject.max }
  await prisma.assessment.update({ where: { id: target.id }, data: { subjects: JSON.stringify(conf), ...(opts.publish ? { published: true } : {}) } })

  const existing = await prisma.assessmentScore.findMany({ where: { assessmentId: target.id, studentId: { in: [...scores.keys()] } } })
  const byStudent = new Map(existing.map((r) => [r.studentId, r]))
  for (const [studentId, score] of scores) {
    const prev = byStudent.get(studentId)
    const merged = { ...parseScores(prev?.scores ?? null), [key]: score }
    const total = conf.totalMode === 'manual' ? prev?.total ?? null : computeTotal(conf.subjects, merged, conf.totalMode, conf.scoreStep)
    const data = { scores: JSON.stringify(merged), total, absent: false }
    await prisma.assessmentScore.upsert({ where: { assessmentId_studentId: { assessmentId: target.id, studentId } }, create: { assessmentId: target.id, studentId, ...data }, update: data })
  }
  await prisma.assignment.update({ where: { id: a.id }, data: { assessmentId: target.id } })
  return { assessmentId: target.id, students: scores.size, created }
}
