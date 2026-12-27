/** 学习档案与预警、学生自助签到：前端 API 与类型（后端前缀 /api/learning） */
import { api } from '@/api/http'

export type AlertKind = 'ABSENCE' | 'HOMEWORK' | 'LOW_RATE'
export const ALERT_KINDS: AlertKind[] = ['ABSENCE', 'HOMEWORK', 'LOW_RATE']

export interface AbsenceDetail { classes: { classGroupId: number; name: string; dates: string[] }[] }
export interface HomeworkDetail { items: { id: number; title: string; dueAt: string }[] }
export interface LowRateDetail { rate: number; attended: number; recorded: number; unrecorded: number }

export interface Alert {
  id: number
  kind: AlertKind
  detail: Partial<AbsenceDetail & HomeworkDetail & LowRateDetail>
  firstAt: string
  updatedAt: string
  ackAt: string | null
  ackNote: string | null
  ackBy: string | null
  snoozed: boolean
  snoozeUntil: string | null
}

export interface AlertRow extends Alert {
  student: {
    id: number; name: string; studentNo: string; phone: string | null; wechat: string | null; email: string | null
    emergencyName: string | null; emergencyRelation: string | null; emergencyPhone: string | null
    mainTeacher: { id: number; name: string } | null; organization: { name: string } | null; campus: { name: string } | null
  }
}

export interface LearningProfile {
  days: number
  since: string
  attendance: {
    sessions: number; present: number; late: number; early: number; absent: number; leave: number; unrecorded: number; self: number
    rate: number | null; recordedRate: number | null; recentAbsences: { date: string; className: string }[]; vipDone: number
  }
  homework: {
    due: number; submitted: number; overdue: number; returned: number; pendingGrade: number; upcoming: number; avgRate: number | null
    overdueList: { id: number; title: string; dueAt: string; canSubmit: boolean }[]; overdueTotal: number
  }
  quiz: { points: { id: number; at: string; title: string; score: number; max: number; rate: number }[]; tags: { tag: string; n: number }[]; wrongTotal: number; pendingGrade: number }
  course: { total: number; opened: number } | null
  vip: { id: number; name: string; totalHours: number; usedHours: number; pendingHours: number; remaining: number; expireAt: string | null; lastAt: string | null; nextAt: string | null }[]
  interview: {
    last: { id: number; heldAt: string; guidance: string | null; nextAction: string | null; nextActionDue: string | null; teacher: { name: string } | null } | null
    next: { id: number; startAt: string; location: string | null; online: boolean; host: { name: string } | null } | null
  }
  alerts: Alert[]
  alertsUpdatedAt: string | null
  alertEnabled: boolean
}

export interface CheckinState {
  session: { id: number; title: string; startAt: string; endAt: string }
  /** 服务器当前时间（倒计时用，避免本机时钟不准） */
  now: string
  open: boolean
  openedAt: string | null
  expiresAt: string | null
  code: string | null
  nextRotateAt: string | null
  selfCount: number
  presentCount: number
  recordedCount: number
  total: number
  canOpen: boolean
  windowFrom: string
  windowTo: string
}

export interface PortalCheckinSession {
  id: number; title: string; startAt: string; endAt: string; room: string | null; open: boolean
  mine: { status: string; source: string; checkedInAt: string | null } | null
}
export interface CheckinResult { sessionId: number; title: string; status: string; source: string; checkedInAt: string | null; already: boolean }

export const learningApi = {
  profile: (studentId: number, days = 30) => api.get<LearningProfile>(`/learning/students/${studentId}`, { days }),
  alerts: (params: { page?: number; pageSize?: number; kind?: AlertKind; status?: 'open' | 'acked' | 'all'; mine?: boolean; q?: string }) =>
    api.get<{ rows: AlertRow[]; counts: { open: number; acked: number }; enabled: boolean }>('/learning/alerts', params),
  ack: (id: number, note?: string) => api.post(`/learning/alerts/${id}/ack`, { note: note || null }),
  checkin: (sessionId: number) => api.get<CheckinState>(`/learning/checkin/sessions/${sessionId}`),
  checkinAction: (sessionId: number, action: 'open' | 'extend' | 'close') => api.post<CheckinState>(`/learning/checkin/sessions/${sessionId}`, { action }),
  portalSessions: () => api.get<{ enabled: boolean; sessions: PortalCheckinSession[] }>('/learning/portal/checkin'),
  portalCheckin: (b: { sessionId?: number | null; code: string; device?: string }) => api.post<CheckinResult>('/learning/portal/checkin', b),
}

/** 本机标识（随机，存 localStorage）：同一台设备给多名学员签到时提示老师 */
export function deviceId() {
  const KEY = 'xh-device'
  let v = localStorage.getItem(KEY)
  if (!v) {
    v = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(KEY, v)
  }
  return v
}
