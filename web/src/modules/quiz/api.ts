/** 题库与测验：前端 API 与类型（后端前缀 /api/quiz） */
import { api, type Paged } from '@/api/http'

export type QuestionType = 'single' | 'multi' | 'judge' | 'order' | 'fill' | 'essay'
export const QUESTION_TYPES: QuestionType[] = ['single', 'multi', 'judge', 'order', 'fill', 'essay']
export interface Option { id: string; text: string }
export interface Question {
  id: number
  updatedAt?: string
  type: QuestionType
  stem: string
  options: Option[]
  answer: string[]
  explanation: string | null
  subject: string | null
  level: string | null
  tags: string[]
  difficulty: number
  groupId: number | null
  group?: { id: number; title: string } | null
  imageUrl: string | null
  audioUrl: string | null
  source: string | null
  practiceOpen?: boolean
  usedIn?: number
  deleted?: boolean
}
export interface QuestionGroup {
  id: number
  updatedAt?: string
  title: string
  content: string | null
  imageUrl: string | null
  audioUrl: string | null
  subject: string | null
  level: string | null
  questionCount?: number
}
export interface QuestionForm {
  updatedAt?: string
  type: QuestionType
  stem: string
  options: Option[]
  answer: string[]
  explanation: string
  subject: string
  level: string
  tags: string[]
  difficulty: number
  groupId: number | null
  imageUrl: string | null
  audioUrl: string | null
  source: string
  practiceOpen: boolean
}

export type PaperStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED'
export interface OverrideInput {
  closeAt: string | null
  extraMinutes: number
  extraAttempts: number
  note: string | null
}
export interface StudentOverride extends OverrideInput {
  studentId: number
  student: { name: string; studentNo: string }
}
export interface PaperSettings {
  title: string
  description: string | null
  campusId: number | null
  timeLimitMin: number | null
  maxAttempts: number
  openAt: string | null
  closeAt: string | null
  shuffleQuestions: boolean
  shuffleOptions: boolean
  showAnswers: 'submit' | 'close' | 'never'
  passScore: number | null
  publicContact: 'none' | 'optional' | 'required'
  publicConsent: string | null
  publicToLead: boolean
  audioPlays: number | null
  practiceMode: boolean
}
export interface DrawRule { subject: string | null; level: string | null; tag: string | null; type: QuestionType | null; count: number; points: number; available?: number }
export interface PaperRow extends PaperSettings {
  id: number
  status: PaperStatus
  assignAll: boolean
  publicEnabled: boolean
  hasPublicLink: boolean
  itemCount: number
  targetCount: number
  submittedCount: number
  createdAt: string
}
export interface PaperDetail extends PaperSettings {
  versions: { settings: string; items: string; targets: string }
  id: number
  status: PaperStatus
  assignAll: boolean
  publicEnabled: boolean
  publicToken: string | null
  items: { id: number; questionId: number; sort: number; points: number; question: Question }[]
  drawRules: DrawRule[]
  assessmentIds: string | null
  targets: { classes: { id: number; name: string }[]; students: { id: number; name: string; studentNo: string }[] }
  attemptCounts: Record<string, number>
  canEdit: boolean
}
export interface AttemptRow {
  id: number
  status: 'IN_PROGRESS' | 'SUBMITTED'
  score: number
  maxScore: number
  correctCount: number
  total: number
  startedAt: string
  submittedAt: string | null
  guestName: string | null
  guestContact: string | null
  studentId: number | null
  student: { id: number; name: string; studentNo: string } | null
  needsGrading: boolean
  customerId: number | null
}
export interface QuestionStat {
  questionId: number
  no: number | null
  stem: string
  type: QuestionType
  options: Option[]
  answer: string[]
  total: number
  answered: number
  correct: number
  rate: number | null
  choices: Record<string, number>
}
export interface PaperStats {
  summary: { count: number; pending: number; graded: number; avg: number | null; max: number | null; min: number | null; maxScore: number | null; passRate: number | null }
  questions: QuestionStat[]
}
export type AnalysisBasis = 'first' | 'best' | 'last'
export type AnalysisFlag = 'easy' | 'hard' | 'lowD' | 'negD' | 'distractor' | 'unused'
export interface AnalysisOption {
  id: string
  text: string
  correct: boolean
  count: number
  pct: number
  upper: number | null
  lower: number | null
}
export interface AnalysisItem {
  questionId: number
  no: number | null
  type: QuestionType
  stem: string
  n: number
  blank: number
  pending: number
  p: number | null
  d: number | null
  options?: AnalysisOption[]
  flags: AnalysisFlag[]
}
export interface PaperAnalysis {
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
  items: AnalysisItem[]
}
export interface AnalysisParams {
  basis?: AnalysisBasis
  classGroupId?: number
  guests?: 0 | 1
}

