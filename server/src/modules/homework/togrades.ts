/**
 * 作业成绩 → 成绩管理。
 * 作业在考试里是一个科目（key = hw<作业ID>，满分 = 作业满分），可以：
 *   - 新建一场考试（只有这一个科目）；或
 *   - 并入已有的考试，作为新的一列（一学期多次作业合成一张成绩表）
 * 每位学员取最新一次提交、且已批改打分的分数；未交、未批改、退回重交的不写（不会记 0 分或缺考）。
 * 再次转入时更新同一场考试的这一列。
 */
import { stale } from '../../lib/version-guard'
import { withLock } from '../../lib/lock'
import { prisma, type Tx } from '../../lib/prisma'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors'
import { DICTS } from '../../dict'
import { computeTotal, parseScores } from '../../lib/educonfig'
import { campusLimit, inCampus, type StaffPrincipal } from '../../plugins/auth'
import { assessmentFullMark, assessmentScope, classScope, readSubjects, studentScope } from '../grades/service'
import { latestByStudent } from './service'

type Asg = { id: number; title: string; campusId: number; classGroupId: number | null; maxScore: number | null; assessmentId: number | null; session: { classGroupId?: number | null } | null }

export async function gradedScores(assignmentId: number, tx: Tx = prisma): Promise<Map<number, number>> {
  const subs = await tx.submission.findMany({
    where: { assignmentId, student: { deletedAt: null } },
    select: { studentId: true, version: true, status: true, score: true },
  })
  const out = new Map<number, number>()
  for (const [sid, s] of latestByStudent(subs)) if (s.status === 'GRADED' && s.score != null) out.set(sid, s.score)
  return out
}

/** 已转入且还在的考试（这一列还在） */
export async function currentTarget(me: StaffPrincipal, a: Asg, tx: Tx = prisma) {
  if (!a.assessmentId) return null
  const t = await tx.assessment.findFirst({ where: { id: a.assessmentId, deletedAt: null } })
  if (!t || !readSubjects(t.subjects).subjects.some((s) => s.key === `hw${a.id}`)) return null
  if (!(await tx.assessment.count({ where: { id: t.id, campusId: a.campusId, AND: [assessmentScope(me)] } }))) throw notFound('考试不存在或无权查看')
  return t
}

