/**
 * 出勤口径（出勤统计、学习概况、学员预警共用）：
 *   - 某学员「应出席」某节班课（已开始、未取消）：有点名记录的一定算；没有记录的，必须现在仍在班里，并且课次在入班之后结束。
 *     插班前的课不计入；退班后（名单里已删除）没有记录的课也不计入。
 *   - 出勤次数 = 出勤 + 迟到 + 早退；请假、缺席、未点名都不算出勤。
 */
export const ATTENDED_STATUSES = new Set(['PRESENT', 'LATE', 'EARLY_LEAVE'])

export function isExpected(hasRecord: boolean, member: { joinedAt: Date } | undefined | null, sessionEnd: Date): boolean {
  return hasRecord || (!!member && sessionEnd.getTime() >= member.joinedAt.getTime())
}
