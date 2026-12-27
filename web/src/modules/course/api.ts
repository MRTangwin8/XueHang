/** 课程内容：前端 API 与类型（后端前缀 /api/course） */
import { api } from '@/api/http'
import type { HwState } from '@/modules/homework/api'

export type Section = 'PRE' | 'CLASS' | 'REVIEW'
export type ItemKind = 'FILE' | 'LINK' | 'TEXT' | 'QUIZ' | 'HOMEWORK'
export type UnitState = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED'
export const SECTIONS: Section[] = ['PRE', 'CLASS', 'REVIEW']
export const MATERIAL_KINDS: ItemKind[] = ['FILE', 'LINK', 'TEXT']

export interface CourseFile { id: number; url: string; name: string; size: number }

export interface ClassRow {
  id: number
  name: string
  status: 'ACTIVE' | 'FINISHED'
  color: string | null
  campusName: string
  teacherName: string | null
  startDate: string | null
  endDate: string | null
  studentCount: number
  unitCount: number
  publishedCount: number
  itemCount: number
  updatedAt: string | null
}

export interface Item {
  id: number
  section: Section
  kind: ItemKind
  title: string
  body: string | null
  url: string | null
  file: CourseFile | null
  sort: number
  stat: { done: number; total: number } | null
  paper: { id: number; title: string; status: string; openAt: string | null; closeAt: string | null; deleted: boolean } | null
  assignment: { id: number; title: string; status: string; dueAt: string; maxScore: number | null; deleted: boolean } | null
}

export interface Unit {
  updatedAt?: string
  id: number
  title: string
  summary: string | null
  sort: number
  hidden: boolean
  publishAt: string | null
  publishedAt: string | null
  notify: boolean
  notifiedAt: string | null
  state: UnitState
  session: { id: number; title: string; startAt: string; endAt: string; status: string; no: number | null } | null
  items: Item[]
}

export interface ClassDetail {
  class: { id: number; name: string; status: string; color: string | null; teacherName: string | null; studentCount: number }
  perms: { quiz: boolean; homework: boolean }
  units: Unit[]
}

export interface SessionRow {
  id: number
  no: number
  title: string
  startAt: string
  endAt: string
  status: string
  unit: { id: number; title: string } | null
  homework: number
}

export interface UnitForm {
  title: string
  summary: string | null
  sessionId: number | null
  hidden: boolean
  publishAt: string | null
  notify: boolean
}

export interface ItemForm {
  section: Section
  kind: ItemKind
  title?: string
  body?: string | null
  url?: string | null
  fileId?: number | null
  paperId?: number | null
  assignmentId?: number | null
}

export interface ViewRow { studentId: number; name: string; studentNo: string; firstAt: string | null; lastAt: string | null; count: number }

export interface CopyPreview {
  mapping: { unitId: number; title: string; from: string | null; to: { sessionId: number; startAt: string } | null }[]
  counts: { units: number; files: number; links: number; texts: number; quizzes: number; homework: number }
  closedQuizzes: string[]
  skippedQuizzes: number
  targetSessions: { id: number; startAt: string; hasUnit: boolean }[]
  startSessionId: number | null
}

// ---------------- 学生端 ----------------

export interface PortalClass {
  id: number
  name: string
  status: string
  color: string | null
  teacherName: string | null
  unitCount: number
  newCount: number
  latest: { title: string; publishedAt: string } | null
}

export interface PortalItem {
  id: number
  section: Section
  kind: ItemKind
  title: string
  body: string | null
  url?: string | null
  fileName?: string | null
  fileSize?: number | null
  viewed?: { count: number; firstAt: string; lastAt: string } | null
  isNew?: boolean
  quiz?: {
    id: number
    status: string
    openAt: string | null
    closeAt: string | null
    timeLimitMin: number | null
    attempts: number
    best: number | null
    maxScore: number | null
    inProgressId: number | null
    canStart: boolean
    closedReason: string | null
  }
  homework?: { id: number; dueAt: string; state: HwState; score: number | null; maxScore: number | null; closed: boolean }
}

export interface PortalUnit {
  id: number
  title: string
  summary: string | null
  session: { startAt: string; endAt: string; status: string } | null
  publishedAt: string
  isNew: boolean
  items: PortalItem[]
}