export async function homeworkToGrades(
  me: StaffPrincipal,
  source: Asg,
  opts: { mode: 'new' | 'append'; expectedTargetId?: number | null; assessmentId?: number | null; kind: string; examDate: Date; publish: boolean },
): Promise<{ assessmentId: number; students: number; created: boolean }> {
  return withLock('grade', async (tx) => {
    // 首次转入可能正在等待另一笔转入；先占住候选考试，再建立读取快照。
    const locked = await tx.assignment.updateMany({ where: { id: source.id, deletedAt: null }, data: { updatedAt: new Date() } })
    if (!locked.count) throw stale()
    const ids = [source.assessmentId, opts.mode === 'append' ? opts.assessmentId : null].filter((id): id is number => id != null)
    if (ids.length) await tx.assessment.updateMany({
      where: { id: { in: ids }, campusId: source.campusId, deletedAt: null, AND: [assessmentScope(me)] }, data: { updatedAt: new Date() },
    })
    const a = await tx.assignment.findFirst({ where: { id: source.id, deletedAt: null }, include: { session: { select: { classGroupId: true } } } })
    if (!a) throw notFound('作业不存在')
    if (a.assessmentId && !ids.includes(a.assessmentId)) throw stale()
    if (!a.maxScore) throw badRequest('这份作业不打分，不能转入成绩')
    const scores = await gradedScores(a.id, tx)
    if (!scores.size) throw badRequest('还没有已批改并打分的提交')
    for (const score of scores.values()) if (score > a.maxScore) throw badRequest('分数不能超过满分')
    const key = `hw${a.id}`
    const subject = { key, name: a.title.slice(0, 30), max: a.maxScore }
    let target = await currentTarget(me, a, tx)
    if (opts.expectedTargetId !== undefined && opts.expectedTargetId !== (target?.id ?? null)) throw stale()
    if (target && opts.mode === 'append' && opts.assessmentId !== target.id) throw stale()
    let created = false
    if (!target && opts.mode === 'append') {
      if (!opts.assessmentId) throw badRequest('请选择要并入的考试')
      target = await tx.assessment.findFirst({ where: { id: opts.assessmentId, deletedAt: null, AND: [assessmentScope(me)] } })
      if (!target) throw notFound('考试不存在或无权查看')
      if (target.campusId !== a.campusId) throw badRequest('只能并入同一校区的考试')
    }
    if (!target) {
      if (!inCampus(me, a.campusId)) throw forbidden('只能为本校区创建或修改考试')
      const classGroupId = a.classGroupId ?? a.session?.classGroupId
      if (classGroupId && !await tx.classGroup.count({ where: { id: classGroupId, campusId: a.campusId, deletedAt: null, AND: [classScope(me)] } }))
        throw badRequest('班课不存在，或不在您的数据范围内')
      if (!(DICTS.assessmentKinds as readonly string[]).includes(opts.kind)) throw badRequest('考试类别不在可选范围内')
      target = await tx.assessment.create({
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
    if (at >= 0 && !created && target.id !== a.assessmentId) throw badRequest('科目代码不能重复')
    if (at < 0 && conf.subjects.some(s => s.key.toLowerCase() === key)) throw badRequest('科目代码不能重复')
    if (at < 0 && conf.subjects.length >= 30) throw badRequest('每场考试最多 30 个科目')
    const previousMax = conf.subjects[at]?.max
    if (at < 0) conf.subjects.push(subject)
    else conf.subjects[at] = { ...conf.subjects[at]!, name: subject.name, max: subject.max }
    if (conf.totalMode === 'avg' && previousMax !== subject.max && conf.subjects.some(s => s.max !== subject.max))
      throw badRequest('采用各科平均时，各科满分必须一致')
    const shrinking = previousMax != null && previousMax > subject.max
    const existing = await tx.assessmentScore.findMany({ where: { assessmentId: target.id, studentId: shrinking ? undefined : { in: [...scores.keys()] } } })
    if (existing.some(row => row.absent && scores.has(row.studentId))) throw conflict('有学员已标记为缺考，请先在成绩管理中核对')
    if (shrinking && existing.some(row => (!scores.has(row.studentId) && parseScores(row.scores)[key]! > subject.max) ||
      (conf.totalMode === 'manual' && row.total != null && row.total > assessmentFullMark(conf)))) throw badRequest('满分不能低于已录入的分数')
    const byStudent = new Map(existing.map((r) => [r.studentId, r]))
    const added = [...scores.keys()].filter(id => !byStudent.has(id))
    if (added.length && campusLimit(me)) {
      const scope = studentScope(me)
      const allowed = await tx.student.count({ where: { id: { in: added }, deletedAt: null, OR: [scope,
        ...(target.classGroupId ? [{ classLinks: { some: { classGroupId: target.classGroupId, classGroup: { deletedAt: null, AND: [classScope(me)] } } } }] : []),
      ] } })
      if (allowed !== added.length) throw badRequest('部分学员不存在，或不在您的数据范围内')
    }
    await tx.assessment.update({ where: { id: target.id }, data: { subjects: JSON.stringify(conf), ...(opts.publish ? { published: true } : {}) } })
    for (const [studentId, score] of scores) {
      const prev = byStudent.get(studentId)
      const merged = { ...parseScores(prev?.scores ?? null), [key]: score }
      const total = conf.totalMode === 'manual' ? prev?.total ?? null : computeTotal(conf.subjects, merged, conf.totalMode, conf.scoreStep)
      const data = { scores: JSON.stringify(merged), total }
      await tx.assessmentScore.upsert({ where: { assessmentId_studentId: { assessmentId: target.id, studentId } }, create: { assessmentId: target.id, studentId, ...data }, update: data })
    }
    await tx.assignment.update({ where: { id: a.id }, data: { assessmentId: target.id } })
    return { assessmentId: target.id, students: scores.size, created }
  })
}
