/** 作业：前端 API 与类型（后端前缀 /api/homework） */
import { api, type Paged } from '@/api/http'

export interface FileRef { url: string; name: string; size: number }
export type SubmitType = 'any' | 'text' | 'file'
export type AsgStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED'
export type HwState = 'TODO' | 'SUBMITTED' | 'GRADED' | 'RETURNED' | 'EXEMPT'
export type SubStatus = 'SUBMITTED' | 'GRADED' | 'RETURNED' | 'REPLACED'

export interface Counts { total: number; submitted: number; toGrade: number; graded: number; returned: number; missing: number; late: number }

export interface Assignment {
  id: number
  updatedAt?: string
  editDigest?: string
  title: string
  body: string | null
  attachments: FileRef[]
  dueAt: string
  allowLate: boolean
  allowResubmit: boolean
  submitType: SubmitType
  maxScore: number | null
  status: AsgStatus
  publishedAt: string | null
  remindedAt: string | null
  assessmentId?: number | null
  campusId: number
  sessionId: number | null
  session: { id: number; title: string; startAt: string; endAt: string; status: string } | null
  classGroupId: number | null
  classGroupName: string | null
  vipPackageId: number | null
  vipName: string | null
  teacherId: number | null
  teacherName: string | null
  createdAt: string
  counts?: Counts
}

export interface AssignmentForm {
  updatedAt?: string
  editDigest?: string
  title: string
  body: string | null
  attachments: string[]
  dueAt: string
  allowLate: boolean
  allowResubmit: boolean
  submitType: SubmitType
  maxScore: number | null
}

export interface SubBrief { id: number; version: number; submittedAt: string; late: boolean; status: SubStatus; score: number | null }
export interface RosterRow {
  studentId: number
  name: string
  studentNo: string
  exempt: boolean
  dueAt: string | null
  state: HwState
  overdue: boolean
  latest: SubBrief | null
}
export interface AssignmentDetail extends Assignment {
  students: RosterRow[]
  candidates: { id: number; name: string; studentNo: string }[]
}

export interface Submission {
  updatedAt?: string
  id: number
  version: number
  text: string | null
  files: FileRef[]
  submittedAt: string
  late: boolean
  status: SubStatus
  score: number | null
  feedback: string | null
  feedbackFiles: FileRef[]
  gradedAt: string | null
}
export interface StudentWork {
  student: { id: number; name: string; studentNo: string }
  exempt: boolean
  dueAt: string
  personalDue: string | null
  state: HwState
  submissions: Submission[]
}

export interface GradeTargets {
  current: { id: number; name: string; published: boolean } | null
  graded: number
  candidates: { id: number; name: string; kind: string; examDate: string; classGroupId: number | null; published: boolean }[]
}

export interface TodoData {
  total: number
  homework: (Assignment & { oldestAt: string | null })[]
  quiz: { id: number; title: string; count: number }[]
  documents: { id: number; title: string; studentName: string; dueAt: string }[]
}

export interface PortalRow {
  id: number
  title: string
  dueAt: string
  state: HwState
  status: AsgStatus
  maxScore: number | null
  score: number | null
  late: boolean
  submittedAt: string | null
  overdue: boolean
  todo: boolean
  classGroupName: string | null
  teacherName: string | null
  sessionAt: string | null
}
export interface PortalDetail {
  id: number
  updatedAt?: string
  title: string
  body: string | null
  attachments: FileRef[]
  dueAt: string
  allowLate: boolean
  allowResubmit: boolean
  submitType: SubmitType
  maxScore: number | null
  status: AsgStatus
  classGroupName: string | null
  teacherName: string | null
  session: Assignment['session']
  exempt: boolean
  state: HwState
  /** 不能提交的原因；null = 可以提交 */
  block: string | null
  submissions: Submission[]
}

export const homeworkApi = {
  meta: () => api.get<{ classGroups: { id: number; name: string; campusId: number }[] }>('/homework/meta'),
  list: (params: object) => api.get<Paged<Assignment>>('/homework/assignments', params),
  ofSession: (sessionId: number) => api.get<{ canCreate: boolean; items: Assignment[] }>(`/homework/sessions/${sessionId}`),
  create: (b: AssignmentForm & { sessionId?: number; classGroupId?: number; publish: boolean }) => api.post<{ id: number }>('/homework/assignments', b),
  update: (id: number, b: AssignmentForm) => api.put<{ updatedAt: string; editDigest: string }>(`/homework/assignments/${id}`, b),
  setStatus: (id: number, status: 'PUBLISHED' | 'CLOSED') => api.post(`/homework/assignments/${id}/status`, { status }),
  remove: (id: number) => api.delete(`/homework/assignments/${id}`),
  detail: (id: number) => api.get<AssignmentDetail>(`/homework/assignments/${id}`),
  addTargets: (id: number, studentIds: number[]) => api.post<{ added: number }>(`/homework/assignments/${id}/targets`, { studentIds }),
  setTarget: (id: number, studentId: number, b: { exempt?: boolean; dueAt?: string | null }) => api.put(`/homework/assignments/${id}/targets/${studentId}`, b),
  studentWork: (id: number, studentId: number) => api.get<StudentWork>(`/homework/assignments/${id}/students/${studentId}`),
  grade: (subId: number, b: { updatedAt?: string; action: 'grade' | 'return'; score?: number | null; feedback?: string | null; feedbackFiles: string[] }) =>
    api.post(`/homework/submissions/${subId}/grade`, b),
  remind: (id: number) => api.post<{ count: number }>(`/homework/assignments/${id}/remind`),
  todo: () => api.get<TodoData>('/homework/todo'),
  gradeTargets: (id: number) => api.get<GradeTargets>(`/homework/assignments/${id}/grade-targets`),
  toGrades: (id: number, b: { mode: 'new' | 'append'; expectedTargetId?: number | null; assessmentId?: number | null; kind: string; examDate: string; publish: boolean }) =>
    api.post<{ assessmentId: number; students: number; created: boolean }>(`/homework/assignments/${id}/to-grades`, b),

  portalList: () => api.get<{ todo: PortalRow[]; done: PortalRow[] }>('/homework/portal/list'),
  portalDue: () => api.get<{ total: number; items: PortalRow[] }>('/homework/portal/due'),
  portalDetail: (id: number) => api.get<PortalDetail>(`/homework/portal/${id}`),
  submit: (id: number, b: { updatedAt?: string; text: string | null; files: string[] }) => api.post<{ id: number; version: number; late: boolean }>(`/homework/portal/${id}/submit`, b),
}

/** 上传地址：教职工 / 学生 */
export const uploadUrl = (portal: boolean) => (portal ? '/homework/portal/upload' : '/homework/upload')

export const isImage = (name: string) => /\.(jpe?g|png|webp|gif)$/i.test(name)
export const isAudio = (name: string) => /\.(mp3|m4a|wav)$/i.test(name)
export const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
