import { api, type Paged } from '@/api/http'

export type SessionKind = 'CLASS' | 'VIP' | 'OTHER'
export type SessionStatus = 'SCHEDULED' | 'CONFIRMED' | 'CANCELLED'
export type EditScope = 'one' | 'following' | 'all'

export interface Ref { id: number; name: string }

export interface SessionItem {
  updatedAt?: string
  id: number
  campusId: number
  kind: SessionKind
  title: string
  roomId: number | null
  teacherId: number | null
  classGroupId: number | null
  vipPackageId: number | null
  termSlot?: string | null
  detached?: boolean
  seriesId: number | null
  startAt: string
  endAt: string
  hours: number
  status: SessionStatus
  confirmedAt: string | null
  confirmedBy: string | null
  checkInAt: string | null
  checkOutAt: string | null
  note: string | null
  room: (Ref & { building: string | null; campusId: number }) | null
  teacher: Ref | null
  classGroup: Ref | null
  vipPackage: (Ref & { student: Ref }) | null
  series: { interval: number; skipHolidays: boolean; id: number; startDate: string; endDate: string; weekdays: string; startTime: string; endTime: string } | null
  hasRecord: boolean
  canEdit: boolean
}

export interface LessonRecord {
  id: number
  content: string
  homework: string | null
  performance: string | null
  studentVisible: boolean
  teacher: Ref | null
  updatedAt: string
}

export interface SessionDetail extends Omit<SessionItem, 'vipPackage' | 'classGroup'> {
  campus: Ref & { timezone: string }
  classGroup: (Ref & { _count: { students: number } }) | null
  vipPackage: (Ref & { status: string; totalHours: number; usedHours: number; pendingHours: number; remaining: number; student: Ref & { studentNo: string } }) | null
  record: LessonRecord | null
  seriesCount: number
  canCancelConfirmed: boolean
}

export type ConflictReason = 'ROOM' | 'TEACHER' | 'STUDENT'
export interface ConflictInfo {
  hidden?: boolean
  sessionId: number
  kind: SessionKind
  title: string
  startAt: string
  endAt: string
  status: SessionStatus
  room: Ref | null
  teacher: Ref | null
  student: Ref | null
  reasons: ConflictReason[]
}

export interface Room {
  id: number
  campusId: number
  campus?: Ref & { timezone?: string }
  name: string
  building: string | null
  capacity: number
  kind: string
  allowVip: boolean
  sort: number
  active: boolean
  note: string | null
}

export interface ClassGroup {
  id: number
  rosterLocked: boolean
  campusId: number
  campus: Ref
  name: string
  subject: string | null
  productId: number | null
  teacherId: number | null
  teacher: Ref | null
  defaultRoomId: number | null
  defaultRoom: Ref | null
  startDate: string | null
  endDate: string | null
  status: 'ACTIVE' | 'FINISHED'
  color: string | null
  note: string | null
  studentCount: number
  sessionCount: number
}
export type ClassPresetSource = Pick<ClassGroup, 'id' | 'campusId' | 'teacherId' | 'defaultRoomId' | 'startDate' | 'endDate'>
export interface ClassStudent { id: number; name: string; studentNo: string; status: string; phone: string | null; joinedAt: string }
export interface ClassDetail extends Omit<ClassGroup, 'studentCount' | 'sessionCount'> {
  students: ClassStudent[]
  sessionStats: Record<string, number>
  nextSession: { startAt: string; room: { name: string } | null } | null
}

export interface VipPackage {
  id: number
  updatedAt?: string
  studentId: number
  student: Ref & { studentNo: string; deletedAt?: string | null; campusId: number; campus: Ref }
  orderId: number | null
  order: { id: number; orderNo: string } | null
  name: string
  subject: string | null
  totalHours: number
  usedHours: number
  pendingHours: number
  remaining: number
  status: 'ACTIVE' | 'FINISHED'
  expireAt: string | null
  note: string | null
  teachers: Ref[]
  createdAt: string
}
export interface VipListItem extends VipPackage {
  nextSession: { id: number; startAt: string; endAt: string; room: { name: string } | null; teacher: { name: string } | null } | null
  sessionCounts: Record<string, number>
}
export interface VipDetail extends VipPackage { sessions: SessionItem[] }

