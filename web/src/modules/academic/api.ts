import { api } from '@/api/http'

export interface Label { id: number; name: string }
export interface Campus extends Label { timezone: string }
export interface Term extends Label {
  campus: Campus; campusId: number; startDate: string; endDate: string; status: string
  regStart: string | null; regEnd: string | null; changeEnd: string | null; creditCap: number | null; note?: string
}
export interface Period { no: number; start: string; end: string }
export interface Course extends Label {
  code: string; campusId: number | null; credits: number; nameEn: string; category: string; description: string
  prerequisiteIds: number[]; allowRetake: boolean; active: boolean
}
export interface Slot { id?: string; weekday: number; period: number; roomId?: number; roomName?: string }
export interface Syllabus { objectives: string; evaluation: string; textbooks: string; notes: string; plan: { week: number; topic: string }[] }
export interface Section extends Label {
  course: Pick<Course, 'id' | 'name' | 'code' | 'category' | 'credits' | 'nameEn' | 'description' | 'allowRetake' | 'prerequisiteIds'>
  courseId: number; termId: number; classGroupId: number; teacher: Label | null; capacity: number | null; seatsTaken: number
  selectionMode: string; slots: Slot[]; syllabus: Syllabus; lotteryAt: string | null
}
export interface Change {
  id: number; sectionId: number; startAt: string; endAt: string; plannedStartAt: string | null; plannedRoomName?: string; plannedRoomId: number | null
  roomId: number | null; roomName?: string; teacher: Label | null; marks: string[]; termSlot: string | null
}
export interface Schedule { sections: Section[]; periods: Period[]; changes: Change[] }
export interface Options { teachers: Label[]; rooms: Label[]; periods: Period[] }
export interface Candidate { startAt: string; endAt: string; roomId: number; reason?: string; reasons?: string[] }
export interface Batch {
  generate: Candidate[]; conflicts: Candidate[]; skipped: Candidate[]
  obsolete: (Candidate & { id: number; updatedAt: string })[]
}
const root = '/academic/'
const prefix = (portal: boolean) => root + (portal ? 'portal/' : '')
export const academic = {
  campuses: () => api.get<{ all: boolean; items: Campus[] }>(root + 'campuses'),
  terms: (portal = false) => api.get<Term[]>(prefix(portal) + 'terms'),
  periods: (id: number) => api.get<Period[]>(root + 'periods/' + id),
  savePeriods: (id: number, rows: Period[]) => api.put(root + 'periods/' + id, rows),
  categories: () => api.get<string[]>(root + 'categories'),
  saveCategories: (rows: string[]) => api.put<string[]>(root + 'categories', rows),
  courses: (campusId?: number) => api.get<Course[]>(root + 'courses', { campusId }),
  options: (campusId: number) => api.get<Options>(root + 'options/' + campusId),
  sections: (termId: number, portal = false, filter?: object) => api.get<{ sections: Section[]; periods: Period[]; categories: string[] }>(
    root + (portal ? 'portal/syllabus' : 'sections'), { termId, ...filter }),
  timetable: (portal: boolean, termId: number) => api.get<Schedule>(prefix(portal) + 'timetable', { termId }),
  save: (kind: 'terms' | 'courses' | 'sections', id: number | undefined, form: object) => id
    ? api.put<Label>(root + kind + '/' + id, form) : api.post<Label>(root + kind, form),
  remove: (kind: string, id: number) => api.delete(root + kind + '/' + id),
  archived: (termId: number) => api.get<{ id: number; classGroup: { name: string }; course: { code: string } }[]>(root + 'sections/archived', { termId }),
  restore: (id: number) => api.post(root + `sections/${id}/restore`),
  generate: (id: number, preview: boolean) => api.post<Batch>(root + 'sections/' + id + '/generate', { preview }),
  cancel: (id: number, sessions: Batch['obsolete']) => api.post(root + 'sections/' + id + '/cancel-obsolete', { sessions }),
}
