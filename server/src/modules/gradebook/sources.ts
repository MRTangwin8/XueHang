import type { GradebookItem } from '../../generated/prisma/client'
import { computeTotal, parseScores } from '../../lib/educonfig'
import type { Tx } from '../../lib/prisma'
import { periods } from '../../lib/membership'
import { assessmentFullMark, readSubjects } from '../grades/service'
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
  const [papers, homework, exams, records, history] = await Promise.all([
    db.paper.findMany({
      where: { ...filter('QUIZ'), ...(!roster && { status: { in: ['PUBLISHED', 'CLOSED'] } }), targets: { some: { classGroupId: g.id } }, practiceMode: false, deletedAt: null },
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
    roster && items.some(i => i.source === 'QUIZ') ? periods(db, { classGroupIds: [g.id], studentIds: roster.ids }) : [],
  ])
  const membership = groupByStudent(history)
  const sources = new Map<string, Source>()
  const add = (s: Source) => sources.set(key(s), s)
  const drafts = new Set<number>()
  for (const p of papers) {
    if (p.status === 'DRAFT') { drafts.add(p.id); continue }
    const deadlines = byStudent(p.overrides)
    const attempts = groupByStudent(p.attempts)
    add({ source: 'QUIZ', sourceId: p.id, subjectKey: null, name: p.title, maxScore: null,
      transfers: p.assessmentIds?.split(',').map(Number).filter(Boolean) ?? [],
      cell: (id, joined) => {
        const close = deadlines.get(id)?.closeAt ?? p.closeAt
        const rows = membership.get(id)
        const assigned = close && rows ? rows.some(r => r.startAt <= close && (!r.endAt || r.endAt > close)) : !close || joined <= close
        return quizCell(attempts.get(id) ?? [], roster?.basis ?? 'best', assigned, close, p.status === 'CLOSED', now)
      } })
  }
  for (const a of homework) {
    const latest = latestByStudent(a.submissions), targets = byStudent(a.targets)
    add({ source: 'HOMEWORK', sourceId: a.id, subjectKey: null, name: a.title, maxScore: a.maxScore,
      transfers: a.assessmentId ? [a.assessmentId] : [], cell: id => homeworkCell(targets.get(id), a.dueAt, latest.get(id), a.maxScore, now) })
  }
  exams.sort((a, b) => Number(b.classGroupId === g.id) - Number(a.classGroupId === g.id))
  for (const exam of exams) {
    const conf = readSubjects(exam.subjects)
    const mixedAverage = conf.totalMode === 'avg' && new Set(conf.subjects.map(s => s.max)).size > 1
    const scores = byStudent(exam.scores.map(s => ({ ...s, scores: parseScores(s.scores) })))
    for (const subject of [null, ...conf.subjects]) {
      const subjectKey = subject?.key ?? null
      const maxScore = subject?.max ?? assessmentFullMark(conf)
      add({ source: 'ASSESSMENT', sourceId: exam.id, subjectKey, sameClass: exam.classGroupId === g.id,
        name: subject ? exam.name + ' · ' + subject.name : exam.name, transfers: [],
        maxScore, cell: id => {
          const row = scores.get(id)
          if (!subject && mixedAverage && row && !row.absent && row.total != null) {
            const subjects = conf.subjects.filter(s => Number.isFinite(row.scores[s.key]))
            if (subjects.length) {
              const max = assessmentFullMark({ ...conf, subjects })
              let score = row.total
              // 旧平均分按步长取整可能越过小数满分。仅在能复算出原总分时还原未取整的平均分。
              if (score > max && subjects.every(s => row.scores[s.key] >= 0 && row.scores[s.key] <= s.max) &&
                computeTotal(subjects, row.scores, 'avg', conf.scoreStep) === score) {
                score = subjects.reduce((sum, s) => sum + row.scores[s.key], 0) / subjects.length
              }
              return { status: 'scored', score, max, ...(subjects.length < conf.subjects.length && { incomplete: true }) }
            }
          }
          return assessmentCell(row, subjectKey, maxScore)
        } })
    }
  }
  const attendance = groupByStudent(records.map(r => ({ studentId: r.studentId, status: r.status, startAt: r.session.startAt })))
  const added = new Set(items.map(key))
  const duplicates = (s: Source) => items.some(i => i.source === 'ASSESSMENT' ? s.transfers.includes(i.sourceId!) :
    s.source === 'ASSESSMENT' && sources.get(key(i))?.transfers.includes(s.sourceId!))
  return {
    options: () => [...sources.values()].map(s => ({ source: s.source, sourceId: s.sourceId, subjectKey: s.subjectKey,
      name: s.name, maxScore: s.maxScore, sameClass: s.sameClass, added: added.has(key(s)), duplicate: duplicates(s) })),
    unpublished: (columns: GradebookItem[]) => columns.filter(i => i.source === 'QUIZ' && drafts.has(i.sourceId!)).map(i => i.name),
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
