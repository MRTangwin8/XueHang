import { api, type Paged } from '@/api/http'
import type { LocaleCode } from '@/i18n'

export type CommentSection = 'summary' | 'attendance' | 'homework' | 'quiz' | 'nextGoal'
export const COMMENT_SECTIONS: CommentSection[] = ['summary', 'attendance', 'homework', 'quiz', 'nextGoal']
export type ReportComments = Partial<Record<CommentSection, Partial<Record<LocaleCode, string>>>>
export type ReportInclude = { interviewIds: number[] }

export interface InterviewCandidate {
  id: number
  heldAt: string
  kind: string
  nextAction: string
  nextActionDue: string | null
  teacherName: string | null
}

export interface ReportSnapshot {
  generatedAt: string
  timezone: string
  from: string
  to: string
  student: {
    id: number
    name: string
    studentNo: string
    nameAlt: string | null
    subjectCategory: string | null
    targetUniversity: string | null
  }
  campus: { id: number; name: string }
  attendance: {
    sessions: number
    recorded: number
    unrecorded: number
    attended: number
    counts: { PRESENT: number; LATE: number; EARLY_LEAVE: number; ABSENT: number; LEAVE: number }
    rate: number | null
    recordedRate: number | null
  }
  homework: {
    due: number
    submitted: number
    onTime: number
    late: number
    missing: number
    upcoming: number
    pendingGrade: number
    returned: number
    avgRate: number | null
    items: {
      id: number
      title: string
      dueAt: string
      submittedAt: string | null
      status: string
      late: boolean
      score: number | null
      maxScore: number | null
      rate: number | null
    }[]
  }
  quiz: {
    count: number
    pendingGrade: number
    avgRate: number | null
    items: {
      id: number
      paperId: number | null
      title: string
      submittedAt: string
      score: number
      maxScore: number
      rate: number | null
      needsGrading: boolean
    }[]
  }
  exams: {
    assessmentId: number
    name: string
    kind: string
    examDate: string
    total: number | null
    fullMark: number
    absent: boolean
    subjects: { key: string; name: string; max: number; score: number | null }[]
  }[]
  vip: {
    periodUsedHours: number
    periodSessionCount: number
    remainingHours: number
    packages: {
      id: number
      name: string
      totalHours: number
      usedHours: number
      pendingHours: number
      remaining: number
      expireAt: string | null
    }[]
  }
  interviews: InterviewCandidate[]
}

export interface ReportSummary {
  from?: string
  to?: string
  id: number
  studentId: number
  campusId: number
  title: string | null
  fromDate: string
  toDate: string
  langs: LocaleCode[]
  status: 'DRAFT' | 'PUBLISHED'
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  student?: { id: number; name: string; studentNo: string; campus?: { id: number; name: string } | null }
}

export interface ReportDetail extends ReportSummary {
  data: ReportSnapshot | null
  comments: ReportComments
  include: ReportInclude
  interviewCandidates: InterviewCandidate[]
}

export interface PortalReportSummary {
  from?: string
  to?: string
  id: number
  title: string | null
  fromDate: string
  toDate: string
  langs: LocaleCode[]
  publishedAt: string | null
  updatedAt: string
}

export interface PortalReportDetail {
  id: number
  title: string | null
  fromDate: string
  toDate: string
  langs: LocaleCode[]
  data: ReportSnapshot | null
  comments: ReportComments
  publishedAt: string | null
}

export interface ReportClass {
  id: number
  name: string
  status: string
  campusId: number
  campusName: string
  studentCount: number
}

export interface BatchResult {
  created: { id: number; studentId: number; name: string; studentNo: string }[]
  skipped: { studentId: number; name?: string; studentNo?: string; reason: string }[]
  createdCount: number
  skippedCount: number
}

export const reportApi = {
  list: (q: object) => api.get<Paged<ReportSummary>>('/report', q),
  classes: (q?: string) => api.get<ReportClass[]>('/report/classes', { q }),
  get: (id: number) => api.get<ReportDetail>(`/report/${id}`),
  create: (body: {
    studentId: number
    title?: string | null
    fromDate: string
    toDate: string
    langs: LocaleCode[]
    comments?: ReportComments
    include?: ReportInclude
  }) => api.post<ReportDetail>('/report', body),
  update: (id: number, body: {
    updatedAt?: string
    title?: string | null
    fromDate?: string
    toDate?: string
    langs?: LocaleCode[]
    comments?: ReportComments
    include?: ReportInclude
  }) => api.put<ReportDetail>(`/report/${id}`, body),
  refresh: (id: number, updatedAt?: string) => api.post<ReportDetail>(`/report/${id}/refresh`, { updatedAt }),
  publish: (id: number, updatedAt?: string) => api.post<ReportDetail>(`/report/${id}/publish`, { updatedAt }),
  unpublish: (id: number, updatedAt?: string) => api.post<ReportDetail>(`/report/${id}/unpublish`, { updatedAt }),
  remove: (id: number, updatedAt?: string) => api.delete<{ ok: boolean }>(`/report/${id}`, { updatedAt }),
  batch: (body: { classGroupId: number; title?: string | null; fromDate: string; toDate: string; langs: LocaleCode[] }) =>
    api.post<BatchResult>('/report/batch', body),

  portalList: () => api.get<PortalReportSummary[]>('/report/portal/list'),
  portalGet: (id: number) => api.get<PortalReportDetail>(`/report/portal/${id}`),
}
