/**
 * 题库与测验：校验、判分、作答快照与作答流程（测验、公开链接、自由练习、错题重练共用）。
 *
 * - 开始作答时把每道题当时的内容存成快照（QuizAttemptItem.snapshot），之后改题不影响已有作答。
 * - 打乱题目 / 随机抽题时，共用同一材料（阅读文章 / 听力）的题目作为整体，不会被拆散。
 * - 正确答案与解析只在服务端；作答中下发给浏览器的内容不含答案。
 * - 限时以服务端 deadlineAt 为准；过了截止时间再访问会自动按已保存的答案交卷。
 * - 主观题（essay）交卷后等待老师批改，批改完才计入总分。
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { stale } from '../../lib/version-guard'
import { registerLead } from './lead'
import { z } from 'zod'
import type { Prisma } from '../../generated/prisma/client'
import { prisma, type Tx } from '../../lib/prisma'
import { ensureMembers } from '../../lib/membership'
import { AppError, badRequest, conflict } from '../../lib/errors'
import { campusLimit, type StaffPrincipal } from '../../plugins/auth'

export const QUESTION_TYPES = ['single', 'multi', 'judge', 'order', 'fill', 'essay'] as const
export type QuestionType = (typeof QUESTION_TYPES)[number]
export const isObjective = (t: string) => t !== 'essay'
export interface Option { id: string; text: string }
export interface GroupSnap { id: number; title: string; content: string | null; imageUrl: string | null; audioUrl: string | null }
export interface Snapshot {
  type: QuestionType
  stem: string
  options: Option[]
  answer: string[]
  explanation: string | null
  imageUrl: string | null
  audioUrl: string | null
  group: GroupSnap | null
  source: string | null
}

const JUDGE_OPTIONS: Option[] = [{ id: 'T', text: '' }, { id: 'F', text: '' }]
const uploadUrl = z.string().trim().regex(/^\/uploads\/[\w\-/.]+$/, '文件地址无效，请重新上传').refine((v) => !v.includes('..'), '文件地址无效').nullable().optional()
const optText = z.string().trim().max(500)

/** 题目入参（后台录入 / 导入共用） */
export const questionInput = z.object({
  type: z.enum(QUESTION_TYPES),
  stem: z.string().trim().min(1, '请填写题干').max(5000),
  options: z.array(z.union([optText, z.object({ id: z.string().trim().max(8).optional(), text: optText })])).max(10).default([]),
  /** 选项题：正确选项的 id；排序题：按正确顺序的选项 id；填空题：可接受的答案；主观题：参考答案（可不填） */
  answer: z.array(z.string().trim().max(5000)).max(20).default([]),
  explanation: z.string().trim().max(5000).nullable().optional(),
  subject: z.string().trim().max(50).nullable().optional(),
  level: z.string().trim().max(30).nullable().optional(),
  tags: z.union([z.string().trim().max(500), z.array(z.string().trim().max(50)).max(30)]).nullable().optional(),
  difficulty: z.coerce.number().int().min(1).max(5).default(3),
  groupId: z.coerce.number().int().positive().nullable().optional(),
  imageUrl: uploadUrl,
  audioUrl: uploadUrl,
  source: z.string().trim().max(200).nullable().optional(),
  practiceOpen: z.boolean().optional(),
})
export type QuestionInput = z.infer<typeof questionInput>

export const groupInput = z.object({
  title: z.string().trim().min(1, '请填写材料标题').max(200),
  content: z.string().trim().max(20000).nullable().optional(),
  imageUrl: uploadUrl,
  audioUrl: uploadUrl,
  subject: z.string().trim().max(50).nullable().optional(),
  level: z.string().trim().max(30).nullable().optional(),
})

/** 随机抽题规则：按科目 / 等级 / 标签 / 题型从题库抽 count 题，每题 points 分 */
export const drawRuleSchema = z.object({
  subject: z.string().trim().max(50).nullable().optional(),
  level: z.string().trim().max(30).nullable().optional(),
  tag: z.string().trim().max(50).nullable().optional(),
  type: z.enum(QUESTION_TYPES).nullable().optional(),
  count: z.coerce.number().int().min(1).max(200),
  points: z.coerce.number().int().min(0).max(1000).default(1),
})
export type DrawRule = z.infer<typeof drawRuleSchema>

export function paperFullMark(p: { items: { points: number }[]; drawRules: string | null }) {
  return p.items.reduce((s, i) => s + i.points, 0) + parseJson<DrawRule[]>(p.drawRules, []).reduce((s, r) => s + r.count * r.points, 0)
}

/** 历史零分卷按整场测验的最高快照满分折算，不受筛选、取分方式或查询顺序影响。 */
export async function effectiveFullMark(db: Tx, paperId: number, paper: Parameters<typeof paperFullMark>[0]) {
  const current = paperFullMark(paper)
  if (current > 0) return current
  const history = await db.quizAttempt.aggregate({ where: { paperId, status: 'SUBMITTED' }, _max: { maxScore: true } })
  return history._max.maxScore || 1
}

export function scaledScore(a: { score: number; maxScore: number }, fullMark: number) {
  return a.maxScore ? Math.round(a.score * fullMark / a.maxScore * 100) / 100 : 0
}

const tagsText = (t: QuestionInput['tags']) => {
  const list = (Array.isArray(t) ? t : (t ?? '').split(/[,，、]/)).map((s) => s.trim()).filter(Boolean)
  return list.length ? [...new Set(list)].join(',') : null
}