export const courseApi = {
  classes: (params: { q?: string; status?: string }) => api.get<ClassRow[]>('/course/classes', params),
  detail: (id: number) => api.get<ClassDetail>(`/course/classes/${id}`),
  sessions: (id: number) => api.get<SessionRow[]>(`/course/classes/${id}/sessions`),
  assignments: (id: number) =>
    api.get<{ id: number; title: string; status: string; dueAt: string; maxScore: number | null; session: { startAt: string } | null }[]>(`/course/classes/${id}/assignments`),
  papers: (q?: string) => api.get<{ id: number; title: string; status: string; openAt: string | null; closeAt: string | null }[]>('/course/papers', { q }),
  createUnit: (classId: number, b: UnitForm) => api.post<{ id: number }>(`/course/classes/${classId}/units`, b),
  updateUnit: (id: number, b: Partial<UnitForm> & { updatedAt?: string }) => api.put<{ updatedAt: string }>(`/course/units/${id}`, b),
  removeUnit: (id: number) => api.delete(`/course/units/${id}`),
  moveUnit: (id: number, dir: -1 | 1) => api.post(`/course/units/${id}/move`, { dir }),
  batch: (classId: number, b: { action: 'publish' | 'hide' | 'schedule' | 'resort'; unitIds?: number[]; daysBefore?: number; time?: string }) =>
    api.post<{ updated: number; skipped: number }>(`/course/classes/${classId}/units/batch`, b),
  generate: (classId: number, items: { sessionId: number; title: string }[]) => api.post<{ created: number; skipped: number }>(`/course/classes/${classId}/generate`, { items }),
  createItem: (unitId: number, b: ItemForm) => api.post<{ id: number }>(`/course/units/${unitId}/items`, b),
  updateItem: (id: number, b: Partial<ItemForm>) => api.put(`/course/items/${id}`, b),
  removeItem: (id: number) => api.delete(`/course/items/${id}`),
  moveItem: (id: number, dir: -1 | 1) => api.post(`/course/items/${id}/move`, { dir }),
  views: (id: number) => api.get<ViewRow[]>(`/course/items/${id}/views`),
  remind: (id: number) => api.post<{ sent: number }>(`/course/items/${id}/remind`),
  copyTargets: (id: number) => api.get<{ id: number; name: string; status: string; startDate: string | null }[]>(`/course/classes/${id}/copy-targets`),
  copyPreview: (id: number, b: { targetId: number; unitIds: number[]; startSessionId?: number | null }) => api.post<CopyPreview>(`/course/classes/${id}/copy/preview`, b),
  copy: (id: number, b: { targetId: number; unitIds: number[]; startSessionId?: number | null; copyHomework: boolean; mapping: CopyPreview['mapping'] }) =>
    api.post<{ units: number; homework: number; homeworkSkipped: number; skippedQuizzes: number }>(`/course/classes/${id}/copy`, b),

  portalClasses: () => api.get<PortalClass[]>('/course/portal/classes'),
  portalClass: (id: number) => api.get<{ class: { id: number; name: string; status: string; color: string | null; teacherName: string | null }; units: PortalUnit[] }>(`/course/portal/classes/${id}`),
  open: (itemId: number) => api.post(`/course/portal/items/${itemId}/open`, undefined, { silent: true }),
}

export const UPLOAD_URL = '/course/upload'
export const COURSE_ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,image/*,.mp3,.m4a,.wav'

/** 链接的类型（用于图标）：视频站 / 在线文档 / 会议 / 其他 */
export function linkKind(url: string | null | undefined): 'video' | 'doc' | 'meeting' | 'link' {
  const h = (() => {
    try {
      return new URL(url ?? '').hostname.toLowerCase()
    } catch {
      return ''
    }
  })()
  if (/youtube\.com|youtu\.be|vimeo\.com|bilibili\.com|nicovideo\.jp|stream\.microsoft\.com/.test(h)) return 'video'
  if (/zoom\.us|teams\.microsoft\.com|meet\.google\.com|webex\.com/.test(h)) return 'meeting'
  if (/docs\.google\.com|drive\.google\.com|onedrive\.live\.com|sharepoint\.com|dropbox\.com|notion\.so/.test(h)) return 'doc'
  return 'link'
}
export const hostOf = (url: string | null | undefined) => {
  try {
    return new URL(url ?? '').hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}
