import { api, type Paged } from '@/api/http'

export interface Label { id: number; name: string }
export interface Step { letter: string; min: number; gp?: number; pass: boolean }
export interface Settings {
  updatedAt: Record<string, string>
  scale: Step[]; includeFailed: boolean; retake: 'latest' | 'best'; canEdit: boolean
  presets: Record<'japanese' | 'sabcf' | 'passFail', Step[]>
}
export interface Section {
  id: number; term: Label; classGroup: Label & { teacherId: number | null }
  course: Label & { code: string; credits: number }; canTeach: boolean; canReview: boolean
}
export function sectionLabel(s: Section) {
  const name = s.classGroup.name
  return [s.course.code, s.course.name, s.term.name, name === s.course.name || name === `${s.course.name}（${s.term.name}）` ? '' : name].filter(Boolean).join(' · ')
}
export interface Grade {
  mark?: string | null
  id: number; credits: number; letter: string | null; score: number | null; gp: number | null; passed: boolean; countsInGpa: boolean
}
export interface Student extends Label { studentNo: string; campusId: number; programId: number | null; academicYear: number | null }
export interface Row {
  student: Pick<Student, 'id' | 'name' | 'studentNo'>
  attempt?: { type: string; rawScore: number | null }
  grade: (Grade & { updatedAt: string; status: 'DRAFT' | 'SUBMITTED' | 'CONFIRMED'; note: string | null }) | null
}
export interface Roster { section: Section; rows: Row[]; scale: Step[] }
export interface Program extends Label {
  code?: string | null; durationYears?: number; maxYears?: number | null; leaveYears?: number; countLeave?: boolean; minAttendance?: number | null
  promotionRules: {year:number;minCredits:number;requiredCourseIds?:number[]}[]
  nameEn: string | null; campusId: number | null; active: boolean
  requirements: { totalCredits: number; byCategory: { category: string; minCredits: number }[] }
}
export interface Options {
  all: boolean; campuses: Label[]; categories: string[]; programs: Program[]
  courses: (Label & { code: string; campusId: number | null; credits: number })[]
}
export type Language = 'zh-CN' | 'ja' | 'en'
export const languages: Language[] = ['zh-CN', 'ja', 'en']
interface Progress { earned: number; required: number; remaining: number }
export interface Snapshot {
  student: Pick<Student, 'id' | 'name' | 'studentNo' | 'academicYear'> & {
    nameAlt: string | null; campus: Label; program: (Label & { nameEn: string | null }) | null
  }
  grades: (Grade & { termId: number | null; term: (Label & { startDate: string }) | null; kind: 'GRADE' | 'TRANSFER'
    course: Label & { code: string; nameEn: string | null; category: string } })[]
  gpa: number | null; earned: number; inProgress: number; termGpa: Record<number, number | null>
  byCategory: { category: string; credits: number }[]
  graduation: (Progress & { byCategory: (Progress & { category: string })[] }) | null
}
export interface Issue {
  id: number; serial: string; studentId: number; student: { name: string; studentNo: string }; lang: Language
  issuedAt: string; voidedAt: string | null; voidReason: string | null; replacesId: number | null
}
export type Issued = Issue & { snapshot: Snapshot }
export type IssueRow = Issue & { previous: Pick<Issue, 'id' | 'serial'> | null; replacement: Pick<Issue, 'id' | 'serial'> | null }
export type Action = 'generate' | 'submit' | 'confirm' | 'return'
const base = '/academic-grades/'
export const grades = {
  sections: (pending = false) => api.get<Section[]>(base + 'sections', pending ? { pending: 1 } : {}),
  roster: (id: number) => api.get<Roster>(base + 'sections/' + id),
  action: (id: number, action: Action, body: { reason?: string; gradeIds?: number[]; versions?: { id: number; updatedAt: string }[] }) =>
    api.post<{ count: number; skipped?: number; skippedRows?: { name: string; reason: string }[] }>(`${base}sections/${id}/${action}`, body),
  edit: (id: number, body: { updatedAt?: string; mark?:string; score?: number; letter?: string; reason?: string }) => api.put(base + 'grades/' + id, body),
  settings: () => api.get<Settings>(base + 'settings'),
  saveSettings: (body: Partial<Settings>) => api.put<Omit<Settings, 'canEdit' | 'presets'>>(base + 'settings', body),
  options: () => api.get<Options>(base + 'options'),
  program: ({ id, ...data }: Program) => id ? api.put(base + 'programs/' + id, data) : api.post(base + 'programs', data),
  assign: (studentIds: number[], programId?: number | null, academicYear?: number | null) => api.post(base + 'assign', { studentIds, programId, academicYear }),
  students: (q: object) => api.get<Paged<Student>>(base + 'students', q),
  transfer: (studentId: number, courseId: number, credits: number, note: string) => api.post(base + 'transfers', { studentId, courseId, credits, note }),
  record: (id?: number) => api.get<Snapshot>(base + (id ? `students/${id}` : 'portal/grades')),
  issue: (studentId: number, lang: Language, replacesId?: number) => api.post<Issued>(base + 'issues', { studentId, lang, replacesId }),
  issues: (q: object) => api.get<Paged<IssueRow>>(base + 'issues', q),
  issued: (id: number) => api.get<Issued>(base + 'issues/' + id),
  void: (id: number, reason: string) => api.post(base + `issues/${id}/void`, { reason }),
}