/** 作答中 / 交卷后展示的一题 */
export interface AttemptItem {
  id: number
  sort: number
  points: number
  type: QuestionType
  stem: string
  options: Option[]
  imageUrl: string | null
  audioUrl: string | null
  group: { id: number; title: string; content: string | null; imageUrl: string | null; audioUrl: string | null } | null
  answer: string[] | null
  checkedAt?: string | null
  correctAnswer?: string[]
  explanation?: string | null
  correct?: boolean | null
  score?: number
  source?: string | null
  /** 主观题：是否已批改、评语 */
  graded?: boolean
  feedback?: string | null
}
export interface CheckResult {
  correct: boolean
  score: number
  answer: string[]
  explanation: string | null
}
export interface AttemptView {
  answersAccepted?: boolean
  id: number
  kind: 'PAPER' | 'PRACTICE' | 'REVIEW'
  status: 'IN_PROGRESS' | 'SUBMITTED'
  instantFeedback: boolean
  startedAt: string
  deadlineAt: string | null
  submittedAt: string | null
  serverNow: string
  paper: { id: number | null; title: string; description: string | null; passScore: number | null; timeLimitMin: number | null; showAnswers: string }
  audio: { limit: number | null; used: Record<string, number> }
  result: { score: number; maxScore: number; correctCount: number; total: number; needsGrading: boolean; passed: boolean | null } | null
  reveal: boolean
  items: AttemptItem[]
}
export interface StaffAttempt extends AttemptRow {
  paperId: number
  items: (AttemptItem & { correctAnswer: string[]; explanation: string | null; updatedAt?: string })[]
}
export interface PortalPaper {
  id: number
  title: string
  description: string | null
  status: PaperStatus
  timeLimitMin: number | null
  maxAttempts: number
  openAt: string | null
  closeAt: string | null
  passScore: number | null
  practiceMode?: boolean
  questionCount: number
  attempts: { id: number; score: number; maxScore: number; submittedAt: string; needsGrading: boolean }[]
  best: number | null
  bestMaxScore: number | null
  inProgressId: number | null
  attemptsLeft: number | null
  canStart: boolean
  closedReason: string | null
}
export interface PublicInfo {
  title: string
  description: string | null
  timeLimitMin: number | null
  openAt: string | null
  closeAt: string | null
  questionCount: number
  maxScore: number
  contact: 'none' | 'optional' | 'required'
  consent: string | null
  toLead: boolean
  closedReason: string | null
  challenge: { question: string; token: string }
}
export interface ImportSummary { questions: number; groups: number; papers: number; errors: string[]; errorCount: number; dryRun: boolean; paperIds?: number[] }

export type SaveAnswer = { itemId: number; answer: string[] | null; base?: string[] | null }
export type SaveResult = { saved: number; at: string; accepted: Record<number, string[] | null> }
export type TransferPlan = { needsNew: boolean; existing: { campusId: number; campus: { name: string }; kind: string; examDate: string }[] }
export interface WrongItem {
  questionId: number
  type: QuestionType
  stem: string
  options: Option[]
  group: { id: number; title: string; content: string | null } | null
  yourAnswer: string[] | null
  correctAnswer: string[]
  explanation: string | null
  wrongTimes: number
  lastAt: string
  canRetry: boolean
}
export interface PracticeRun { id: number; kind: 'PRACTICE' | 'REVIEW'; title: string | null; status: string; score: number; maxScore: number; total: number; correctCount: number; startedAt: string; submittedAt: string | null }

