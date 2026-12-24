export interface Totals { done: number; planned: number; total: number }
export interface Group extends Totals { id: number; name: string; campusId: number; campus: string; timezone: string }
export interface Week extends Totals { from: string; to: string; low: boolean; partial: boolean; empty: boolean; days: number }
export interface Lesson { id: number; classId: number; start: string; end: string; units: number; done: boolean; missing: boolean; outside: boolean; overlap: boolean }
export type Issue = 'missing' | 'short' | 'outside' | 'overlap'
export interface Report extends Totals {
  target: number; gap: number; weekTarget: number; weekCount: number; weekGap: number; weekly: number; average: number; averageGap: number
  scaled: boolean; weeks: Week[]; months: (Totals & { month: string })[]; classes: Group[]; sessions: Lesson[]; counts: Record<Issue, number>; outsideIds: number[]
}