/** 新建课次对话框的预填值 */
export interface SessionPreset {
  repeat?: boolean
  classEnd?: string
  useClassRoom?: boolean
  note?: string
  hours?: number
  kind?: SessionKind
  campusId?: number | null
  roomId?: number | null
  teacherId?: number | null
  classGroupId?: number | null
  vipPackageId?: number | null
  title?: string
  date?: string
  startTime?: string
  endTime?: string
}

export interface SessionQuery {
  from: string
  to: string
  campusId?: number | null
  roomId?: number | null
  teacherId?: number | null
  kind?: string
  classGroupId?: number | null
  vipPackageId?: number | null
  status?: string
  includeCancelled?: boolean
}

export interface SessionPayload {
  kind: SessionKind
  campusId?: number | null
  title?: string | null
  roomId?: number | null
  teacherId?: number | null
  classGroupId?: number | null
  vipPackageId?: number | null
  hours?: number | null
  note?: string | null
  force?: boolean
}
export interface Repeat {
  interval: number
  weekdays: number[]
  end: { mode: 'UNTIL'; date: string } | { mode: 'COUNT'; count: number } | { mode: 'HOURS' }
  skipHolidays: boolean
  includeDates: string[]
  forceDates: string[]
  excludeDates: string[]
}
export interface PlanInput extends SessionPayload {
  date: string; startTime: string; endTime: string; scope: EditScope
  repeat?: Repeat; sessionId?: number; focusDate?: string; expected?: string[]
}
export interface PlanItem {
  date: string; weekday: number; status: 'OK' | 'HOLIDAY' | 'CONFLICT'; included: boolean; conflicts: ConflictInfo[]
}
export interface Plan {
  expiryWarning?: { until: string; dates: string[] }
  items: PlanItem[]; count: number; hours: number; remaining?: number; endDate: string | null; short?: number
  rooms: { id: number; busy: number }[]
  retained?: { date: string; reason: string }[]
  changes?: { moved: number; created: number; cancelled: number; kept: number }
  timezone: string
  day: { date: string; busy: { hidden?: boolean; startAt: string; endAt: string; title: string; reasons: ConflictReason[]; mine: boolean }[] }
}
export interface CalendarFeed { path: string | null; lastUsedAt: string | null }
export interface UpdatePayload {
  updatedAt?: string
  clearCheckin?: boolean
  /** false = 不通知学员和老师 */
  notify?: boolean
  repeat?: Repeat
  expected?: string[]
  title?: string
  roomId?: number | null
  teacherId?: number | null
  date?: string
  startTime?: string
  endTime?: string
  hours?: number
  note?: string | null
  scope: EditScope
  force?: boolean
}

const silent = { silent: true }
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Partial<T>

