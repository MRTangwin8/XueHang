/**
 * 测验「题目分析」：难度 p、区分度 d、信度 KR-20、分数分布直方图与选项干扰度分析。
 * 只用两次主查询（已交卷作答 + 选中作答的明细），所有统计在内存中完成，避免 N+1。
 */
import type { Prisma } from '../../generated/prisma/client'
import { prisma } from '../../lib/prisma'
import { badRequest } from '../../lib/errors'
import { isObjective, effectiveFullMark, parseJson, scaledScore, type DrawRule, type Option, type QuestionType, type Snapshot } from './service'

export type AnalysisBasis = 'first' | 'best' | 'last'
export type AnalysisFlag = 'easy' | 'hard' | 'lowD' | 'negD' | 'distractor' | 'unused'

export interface PaperAnalysisOpts {
  basis?: AnalysisBasis
  classGroupId?: number
  includeGuests?: boolean
}

export interface AnalysisOptionStat {
  id: string
  text: string
  correct: boolean
  count: number
  pct: number
  upper: number | null
  lower: number | null
}

export interface AnalysisItemStat {
  questionId: number
  no: number | null
  type: QuestionType
  stem: string
  n: number
  blank: number
  pending: number
  p: number | null
  d: number | null
  options?: AnalysisOptionStat[]
  flags: AnalysisFlag[]
}

export interface PaperAnalysisResult {
  basis: AnalysisBasis
  n: number
  summary: {
    mean: number | null
    median: number | null
    sd: number | null
    max: number | null
    min: number | null
    maxScore: number | null
    kr20: number | null
  }
  histogram: { from: number; to: number; count: number }[]
  items: AnalysisItemStat[]
}

const CHOICE_TYPES = new Set<QuestionType>(['single', 'multi', 'judge'])
const JUDGE_OPTIONS: Option[] = [
  { id: 'T', text: '' },
  { id: 'F', text: '' },
]

const round1 = (v: number) => Math.round(v * 10) / 10
const round2 = (v: number) => Math.round(v * 100) / 100

function emptyHistogram() {
  return Array.from({ length: 10 }, (_, i) => ({ from: i * 10, to: (i + 1) * 10, count: 0 }))
}

function emptyResult(basis: AnalysisBasis): PaperAnalysisResult {
  return {
    basis,
    n: 0,
    summary: { mean: null, median: null, sd: null, max: null, min: null, maxScore: null, kr20: null },
    histogram: emptyHistogram(),
    items: [],
  }
}

function canonicalOptions(type: QuestionType, raw: Option[] | undefined): Option[] {
  if (type === 'judge') return JUDGE_OPTIONS
  const list = Array.isArray(raw) ? raw : []
  return [...list].sort((a, b) => a.id.localeCompare(b.id))
}

interface SelectedAttempt {
  id: number
  studentId: number | null
  score: number
  maxScore: number
  submittedAt: Date | null
}

interface QuestionAcc {
  questionId: number
  latestOrder: number
  latestSnap: Snapshot
  n: number
  blank: number
  pending: number
  scoredCount: number
  scoredSum: number
  upperSeen: number
  lowerSeen: number
  upperScoredCount: number
  upperScoredSum: number
  lowerScoredCount: number
  lowerScoredSum: number
  choiceCounts: Map<string, number>
  upperChoiceCounts: Map<string, number>
  lowerChoiceCounts: Map<string, number>
  /** KR-20 用：每题满分（score === points）的人数 */
  fullCount: number
}

