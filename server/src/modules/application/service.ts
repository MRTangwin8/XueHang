import { draft, date } from '../registrar/status'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import type { Application, ApplicationType, Prisma } from '../../generated/prisma/client'
import { audit } from '../../lib/audit'
import { cleanFieldValues, customFieldSchema, type CustomField } from '../../lib/educonfig'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors'
import { pageArgs, paged, pageQuery, zId } from '../../lib/http'
import { notifyStudent, notifyUser } from '../../lib/notify'
import { prisma, type Tx } from '../../lib/prisma'
import { staff, student, type Principal } from '../../plugins/auth'
import { loadApplication, office, studentInfo, visibleTo } from './access'
import { claimFiles, fileList, readFiles } from './files'

export const definition = z.object({
  academicAction: z.enum(['LEAVE','RETURN','WITHDRAW','EXCUSE']).nullish(),
  name: z.string().trim().min(1).max(100), description: z.string().trim().max(3000).nullish(), campusId: zId.nullish(),
  flow: z.enum(['ONE', 'TWO']), needFile: z.boolean().default(false), active: z.boolean().default(false),
  sort: z.number().int().min(0).max(9999).default(50),
  fields: z.array(customFieldSchema).max(50).refine(fields => new Set(fields.map(f => f.key)).size === fields.length, '自定义字段代码不能重复')
    .refine(fields => fields.every(f => f.key !== 'constructor'), '参数错误'),
})
export const submission = z.object({
  data: z.record(z.string(), z.union([z.boolean(), z.string().max(3000), z.number(), z.null()])).default({}), files: fileList.default([]),
})
export const revision = z.object({ step: z.union([z.literal(1), z.literal(2)]), version: z.number().int().positive() })
export const decision = revision.extend({
  action: z.enum(['APPROVE', 'RETURN', 'REJECT', 'DONE']), note: z.string().trim().max(3000).nullish(), files: fileList.default([]),
})
export const query = pageQuery.extend({
  q: z.string().trim().max(100).optional(), pending: z.enum(['1']).optional(),
  status: z.enum(['SUBMITTED', 'RETURNED', 'REJECTED', 'APPROVED', 'DONE', 'CANCELLED']).optional(),
})

export function snapshot(type: ApplicationType) {
  const { name, preset, description, needFile, flow } = type
  return { name, preset, description, needFile, flow, academicAction:type.academicAction, fields: JSON.parse(type.fields) as CustomField[] }
}
const frozen = (row: Application) => JSON.parse(row.typeSnapshot) as ReturnType<typeof snapshot>
const stale = () => conflict('申请已更新，请刷新后重试')

function cleanAnswers(form: ReturnType<typeof snapshot>, body: z.infer<typeof submission>) {
  if (form.needFile && !body.files.length) throw badRequest('请上传申请附件')
  for (const f of form.fields) {
    if (f.hidden) continue
    const v = body.data[f.key]
    if (f.type === 'boolean' && v != null && typeof v !== 'boolean') throw badRequest('参数错误')
    if (f.type === 'number' && typeof v === 'boolean') throw badRequest(`${f.label}必须是数字`)
    if (f.type === 'text' && typeof v === 'string' && v.trim().length > 200) throw badRequest('回答内容过长')
    if (f.type === 'date' && v && !z.iso.date().safeParse(v).success) throw badRequest(`${f.label}的日期格式应为 YYYY-MM-DD`)
  }
  const data = cleanFieldValues(form.fields, body.data)
  if (form.preset && ['ENROLLMENT_CERT', 'GRADE_CERT','CERTIFICATE'].includes(form.preset) && typeof data.copies === 'number' &&
      (!Number.isInteger(data.copies) || data.copies <= 0)) throw badRequest('份数应为正整数')
  if (form.fields.some(f => f.key === 'start' && f.type === 'date') && form.fields.some(f => f.key === 'end' && f.type === 'date') &&
      data.start && data.end && data.start > data.end) throw badRequest('结束日期不能早于开始日期')
  return JSON.stringify(data)
}

async function log(tx: Tx, row: Application, me: Principal, action: string, note?: string | null, prevData?: string) {
  await tx.applicationLog.create({ data: {
    applicationId: row.id, action, step: row.step, note: note || null, prevData,
    byStudent: me.type === 'student', byUserId: me.type === 'staff' ? me.id : null,
  } })
}

async function teacherNotice(req: FastifyRequest, row: Application) {
  if (row.approverId) await notifyUser(row.approverId, `待审批：${frozen(row).name}`, { link: `/service/applications?id=${row.id}` })
    .catch(err => req.log.warn({ err }, '申请通知发送失败'))
}

