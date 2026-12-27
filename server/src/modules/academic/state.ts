interface SessionState { status: string; startAt: Date; endAt?: Date; roomId: number | null }
export function legacyState(s: SessionState) {
  return s.status === 'CANCELLED' ? 'CANCELLED' : s.startAt.toISOString() + ':' + (s.roomId ?? '')
}

export function noticeState(s: SessionState) {
  const state = legacyState(s)
  return s.endAt && state !== 'CANCELLED' ? s.endAt.toISOString() + ':' + state : state
}

/** 仅对开讲科目的课次调用。手排补讲没有原定时间和教室。 */
export function marks(s: SessionState & { termSlot: string | null; plannedStartAt: Date | null; plannedRoomId: number | null }) {
  const result: string[] = []
  if (s.status === 'CANCELLED') result.push('CANCELLED')
  if (!s.termSlot) result.push('MAKEUP')
  if (s.plannedStartAt && +s.startAt !== +s.plannedStartAt) result.push('TIME')
  if ((s.plannedStartAt || s.plannedRoomId != null) && s.roomId !== s.plannedRoomId) result.push('ROOM')
  return result
}