export async function paperAnalysis(paperId: number, opts: PaperAnalysisOpts = {}): Promise<PaperAnalysisResult> {
  const basis: AnalysisBasis = opts.basis ?? 'first'
  const includeGuests = !!opts.includeGuests && opts.classGroupId == null

  // 先按交卷时的班级筛选，再选首次、末次或最高分。
  const history = new Map<number, { startAt: Date; endAt: Date | null; source: string }[]>()
  let allowedStudentIds: number[] | null = null
  if (opts.classGroupId != null) {
    const [targetCount, members] = await Promise.all([
      prisma.paperTarget.count({ where: { paperId, classGroupId: opts.classGroupId } }),
      prisma.classMembership.findMany({ where: { classGroupId: opts.classGroupId }, select: { studentId: true, startAt: true, endAt: true, source: true } }),
    ])
    if (!targetCount) throw badRequest('只能选择这份测验指派的班课')
    for (const m of members) {
      if (!history.has(m.studentId)) history.set(m.studentId, [])
      history.get(m.studentId)!.push(m)
    }
    allowedStudentIds = [...history.keys()]
    if (!allowedStudentIds.length) return emptyResult(basis)
  }

  const paper = await prisma.paper.findUniqueOrThrow({
    where: { id: paperId },
    select: {
      drawRules: true,
      items: { where: { question: { deletedAt: null } }, orderBy: [{ sort: 'asc' }, { id: 'asc' }], select: { questionId: true, sort: true, points: true } },
    },
  })
  const hasDrawRules = parseJson<DrawRule[]>(paper.drawRules, []).length > 0
  const posByQuestion = new Map<number, number>()
  paper.items.forEach((it, idx) => posByQuestion.set(it.questionId, idx + 1))

  // 查询 1：符合条件的已交卷测验作答
  const attemptWhere: Prisma.QuizAttemptWhereInput = {
    paperId,
    kind: 'PAPER',
    status: 'SUBMITTED', needsGrading: false,
    ...(allowedStudentIds != null
      ? { studentId: { in: allowedStudentIds } }
      : includeGuests
        ? {}
        : { studentId: { not: null } }),
  }
  const rawAttempts = await prisma.quizAttempt.findMany({
    where: attemptWhere,
    orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
    select: { id: true, studentId: true, score: true, maxScore: true, submittedAt: true },
  })
  if (!rawAttempts.length) return emptyResult(basis)

  // 每位学员只取一条作答（首次 / 最高分 / 最后一次）；访客每次作答单独计一人
  const byStudent = new Map<number, SelectedAttempt>()
  const guestAttempts: SelectedAttempt[] = []
  for (const a of rawAttempts) {
    if (a.studentId == null) {
      if (includeGuests) guestAttempts.push(a)
      continue
    }
    const at = a.submittedAt ?? new Date()
    if (allowedStudentIds && !history.get(a.studentId)?.some(p => (p.source === 'UPGRADE' || p.startAt <= at) && (!p.endAt || p.endAt > at))) continue
    const prev = byStudent.get(a.studentId)
    if (!prev) {
      byStudent.set(a.studentId, a)
    } else if (basis === 'best') {
      if (a.score / (a.maxScore || 1) > prev.score / (prev.maxScore || 1)) byStudent.set(a.studentId, a)
    } else if (basis === 'last') {
      byStudent.set(a.studentId, a)
    }
  }

  const selected: SelectedAttempt[] = [...byStudent.values(), ...guestAttempts].sort((a, b) => {
    const ta = a.submittedAt ? a.submittedAt.getTime() : 0
    const tb = b.submittedAt ? b.submittedAt.getTime() : 0
    return ta !== tb ? ta - tb : a.id - b.id
  })
  const n = selected.length
  if (!n) return emptyResult(basis)

  // 按时间序记录每条作答的顺序，用于取每题最新的 snapshot
  const attemptOrder = new Map<number, number>()
  selected.forEach((a, idx) => attemptOrder.set(a.id, idx))

  // 总分概览 & 百分制直方图
  const maxScore = await effectiveFullMark(prisma, paperId, paper)
  const scores = selected.map(a => scaledScore(a, maxScore))
  const sortedScores = [...scores].sort((a, b) => a - b)
  const rawMean = scores.reduce((s, v) => s + v, 0) / n
  const rawMedian = n % 2 === 1 ? sortedScores[(n - 1) / 2] : (sortedScores[n / 2 - 1] + sortedScores[n / 2]) / 2
  const scoreVar = scores.reduce((s, v) => s + (v - rawMean) ** 2, 0) / n
  const histogram = emptyHistogram()
  for (const a of selected) {
    const pct = a.maxScore > 0 ? Math.min(100, Math.max(0, (a.score / a.maxScore) * 100)) : 0
    const bin = Math.min(9, Math.floor(pct / 10))
    histogram[bin].count++
  }

  // 高分组 / 低分组（按总分百分比排序，各取前/后 max(1, round(n * 0.27)) 人）
  const pctOf = (a: SelectedAttempt) => (a.maxScore > 0 ? a.score / a.maxScore : 0)
  const ranked = [...selected].sort((a, b) => {
    const dp = pctOf(b) - pctOf(a)
    if (dp !== 0) return dp
    if (b.score !== a.score) return b.score - a.score
    const ta = a.submittedAt ? a.submittedAt.getTime() : 0
    const tb = b.submittedAt ? b.submittedAt.getTime() : 0
    return ta !== tb ? ta - tb : a.id - b.id
  })
  const groupSize = Math.max(1, Math.round(n * 0.27))
  const upperIds = new Set(ranked.slice(0, groupSize).map((a) => a.id))
  const lowerIds = new Set(ranked.slice(n - groupSize).map((a) => a.id))

  // 查询 2：所有选中作答的明细（只取必要字段）
  const attemptItems = await prisma.quizAttemptItem.findMany({
    where: { attemptId: { in: selected.map((a) => a.id) } },
    select: {
      attemptId: true,
      questionId: true,
      points: true,
      score: true,
      correct: true,
      answer: true,
      snapshot: true,
      gradedAt: true,
    },
  })

  const byQuestion = new Map<number, QuestionAcc>()
  // KR-20 用：记录每位作答人看到的题集合 & 二值答对题数
  const attemptQids = new Map<number, Set<number>>()
  const attemptFullCount = new Map<number, number>()
  let allObjective = true

  for (const it of attemptItems) {
    const snap = parseJson<Snapshot>(it.snapshot, {
      type: 'single',
      stem: '',
      options: [],
      answer: [],
      explanation: null,
      imageUrl: null,
      audioUrl: null,
      group: null,
      source: null,
    })
    const order = attemptOrder.get(it.attemptId) ?? 0
    let acc = byQuestion.get(it.questionId)
    if (!acc) {
      acc = {
        questionId: it.questionId,
        latestOrder: order,
        latestSnap: snap,
        n: 0,
        blank: 0,
        pending: 0,
        scoredCount: 0,
        scoredSum: 0,
        upperSeen: 0,
        lowerSeen: 0,
        upperScoredCount: 0,
        upperScoredSum: 0,
        lowerScoredCount: 0,
        lowerScoredSum: 0,
        choiceCounts: new Map(),
        upperChoiceCounts: new Map(),
        lowerChoiceCounts: new Map(),
        fullCount: 0,
      }
      byQuestion.set(it.questionId, acc)
    } else if (order >= acc.latestOrder) {
      acc.latestOrder = order
      acc.latestSnap = snap
    }

    if (!isObjective(snap.type)) allObjective = false

    let qSet = attemptQids.get(it.attemptId)
    if (!qSet) {
      qSet = new Set()
      attemptQids.set(it.attemptId, qSet)
    }
    qSet.add(it.questionId)

    const isUpper = upperIds.has(it.attemptId)
    const isLower = lowerIds.has(it.attemptId)
    const ans = parseJson<string[] | null>(it.answer, null)
    const isBlank = !ans || ans.length === 0
    const isPendingEssay = snap.type === 'essay' && !it.gradedAt

    acc.n++
    if (isBlank) acc.blank++
    if (isUpper) acc.upperSeen++
    if (isLower) acc.lowerSeen++

    if (isPendingEssay) {
      acc.pending++
    } else {
      const ratio = it.points > 0 ? it.score / it.points : it.correct ? 1 : 0
      acc.scoredCount++
      acc.scoredSum += ratio
      if (isUpper) {
        acc.upperScoredCount++
        acc.upperScoredSum += ratio
      }
      if (isLower) {
        acc.lowerScoredCount++
        acc.lowerScoredSum += ratio
      }
      const isFull = it.points > 0 ? it.score === it.points : it.correct === true
      if (isFull) {
        acc.fullCount++
        attemptFullCount.set(it.attemptId, (attemptFullCount.get(it.attemptId) ?? 0) + 1)
      }
    }

    if (CHOICE_TYPES.has(snap.type) && ans?.length) {
      for (const optId of ans) {
        acc.choiceCounts.set(optId, (acc.choiceCounts.get(optId) ?? 0) + 1)
        if (isUpper) acc.upperChoiceCounts.set(optId, (acc.upperChoiceCounts.get(optId) ?? 0) + 1)
        if (isLower) acc.lowerChoiceCounts.set(optId, (acc.lowerChoiceCounts.get(optId) ?? 0) + 1)
      }
    }
  }

  // 计算 KR-20：需 n >= 10、无随机抽题、全为客观题、所有作答人看到同一套题且题数 >= 2
  let kr20: number | null = null
  if (n >= 10 && !hasDrawRules && allObjective && byQuestion.size >= 2) {
    const firstSet = attemptQids.get(selected[0].id)
    const sameItems =
      !!firstSet &&
      firstSet.size === byQuestion.size &&
      selected.every((a) => {
        const s = attemptQids.get(a.id)
        if (!s || s.size !== firstSet.size) return false
        for (const qid of firstSet) if (!s.has(qid)) return false
        return true
      })
    if (sameItems) {
      const k = byQuestion.size
      const totals = selected.map((a) => attemptFullCount.get(a.id) ?? 0)
      const meanT = totals.reduce((s, v) => s + v, 0) / n
      const varT = totals.reduce((s, v) => s + (v - meanT) ** 2, 0) / n
      if (varT > 0) {
        let sumPq = 0
        for (const acc of byQuestion.values()) {
          const pi = acc.fullCount / n
          sumPq += pi * (1 - pi)
        }
        kr20 = round2((k / (k - 1)) * (1 - sumPq / varT))
      }
    }
  }

  // 汇总每道题的统计指标与标记
  const items: AnalysisItemStat[] = [...byQuestion.values()].map((acc) => {
    const snap = acc.latestSnap
    const p = acc.scoredCount > 0 ? round1((acc.scoredSum / acc.scoredCount) * 100) : null
    const canDiscriminate = n >= 10 && acc.scoredCount >= 10 && acc.upperScoredCount > 0 && acc.lowerScoredCount > 0
    const d = canDiscriminate
      ? round2(acc.upperScoredSum / acc.upperScoredCount - acc.lowerScoredSum / acc.lowerScoredCount)
      : null

    const flags: AnalysisFlag[] = []
    if (p != null && p >= 90) flags.push('easy')
    if (p != null && p <= 30) flags.push('hard')
    if (d != null && d < 0) flags.push('negD')
    // 全对或全错时没有区分可言，已有「太简单 / 太难」，不再重复标「区分度低」
    else if (d != null && d >= 0 && d < 0.2 && p != null && p > 0 && p < 100) flags.push('lowD')

    let options: AnalysisOptionStat[] | undefined
    if (CHOICE_TYPES.has(snap.type)) {
      const correctSet = new Set(Array.isArray(snap.answer) ? snap.answer : [])
      const optList = canonicalOptions(snap.type, snap.options)
      const canGroupOpt = n >= 10 && acc.n >= 10 && acc.upperSeen > 0 && acc.lowerSeen > 0

      let minCorrectUpper = Number.POSITIVE_INFINITY
      let hasStrongDistractor = false
      let hasUnusedWrong = false

      options = optList.map((o) => {
        const correct = correctSet.has(o.id)
        const count = acc.choiceCounts.get(o.id) ?? 0
        const upperCount = acc.upperChoiceCounts.get(o.id) ?? 0
        const lowerCount = acc.lowerChoiceCounts.get(o.id) ?? 0
        if (correct && canGroupOpt && upperCount < minCorrectUpper) minCorrectUpper = upperCount
        if (!correct && acc.n >= 10 && count === 0) hasUnusedWrong = true
        return {
          id: o.id,
          text: o.text,
          correct,
          count,
          pct: acc.n > 0 ? round1((count / acc.n) * 100) : 0,
          upper: canGroupOpt ? round1((upperCount / acc.upperSeen) * 100) : null,
          lower: canGroupOpt ? round1((lowerCount / acc.lowerSeen) * 100) : null,
        }
      })

      if (canGroupOpt && Number.isFinite(minCorrectUpper)) {
        for (const o of optList) {
          if (!correctSet.has(o.id) && (acc.upperChoiceCounts.get(o.id) ?? 0) > minCorrectUpper) {
            hasStrongDistractor = true
            break
          }
        }
      }
      if (hasStrongDistractor) flags.push('distractor')
      if (hasUnusedWrong) flags.push('unused')
    }

    return {
      questionId: acc.questionId,
      no: posByQuestion.get(acc.questionId) ?? null,
      type: snap.type,
      stem: snap.stem,
      n: acc.n,
      blank: acc.blank,
      pending: acc.pending,
      p,
      d,
      ...(options ? { options } : {}),
      flags,
    }
  })

  // 按题号排序，随机抽出的题排在后面并按 questionId 升序
  items.sort((a, b) => {
    if (a.no != null && b.no != null) return a.no - b.no
    if (a.no != null) return -1
    if (b.no != null) return 1
    return a.questionId - b.questionId
  })

  return {
    basis,
    n,
    summary: {
      mean: round1(rawMean),
      median: round1(rawMedian),
      sd: round1(Math.sqrt(scoreVar)),
      max: Math.max(...scores),
      min: Math.min(...scores),
      maxScore,
      kr20,
    },
    histogram,
    items,
  }
}