/** 校验题目并规整为可存库的字段（选项补稳定 id；判断题选项固定为 T / F） */
export function normalizeQuestion(b: QuestionInput): Omit<Prisma.QuestionUncheckedCreateInput, 'createdById'> {
  let options: Option[] = []
  let answer = b.answer.map((a) => a.trim()).filter(Boolean)
  if (b.type === 'judge') {
    options = JUDGE_OPTIONS
    if (answer.length !== 1 || !['T', 'F'].includes(answer[0])) throw badRequest('判断题请选择「正确」或「错误」')
  } else if (b.type === 'fill') {
    if (!answer.length) throw badRequest('填空题至少填写一个可接受的答案')
  } else if (b.type === 'essay') {
    answer = answer.slice(0, 1) // 参考答案，可不填
  } else {
    const used = new Set<string>()
    options = b.options.map((o, i) => {
      const raw = typeof o === 'string' ? { text: o } : o
      let id = raw.id && /^[a-z0-9]{1,8}$/.test(raw.id) && !used.has(raw.id) ? raw.id : ''
      if (!id) for (let n = i; !id || used.has(id); n++) id = n < 26 ? String.fromCharCode(97 + n) : `o${n}`
      used.add(id)
      return { id, text: raw.text }
    })
    if (options.length < 2) throw badRequest('至少需要两个选项')
    if (options.some((o) => !o.text)) throw badRequest('选项内容不能为空')
    const ids = new Set(options.map((o) => o.id))
    if (b.type === 'order') {
      // 排序题：选项按正确顺序录入；answer 留空时即为录入顺序
      if (!answer.length) answer = options.map((o) => o.id)
      if (answer.length !== options.length || new Set(answer).size !== answer.length || answer.some((a) => !ids.has(a))) throw badRequest('排序题的正确顺序必须包含全部选项且不重复')
    } else {
      if (answer.some((a) => !ids.has(a))) throw badRequest('正确答案必须是已有的选项')
      answer = [...new Set(answer)]
      if (b.type === 'single' && answer.length !== 1) throw badRequest('单选题请选择一个正确答案')
      if (b.type === 'multi' && !answer.length) throw badRequest('多选题至少选择一个正确答案')
    }
  }
  return {
    type: b.type,
    stem: b.stem,
    options: b.type === 'fill' || b.type === 'essay' ? null : JSON.stringify(options),
    answer: JSON.stringify(answer),
    explanation: b.explanation || null,
    subject: b.subject || null,
    level: b.level || null,
    tags: tagsText(b.tags),
    difficulty: b.difficulty,
    groupId: b.groupId ?? null,
    imageUrl: b.imageUrl || null,
    audioUrl: b.audioUrl || null,
    source: b.source || null,
    ...(b.type === 'essay' ? { practiceOpen: false } : b.practiceOpen !== undefined ? { practiceOpen: b.practiceOpen } : {}),
  }
}

export const parseJson = <T>(s: string | null | undefined, fallback: T): T => {
  if (!s) return fallback
  try {
    return JSON.parse(s) as T
  } catch {
    return fallback
  }
}

/** 题目（数据库行）→ 前端用的结构 */
export function questionDto<T extends { options: string | null; answer: string; tags: string | null }>(q: T) {
  return { ...q, options: parseJson<Option[]>(q.options, []), answer: parseJson<string[]>(q.answer, []), tags: q.tags ? q.tags.split(',') : [] }
}

// ------------------------------------------------------------------
// 判分
// ------------------------------------------------------------------

/** 填空题比较前的规整：全角→半角、片假名→平假名、去空白、不区分大小写 */
export function normalizeFill(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/\s+/g, '')
    .toLowerCase()
}

export function isCorrect(snap: Snapshot, given: string[] | null): boolean {
  if (!given?.length) return false
  switch (snap.type) {
    case 'essay':
      return false
    case 'fill': {
      const v = normalizeFill(given[0] ?? '')
      return !!v && snap.answer.some((a) => normalizeFill(a) === v)
    }
    case 'order':
      return given.length === snap.answer.length && given.every((g, i) => g === snap.answer[i])
    default: {
      const a = new Set(snap.answer)
      const g = new Set(given)
      return a.size === g.size && [...a].every((x) => g.has(x))
    }
  }
}

/** 校验并规整一题的作答（选项题只能是该题的选项 id） */
export function cleanAnswer(snap: Snapshot, raw: unknown): string[] | null {
  if (raw == null) return null
  if (!Array.isArray(raw)) throw badRequest('作答格式不正确')
  if (snap.type === 'essay') {
    const text = String(raw[0] ?? '').slice(0, 5000)
    return text.trim() ? [text] : null
  }
  const list = raw.map((v) => String(v ?? '').slice(0, 500))
  if (snap.type === 'fill') return list.length && list[0].trim() ? [list[0]] : null
  const ids = new Set(snap.options.map((o) => o.id))
  const picked = list.filter((v) => ids.has(v))
  if (snap.type === 'order') return picked.length ? picked.filter((v, i) => picked.indexOf(v) === i) : null
  const uniq = [...new Set(picked)]
  if ((snap.type === 'single' || snap.type === 'judge') && uniq.length > 1) return [uniq[uniq.length - 1]]
  return uniq.length ? uniq : null
}

// ------------------------------------------------------------------
// 测验的可见性 / 开放状态
// ------------------------------------------------------------------

