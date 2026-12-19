import type { GradebookItem } from '../../generated/prisma/client'
import { parseScores } from '../../lib/educonfig'
import type { Tx } from '../../lib/prisma'
import { readSubjects } from '../grades/service'
import { latestByStudent } from '../homework/service'
import { assessmentCell, attendanceCell, homeworkCell, quizCell, type Cell, type Settings } from './calc'

export type Group = { id: number; campusId: number; name: string }
type Link = Pick<GradebookItem, 'source' | 'sourceId' | 'subjectKey'>
const key = (i: Link) => [i.source, i.sourceId, i.subjectKey].join(':')
const byStudent = <T extends { studentId: number }>(rows: T[]) => new Map(rows.map(r => [r.studentId, r]))
function groupByStudent<T extends { studentId: number | null }>(rows: T[]) {
  const result = new Map<number, T[]>()
  for (const r of rows) {
    if (r.studentId == null) continue
    if (!result.has(r.studentId)) result.set(r.studentId, [])
    result.get(r.studentId)!.push(r)
  }
  return result
}

type Source = Link & {
  name: string; maxScore: number | null; sameClass?: boolean; transfers: number[]
  cell: (studentId: number, joinedAt: Date) => Cell
}

/** 选项与网格共用来源范围。列选项时不取任何学员数据；算分时只查所引用的来源。 */
export async function loadSources(db: Tx, g: Group, items: Link[], roster?: { ids: number[]; basis: Settings['quizBasis']; now: Date }) {
  const filter = (type: string) => roster ? { id: { in: items.flatMap(i => i.source === type && i.sourceId ? [i.sourceId] : []) } } : {}
  const studentId = { in: roster?.ids ?? [] }
  const now = roster?.now ?? new Date()
  const [papers, homework, exams, records] = await Promise.all([
    db.paper.findMany({
      where: { ...filter('QUIZ'), targets: { some: { classGroupId: g.id } }, practiceMode: false, deletedAt: null },
      orderBy: { id: 'desc' }, select: {
        id: true, title: true, assessmentIds: true, closeAt: true, status: true,
        attempts: { where: { studentId, status: 'SUBMITTED', kind: 'PAPER' },
          select: { id: true, studentId: true, submittedAt: true, needsGrading: true, score: true, maxScore: true } },
        overrides: { where: { studentId }, select: { studentId: true, closeAt: true } },
      },
    }),
    db.assignment.findMany({
      where: { ...filter('HOMEWORK'), classGroupId: g.id, deletedAt: null, maxScore: { not: null }, status: { in: ['PUBLISHED', 'CLOSED'] } },
      orderBy: { id: 'desc' }, select: {
        id: true, title: true, assessmentId: true, maxScore: true, dueAt: true,
        targets: { where: { studentId }, select: { studentId: true, dueAt: true, exempt: true } },
        submissions: { where: { studentId }, select: { studentId: true, version: true, status: true, score: true } },
      },
    }),
    db.assessment.findMany({
      where: { ...filter('ASSESSMENT'), campusId: g.campusId, deletedAt: null }, orderBy: { examDate: 'desc' },
      select: { id: true, name: true, classGroupId: true, subjects: true,
        scores: { where: { studentId }, select: { studentId: true, absent: true, scores: true, total: true } } },
    }),
    roster && items.some(i => i.source === 'ATTENDANCE') ? db.attendance.findMany({
      where: { studentId, session: { classGroupId: g.id, kind: 'CLASS', status: { not: 'CANCELLED' }, startAt: { lte: now } } },
      select: { studentId: true, status: true, session: { select: { startAt: true } } },
    }) : [],
  ])
  const sources = new Map<string, Source>()
  const add = (s: Source) => sources.set(key(s), s)
  for (const p of papers) {
    const deadlines = byStudent(p.overrides)
    const attempts = groupByStudent(p.attempts)
    add({ source: 'QUIZ', sourceId: p.id, subjectKey: null, name: p.title, maxScore: null,
      transfers: p.assessmentIds?.split(',').map(Number).filter(Boolean) ?? [],
      cell: (id, joined) => quizCell(attempts.get(id) ?? [], roster?.basis ?? 'best', joined, deadlines.get(id)?.closeAt ?? p.closeAt, p.status === 'CLOSED', now) })
  }
  for (const a of homework) {
    const latest = latestByStudent(a.submissions), targets = byStudent(a.targets)
    add({ source: 'HOMEWORK', sourceId: a.id, subjectKey: null, name: a.title, maxScore: a.maxScore,
      transfers: a.assessmentId ? [a.assessmentId] : [], cell: id => homeworkCell(targets.get(id), a.dueAt, latest.get(id), a.maxScore, now) })
  }
  exams.sort((a, b) => Number(b.classGroupId === g.id) - Number(a.classGroupId === g.id))
  for (const exam of exams) {
    const { subjects } = readSubjects(exam.subjects)
    const scores = byStudent(exam.scores.map(s => ({ ...s, scores: parseScores(s.scores) })))
    for (const subject of [null, ...subjects]) {
      const subjectKey = subject?.key ?? null
      add({ source: 'ASSESSMENT', sourceId: exam.id, subjectKey, sameClass: exam.classGroupId === g.id,
        name: subject ? exam.name + ' · ' + subject.name : exam.name, transfers: [],
        maxScore: subject?.max ?? subjects.reduce((n, s) => n + s.max, 0), cell: id => assessmentCell(scores.get(id), subjects, subjectKey) })
    }
  }
  const attendance = groupByStudent(records.map(r => ({ studentId: r.studentId, status: r.status, startAt: r.session.startAt })))
  const added = new Set(items.map(key))
  const duplicates = (s: Source) => items.some(i => i.source === 'ASSESSMENT' ? s.transfers.includes(i.sourceId!) :
    s.source === 'ASSESSMENT' && sources.get(key(i))?.transfers.includes(s.sourceId!))
  return {
    options: () => [...sources.values()].map(s => ({ source: s.source, sourceId: s.sourceId, subjectKey: s.subjectKey,
      name: s.name, maxScore: s.maxScore, sameClass: s.sameClass, added: added.has(key(s)), duplicate: duplicates(s) })),
    warnings: (columns: GradebookItem[]) => columns.flatMap(i => {
      const s = sources.get(key(i))
      if (!s?.transfers.length) return []
      return columns.filter(e => e.source === 'ASSESSMENT' && s.transfers.includes(e.sourceId!)).map(e => ({ item: i.name, exam: e.name }))
    }),
    has: (i: Link) => sources.has(key(i)),
    cell: (i: GradebookItem, id: number, joined: Date): Cell => i.source === 'ATTENDANCE'
      ? attendanceCell(attendance.get(id) ?? [], i.fromDate, i.toDate)
      : sources.get(key(i))?.cell(id, joined) ?? { status: 'notAssigned' },
  }
}