export const quizApi = {
  overrides: (id: number) => api.get<StudentOverride[]>(`/quiz/papers/${id}/overrides`),
  setOverride: (id: number, sid: number, b: OverrideInput) => api.put(`/quiz/papers/${id}/overrides/${sid}`, b),
  removeOverride: (id: number, sid: number) => api.delete(`/quiz/papers/${id}/overrides/${sid}`),
  questions: (params: object) => api.get<Paged<Question>>('/quiz/questions', params),
  meta: () => api.get<{ subjects: string[]; levels: string[]; tags: string[] }>('/quiz/questions/meta'),
  question: (id: number) => api.get<Question>(`/quiz/questions/${id}`),
  createQuestion: (b: QuestionForm) => api.post<Question>('/quiz/questions', b),
  updateQuestion: (id: number, b: QuestionForm) => api.put<Question>(`/quiz/questions/${id}`, b),
  deleteQuestion: (id: number) => api.delete(`/quiz/questions/${id}`),
  batchQuestions: (ids: number[], b: { practiceOpen?: boolean; delete?: boolean }) => api.post<{ updated: number }>('/quiz/questions/batch', { ids, ...b }),
  groups: (q?: string) => api.get<QuestionGroup[]>('/quiz/groups', { q }),
  createGroup: (b: Partial<QuestionGroup>) => api.post<QuestionGroup>('/quiz/groups', b),
  updateGroup: (id: number, b: Partial<QuestionGroup>) => api.put<{ updatedAt: string }>(`/quiz/groups/${id}`, b),
  deleteGroup: (id: number) => api.delete(`/quiz/groups/${id}`),
  importJson: (data: unknown, dryRun: boolean, createPapers: boolean) => api.post<ImportSummary>('/quiz/import', { data, dryRun, createPapers }),
  importExcel: (file: File, dryRun: boolean, createPapers: boolean) => {
    const fd = new FormData()
    fd.append('file', file)
    return api.post<ImportSummary>(`/quiz/import/excel?dryRun=${dryRun ? 1 : 0}&createPapers=${createPapers ? 1 : 0}`, fd)
  },

  papers: (params: object) => api.get<Paged<PaperRow>>('/quiz/papers', params),
  createPaper: (b: Partial<PaperSettings>) => api.post<PaperRow>('/quiz/papers', b),
  paper: (id: number) => api.get<PaperDetail>(`/quiz/papers/${id}`),
  updatePaper: (id: number, b: PaperSettings, updatedAt?: string) => api.put<{ updatedAt: string }>(`/quiz/papers/${id}`, { ...b, updatedAt }),
  setItems: (id: number, items: { questionId: number; points: number }[], drawRules: DrawRule[], updatedAt?: string) => api.put<{ updatedAt: string }>(`/quiz/papers/${id}/items`, { items, drawRules, updatedAt }),
  setTargets: (id: number, b: { assignAll: boolean; classGroupIds: number[]; studentIds: number[] }, updatedAt?: string) => api.put<{ updatedAt: string }>(`/quiz/papers/${id}/targets`, { ...b, updatedAt }),
  setStatus: (id: number, status: PaperStatus) => api.post<{ ok: boolean; notified: number }>(`/quiz/papers/${id}/status`, { status }),
  setPublic: (id: number, enabled: boolean, regenerate = false) => api.post<{ publicEnabled: boolean; publicToken: string | null }>(`/quiz/papers/${id}/public`, { enabled, regenerate }),
  deletePaper: (id: number) => api.delete(`/quiz/papers/${id}`),
  attempts: (id: number, page: number, kind: string) => api.get<Paged<AttemptRow>>(`/quiz/papers/${id}/attempts`, { page, pageSize: 50, kind: kind || undefined }),
  grade: (id: number, grades: { itemId: number; score: number; feedback: string | null; updatedAt?: string }[]) => api.post<{ score: number; maxScore: number; needsGrading: boolean; versions: Record<number, string> }>(`/quiz/attempts/${id}/grade`, { grades }),
  transferPlan: (id: number) => api.get<TransferPlan>(`/quiz/papers/${id}/to-grades`),
  toGrades: (id: number, b: { kind?: string; examDate?: string; pick: 'best' | 'latest'; publish: boolean }) => api.post<{ assessmentIds: number[]; students: number }>(`/quiz/papers/${id}/to-grades`, b),
  stats: (id: number) => api.get<PaperStats>(`/quiz/papers/${id}/stats`),
  analysis: (id: number, params?: AnalysisParams) => api.get<PaperAnalysis>(`/quiz/papers/${id}/analysis`, params),
  attempt: (id: number) => api.get<StaffAttempt>(`/quiz/attempts/${id}`),
  deleteAttempt: (id: number) => api.delete(`/quiz/attempts/${id}`),
}

