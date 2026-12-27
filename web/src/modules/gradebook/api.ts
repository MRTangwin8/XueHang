import { api } from '@/api/http'
import { downloadFile } from '@/utils/format'

export interface Group { id: number; name: string }
export interface ClassRow extends Group { teacherName?: string; campusName: string; created: boolean; published: boolean; itemCount: number; status: string }
export interface Category { id: string; name: string; weight: number; dropLowest: number }
export interface Step { letter: string; min: number; gp?: number; pass?: boolean }
export interface Settings { categories: Category[]; scale: Step[] | null; quizBasis: 'first' | 'best' | 'last'; missingPolicy: 'zero' | 'skip' }
export type Kind = 'QUIZ' | 'HOMEWORK' | 'ASSESSMENT' | 'ATTENDANCE' | 'MANUAL'
export interface Source { source: Kind; sourceId: number; name: string; subjectKey: string | null; sameClass?: boolean; added: boolean; duplicate: boolean; maxScore: number | null }
export interface Column { id: number; categoryId: string; source: Kind; name: string }
export interface Item extends Column { visible: boolean; maxScore: number | null; fromDate: string | null; toDate: string | null }
export interface Cell { status: 'scored' | 'ungraded' | 'notDue' | 'missing' | 'excused' | 'notAssigned'; score?: number; max?: number; incomplete?: boolean; manualExcuse?: boolean; updatedAt?: string | null }
export interface Adjustment { id: number; score: number | null; computed: number | null; letter: string | null; reason: string; createdAt: string; revokedAt: string | null }
export interface Result {
  studentId: number; cells: Record<number, Cell>; total: number | null; letter: string | null; adjusted: boolean
  categories: { id: string; average: number | null; skipped: boolean; dropped: number[] }[]
}
export interface Row extends Result {
  updatedAt: string
  name: string; studentNo: string; computed: number | null; visibleTotal: number | null; visibleLetter: string | null; overrides: Adjustment[]
}
export interface Book {
  group: Group; settings: Settings; presets: Record<string, Step[]>; created: boolean; published: boolean; items: Item[]; rows: Row[]
  warnings: { unpublished: string[]; duplicates: { item: string; exam: string }[]; hidden: number; ungraded: number }
}
export interface PortalBook { name: string; categories: Category[]; missingPolicy: Settings['missingPolicy']; items: Column[]; rows: Result[] }
export const pct = (n?: number | null) => n == null ? '—' : n + '%'
const path = (id: number) => '/gradebook/class/' + id
const item = (id: number) => '/gradebook/items/' + id
export const books = {
  classes: () => api.get<ClassRow[]>('/gradebook/classes'),
  get: (id: number) => api.get<Book>(path(id)),
  settings: (id: number, body: Settings) => api.put(path(id) + '/settings', body),
  publish: (id: number, published: boolean) => api.post(path(id) + '/publish', { published }),
  sources: (id: number) => api.get<Source[]>(path(id) + '/sources'),
  add: (id: number, data: object) => api.post(path(id) + '/items', data),
  edit: (id: number, data: object) => api.patch(item(id), data),
  remove: (id: number) => api.delete(item(id)),
  sort: (id: number, ids: number[]) => api.post(path(id) + '/items/sort', { ids }),
  mark: (id: number, studentId: number, fields: { score?: number | null; excused?: boolean; updatedAt?: string | null }) => api.put<{ versions: { updatedAt: string }[] }>(item(id) + '/scores', [{ studentId, ...fields }]),
  adjust: (id: number, fields: object) => api.post(path(id) + '/overrides', fields),
  revoke: (id: number) => api.delete('/gradebook/overrides/' + id),
  export: (group: Group) => downloadFile('/api' + path(group.id) + '/export', group.name + '.xlsx'),
  portalList: () => api.get<Group[]>('/gradebook/portal/list'),
  portal: (id: number) => api.get<PortalBook>('/gradebook/portal/class/' + id),
}
