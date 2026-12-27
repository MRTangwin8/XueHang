/** 缺席补课包：前端 API 与类型（后端前缀 /api/makeup） */
import { api } from '@/api/http'

export interface MakeupLink {
  title: string
  url: string
}

export interface MakeupStudentRow {
  studentId: number
  name: string
  studentNo: string
  attendanceStatus: string
  notifiedAt: string | null
  viewedAt: string | null
  doneAt: string | null
}

export interface MakeupSessionDetail {
  session: {
    id: number
    title: string
    startAt: string
    endAt: string
    status: string
    classGroupId: number | null
    className: string
  }
  pack: {
    note: string | null
    links: MakeupLink[]
    updatedAt: string | null
  }
  preview: {
    units: { id: number; title: string }[]
    record: { content: string; homework: string | null } | null
    assignments: { id: number; title: string; dueAt: string }[]
  }
  hasContent: boolean
  students: MakeupStudentRow[]
}

export interface PortalMakeupRow {
  sessionId: number
  classGroupId: number | null
  className: string
  title: string
  startAt: string
  endAt: string
  attendanceStatus: string
  done: boolean
  doneAt: string | null
  viewedAt: string | null
}

export interface PortalMakeupDetail {
  sessionId: number
  classGroupId: number | null
  className: string
  title: string
  startAt: string
  endAt: string
  teacherName: string | null
  attendanceStatus: string
  done: boolean
  doneAt: string | null
  viewedAt: string | null
  units: { id: number; title: string; link: string }[]
  record: { content: string; homework: string | null } | null
  assignments: { id: number; title: string; dueAt: string; link: string }[]
  note: string | null
  links: MakeupLink[]
}

export const makeupApi = {
  session: (sessionId: number) => api.get<MakeupSessionDetail>(`/makeup/sessions/${sessionId}`, undefined, { silent: true }),
  saveSession: (sessionId: number, body: { updatedAt?: string | null; note: string | null; links: MakeupLink[] }) =>
    api.put<{ sessionId: number; updatedAt: string; note: string | null; links: MakeupLink[] }>(`/makeup/sessions/${sessionId}`, body),

  portalList: (all = false) => api.get<PortalMakeupRow[]>('/makeup/portal/list', all ? { all: '1' } : {}),
  portalDetail: (sessionId: number) => api.get<PortalMakeupDetail>(`/makeup/portal/${sessionId}`),
  markDone: (sessionId: number) => api.post<{ ok: boolean; done: boolean; doneAt: string }>(`/makeup/portal/${sessionId}/done`),
}