export const portalQuizApi = {
  papers: (page: number) => api.get<Paged<PortalPaper>>('/quiz/portal/papers', { page, pageSize: 20 }),
  start: (paperId: number) => api.post<{ attemptId: number }>(`/quiz/portal/papers/${paperId}/start`),
  view: (id: number) => api.get<AttemptView>(`/quiz/portal/attempts/${id}`),
  save: (id: number, answers: SaveAnswer[]) => api.put<SaveResult>(`/quiz/portal/attempts/${id}/answers`, { answers }, { silent: true }),
  check: (id: number, itemId: number, answer: string[] | null, base: string[] | null) => api.post<CheckResult>(`/quiz/portal/attempts/${id}/check`, { itemId, answer, base }, { silent: true }),
  submit: (id: number, answers: SaveAnswer[]) => api.post<AttemptView>(`/quiz/portal/attempts/${id}/submit`, { answers }),
  play: (id: number, itemId: number, kind: 'audio' | 'gaudio') => api.post<{ used: number; limit: number | null }>(`/quiz/portal/attempts/${id}/play`, { itemId, kind }),
  wrong: () => api.get<WrongItem[]>('/quiz/portal/wrong'),
  review: (questionIds?: number[], instant = false) => api.post<{ attemptId: number }>('/quiz/portal/review', { questionIds, instant }),
  practiceMeta: () => api.get<{ enabled: boolean; total: number; subjects: string[]; levels: string[]; tags: string[] }>('/quiz/portal/practice/meta'),
  practice: (b: { subject?: string | null; level?: string | null; tag?: string | null; type?: string | null; count: number; instant?: boolean }) => api.post<{ attemptId: number }>('/quiz/portal/practice', b),
  history: () => api.get<PracticeRun[]>('/quiz/portal/practice/history'),
}

const tokenHeader = (token: string | null) => (token ? { headers: { 'X-Quiz-Token': token } } : {})
export const publicQuizApi = {
  info: (token: string) => api.get<PublicInfo>(`/quiz/public/${token}`),
  start: (token: string, b: { name: string; contact: string; consent: boolean; challengeToken: string; challengeAnswer: string; website: string }) => api.post<{ attemptId: number; token: string }>(`/quiz/public/${token}/start`, b),
  view: (id: number, token: string | null) => api.get<AttemptView>(`/quiz/public/attempts/${id}`, undefined, tokenHeader(token)),
  save: (id: number, answers: SaveAnswer[], token: string | null) => api.put<SaveResult>(`/quiz/public/attempts/${id}/answers`, { answers }, { silent: true, ...tokenHeader(token) }),
  submit: (id: number, answers: SaveAnswer[], token: string | null) => api.post<AttemptView>(`/quiz/public/attempts/${id}/submit`, { answers }, tokenHeader(token)),
  play: (id: number, itemId: number, kind: 'audio' | 'gaudio', token: string | null) => api.post<{ used: number; limit: number | null }>(`/quiz/public/attempts/${id}/play`, { itemId, kind }, tokenHeader(token)),
}

/**
 * 题干 / 材料的安全渲染：全部转义后，只放行 <u> <b> 和换行。
 * 用于 v-html，录入者写的其他 HTML 一律按文字显示。
 */
export function richText(s: string | null | undefined): string {
  if (!s) return ''
  return s
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
    .replace(/&lt;(\/?)(u|b)&gt;/gi, '<$1$2>')
    .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
    .replace(/\r?\n/g, '<br>')
}
/** 列表里用的纯文本摘要 */
export const plainText = (s: string | null | undefined, max = 120) => (s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').slice(0, max)
