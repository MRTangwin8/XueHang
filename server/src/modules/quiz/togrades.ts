/**
 * 测验成绩 → 成绩管理。
 * 每个校区建一场考试（成绩管理的考试必须属于一个校区），新增一个科目「测验得分」，满分 = 测验满分；
 * 每位学员取最好或最近一次已交卷（且已批改完）的得分。再次转入时更新同一场考试的分数。
 */
import { withLock } from '../../lib/lock'
import { computeTotal, parseScores } from '../../lib/educonfig'
import { assessmentFullMark, assessmentScope, readSubjects, studentScope } from '../grades/service'
import { campusLimit, type StaffPrincipal } from '../../plugins/auth'
import { effectiveFullMark, scaledScore } from './service'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors'
import { DICTS } from '../../dict'

export async function transferToGrades(
  paperId: number,
  opts: { kind?: string; examDate?: Date; pick: 'best' | 'latest'; publish: boolean }, me: StaffPrincipal,
): Promise<{ assessmentIds: number[]; students: number }> {
  return withLock('grade', async tx => {
    await tx.paper.updateMany({ where: { id: paperId }, data: { updatedAt: new Date() } })
    const paper = await tx.paper.findUniqueOrThrow({ where: { id: paperId, deletedAt: null }, include: {
      items: { where: { question: { deletedAt: null } }, select: { points: true } },
    } })
    if (paper.practiceMode) throw badRequest('练习模式的测验不能转入成绩')
    const attempts = await tx.quizAttempt.findMany({
      where: { paperId, studentId: { not: null }, status: 'SUBMITTED', needsGrading: false },
      orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
      select: { studentId: true, score: true, maxScore: true, student: { select: { campusId: true, deletedAt: true } } },
    })
    const byStudent = new Map<number, { score: number; max: number; campusId: number }>()
    for (const a of attempts) {
      if (!a.studentId || !a.student || a.student.deletedAt) continue
      const prev = byStudent.get(a.studentId)
      if (!prev || opts.pick === 'latest' || a.score / (a.maxScore || 1) > prev.score / (prev.max || 1)) byStudent.set(a.studentId, { score: a.score, max: a.maxScore, campusId: a.student.campusId })
    }
    if (!byStudent.size) throw badRequest('还没有学员交卷（或还有主观题没批改完）')
    const limit = campusLimit(me)
    if (limit && [...byStudent.values()].some(v => !limit.includes(v.campusId))) throw forbidden('只能为本校区创建或修改考试')
    const fullMark = await effectiveFullMark(tx, paperId, paper)
    const subjects = JSON.stringify({ subjects: [{ key: 'quiz', name: '测验得分', max: fullMark }], totalMode: 'sum', scoreStep: 1 })
    const campuses = [...new Set([...byStudent.values()].map((v) => v.campusId))]
    const existing = new Map<number, number>() // campusId → assessmentId
    for (const id of (paper.assessmentIds ?? '').split(',').map(Number).filter(Boolean)) {
      const a = await tx.assessment.findFirst({ where: { id, deletedAt: null }, select: { id: true, campusId: true } })
      if (a) existing.set(a.campusId, a.id)
    }
    const ids: number[] = []
    for (const campusId of campuses) {
      let aid = existing.get(campusId)
      const studentIds = [...byStudent.keys()].filter(id => byStudent.get(id)!.campusId === campusId)
      const name = campuses.length > 1 ? `${paper.title}（${(await tx.campus.findUnique({ where: { id: campusId }, select: { name: true } }))?.name ?? campusId}）` : paper.title
      let conf = readSubjects(subjects)
      let shrinking = false
      if (!aid) {
        if (!opts.kind) throw badRequest('请选择考试类别')
        if (!opts.examDate) throw badRequest('请选择考试日期')
        if (!(DICTS.assessmentKinds as readonly string[]).includes(opts.kind)) throw badRequest('考试类别不在可选范围内')
        const a = await tx.assessment.create({
          data: { name: name.slice(0, 60), kind: opts.kind, examDate: opts.examDate, campusId, subjects, published: opts.publish, note: `由测验「${paper.title}」转入`, createdById: me.id },
        })
        aid = a.id
      } else {
        const locked = await tx.assessment.updateMany({ where: { id: aid, campusId, deletedAt: null, AND: [assessmentScope(me)] }, data: { updatedAt: new Date() } })
        if (!locked.count) throw notFound('考试不存在或无权查看')
        conf = readSubjects((await tx.assessment.findUniqueOrThrow({ where: { id: aid } })).subjects)
        const quiz = conf.subjects.find(s => s.key === 'quiz')
        if (conf.subjects.some(s => s !== quiz && s.key.toLowerCase() === 'quiz')) throw badRequest('科目代码不能重复')
        if (!quiz && conf.subjects.length >= 30) throw badRequest('每场考试最多 30 个科目')
        shrinking = !!quiz && quiz.max > fullMark
        if (quiz?.max !== fullMark && conf.totalMode === 'avg' && conf.subjects.some(s => s !== quiz && s.max !== fullMark)) throw badRequest('采用各科平均时，各科满分必须一致')
        if (quiz) quiz.max = fullMark
        else conf.subjects.push({ key: 'quiz', name: '测验得分', max: fullMark })
        await tx.assessment.update({ where: { id: aid }, data: { subjects: JSON.stringify(conf), ...(opts.publish ? { published: true } : {}) } })
      }
      ids.push(aid)
      const rows = await tx.assessmentScore.findMany({ where: { assessmentId: aid, studentId: shrinking ? undefined : { in: studentIds } } })
      const incoming = new Set(studentIds)
      if (rows.some(row => row.absent && incoming.has(row.studentId))) throw conflict('有学员已标记为缺考，请先在成绩管理中核对')
      if (shrinking && rows.some(row => (!incoming.has(row.studentId) && parseScores(row.scores).quiz! > fullMark) ||
        (conf.totalMode === 'manual' && row.total != null && row.total > assessmentFullMark(conf)))) throw badRequest('满分不能低于已录入的分数')
      const previous = new Map(rows.map(row => [row.studentId, row]))
      const added = studentIds.filter(id => !previous.has(id))
      if (limit && added.length && await tx.student.count({ where: { id: { in: added }, deletedAt: null, AND: [studentScope(me)] } }) !== added.length) throw badRequest('部分学员不存在，或不在您的数据范围内')
      for (const [studentId, v] of byStudent) {
        if (v.campusId !== campusId) continue
        const prev = previous.get(studentId)
        const quiz = scaledScore({ score: v.score, maxScore: v.max }, fullMark)
        const scores = { ...parseScores(prev?.scores ?? null), quiz }
        const total = conf.totalMode === 'manual' ? prev?.total ?? null : computeTotal(conf.subjects, scores, conf.totalMode, conf.scoreStep)
        const data = { scores: JSON.stringify(scores), total }
        await tx.assessmentScore.upsert({ where: { assessmentId_studentId: { assessmentId: aid, studentId } }, create: { assessmentId: aid, studentId, ...data }, update: data })
      }
    }
    await tx.paper.update({ where: { id: paperId }, data: { assessmentIds: [...new Set([...existing.values(), ...ids])].join(',') } })
    return { assessmentIds: ids, students: byStudent.size }
  }, { isolationLevel: 'Serializable' })
}