export const scheduleApi = {
  /** 某位学员的课表（与学生端「我的课表」一致） */
  studentTimetable: (id: number, from: string, to: string) => api.get<TimetableItem[]>(`/schedule/students/${id}/timetable`, { from, to }),
  // 课次
  sessions: (q: SessionQuery) => api.get<SessionItem[]>('/schedule/sessions', clean(q)),
  session: (id: number) => api.get<SessionDetail>(`/schedule/sessions/${id}`),
  plan: (body: PlanInput) => api.post<Plan>('/schedule/sessions/plan', body, silent),
  create: (body: PlanInput) => api.post('/schedule/sessions', body, silent),
  update: (id: number, body: UpdatePayload) => api.put<{ updatedAt: string; updated: number; skipped: number; hoursDelta: number }>(`/schedule/sessions/${id}`, body, silent),
  /** 本人的日历订阅链接 */
  calendar: () => api.get<CalendarFeed>('/schedule/calendar'),
  renewCalendar: () => api.post<CalendarFeed>('/schedule/calendar', {}),
  stopCalendar: () => api.delete<CalendarFeed>('/schedule/calendar'),
  cancel: (id: number, body: { scope: EditScope; updatedAt?: string; expectedStatus?: SessionStatus; reason?: string; notify?: boolean }) => api.post<{ cancelled: number; skipped: number; releasedHours: number }>(`/schedule/sessions/${id}/cancel`, body),
  confirm: (id: number, updatedAt?: string) => api.post(`/schedule/sessions/${id}/confirm`, { updatedAt }),
  checkIn: (id: number) => api.post<{ checkInAt: string }>(`/schedule/sessions/${id}/check-in`, {}),
  checkOut: (id: number) => api.post<{ checkOutAt: string }>(`/schedule/sessions/${id}/check-out`, {}),
  setCheck: (id: number, b: { updatedAt?: string; checkInAt: string | null; checkOutAt: string | null }) => api.put<{ updatedAt: string }>(`/schedule/sessions/${id}/check`, b),
  saveRecord: (id: number, body: { updatedAt?: string | null; content: string; homework?: string | null; performance?: string | null; studentVisible?: boolean }) => api.put<LessonRecord>(`/schedule/sessions/${id}/record`, body),

  // 教室
  rooms: (campusId?: number | null, includeInactive = false) => api.get<Room[]>('/schedule/rooms', clean({ campusId, includeInactive: includeInactive || undefined })),
  saveRoom: (body: Partial<Room>, id?: number) => (id ? api.put<Room>(`/schedule/rooms/${id}`, body) : api.post<Room>('/schedule/rooms', body)),
  disableRoom: (id: number) => api.delete(`/schedule/rooms/${id}`),
  restoreRoom: (id: number) => api.post(`/schedule/rooms/${id}/restore`, {}),

  // 班课
  classes: (q: Record<string, unknown>) => api.get<Paged<ClassGroup>>('/schedule/classes', clean(q)),
  classDetail: (id: number) => api.get<ClassDetail>(`/schedule/classes/${id}`),
  saveClass: (body: Record<string, unknown>, id?: number) => (id ? api.put<ClassPresetSource>(`/schedule/classes/${id}`, body) : api.post<ClassPresetSource>('/schedule/classes', body)),
  deleteClass: (id: number) => api.delete(`/schedule/classes/${id}`),
  addClassStudents: (id: number, studentIds: number[]) => api.post<{ added: number }>(`/schedule/classes/${id}/students`, { studentIds }),
  removeClassStudent: (id: number, studentId: number) => api.delete(`/schedule/classes/${id}/students/${studentId}`),
  finishClass: (id: number) => api.post(`/schedule/classes/${id}/finish`, {}),
  reopenClass: (id: number) => api.post(`/schedule/classes/${id}/reopen`, {}),

  // VIP
  vipList: (q: Record<string, unknown>) => api.get<Paged<VipListItem>>('/schedule/vip', clean(q)),
  vipOptions: (q: { q?: string; campusId?: number | null; ids?: string }) => api.get<VipPackage[]>('/schedule/vip/options', clean(q)),
  vip: (id: number) => api.get<VipDetail>(`/schedule/vip/${id}`),
  saveVip: (body: Record<string, unknown>, id?: number) => (id ? api.put(`/schedule/vip/${id}`, body) : api.post('/schedule/vip', body)),
  finishVip: (id: number) => api.post(`/schedule/vip/${id}/finish`, {}),
  reopenVip: (id: number) => api.post(`/schedule/vip/${id}/reopen`, {}),
  deleteVip: (id: number) => api.delete(`/schedule/vip/${id}`),
}

// ---------------- 学生端 ----------------
export interface PortalSession {
  updatedAt?: string
  id: number
  title: string
  startAt: string
  endAt: string
  hours: number
  status: SessionStatus
  confirmedAt: string | null
  confirmedBy: string | null
  room: Ref | null
  teacher: Ref | null
  record: { content: string; homework: string | null; performance: string | null } | null
  canConfirm: boolean
  awaitingRecord?: boolean
  autoConfirmAt: string | null
}
export interface PortalPackage {
  id: number
  name: string
  subject: string | null
  status: 'ACTIVE' | 'FINISHED'
  expireAt: string | null
  totalHours: number
  usedHours: number
  pendingHours: number
  remaining: number
  teachers: Ref[]
  sessions: PortalSession[]
}
/** 学生端「我的课表」中的一节课 */
export interface TimetableItem {
  updatedAt?: string
  id: number
  kind: 'CLASS' | 'VIP'
  title: string
  startAt: string
  endAt: string
  status: string
  hours: number
  room: { id: number; name: string; building: string | null } | null
  teacher: Ref | null
  classGroup: Ref | null
  vipPackage: Ref | null
  attendance: string | null
  record: { content: string; homework: string | null; performance: string | null } | null
  canConfirm: boolean
}
export const portalApi = {
  timetable: (from: string, to: string) => api.get<TimetableItem[]>('/schedule/portal/timetable', { from, to }),
  vip: () => api.get<{ autoConfirmEnabled: boolean; autoConfirmHours: number; studentCanConfirm: boolean; packages: PortalPackage[] }>('/schedule/portal/vip'),
  confirm: (id: number, updatedAt?: string) => api.post(`/schedule/portal/sessions/${id}/confirm`, { updatedAt }),
}
