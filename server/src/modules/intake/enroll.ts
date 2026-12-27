import { joinClass } from '../../lib/membership'
import { withLock } from '../../lib/lock'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import { customerVersion, lockCustomer } from '../crm/customerLock'
import { startOfZonedDay, zonedDateTime } from '../../lib/time'
import { prisma } from '../../lib/prisma'
import { cleanCustomFields } from '../../lib/educonfig'
import { generatePassword, hashPassword } from '../../lib/password'
import { conflict, forbidden, notFound } from '../../lib/errors'
import { parse } from './parse'
import { zId } from '../../lib/http'
import { hasPerm, inCampus, perm, staff } from '../../plugins/auth'
import { assertCanView, loadStudentOr404, nextStudentNo, profileData, replaceExamsAndAdmissions, studentSchema, validateStudentInput } from '../students/service'
import { campuses, chainRoot, checkChain, date, event, load, lock, validateSource, version } from './service'

const profileDate = (d: Date | null) => d && zonedDateTime(d.toISOString().slice(0, 10), '00:00')

export function enrollment(app: FastifyInstance) {
  const guard = { preHandler: perm('intake.manage') }

  app.get('/classes', guard, async (req) => prisma.classGroup.findMany({ where: { ...campuses(staff(req)), deletedAt: null, status: 'ACTIVE', section: null }, select: { id: true, name: true, campusId: true } }))

  app.get('/student/:id', async (req) => {
    const me = staff(req), studentId = parse(zId, (req.params as {
      id: string
    }).id)
    const student = await loadStudentOr404(studentId)
    assertCanView(me, student)
    if (!inCampus(me, student.campusId)) return { term: null }
    return await prisma.applicant.findFirst({
      where: { studentId, deletedAt: null, ...campuses(me) }, select: {
        term: { select: { name: true } }, submittedAt: true, issuedAt: true, expiresAt: true, coeResult: true, arrivedAt: true,
        events: { where: { after: { not: null } }, select: { createdAt: true, after: true }, orderBy: { id: 'desc' } }
      }
    }) ?? { term: null }
  })

  app.post('/applicants/:id/enroll', guard, async (req) => {
    const me = staff(req)
    if (!hasPerm(me, 'student.enroll'))
      throw forbidden()
    const a = await load(req)
    const b = parse(z.object({
      version, student: z.record(z.string(), z.unknown()).default({}), classGroupId: zId.nullish(), expiresAt: date.nullish(), cardLast4: z.string().regex(/^[A-Za-z0-9]{4}$/).nullish()
    }), req.body)
    if (a.status !== 'ARRIVED' || a.studentId || a.version !== b.version)
      throw conflict('不允许此状态变更')
    const input = parse(studentSchema, {
      name: a.nativeName || a.name, gender: a.gender, birthday: profileDate(a.birthday), nationality: a.nationality, email: a.email, phone: a.phone,
      enrollTerm: a.term.name, organizationId: a.organizationId, channelId: a.channelId, education: a.education, graduatedSchool: a.graduatedSchool, graduatedAt: profileDate(a.graduatedAt), languageSchool: a.languageSchool,
      ...b.student, nameAlt: a.name, campusId: a.campusId, arrivedAt: profileDate(a.arrivedAt), salesId: a.ownerId
    })
    const { exams, admissions } = await validateStudentInput(input)
    await validateSource(a.campusId, input)
    for (const teacher of [input.mainTeacherId, input.contractTeacherId]) {
      if (teacher)
        await validateSource(a.campusId, { ownerId: teacher })
    }
    const profile = profileData(input, cleanCustomFields(input.customFields))
    const initialPassword = generatePassword(), portalPasswordHash = await hashPassword(initialPassword)
    const root = await chainRoot(a)
    for (let retry = 0;; retry++)
      try {
        const customer = a.customerId ? await customerVersion(a.customerId, a.campusId) : null
        const customerConflict = customer?.studentId != null
        return await withLock('schedule', async (tx) => {
          if (customer && !customerConflict) await lockCustomer(tx, customer)
          await checkChain(tx, a, root)
          await lock(tx, a, b.version, { status: 'ENROLLED' })
          const studentNo = await nextStudentNo(tx)
          const { id } = await tx.student.create({ data: { ...profile, studentNo, portalPasswordHash } })
          await replaceExamsAndAdmissions(tx, id, exams, admissions)
          await tx.applicant.update({ where: { id: a.id }, data: { studentId: id } })
          if (RULES.residenceEnabled) {
            const info = { status: '留学', expiresAt: b.expiresAt ?? null, cardLast4: b.cardLast4 ?? null, updatedById: me.id }
            await tx.residenceInfo.create({ data: { studentId: id, ...info } })
            await tx.residenceLog.create({ data: { studentId: id, actorId: me.id, after: JSON.stringify(info) } })
          }
          if (customer && !customerConflict)
            await tx.customer.update({ where: { id: customer.id }, data: { studentId: id, status: 'SIGNED' } })
          if (b.classGroupId) {
            const group = await tx.classGroup.findFirst({ where: { id: b.classGroupId, campusId: a.campusId, section: null, deletedAt: null, status: 'ACTIVE' },
              select: { campus: { select: { timezone: true } } } })
            if (!group) throw notFound()
            await joinClass(tx, { classGroupId: b.classGroupId, studentIds: [id], source: 'INTAKE', by: me.id, at: startOfZonedDay(new Date(), group.campus.timezone) })
          }
          await event(tx, req, a.id, 'ENROLL', ['studentId'], a.status, 'ENROLLED')
          await tx.operationLog.create({ data: { action: 'create', entity: 'Student', entityId: String(id), userId: me.id, ip: req.ip } })
          return { id, studentNo, initialPassword, customerConflict }
        })
      }
      catch (e) {
        if (retry >= 2 || (e as {
          code?: string
        }).code !== 'P2002')
          throw e
      }
  })
}
