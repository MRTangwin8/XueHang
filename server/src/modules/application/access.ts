import type { Prisma } from '../../generated/prisma/client'
import { prisma } from '../../lib/prisma'
import { notFound } from '../../lib/errors'
import { campusLimit, hasPerm, inCampus, type Principal, type StaffPrincipal } from '../../plugins/auth'

/** 教务按学员当前校区授权，担当老师只看提交时确实分派给自己的申请。 */
export function visibleTo(me: Principal, pending = false): Prisma.ApplicationWhereInput {
  if (me.type === 'student') return { studentId: me.id }
  const scope = campusLimit(me)
  const conditions: Prisma.ApplicationWhereInput[] = [{ approverId: me.id, ...(pending && { step: 1 }) }]
  if (hasPerm(me, 'application.review')) {
    conditions.push({ student: { deletedAt: null, ...(scope && { campusId: { in: scope } }) }, ...(pending && { step: 2 }) })
  }
  return { student: { deletedAt: null }, ...(pending && { status: 'SUBMITTED' }), OR: conditions }
}

export function office(me: StaffPrincipal, campusId: number) {
  return hasPerm(me, 'application.review') && inCampus(me, campusId)
}

export const studentInfo = { select: { name: true, studentNo: true, campusId: true } }
export async function loadApplication(me: Principal, id: number) {
  const row = await prisma.application.findFirst({ where: { id, ...visibleTo(me) }, include: { student: studentInfo } })
  if (!row) throw notFound()
  return row
}