export async function submit(req: FastifyRequest, typeId: number, body: z.infer<typeof submission>) {
  const me = student(req)
  const row = await prisma.$transaction(async tx => {
    const applicant = await tx.student.findFirstOrThrow({ where: { id: me.id, deletedAt: null }, select: { campusId: true, mainTeacherId: true } })
    const type = await tx.applicationType.findFirst({ where: {
      id: typeId, deletedAt: null, active: true, OR: [{ campusId: null }, { campusId: applicant.campusId }],
    } })
    if (!type) throw notFound()
    if ((!RULES.academicEnabled && type.preset === 'CERTIFICATE') || (RULES.academicEnabled && me.status === 'GRADUATED' && type.preset !== 'CERTIFICATE')) throw notFound()
    const form = snapshot(type)
    const approverId = type.flow === 'TWO' ? applicant.mainTeacherId : null
    const created = await tx.application.create({ data: {
      studentId: me.id, typeId, campusId: applicant.campusId, typeSnapshot: JSON.stringify(form),
      approverId, step: approverId ? 1 : 2, data: cleanAnswers(form, body), files: await claimFiles(tx, me, body.files),
    } })
    await log(tx, created, me, 'SUBMIT')
    return created
  }, { isolationLevel: 'Serializable' })
  await audit(req, 'submit', 'Application', row.id)
  await teacherNotice(req, row)
  return { id: row.id }
}

/** 所有状态推进都以客户端看见的版本和步骤为条件，不能对已重交的新版本误审批。 */
async function advance(tx: Tx, me: Principal, row: Awaited<ReturnType<typeof loadApplication>>, expected: z.infer<typeof revision>, data: Prisma.ApplicationUpdateManyMutationInput) {
  const updated = await tx.application.updateMany({
    where: { id: row.id, status: row.status, ...expected, ...visibleTo(me),
      ...(me.type === 'staff' && row.step === 2 && { student: { deletedAt: null, campusId: row.student.campusId } }),
    }, data,
  })
  if (!updated.count) throw stale()
}

export async function resubmit(req: FastifyRequest, id: number, body: z.infer<typeof submission> & z.infer<typeof revision>) {
  const me = student(req)
  const row = await loadApplication(me, id)
  if ((!RULES.academicEnabled && frozen(row).preset === 'CERTIFICATE') || (RULES.academicEnabled && me.status === 'GRADUATED' && frozen(row).preset !== 'CERTIFICATE')) throw notFound()
  if (row.status !== 'RETURNED' || body.step !== row.step || body.version !== row.version) throw stale()
  const step = row.approverId ? 1 : 2
  const data = cleanAnswers(frozen(row), body)
  const prevData = JSON.stringify({ version: row.version, data: JSON.parse(row.data), files: readFiles(row.files) })
  await prisma.$transaction(async tx => {
    await advance(tx, me, row, { step: body.step, version: body.version }, {
      data, files: await claimFiles(tx, me, body.files, row.files), step, status: 'SUBMITTED',
      version: { increment: 1 }, submittedAt: new Date(), decidedAt: null,
    })
    await log(tx, { ...row, step }, me, 'RESUBMIT', null, prevData)
  })
  await audit(req, 'resubmit', 'Application', id)
  await teacherNotice(req, row)
  return { id }
}

export async function cancel(req: FastifyRequest, id: number, body: z.infer<typeof revision>) {
  const me = student(req)
  const row = await loadApplication(me, id)
  if (RULES.academicEnabled && me.status === 'GRADUATED' && frozen(row).preset !== 'CERTIFICATE') throw notFound()
  if (!['RETURNED', 'SUBMITTED'].includes(row.status)) throw stale()
  await prisma.$transaction(async tx => {
    await advance(tx, me, row, body, { status: 'CANCELLED', decidedAt: new Date() })
    await log(tx, row, me, 'CANCEL')
  })
  await audit(req, 'cancel', 'Application', id)
  return { id }
}

