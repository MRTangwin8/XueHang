import { api } from '@/api/http'
import type { Label, Slot } from './api'

export type Phase = 'OPEN' | 'CHANGE' | 'CLOSED'
export interface Pupil extends Label { studentNo: string; academicYear: number | null; programId: number | null }
export interface Choice {
  sectionId: number; status: string; position?: number; name: string; createdAt: string; updatedAt: string; slots: Slot[]
  course: { code: string; name: string; credits: number }
}
export interface Summary {
  phase: Phase; student: Pupil & { status: string }; creditCap: number; confirmed: number; pending: number; rows: Choice[]
}
export interface SectionItem extends Label {
  course: { name: string; code: string }; selectionMode: string; capacity: number | null; seatsTaken: number
  waiting: number; applied: number; lotteryAt: string | null
}
export interface Overview { sections: SectionItem[]; programs: Label[]; phase: Phase; canDraw: boolean }
export interface BatchResult { items: (Pupil & { ok: boolean; reason?: string })[]; count: number }
export interface Roster {
  rows: { studentId: number; status: string; rank: number | null; position?: number; createdAt: string; updatedAt: string; student: Pupil }[]
  lottery: { seed: string; algorithm: string; priority: { kind: string; programId?: number };
    ranking: { studentId: number; rank: number; status: string; reason?: string }[] } | null
  logs: { id: number; action: string; student?: string; actor?: string; createdAt: string;
    detail: { rank?: number; status?: string; forceReason?: string; reason?: string } }[]
}
export const dropKey = (status: string) => status === 'WAITLIST' ? 'academic.leaveQueue' : status === 'APPLIED' ? 'academic.withdraw' : 'academic.reg.drop'
export const current = (r?: { status: string }) => !!r && ['CONFIRMED', 'WAITLIST', 'APPLIED'].includes(r.status)
export const full = (r: { capacity: number | null; seatsTaken: number }) => r.capacity != null && r.seatsTaken >= r.capacity
const root = '/academic/registration'
const portal = '/academic/portal/registration'
export const registration = {
  summary: (termId: number, studentId?: number) => api.get<Summary>(studentId ? `${root}/student/${studentId}` : portal, { termId }),
  apply: (id: number) => api.post<{ status: string }>(`${portal}/${id}`),
  drop: (id: number, row: Pick<Choice, 'status' | 'updatedAt'>, studentId?: number) => api.delete(studentId ? `${root}/${id}/students/${studentId}` : `${portal}/${id}`,
    { expectedStatus: row.status, updatedAt: row.updatedAt }),
  overview: (termId: number) => api.get<Overview>(root, { termId }),
  roster: (id: number) => api.get<Roster>(`${root}/${id}`),
  candidates: (id: number, params: object) => api.get<Pupil[]>(`${root}/${id}/candidates`, params),
  batch: (id: number, params: object) => api.post<BatchResult>(`${root}/${id}/batch`, params),
  promote: (id: number) => api.post<{ studentId?: number; skipped: { studentId: number; reason: string }[] }>(`${root}/${id}/promote`),
  draw: (id: number, params: object) => api.post(`${root}/${id}/lottery`, params),
}
