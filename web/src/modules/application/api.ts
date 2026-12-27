import { api, type Paged } from '@/api/http'
import { t } from '@/i18n'
import type { CustomField } from '@/utils/edu'
import base from './locales/zh-CN'

export interface Attachment { name: string; url: string; ticket?: string }
export type Status = keyof typeof base.application.status
export type Action = keyof typeof base.application.actions
export interface Form {
  name: string
  preset?: string | null
  description: string | null
  needFile: boolean
  flow: 'ONE' | 'TWO'
  fields: CustomField[]
}
export interface TypeEntry extends Form {
  updatedAt?: string
  academicAction?: string | null
  id?: number
  campusId: number | null
  sort: number
  active: boolean
  removable?: boolean
}
export type Available = Form & { id: number; updatedAt?: string }
export interface Settings { all: boolean; campuses: { id: number; name: string }[]; items: TypeEntry[] }
export interface Data { data: Record<string, string | number | boolean | null>; files: Attachment[] }
export interface RequestRow extends Pick<Form, 'name' | 'preset'> {
  canIssue: boolean
  canReview: boolean
  id: number
  submittedAt: string
  version: number
  status: Status
  step: number
  student: { name: string; studentNo: string }
}
export interface Detail extends RequestRow, Data {
  form: Form
  awaitIssue: boolean
  canCancel: boolean
  canResubmit: boolean
  canReturn: boolean
  canReassign: boolean
  showCertificate: boolean
  canFinish: boolean
  resultNote: string | null
  resultFiles: Attachment[]
  logs: {
    id: number; actor?: string; action: Action; step: number; note?: string; createdAt: string
    previous: (Data & { version: number }) | null
  }[]
}

// 只翻译尚未改名的预置类型和字段。机构录入的文案照原文显示。
function label(value: string, key: string, values: Record<string, string>, group: string) {
  return key && values[key] === value ? t(`application.${group}.${key}`) : value
}
export const title = (f: Pick<Form, 'name' | 'preset'>) => label(f.name, f.preset ?? '', base.application.presets, 'presets')
export const fieldName = (field: CustomField) => label(field.label, field.key, base.application.labels, 'labels')
export const states = Object.keys(base.application.status) as Status[]
export const colors = { SUBMITTED: 'primary', RETURNED: 'warning', REJECTED: 'danger', APPROVED: 'warning', DONE: 'success', CANCELLED: 'info' } as const
export const stepName = (step: number) => t(step === 1 ? 'application.step.teacher' : 'application.step.office')
const root = '/application'
const staff = `${root}/requests`
const student = `${root}/portal/requests`
const version = (r: RequestRow) => ({ version: r.version, step: r.step })

export const applications = {
  settings: () => api.get<Settings>(`${root}/types`),
  saveType: (f: TypeEntry) => f.id ? api.put(`${root}/types/${f.id}`, f) : api.post(`${root}/types`, f),
  removeType: (id: number) => api.delete(`${root}/types/${id}`),
  available: () => api.get<Available[]>(`${root}/portal/types`),
  list: (portal: boolean, q: object) => api.get<Paged<RequestRow> & { todo: number }>(portal ? student : staff, q),
  detail: (portal: boolean, id: number) => api.get<Detail>(`${portal ? student : staff}/${id}`),
  upload(file: File, resultId?: number, typeId?: number, requestId?: number) {
    const fd = new FormData()
    fd.append('file', file)
    const query = requestId ? `?requestId=${requestId}` : typeId ? `?typeId=${typeId}` : ''
    return api.post<Attachment>(resultId ? `${staff}/${resultId}/upload` : `${root}/portal/upload${query}`, fd)
  },
  submit: ({ id: typeId, updatedAt }: Available, data: Data) => api.post<{ id: number }>(student, { typeId, updatedAt, ...data }),
  resubmit: (row: Detail, data: Data) => api.post(`${student}/${row.id}/resubmit`, { ...data, ...version(row) }),
  reassign: (row: Detail) => api.post(`${staff}/${row.id}/reassign`, version(row)),
  cancel: (row: Detail) => api.post(`${student}/${row.id}/cancel`, version(row)),
  review: (row: Detail, action: Action, note: string, files: Attachment[]) =>
    api.post(`${staff}/${row.id}/review`, { ...version(row), action, note, files }),
}