export async function review(req: FastifyRequest, id: number, body: z.infer<typeof decision>) {
  const me = staff(req)
  const row = await loadApplication(me, id)
  const { version, step, action, note } = body
  const done = action === 'DONE'
  if (frozen(row).preset==='CERTIFICATE' && (!RULES.academicEnabled || done)) throw forbidden()
  if (step !== row.step || version !== row.version || row.status !== (done ? 'APPROVED' : 'SUBMITTED')) throw stale()
  if (step === 1 ? me.id !== row.approverId : !office(me, row.student.campusId)) throw forbidden()
  if ((action === 'REJECT' || action === 'RETURN') && !note) throw badRequest('请填写理由')
  if (!done && body.files.length) throw badRequest('参数错误')
  const next = action === 'APPROVE' && step === 1
  const status = next ? 'SUBMITTED' : { APPROVE: 'APPROVED', RETURN: 'RETURNED', REJECT: 'REJECTED', DONE: 'DONE' }[action]
  await prisma.$transaction(async tx => {
    await advance(tx, me, row, { version, step }, done ? {
      status, doneAt: new Date(), resultNote: note || null, resultFiles: await claimFiles(tx, me, body.files, null, id),
    } : { status, step: next ? 2 : step, decidedAt: next ? null : new Date() })
    const effect = frozen(row).academicAction
    if (RULES.academicEnabled && status === 'APPROVED' && effect) {
      const data = JSON.parse(row.data), studentId = row.studentId
      const startOn = date.safeParse(data.start ?? data.date ?? data.effective).data ?? null
      const endOn = date.safeParse(data.end).data ?? null
      const reason = typeof data.reason === 'string' ? data.reason.slice(0,1000) : null
      if (effect === 'EXCUSE') await tx.excusedAbsence.create({data:{studentId,startOn,endOn,reason,applicationId:id}})
      else await draft(tx,studentId,effect,me.id,{effectiveOn:startOn,endOn,reason,applicationId:id})
    }
    await log(tx, row, me, action, note)
  })
  await audit(req, action.toLowerCase(), 'Application', id, { version, step })
  const label = next ? '担当老师已同意，待教务审批' : { APPROVE: '已同意，待办理', REJECT: '已驳回', RETURN: '请补充资料', DONE: '已办结' }[action]
  if (RULES.portalModules.includes('applications')) {
    await notifyStudent(row.studentId, `${frozen(row).name}：${label}`, { link: `/portal/applications?id=${id}` })
      .catch(err => req.log.warn({ err }, '申请通知发送失败'))
  }
  return { id }
}

export async function list(me: Principal, q: z.infer<typeof query>) {
  const pending = me.type === 'staff' && !!q.pending
  const where: Prisma.ApplicationWhereInput = { AND: [visibleTo(me, pending), {
    status: pending ? undefined : q.status,
    ...(me.type === 'staff' && q.q && { student: { OR: [{ name: { contains: q.q } }, { studentNo: { contains: q.q } }] } }),
  }] }
  const [rows, total, todo] = await Promise.all([
    prisma.application.findMany({ where, ...pageArgs(q), orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }], select: {
      id: true, typeSnapshot: true, submittedAt: true, step: true, status: true, version: true, student: studentInfo,
    } }),
    prisma.application.count({ where }), me.type === 'staff' ? prisma.application.count({ where: visibleTo(me, true) }) : 0,
  ])
  return { ...paged(rows.map(({ typeSnapshot, ...row }) => {
    const { name, preset } = JSON.parse(typeSnapshot)
    return { ...row, name, preset }
  }), total, q), todo }
}

export async function detail(me: Principal, id: number) {
  const row = await loadApplication(me, id)
  const logs = await prisma.applicationLog.findMany({ where: { applicationId: id }, orderBy: { id: 'asc' } })
  const people = await prisma.user.findMany({ where: { id: { in: logs.flatMap(l => l.byUserId ? [l.byUserId] : []) } }, select: { id: true, name: true } })
  const canOffice = me.type === 'staff' && office(me, row.student.campusId)
  const form = frozen(row)
  return {
    id, name: form.name, preset: form.preset, step: row.step, status: row.status, version: row.version, submittedAt: row.submittedAt,
    student: row.student, form, data: JSON.parse(row.data), files: readFiles(row.files), resultNote: row.resultNote, resultFiles: readFiles(row.resultFiles),
    canReview: me.type === 'staff' && !me.readOnly && row.status === 'SUBMITTED' && (row.step === 1 ? row.approverId === me.id : canOffice),
    canFinish: form.preset !== 'CERTIFICATE' && me.type === 'staff' && !me.readOnly && row.status === 'APPROVED' && canOffice,
    logs: logs.map(l => ({ id: l.id, action: l.action, step: l.step, note: l.note, createdAt: l.createdAt,
      actor: l.byStudent ? row.student.name : people.find(u => u.id === l.byUserId)?.name,
      previous: l.prevData ? JSON.parse(l.prevData) : null,
    })),
  }
}
