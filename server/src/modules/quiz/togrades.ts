/**
 * 测验成绩 → 成绩管理。
 * 每个校区建一场考试（成绩管理的考试必须属于一个校区），只有一个科目「测验得分」，满分 = 测验满分；
 * 每位学员取最好或最近一次已交卷（且已批改完）的得分。再次转入时更新同一场考试的分数。
 */
import { prisma } from '../../lib/prisma'
import { badRequest } from '../../lib/errors'
import { DICTS } from '../../dict'

export async function transferToGrades(
  paperId: number,
  opts: { kind: string; examDate: Date; pick: 'best' | 'latest'; publish: boolean; createdById: number },
): Promise<{ assessmentIds: number[]; students: number }> {
  if (!(DICTS.assessmentKinds as readonly string[]).includes(opts.kind)) throw badRequest('考试类别不在可选范围内')
  const paper = await prisma.paper.findUniqueOrThrow({ where: { id: paperId } })
  if (paper.practiceMode) throw badRequest('练习模式的测验不能转入成绩')
  const attempts = await prisma.quizAttempt.findMany({
    where: { paperId, studentId: { not: null }, status: 'SUBMITTED', needsGrading: false },
    orderBy: { submittedAt: 'asc' },
    select: { studentId: true, score: true, maxScore: true, student: { select: { campusId: true, deletedAt: true } } },
  })
  const byStudent = new Map<number, { score: number; max: number; campusId: number }>()
  for (const a of attempts) {
    if (!a.studentId || !a.student || a.student.deletedAt) continue
    const prev = byStudent.get(a.studentId)
    if (!prev || opts.pick === 'latest' || a.score > prev.score) byStudent.set(a.studentId, { score: a.score, max: a.maxScore, campusId: a.student.campusId })
  }
  if (!byStudent.size) throw badRequest('还没有学员交卷（或还有主观题没批改完）')
  const fullMark = Math.max(...[...byStudent.values()].map((v) => v.max), 1)
  const subjects = JSON.stringify({ subjects: [{ key: 'quiz', name: '测验得分', max: fullMark }], totalMode: 'sum', scoreStep: 1 })
  const campuses = [...new Set([...byStudent.values()].map((v) => v.campusId))]
  const existing = new Map<number, number>() // campusId → assessmentId
  for (const id of (paper.assessmentIds ?? '').split(',').map(Number).filter(Boolean)) {
    const a = await prisma.assessment.findFirst({ where: { id, deletedAt: null }, select: { id: true, campusId: true } })
    if (a) existing.set(a.campusId, a.id)
  }
  const ids: number[] = []
  for (const campusId of campuses) {
    let aid = existing.get(campusId)
    const name = campuses.length > 1 ? `${paper.title}（${(await prisma.campus.findUnique({ where: { id: campusId }, select: { name: true } }))?.name ?? campusId}）` : paper.title
    if (!aid) {
      const a = await prisma.assessment.create({
        data: { name: name.slice(0, 60), kind: opts.kind, examDate: opts.examDate, campusId, subjects, published: opts.publish, note: `由测验「${paper.title}」转入`, createdById: opts.createdById },
      })
      aid = a.id
    } else {
      await prisma.assessment.update({ where: { id: aid }, data: { subjects, examDate: opts.examDate, kind: opts.kind, ...(opts.publish ? { published: true } : {}) } })
    }
    ids.push(aid)
    for (const [studentId, v] of byStudent) {
      if (v.campusId !== campusId) continue
      const data = { scores: JSON.stringify({ quiz: v.score }), total: v.score, absent: false }
      await prisma.assessmentScore.upsert({ where: { assessmentId_studentId: { assessmentId: aid, studentId } }, create: { assessmentId: aid, studentId, ...data }, update: data })
    }
  }
  await prisma.paper.update({ where: { id: paperId }, data: { assessmentIds: [...new Set([...existing.values(), ...ids])].join(',') } })
  return { assessmentIds: ids, students: byStudent.size }
}
