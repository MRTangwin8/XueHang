import { letterFor, type ScaleStep } from '../../lib/gradescale'
import { ATTENDED_STATUSES } from '../../lib/attslots'

export interface Category { id: string; name: string; weight: number; dropLowest: number }
export interface Settings {
  categories: Category[]; quizBasis: 'first' | 'best' | 'last'; missingPolicy: 'skip' | 'zero'; scale: ScaleStep[] | null
}
export type Cell = { status: 'scored'; score: number; max: number; incomplete?: boolean } |
  { status: 'missing' | 'excused' | 'notDue' | 'notAssigned' | 'ungraded' }
export type Attempt = { id: number; score: number; maxScore: number; needsGrading: boolean; submittedAt: Date | null }

export function scored(score: number | null | undefined, max: number | null | undefined): Cell {
  return score != null && Number.isFinite(score) && max && max > 0 ? { status: 'scored', score, max } : { status: 'ungraded' }
}

export function quizCell(attempts: Attempt[], basis: Settings['quizBasis'], joinedAt: Date, closeAt: Date | null, closed: boolean, now: Date): Cell {
  const selected = attempts.reduce<Attempt | undefined>((a, b) => {
    if (!a) return b
    if (basis === 'best') {
      if (a.needsGrading !== b.needsGrading) return a.needsGrading ? b : a
      const rate = a.score / (a.maxScore || 1) - b.score / (b.maxScore || 1)
      if (rate) return rate > 0 ? a : b
    }
    const diff = Number(a.submittedAt) - Number(b.submittedAt) || a.id - b.id
    return (basis === 'last' ? diff > 0 : diff < 0) ? a : b
  }, undefined)
  if (selected) return selected.needsGrading ? { status: 'ungraded' } : scored(selected.score, selected.maxScore)
  if (closeAt && joinedAt > closeAt) return { status: 'notAssigned' }
  return { status: closed || (closeAt && closeAt <= now) ? 'missing' : 'notDue' }
}

export function homeworkCell(target: { exempt: boolean; dueAt: Date | null } | undefined, dueAt: Date,
  latest: { status: string; score: number | null } | undefined, max: number | null, now: Date): Cell {
  if (!target) return { status: 'notAssigned' }
  if (target.exempt) return { status: 'excused' }
  if (latest) return latest.status === 'GRADED' ? scored(latest.score, max) : { status: 'ungraded' }
  return { status: (target.dueAt ?? dueAt) <= now ? 'missing' : 'notDue' }
}

export function assessmentCell(row: { absent: boolean; total: number | null; scores: Record<string, number> } | undefined,
  key: string | null, maxScore: number): Cell {
  if (row?.absent) return { status: 'missing' }
  return scored(key ? row?.scores[key] : row?.total, maxScore)
}

// 与 learning/alerts 一致：所有点名记录（含请假）做分母，未点名不计。
export function attendanceCell(records: { status: string; startAt: Date }[], from: Date | null, to: Date | null): Cell {
  const inRange = records.filter(r => (!from || r.startAt >= from) && (!to || r.startAt <= to))
  return inRange.length ? scored(inRange.filter(r => ATTENDED_STATUSES.has(r.status)).length, inRange.length) : { status: 'notDue' }
}

export const round = (value: number) => Math.round(value * 100) / 100
export function summarize(settings: Settings, items: { id: number; categoryId: string }[], cells: Record<number, Cell>,
  override?: { score: number | null; letter: string | null }) {
  const groups = new Map<string, { id: number; pct: number }[]>()
  for (const { id, categoryId } of items) {
    const c = cells[id]
    const pct = c.status === 'scored' ? c.score / c.max * 100 : c.status === 'missing' && settings.missingPolicy === 'zero' ? 0 : null
    if (pct == null) continue
    if (!groups.has(categoryId)) groups.set(categoryId, [])
    groups.get(categoryId)!.push({ id, pct })
  }
  let weighted = 0, weight = 0
  const categories = settings.categories.map(({ id, dropLowest, weight: w }) => {
    const entries = groups.get(id) ?? []
    const dropped = entries.length > dropLowest && dropLowest ? entries.sort((a, b) => a.pct - b.pct).splice(0, dropLowest).map(e => e.id) : []
    const avg = entries.length ? entries.reduce((n, e) => n + e.pct, 0) / entries.length : null
    if (avg != null) { weighted += w * avg; weight += w }
    return { id, average: avg == null ? null : round(avg), skipped: avg == null, dropped }
  })
  const computed = weight ? round(weighted / weight) : null
  const total = override?.score ?? computed
  return { categories, computed, total, letter: override?.letter ?? letterFor(total, settings.scale), adjusted: !!override }
}
