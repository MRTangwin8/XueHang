import type { Summary } from './api'

export function entryAction({ students, entered, completed }: Pick<Summary, 'students' | 'entered' | 'completed'>, writable: boolean) {
  if (!writable || (students && completed >= students)) return 'grades.viewScores'
  return completed || entered ? 'grades.resume' : 'grades.detail.entry'
}