type PaperLite = { id: number; status: string; openAt: Date | null; closeAt: Date | null; deletedAt: Date | null }

/** 全班最晚的个人截止时间：「截止后公布答案」以它为准 */
const lastPersonalClose = { where: { closeAt: { not: null } }, orderBy: { closeAt: 'desc' }, take: 1, select: { closeAt: true } } as const

/** 只取本人的安排，原因和登记人不发往学生端。不限时 / 不限次数仍然不限。 */
export const personalLimits = (studentId: number) => ({
  where: { studentId }, select: { closeAt: true, extraMinutes: true, extraAttempts: true },
})

type Limits = { closeAt: Date | null; timeLimitMin: number | null; maxAttempts: number }
export function effectivePaper<T extends Limits>(row: T & { overrides: { closeAt: Date | null; extraMinutes: number; extraAttempts: number }[] }) {
  const { overrides: [o], ...paper } = row
  if (o) {
    if (o.closeAt && (!paper.closeAt || o.closeAt > paper.closeAt)) paper.closeAt = o.closeAt
    if (paper.timeLimitMin) paper.timeLimitMin += o.extraMinutes
    if (paper.maxAttempts) paper.maxAttempts += o.extraAttempts
  }
  return paper
}

/** 测验当前是否可以开始作答；返回不可作答的原因 */
export function paperOpenError(p: PaperLite, now = new Date()): string | null {
  if (p.deletedAt || p.status === 'DRAFT') return '测验未发布'
  if (p.status === 'CLOSED') return '测验已结束'
  if (p.openAt && p.openAt > now) return '测验尚未开始'
  if (p.closeAt && p.closeAt <= now) return '测验已截止'
  return null
}

/** 测验的数据范围：全部 / 可管理校区（含不限校区的测验和本人建的）/ 仅本人建的 */
export function paperScope(me: StaffPrincipal): Prisma.PaperWhereInput {
  if (me.perms.includes('*') || me.dataScope === 'ALL') return {}
  if (me.dataScope === 'CAMPUS') return { OR: [{ campusId: { in: campusLimit(me) ?? [] } }, { campusId: null }, { createdById: me.id }] }
  return { createdById: me.id }
}

/** 学员能看到的测验（已发布 / 已结束，且指派给了本人、本人所在班课或全体学员） */
export async function studentPaperWhere(studentId: number, campusId: number): Promise<Prisma.PaperWhereInput> {
  await ensureMembers()
  const classIds = (await prisma.classGroupStudent.findMany({ where: { studentId }, select: { classGroupId: true } })).map((c) => c.classGroupId)
  return {
    deletedAt: null,
    status: { in: ['PUBLISHED', 'CLOSED'] },
    OR: [
      { assignAll: true, OR: [{ campusId: null }, { campusId }] },
      { targets: { some: { studentId } } },
      ...(classIds.length ? [{ targets: { some: { classGroupId: { in: classIds } } } }] : []),
    ],
  }
}

// ------------------------------------------------------------------
// 出题：固定题 + 随机抽题；材料题整体移动
// ------------------------------------------------------------------

