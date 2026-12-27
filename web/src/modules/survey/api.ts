import { api, type Paged } from '@/api/http'

export type Kind = 'GENERAL' | 'EVAL' | 'PUBLIC'
export type Status = 'DRAFT' | 'WAITING' | 'OPEN' | 'CLOSED'
export type Action = 'publish' | 'close' | 'sync' | 'remind'
export type Answers = Record<number, string | number | number[]>
export interface Question {
  type: 'SINGLE' | 'MULTI' | 'RATING' | 'TEXT'
  title: string
  help: string | null
  required: boolean
  scale: number
  options: string[]
}
export interface Definition {
  updatedAt?: string
  title: string
  kind: Kind
  anonymous: boolean
  openAt: string | null
  closeAt: string | null
  description: string | null
  thanksText: string | null
  campusId: number | null
  assignAll: boolean
  classGroupIds: number[]
  studentIds: number[]
  publicToLead: boolean
  channelId: number | null
  shareWithTeacher: boolean
  minShow: number
  questions: Question[]
}
export type Row = Pick<Definition, 'title' | 'kind' | 'anonymous' | 'closeAt' | 'openAt' | 'campusId'> & {
  id: number; status: Status; _count: { recipients: number; responses: number }
}
interface ClassLabel { className?: string; teacherName?: string }
export type Item = Question & { id: number }
export type Detail = Definition & {
  id: number; status: Status; publicToken: string | null
  groups: (ClassLabel & { classGroupId: number; done: number; total: number })[]
}
export type RequestRow = Pick<Definition, 'title' | 'kind' | 'anonymous' | 'openAt' | 'closeAt'> & ClassLabel & { id: number; status: Status | 'DONE' }
export interface Report {
  count: number; total?: number
  questions: (Item & { answered: number; average: number | null; labels: string[]; counts: number[]; texts: string[]; hidden?: boolean })[]
}
export interface Evaluation extends ClassLabel { id: number; title: string; classGroupId: number; count: number }
export interface Recipient extends ClassLabel { name: string; studentNo: string; respondedAt: string | null; answers: Answers | null }
export type Form = Pick<Definition, 'title' | 'kind' | 'description' | 'anonymous' | 'closeAt' | 'publicToLead'> & ClassLabel & {
  questions: Item[]; challenge?: { question: string; token: string }
}
const path = '/survey/surveys'
const formPath = (id: number, token?: string) => token ? `/survey/public/${encodeURIComponent(token)}` : `/survey/portal/${id}`
export const surveys = {
  campuses: () => api.get<{ all: boolean; items: { id: number; name: string }[] }>('/survey/campuses'),
  list: (page: number, q: string) => api.get<Paged<Row>>(path, { page, q }),
  detail: (id: number) => api.get<Detail>(`${path}/${id}`),
  create: (b: Definition) => api.post<{ id: number }>(path, b),
  edit: (id: number, b: Definition) => api.put<{ id: number; updatedAt: string }>(`${path}/${id}`, b),
  remove: (id: number) => api.delete(`${path}/${id}`),
  act: (id: number, action: Action) => api.post<{ notified: number }>(`${path}/${id}/${action}`),
  report: (id: number, classGroupId?: number) => api.get<Report>(`${path}/${id}/report`, { classGroupId }),
  recipients: (id: number, page: number, classGroupId?: number) => api.get<Paged<Recipient>>(`${path}/${id}/recipients`, { page, classGroupId }),
  mine: () => api.get<Evaluation[]>('/survey/mine'),
  evaluation: (r: Evaluation) => api.get<Report>(`/survey/mine/${r.id}/${r.classGroupId}`),
  portal: () => api.get<RequestRow[]>('/survey/portal/list'),
  form: (id: number, token?: string) => api.get<Form>(formPath(id, token)),
  submit: (id: number, answers: Answers, token?: string, guest?: object) => api.post<{ thanksText: string | null }>(formPath(id, token), { answers, ...guest }, { silent: !!token }),
}
