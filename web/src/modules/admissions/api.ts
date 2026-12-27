import { api } from '@/api/http'

export const milestones = ['opens','deadline','exam','interview','result'] as const
export const tiers = ['REACH','MATCH','SAFE'] as const
export const statuses = ['PREPARING','SUBMITTED','ACCEPTED','EXAM','PASSED','FAILED','WITHDRAWN'] as const
export interface Round {
  year: number; university: string; faculty: string; department: string; round: string
  opens: string; deadline: string; exam: string | null; interview: string | null; result: string | null
}
export interface Guide extends Round {
  id: number; version: number; used?: boolean; archived: boolean; materials: string[]; conditions: string; url: string | null
}
interface Choice { tier: typeof tiers[number]; status: typeof statuses[number] }
export interface Target extends Choice { id: number; version: number; guide: Guide; completed: string[]; feedback: string; internal?: string }
export interface Student {
  id: number; name: string; studentNo: string; mainTeacher: {id:number; name:string} | null
  targets: (Choice & { guide: Round })[]
}
interface Profile {
  targets: Target[]
  exams: { examType:string; level:string|null; score:number|null; scores:string|null; examDate:string|null }[]
  documents: { title:string; status:string }[]
  interviewRecords: { heldAt:string; guidance:string|null; nextAction:string|null }[]
  admissions: { university:string; faculty:string; admittedAt:string|null }[]
}
export const label = (g: Round) => [g.year,g.university,g.faculty,g.department,g.round].filter(Boolean).join(' · ')
export interface StudentChoice { id: number; name: string; studentNo: string; _count: { targets: number } }
export interface Report {
  people: number; total: number; counts: Record<string, number>; teachers: [number, string][]
  years: number[]; universities: string[]; faculties: string[]
  items: { s: Omit<Student, 'targets'>; guide: Round; status: string; date?: string; key?: string }[]
}
export const admissions = {
  choices: (params: object) => api.get<StudentChoice[]>('/admissions/choices', params),
  report: (params: object) => api.get<Report>('/admissions/report', params),
  overview: (status: string, academicYear?: number) => api.get<Student[]>('/admissions/overview', { status, academicYear }),
  guides: (q = '', year?: number, archived?: string) => api.get<Guide[]>('/admissions/guides', { q, year, archived }),
  saveGuide: (g: Guide) => api.put(`/admissions/guides/${g.id}`, g),
  profile: (id:number) => api.get<Profile>(`/admissions/students/${id}`),
  mine: () => api.get<Target[]>('/admissions/portal/targets'),
  save: (id:number, {guide, version, tier, status, feedback, internal, completed}:Target) =>
    api.put(`/admissions/students/${id}`, {guideId:guide.id, guideVersion:guide.version, version, tier, status, feedback, internal, completed}),
}