function shuffle<T>(list: T[]): T[] {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export const newToken = (bytes = 18) => randomBytes(bytes).toString('base64url')
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

const questionWithGroup = { group: true } satisfies Prisma.QuestionInclude
type QRow = Prisma.QuestionGetPayload<{ include: typeof questionWithGroup }>
interface Pick { question: QRow; points: number }

/** 把题目按「共用材料」分块（同一材料的题目连在一起，保持原顺序） */
function blocksOf(list: Pick[]): Pick[][] {
  const blocks: Pick[][] = []
  const byGroup = new Map<number, Pick[]>()
  for (const it of list) {
    const g = it.question.groupId
    if (g && !it.question.group?.deletedAt) {
      let b = byGroup.get(g)
      if (!b) {
        b = []
        byGroup.set(g, b)
        blocks.push(b)
      }
      b.push(it)
    } else blocks.push([it])
  }
  return blocks
}

export const drawWhere = (r: DrawRule, extra: Prisma.QuestionWhereInput = {}): Prisma.QuestionWhereInput => ({
  deletedAt: null,
  ...(r.subject ? { subject: r.subject } : {}),
  ...(r.level ? { level: r.level } : {}),
  ...(r.type ? { type: r.type } : {}),
  ...(r.tag ? { tags: { contains: r.tag } } : {}),
  ...extra,
})

/** 某条抽题规则在题库里能抽到多少题 */
export const countDrawable = (r: DrawRule, extra: Prisma.QuestionWhereInput = {}) => prisma.question.count({ where: drawWhere(r, extra) })

/** 按规则随机抽题（同一材料的题目一起抽出，可能略多于 count） */
async function draw(tx: Tx, rules: DrawRule[], exclude: Set<number>, extra: Prisma.QuestionWhereInput = {}): Promise<Pick[]> {
  const out: Pick[] = []
  for (const r of rules) {
    const candidates = shuffle(await tx.question.findMany({ where: drawWhere(r, extra), include: questionWithGroup, take: 2000 }))
    let taken = 0
    for (const q of candidates) {
      if (taken >= r.count) break
      if (exclude.has(q.id)) continue
      let block: QRow[] = [q]
      if (q.groupId && !q.group?.deletedAt) {
        block = await tx.question.findMany({ where: { groupId: q.groupId, deletedAt: null, ...extra }, include: questionWithGroup, orderBy: { id: 'asc' } })
        block = block.filter((x) => !exclude.has(x.id))
      }
      for (const x of block) {
        exclude.add(x.id)
        out.push({ question: x, points: r.points })
      }
      taken += block.length
    }
  }
  return out
}

/** 把选好的题目写成一次作答（含快照） */
async function writeAttempt(
  tx: Tx,
  picks: Pick[],
  opts: {
    kind: 'PAPER' | 'PRACTICE' | 'REVIEW'
    paperId?: number | null
    title?: string | null
    shuffleQuestions?: boolean
    shuffleOptions?: boolean
    deadlineAt?: Date | null
    instantFeedback?: boolean
    who: { studentId?: number; guestName?: string; guestContact?: string | null; accessHash?: string; ip?: string }
  },
) {
  if (!picks.length) throw badRequest('没有可出的题目')
  const ordered = opts.shuffleQuestions ? shuffle(blocksOf(picks)).flat() : blocksOf(picks).flat()
  const attempt = await tx.quizAttempt.create({
    data: {
      kind: opts.kind,
      paperId: opts.paperId ?? null,
      title: opts.title ?? null,
      studentId: opts.who.studentId ?? null,
      guestName: opts.who.guestName ?? null,
      guestContact: opts.who.guestContact ?? null,
      accessHash: opts.who.accessHash ?? null,
      ip: opts.who.ip ?? null,
      deadlineAt: opts.deadlineAt ?? null,
      instantFeedback: !!opts.instantFeedback,
      total: ordered.length,
      maxScore: ordered.reduce((s, i) => s + i.points, 0),
    },
  })
  await tx.quizAttemptItem.createMany({
    data: ordered.map((it, idx) => {
      const q = it.question
      const type = q.type as QuestionType
      let options = type === 'judge' ? JUDGE_OPTIONS : parseJson<Option[]>(q.options, [])
      // 排序题的选项按正确顺序存，展示时必须打乱；其他题按设置打乱
      if (type === 'order' || (opts.shuffleOptions && (type === 'single' || type === 'multi'))) options = shuffle(options)
      const g = q.group && !q.group.deletedAt ? q.group : null
      const snap: Snapshot = {
        type, stem: q.stem, options, answer: parseJson<string[]>(q.answer, []), explanation: q.explanation,
        imageUrl: q.imageUrl, audioUrl: q.audioUrl, source: q.source,
        group: g ? { id: g.id, title: g.title, content: g.content, imageUrl: g.imageUrl, audioUrl: g.audioUrl } : null,
      }
      return { attemptId: attempt.id, questionId: q.id, sort: idx + 1, points: it.points, snapshot: JSON.stringify(snap) }
    }),
  })
  return attempt
}

/** 作答开始时固化实际截止时间。调用方先检查指派关系，公开访客不套用个人安排。 */
export async function createAttempt(
  tx: Tx,
  paperId: number,
  who: { studentId?: number; guestName?: string; guestContact?: string | null; accessHash?: string; ip?: string },
) {
  await tx.paper.updateMany({ where: { id: paperId, status: 'PUBLISHED' }, data: { status: 'PUBLISHED' } })
  const paper = effectivePaper(await tx.paper.findUniqueOrThrow({
    where: { id: paperId },
    include: {
      overrides: personalLimits(who.studentId ?? -1),
      items: { orderBy: [{ sort: 'asc' }, { id: 'asc' }], include: { question: { include: questionWithGroup } } },
    },
  }))
  const err = paperOpenError(paper)
  if (err) throw badRequest(err)
  if (who.studentId) {
    const where = { paperId, studentId: who.studentId }
    const active = await tx.quizAttempt.findFirst({ where: { ...where, status: 'IN_PROGRESS' } })
    if (active) return active
    if (paper.maxAttempts && await tx.quizAttempt.count({ where }) >= paper.maxAttempts) throw badRequest('作答次数已用完')
  }
  const fixed: Pick[] = paper.items.filter((i) => !i.question.deletedAt).map((i) => ({ question: i.question, points: i.points }))
  const rules = parseJson<DrawRule[]>(paper.drawRules, [])
  const drawn = rules.length ? await draw(tx, rules, new Set(fixed.map((f) => f.question.id))) : []
  if (!fixed.length && !drawn.length) throw badRequest('测验里还没有题目')
  const now = new Date()
  const limitEnd = paper.timeLimitMin ? new Date(now.getTime() + paper.timeLimitMin * 60_000) : null
  const deadlineAt = [limitEnd, paper.closeAt].filter((d): d is Date => !!d).sort((a, b) => +a - +b)[0] ?? null
  return writeAttempt(tx, [...fixed, ...drawn], {
    kind: 'PAPER',
    paperId,
    shuffleQuestions: paper.shuffleQuestions,
    shuffleOptions: paper.shuffleOptions,
    deadlineAt,
    // 公开链接作答永远不允许逐题核对
    instantFeedback: Boolean(who.studentId && paper.practiceMode),
    who,
  })
}

/** 学生端自由练习：只从「开放自由练习」的题目里按条件抽 */
export async function createPractice(tx: Tx, studentId: number, r: DrawRule, title: string | null, instant = false) {
  const picks = await draw(tx, [{ ...r, points: 1 }], new Set(), { practiceOpen: true, NOT: { type: 'essay' } })
  if (!picks.length) throw badRequest('没有符合条件的练习题')
  return writeAttempt(tx, picks, { kind: 'PRACTICE', title, shuffleOptions: true, instantFeedback: instant, who: { studentId } })
}

/** 错题重练：用题目当前的内容重新出题 */
export async function createReview(tx: Tx, studentId: number, questionIds: number[], title: string | null, instant = false) {
  const qs = await tx.question.findMany({ where: { id: { in: questionIds }, deletedAt: null, type: { not: 'essay' } }, include: questionWithGroup })
  if (!qs.length) throw badRequest('没有可以重练的错题')
  const order = new Map(questionIds.map((id, i) => [id, i]))
  qs.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
  return writeAttempt(tx, qs.map((q) => ({ question: q, points: 1 })), { kind: 'REVIEW', title, shuffleOptions: true, instantFeedback: instant, who: { studentId } })
}

// ------------------------------------------------------------------
// 保存 / 交卷 / 批改 / 展示
// ------------------------------------------------------------------

const GRACE_MS = 30_000 // 截止后 30 秒内仍接受最后一次保存（网络延迟）

type Answers = { itemId: number; answer: unknown; base?: string[] | null }[]

function answerMatches(stored: string | null, base: string[] | null | undefined, next: string[] | null) {
  const current = JSON.stringify(parseJson<string[] | null>(stored, null))
  return base === undefined || current === JSON.stringify(base) || current === JSON.stringify(next)
}

async function writeAnswers(tx: Tx, attemptId: number, answers: Answers, submitting = false) {
  const items = await tx.quizAttemptItem.findMany({ where: { attemptId, id: { in: answers.map(x => x.itemId) }, checkedAt: null } })
  const byId = new Map(items.map(i => [i.id, i]))
  const now = new Date()
  const accepted: Record<number, string[] | null> = {}
  let saved = 0
  for (const x of answers) {
    const it = byId.get(x.itemId)
    if (!it) continue
    const ans = cleanAnswer(parseJson<Snapshot>(it.snapshot, {} as Snapshot), x.answer)
    // 旧页面交卷时会带上所有空题，不能清掉其他设备已保存的答案。
    if (submitting && x.base === undefined && ans === null && it.answer != null) {
      saved++
      continue
    }
    if (!answerMatches(it.answer, x.base, ans)) continue
    const result = await tx.quizAttemptItem.updateMany({
      where: { id: x.itemId, attemptId, checkedAt: null, answer: it.answer },
      data: { answer: ans ? JSON.stringify(ans) : null, answeredAt: now },
    })
    saved += result.count
    if (result.count) accepted[x.itemId] = ans
  }
  return { saved, accepted, at: now }
}

// 保存和交卷都先锁同一行，判分时才能读到最后一次成功保存的答案。
async function lockAttempt(tx: Tx, id: number) {
  await tx.quizAttempt.updateMany({ where: { id, status: 'IN_PROGRESS' }, data: { status: 'IN_PROGRESS' } })
  return tx.quizAttempt.findUniqueOrThrow({ where: { id } })
}
const expired = (deadline: Date | null) => deadline && Date.now() > deadline.getTime() + GRACE_MS

export async function saveAnswers(attemptId: number, answers: Answers) {
  return prisma.$transaction(async tx => {
    const a = await lockAttempt(tx, attemptId)
    if (a.status !== 'IN_PROGRESS') throw badRequest('已交卷，不能再修改')
    if (expired(a.deadlineAt)) throw badRequest('已超过作答时间')
    return writeAnswers(tx, attemptId, answers)
  }, { timeout: 30_000 })
}

/** 即时反馈：逐题核对客观题，条件更新原子锁题（每题只能核对一次） */
export async function checkAnswer(attemptId: number, itemId: number, rawAnswer: unknown, base?: string[] | null) {
  await finalizeIfExpired(attemptId)
  return prisma.$transaction(async tx => {
    const a = await lockAttempt(tx, attemptId)
    if (a.status !== 'IN_PROGRESS') throw badRequest('已交卷，不能再核对')
    if (expired(a.deadlineAt)) throw badRequest('已超过作答时间')
    if (!a.instantFeedback) throw badRequest('本次作答不支持逐题核对')
    const it = await tx.quizAttemptItem.findFirst({ where: { id: itemId, attemptId } })
    if (!it) throw badRequest('题目不存在')
    const snap = parseJson<Snapshot>(it.snapshot, {} as Snapshot)
    if (!isObjective(snap.type)) throw badRequest('主观题需要由老师批改，不能自动核对')
    const ans = cleanAnswer(snap, rawAnswer)
    if (!answerMatches(it.answer, base, ans)) throw stale()
    if (!ans?.length) throw badRequest('请先作答再核对')
    const correct = isCorrect(snap, ans)
    const score = correct ? it.points : 0
    const now = new Date()
    // 作答状态也放进条件：和交卷同时到达时，交卷后不能再锁题改分
    const r = await tx.quizAttemptItem.updateMany({
      where: { id: it.id, attemptId, checkedAt: null, answer: it.answer, attempt: { status: 'IN_PROGRESS' } },
      data: { answer: JSON.stringify(ans), correct, score, answeredAt: now, checkedAt: now },
    })
    if (!r.count) throw conflict('这道题已经核对过了')
    return { correct, score, answer: snap.answer, explanation: snap.explanation }
  })
}

/** 汇总一次作答的分数（主观题按批改结果） */
async function recalc(tx: Tx, attemptId: number) {
  const items = await tx.quizAttemptItem.findMany({ where: { attemptId } })
  let score = 0
  let correctCount = 0
  let needsGrading = false
  for (const it of items) {
    score += it.score
    if (it.correct) correctCount++
    const type = parseJson<Snapshot>(it.snapshot, {} as Snapshot).type
    if (type === 'essay' && it.answer && !it.gradedAt) needsGrading = true
  }
  return tx.quizAttempt.update({ where: { id: attemptId }, data: { score, correctCount, needsGrading } })
}

/** 交卷并判分（重复调用不会重复判分）。主观题有作答的等待批改，没作答的直接 0 分 */
export async function submitAttempt(attemptId: number, answers?: Answers) {
  const result = await prisma.$transaction(tx => finishAttempt(tx, attemptId, answers), { timeout: 30_000 })
  if (!result.studentId && result.guestContact) await afterGuestSubmit(attemptId)
  return result
}

export async function afterGuestSubmit(id: number) {
  await registerLead(id).catch(e => console.error('公开测验登记客户线索失败', e))
}

export async function finishAttempt(tx: Tx, attemptId: number, answers?: Answers) {
  const a = await lockAttempt(tx, attemptId)
  const pending = answers ?? []
  if (a.status !== 'IN_PROGRESS') return { ...a, answersAccepted: !pending.length }
  const canSave = pending.length && !expired(a.deadlineAt)
  const saved = canSave ? (await writeAnswers(tx, attemptId, pending, true)).saved : 0
  if (canSave && saved !== pending.length && pending.some(x => x.base !== undefined)) throw stale()
  const items = await tx.quizAttemptItem.findMany({ where: { attemptId } })
  const now = new Date()
  for (const it of items) {
    // 已核对的题保留原答案和判定，不重新覆盖
    if (it.checkedAt) continue
    const snap = parseJson<Snapshot>(it.snapshot, {} as Snapshot)
    const given = parseJson<string[] | null>(it.answer, null)
    if (snap.type === 'essay') {
      if (!given?.length) await tx.quizAttemptItem.update({ where: { id: it.id }, data: { correct: false, score: 0, gradedAt: now } })
      continue
    }
    const ok = isCorrect(snap, given)
    await tx.quizAttemptItem.updateMany({ where: { id: it.id, checkedAt: null }, data: { correct: ok, score: ok ? it.points : 0 } })
  }
  const r = await tx.quizAttempt.updateMany({ where: { id: attemptId, status: 'IN_PROGRESS' }, data: { status: 'SUBMITTED', submittedAt: now } })
  if (!r.count) throw stale()
  return { ...await recalc(tx, attemptId), answersAccepted: saved === pending.length }
}

/** 批改主观题：每题给分（0 ~ 该题分值）和评语；全部批完后学生端显示最终得分 */
export async function gradeItems(attemptId: number, grades: { itemId: number; score: number; feedback?: string | null; updatedAt?: string }[], graderId: number) {
  return prisma.$transaction(async (tx) => {
    await tx.quizAttempt.updateMany({ where: { id: attemptId, status: 'SUBMITTED' }, data: { status: 'SUBMITTED' } })
    const a = await tx.quizAttempt.findUniqueOrThrow({ where: { id: attemptId }, include: { items: true } })
    if (a.status !== 'SUBMITTED') throw badRequest('还没有交卷，不能批改')
    const byId = new Map(a.items.map((i) => [i.id, i]))
    const versions: Record<number, Date> = {}
    const now = new Date()
    for (const g of grades) {
      const it = byId.get(g.itemId)
      if (!it || (g.updatedAt && (it.gradedAt ?? new Date(0)).toISOString() !== g.updatedAt)) throw stale()
      if (parseJson<Snapshot>(it.snapshot, {} as Snapshot).type !== 'essay') throw badRequest('只能批改主观题')
      if (g.score < 0 || g.score > it.points) throw badRequest(`得分必须在 0 到 ${it.points} 之间`)
      versions[it.id] = new Date(Math.max(+now, +(it.gradedAt ?? 0) + 1))
      await tx.quizAttemptItem.update({
        where: { id: it.id },
        data: { score: Math.round(g.score), correct: Math.round(g.score) >= it.points && it.points > 0, feedback: g.feedback?.trim() || null, gradedAt: versions[it.id], gradedById: graderId },
      })
    }
    return { ...await recalc(tx, attemptId), wasPending: a.needsGrading, versions }
  })
}

/** 已过截止时间仍在作答中的：按已保存的答案自动交卷 */
export async function finalizeIfExpired(attemptId: number) {
  const a = await prisma.quizAttempt.findUnique({ where: { id: attemptId }, select: { status: true, deadlineAt: true } })
  if (a?.status === 'IN_PROGRESS' && a.deadlineAt && Date.now() > a.deadlineAt.getTime() + GRACE_MS) await submitAttempt(attemptId)
}

/** 是否公布答案与解析（练习类交卷后即公布） */
/** extended：这份测验所有个人安排中最晚的截止时间（不是本人的） */
export function revealAnswers(paper: { showAnswers: string; status: string; closeAt: Date | null; practiceMode?: boolean } | null, submitted: boolean, extended?: Date | null): boolean {
  if (!submitted) return false
  if (!paper || paper.practiceMode) return true
  if (paper.showAnswers === 'never') return false
  if (paper.showAnswers === 'close') {
    const close = extended && (!paper.closeAt || extended > paper.closeAt) ? extended : paper.closeAt
    return paper.status === 'CLOSED' || (!!close && close <= new Date())
  }
  return true
}

/** 音频播放计数的键：题目音频按作答明细，材料音频按材料（同一材料的题共用次数） */
export const audioKey = (itemId: number, kind: 'audio' | 'gaudio', groupId?: number | null) => (kind === 'gaudio' && groupId ? `g${groupId}` : `i${itemId}`)

/**
 * 作答 → 前端展示的数据。作答中不含正确答案（即时反馈模式下已核对的客观题除外）；交卷后按测验设置决定是否给出答案、解析与对错。
 * mediaUrl：公开作答时把 /uploads 地址换成受作答凭证保护的地址。
 */
export async function attemptView(attemptId: number, mediaUrl?: (itemId: number, kind: string) => string) {
  await finalizeIfExpired(attemptId)
  const a = await prisma.quizAttempt.findUniqueOrThrow({
    where: { id: attemptId },
    include: {
      paper: { select: { id: true, title: true, description: true, showAnswers: true, status: true, closeAt: true, passScore: true, timeLimitMin: true, audioPlays: true, practiceMode: true,
        drawRules: true, items: { where: { question: { deletedAt: null } }, select: { points: true } } } },
      items: { orderBy: { sort: 'asc' } },
    },
  })
  const submitted = a.status === 'SUBMITTED'
  const override = a.paperId && a.studentId ? await prisma.quizOverride.findUnique({
    where: { paperId_studentId: { paperId: a.paperId, studentId: a.studentId } }, select: { closeAt: true, extraMinutes: true },
  }) : null
  // 「截止后公布」要等所有人的个人截止都过了，否则延期的学员可能从同学那里拿到答案
  const latest = a.paperId && a.paper?.showAnswers === 'close' ? await prisma.quizOverride.findFirst({
    where: { paperId: a.paperId, closeAt: { not: null } }, orderBy: { closeAt: 'desc' }, select: { closeAt: true },
  }) : null
  const reveal = revealAnswers(a.paper, submitted, latest?.closeAt)
  const media = (itemId: number, kind: string, url: string | null) => (url ? (mediaUrl ? mediaUrl(itemId, kind) : url) : null)
  const p = a.paper
  return {
    id: a.id,
    kind: a.kind,
    status: a.status,
    instantFeedback: a.instantFeedback,
    startedAt: a.startedAt,
    deadlineAt: a.deadlineAt,
    submittedAt: a.submittedAt,
    serverNow: new Date(),
    paper: {
      id: p?.id ?? null, title: p?.title ?? a.title ?? '', description: p?.description ?? null, passScore: p?.passScore ?? null,
      timeLimitMin: p?.timeLimitMin ? p.timeLimitMin + (override?.extraMinutes ?? 0) : null, showAnswers: p?.practiceMode ? 'submit' : (p?.showAnswers ?? 'submit'),
    },
    audio: { limit: p?.audioPlays ?? null, used: parseJson<Record<string, number>>(a.audioPlays, {}) },
    result: submitted
      ? { score: a.score, maxScore: a.maxScore, correctCount: a.correctCount, total: a.total, needsGrading: a.needsGrading, passed: p?.passScore != null && !a.needsGrading ? scaledScore(a, await effectiveFullMark(prisma, p.id, p)) >= p.passScore : null }
      : null,
    reveal,
    items: a.items.map((it) => {
      const s = parseJson<Snapshot>(it.snapshot, {} as Snapshot)
      const checkedObjective = !!it.checkedAt && isObjective(s.type)
      return {
        id: it.id,
        sort: it.sort,
        points: it.points,
        type: s.type,
        stem: s.stem,
        options: s.options,
        imageUrl: media(it.id, 'image', s.imageUrl),
        audioUrl: media(it.id, 'audio', s.audioUrl),
        group: s.group ? { ...s.group, imageUrl: media(it.id, 'gimage', s.group.imageUrl), audioUrl: media(it.id, 'gaudio', s.group.audioUrl) } : null,
        answer: parseJson<string[] | null>(it.answer, null),
        checkedAt: it.checkedAt,
        // 主观题批改结果：交卷后就能看到（得分、评语）
        ...(submitted && s.type === 'essay' ? { graded: !!it.gradedAt, score: it.score, feedback: it.feedback } : {}),
        ...(reveal
          ? { correctAnswer: s.answer, explanation: s.explanation, correct: it.correct, score: it.score, source: s.source }
          : checkedObjective
            ? { correctAnswer: s.answer, explanation: s.explanation, correct: it.correct, score: it.score }
            : {}),
      }
    }),
  }
}

/** 公开作答的媒体文件：只允许该作答快照里出现过的地址 */
export async function attemptMediaUrl(attemptId: number, itemId: number, kind: string): Promise<string | null> {
  const it = await prisma.quizAttemptItem.findFirst({ where: { id: itemId, attemptId } })
  if (!it) return null
  const s = parseJson<Snapshot>(it.snapshot, {} as Snapshot)
  const url = { image: s.imageUrl, audio: s.audioUrl, gimage: s.group?.imageUrl, gaudio: s.group?.audioUrl }[kind]
  // 公开代理不经过各业务模块的附件鉴权，只能读取普通上传目录中的题目图片和音频。
  return url && /^\/uploads\/(?:\d{6}\/|public\/)?[\w.-]+\.(?:png|jpe?g|gif|webp|mp3|m4a|wav|ogg)$/i.test(url) ? url : null
}

/** 听力限播：每次播放前登记；超过测验设定的次数返回错误 */
export async function registerPlay(attemptId: number, itemId: number, kind: 'audio' | 'gaudio') {
  return prisma.$transaction(async (tx) => {
    await tx.quizAttempt.updateMany({ where: { id: attemptId, status: 'IN_PROGRESS' }, data: { status: 'IN_PROGRESS' } })
    const a = await tx.quizAttempt.findUniqueOrThrow({ where: { id: attemptId }, include: { paper: { select: { audioPlays: true } } } })
    if (a.status !== 'IN_PROGRESS') return { used: 0, limit: null }
    const it = await tx.quizAttemptItem.findFirst({ where: { id: itemId, attemptId } })
    if (!it) throw badRequest('题目不存在')
    const s = parseJson<Snapshot>(it.snapshot, {} as Snapshot)
    const key = audioKey(itemId, kind, s.group?.id)
    const used = parseJson<Record<string, number>>(a.audioPlays, {})
    const limit = a.paper?.audioPlays ?? null
    const n = used[key] ?? 0
    if (limit != null && n >= limit) throw badRequest('这段音频的播放次数已用完')
    used[key] = n + 1
    await tx.quizAttempt.update({ where: { id: attemptId }, data: { audioPlays: JSON.stringify(used) } })
    return { key, used: used[key], limit }
  })
}

// ------------------------------------------------------------------
// 错题本
// ------------------------------------------------------------------

/**
 * 学生的错题：每道题按最近一次作答（测验、练习都算）判断；最近一次答错的就在错题本里，
 * 再练一次答对了就自动移出。答案未公布的测验里的题不进错题本（防止通过错题本提前看到答案）。
 */
export async function wrongBook(studentId: number) {
  const items = await prisma.quizAttemptItem.findMany({
    where: { attempt: { studentId, status: 'SUBMITTED' } },
    orderBy: [{ attempt: { submittedAt: 'desc' } }, { id: 'desc' }],
    take: 5000,
    select: {
      questionId: true, correct: true, snapshot: true, answer: true, gradedAt: true,
      attempt: { select: { submittedAt: true, paper: { select: { showAnswers: true, status: true, closeAt: true, overrides: lastPersonalClose } } } },
    },
  })
  const seen = new Map<number, { latest: (typeof items)[number]; wrongTimes: number }>()
  for (const it of items) {
    const s = seen.get(it.questionId)
    // 没作答的不算错题（多半是没做完的测验）
    const wrong = it.correct === false && it.answer != null
    if (!s) seen.set(it.questionId, { latest: it, wrongTimes: wrong ? 1 : 0 })
    else if (wrong) s.wrongTimes++
  }
  const alive = new Set((await prisma.question.findMany({ where: { id: { in: [...seen.keys()] }, deletedAt: null, type: { not: 'essay' } }, select: { id: true } })).map((q) => q.id))
  return [...seen.entries()]
    .filter(([, v]) => v.latest.correct === false && v.latest.answer != null && revealAnswers(v.latest.attempt.paper, true, v.latest.attempt.paper?.overrides[0]?.closeAt))
    .map(([questionId, v]) => {
      const s = parseJson<Snapshot>(v.latest.snapshot, {} as Snapshot)
      return {
        questionId, type: s.type, stem: s.stem, options: [...s.options].sort((a, b) => a.id.localeCompare(b.id)), group: s.group,
        yourAnswer: parseJson<string[] | null>(v.latest.answer, null), correctAnswer: s.answer, explanation: s.explanation,
        wrongTimes: v.wrongTimes, lastAt: v.latest.attempt.submittedAt, canRetry: alive.has(questionId) && s.type !== 'essay',
      }
    })
    .filter((w) => w.type !== 'essay')
}

// ------------------------------------------------------------------
// 公开作答：简单人机验证（算术题，HMAC 签名，30 分钟有效）与限流
// ------------------------------------------------------------------
const challengeKey = () => process.env.JWT_SECRET || 'xuehang-quiz'
export function newChallenge() {
  const a = randomInt(2, 20), b = randomInt(2, 20)
  const body = Buffer.from(JSON.stringify({ a, b, exp: Date.now() + 30 * 60_000 })).toString('base64url')
  const sig = createHmac('sha256', challengeKey()).update(body).digest('base64url')
  return { question: `${a} + ${b} = ?`, token: `${body}.${sig}` }
}
export function checkChallenge(token: string | undefined, answer: unknown) {
  const [body, sig] = (token ?? '').split('.')
  if (!body || !sig) throw badRequest('请完成验证')
  const want = createHmac('sha256', challengeKey()).update(body).digest()
  const got = Buffer.from(sig, 'base64url')
  if (got.length !== want.length || !timingSafeEqual(got, want)) throw badRequest('验证无效，请刷新页面')
  const v = parseJson<{ a: number; b: number; exp: number }>(Buffer.from(body, 'base64url').toString(), { a: 0, b: 0, exp: 0 })
  if (v.exp < Date.now()) throw new AppError(400, '验证已过期，请刷新页面', 'CHALLENGE_EXPIRED')
  if (Number(answer) !== v.a + v.b) throw badRequest('验证答案不正确')
}

const hits = new Map<string, number[]>()
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now()
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (list.length >= max) throw new AppError(429, '操作太频繁，请稍后再试', 'TOO_MANY_REQUESTS')
  list.push(now)
  hits.set(key, list)
}
setInterval(() => {
  const now = Date.now()
  for (const [k, v] of hits) if (!v.some((t) => now - t < 3_600_000)) hits.delete(k)
}, 10 * 60_000).unref()
