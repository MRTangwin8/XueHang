import { z } from 'zod'
import { RULES } from '../../dict'
import type { Student, StudentStatusChange } from '../../generated/prisma/client'
import { badRequest, conflict, forbidden } from '../../lib/errors'
import { prisma, type Tx } from '../../lib/prisma'
import { dayjs, fmtZoned, zonedDateTime } from '../../lib/time'
import { invalidatePrincipal, type StaffPrincipal } from '../../plugins/auth'
import { active, drop, transaction } from '../academic/registration'
import { scope } from '../academic/shared'
import { revoke } from '../guardian/service'

export const types = z.enum(['LEAVE','RETURN','WITHDRAW','EXPEL','GRADUATE','COMPLETE','REPEAT','TRANSFER'])
export const date = z.iso.date()
export const stale = () => conflict('记录已变化，请刷新后重试')
export const invalid = () => badRequest('参数错误')
export const day = (d: Date, tz: string) => fmtZoned(d, 'YYYY-MM-DD', tz)
export const plus = (d: string, n: number) => dayjs.utc(d).add(n,'day').format('YYYY-MM-DD')
export const studentScope = (me: StaffPrincipal) => ({ ...scope(me), deletedAt: null, campus: { deletedAt: null } })
export async function person(tx: Tx, id: number, me?: StaffPrincipal) {
  const s = await tx.student.findFirst({ where: { id, deletedAt: null, campus: { deletedAt: null }, ...(me && scope(me)) }, include: { campus: true, program: true } })
  if (!s) throw forbidden()
  return s
}
type Person = Awaited<ReturnType<typeof person>>
export async function record(tx: Tx, userId: number, action: string, studentId: number, detail: object) {
  await tx.operationLog.create({ data: { userId, action, entity: 'Student', entityId: String(studentId), detail: JSON.stringify(detail) } })
}
export async function limits(tx: Tx, s: Person, until: string, proposed?: string) {
  const rows = await tx.studentStatusChange.findMany({ where: { studentId: s.id, status: 'APPLIED', type: { in: ['LEAVE','RETURN'] } }, orderBy: [{ effectiveOn: 'asc' }, { id: 'asc' }] })
  const days = (a: string,b: string) => Math.max(0, dayjs.utc(b).diff(dayjs.utc(a),'day'))
  let leaveDays = 0, start: string | null = null
  for (const r of rows) {
    if (!r.effectiveOn || r.effectiveOn > until) continue
    if (r.type === 'LEAVE') start = r.effectiveOn
    else if (start) { leaveDays += days(start, r.effectiveOn); start = null }
  }
  if (start || proposed) leaveDays += days((start || proposed)!, until)
  const p = s.program, from = day(s.enrolledAt,s.campus.timezone)
  const enrolledDays = Math.max(0,days(from,until) - (p?.countLeave ? 0 : leaveDays))
  const max = p?.maxYears ?? (p?.durationYears ?? 4)*2
  const exceeded = enrolledDays > days(from,dayjs.utc(from).add(max,'year').format('YYYY-MM-DD')) || leaveDays > days(from,dayjs.utc(from).add(p?.leaveYears ?? 2,'year').format('YYYY-MM-DD'))
  return { enrolledDays, leaveDays, exceeded }
}
export function compatible(s: Student, type: string) {
  if (!(s.status === 'ENROLLED' ? type !== 'RETURN' : s.status === 'SUSPENDED' && ['RETURN','WITHDRAW','EXPEL'].includes(type))) throw stale()
}
export async function draft(tx: Tx, studentId: number, type: string, userId: number, data: { effectiveOn?: string | null; endOn?: string | null; reason?: string | null; note?: string | null; targetProgramId?: number | null; applicationId?: number | null; reviewId?: number }) {
  const s = await person(tx,studentId)
  compatible(s,type)
  if (await tx.studentStatusChange.count({ where: { pendingFor: studentId } })) throw stale()
  const row = await tx.studentStatusChange.create({ data: { ...data, studentId, pendingFor: studentId, type } })
  await record(tx,userId,'statusDraft',studentId,{ changeId: row.id, type })
  return row
}
export async function serial(tx: Tx, on: string, program?: { code: string | null }) {
  const fy = Number(on.slice(0,4)) - Number(on.slice(5,7) < '04')
  if (program && !program.code) throw badRequest('请先设置学科代码')
  const key = `${program ? 'D:'+program.code : 'C'}:${fy}`
  const seq = await tx.registrarSequence.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } })
  return (program ? RULES.diplomaNoFormat : RULES.certificateNoFormat).replaceAll('{FY}',String(fy)).replaceAll('{PROGRAM}',program?.code ?? '')
    .replace(/\{SEQ:(\d)\}/g, (_,n) => String(seq.value).padStart(Number(n),'0'))
}
const mapping: Record<string,string> = { LEAVE:'SUSPENDED', RETURN:'ENROLLED', WITHDRAW:'LEFT', EXPEL:'LEFT', GRADUATE:'GRADUATED', COMPLETE:'GRADUATED' }
async function validate(tx: Tx, s: Person, c: StudentStatusChange) {
  compatible(s,c.type)
  if (['GRADUATE','COMPLETE'].includes(c.type) && !s.program?.code) throw badRequest('请先设置学科代码')
  if (!c.effectiveOn || (c.type === 'LEAVE' && (!c.endOn || c.endOn < c.effectiveOn))) throw invalid()
  if (c.type === 'TRANSFER' && (!c.targetProgramId || c.targetProgramId === s.programId || !await tx.program.count({ where: { id: c.targetProgramId, deletedAt: null, active: true, OR: [{ campusId: null }, { campusId: s.campusId }] } }))) throw invalid()
  const latest = await tx.studentStatusChange.findFirst({ where: { studentId:s.id,status:'APPLIED',id:{not:c.id} }, orderBy:{ id:'desc' } })
  if (latest?.effectiveOn && latest.effectiveOn > c.effectiveOn) throw invalid()
}
export async function applyChange(tx: Tx, c: StudentStatusChange, now: Date) {
  const studentId = c.studentId, s = await person(tx,studentId), tz = s.campus.timezone
  const on = c.effectiveOn!, userId = c.confirmedById!
  if (on > day(now,tz)) return c
  const { status, programId, academicYear, leftAt, graduatedOn, diplomaNo } = s
  const before = JSON.stringify({ status, programId, academicYear, leftAt, graduatedOn, diplomaNo, registrarVersion:s.registrarVersion })
  const claim = await tx.studentStatusChange.updateMany({ where: { id:c.id, version:c.version, status:'CONFIRMED' }, data: { status:'APPLIED', pendingFor:null, appliedAt:now, before, version:{ increment:1 } } })
  if (!claim.count) throw stale()
  await validate(tx,s,c)
  const next = mapping[c.type] ?? status, leaving = ['LEFT','GRADUATED'].includes(next)
  let number: string | undefined
  if (next === 'GRADUATED') {
    if (!s.program) throw badRequest('请先设置学科代码')
    number = await serial(tx,on,s.program)
    await tx.diplomaNumber.create({ data: { studentId, changeId:c.id, serial:number } })
  }
  await tx.student.update({ where:{ id:studentId, registrarVersion:s.registrarVersion }, data:{ status:next, registrarVersion:{ increment:1 },
    ...(c.type === 'TRANSFER' && { programId:c.targetProgramId }), ...(leaving && { leftAt:zonedDateTime(on,'00:00',tz) }),
    ...(number && { graduatedOn:on, diplomaNo:number }) } })
  const dropped: number[] = [], retained: number[] = [], retainedNames: string[] = []
  if (['SUSPENDED','LEFT'].includes(next)) {
    // 定时任务按生效时校区限定范围，选课日志保留原确认人。
    const actor: StaffPrincipal = { type:'staff', id:userId, campusId:s.campusId, campusIds:[s.campusId], dataScope:'CAMPUS', readOnly:false, perms:[], roleNames:[], name:'', identity:'' }
    const regs = await tx.courseRegistration.findMany({ where:{ studentId,status:{ in:active },section:{ term:{ campusId:s.campusId, deletedAt:null, endDate:{ gte:zonedDateTime(on,'00:00',tz) } }, classGroup:{ deletedAt:null }, course:{ deletedAt:null } } }, select:{sectionId:true,section:{select:{classGroupId:true,term:{select:{startDate:true}},course:{select:{code:true,name:true}}}}} })
    for (const {sectionId,section} of regs) {
      const first = await tx.session.findFirst({ where:{ classGroupId:section.classGroupId, kind:'CLASS', status:{ not:'CANCELLED' } },orderBy:{ startAt:'asc' } })
      if (day(first?.startAt ?? section.term.startDate,tz) <= on || await tx.courseGrade.count({ where:{ studentId,sectionId,OR:[{status:{not:'DRAFT'}},{attempts:{some:{}}}] } })) { retained.push(sectionId); retainedNames.push(`${section.course.code} ${section.course.name}`); continue }
      const alert = await drop(tx,actor,sectionId,studentId,true)
      if (alert) await tx.notification.create({ data:{ studentId:alert.studentId,title:alert.title,link:'/portal/academic/registration' } })
      dropped.push(sectionId)
    }
  }
  if (leaving) {
    for (const g of await tx.guardianContact.findMany({ where:{ studentId },select:{id:true} })) await revoke(tx,g.id)
    if (RULES.residenceEnabled && await tx.residenceInfo.count({ where:{studentId} })) await tx.immigrationFiling.create({ data:{studentId,changeId:c.id,dueOn:plus(on,14)} })
  }
  if (c.type === 'RETURN') await tx.notification.create({ data:{ studentId,title:'复学后请重新选课',link:'/portal/academic/registration' } })
  await record(tx,userId,'statusApplied',studentId,{changeId:c.id,type:c.type,dropped,retained})
  return tx.studentStatusChange.update({where:{id:c.id},data:{result:JSON.stringify({dropped,retained,retainedNames})}})
}
export async function confirm(tx: Tx, c: StudentStatusChange, userId: number, acknowledged = false) {
  const s = await person(tx,c.studentId)
  await validate(tx,s,c)
  const stats = await limits(tx,s,c.type === 'LEAVE' ? plus(c.endOn!,1) : c.effectiveOn!, c.type === 'LEAVE' ? c.effectiveOn! : undefined)
  if (['LEAVE','RETURN'].includes(c.type) && stats.exceeded && !acknowledged) throw badRequest('请确认在籍或休学年限超限', { limitExceeded: true })
  const now = new Date()
  const row = await tx.studentStatusChange.update({ where:{id:c.id,status:'DRAFT',version:c.version},data:{status:'CONFIRMED',confirmedAt:now,confirmedById:userId,version:{increment:1}} })
  await record(tx,userId,'statusConfirmed',s.id,{changeId:c.id,stats,acknowledged})
  return applyChange(tx,row,now)
}
export async function cancel(tx: Tx,c: StudentStatusChange,userId: number,reason: string,reviewId?: number) {
  if (c.status === 'CANCELLED' || (c.reviewId && c.reviewId !== reviewId)) throw stale()
  const studentId = c.studentId
  if (c.status === 'APPLIED') {
    if (await tx.studentStatusChange.count({where:{studentId,id:{gt:c.id},status:{in:['APPLIED','CONFIRMED','DRAFT']}}}) || await tx.certificateIssue.count({where:{studentId,issuedAt:{gte:c.appliedAt!}}})) throw stale()
    const {registrarVersion,...restore}=JSON.parse(c.before!)
    const current=await person(tx,studentId)
    if (current.registrarVersion!==registrarVersion+1 && (current.academicYear!==restore.academicYear || current.programId!==(c.type==='TRANSFER'?c.targetProgramId:restore.programId))) throw stale()
    await tx.student.update({where:{id:studentId},data:{...restore,registrarVersion:{increment:1}}})
    await tx.diplomaNumber.updateMany({where:{changeId:c.id},data:{status:'VOID'}})
    await tx.immigrationFiling.updateMany({where:{changeId:c.id},data:{cancelled:true}})
  }
  await record(tx,userId,'statusCancelled',studentId,{changeId:c.id,reason})
  return tx.studentStatusChange.update({where:{id:c.id,version:c.version},data:{pendingFor:null,status:'CANCELLED',cancelReason:reason,cancelledAt:new Date(),cancelledById:userId,version:{increment:1}}})
}
export async function runChanges(now = new Date()) {
  if (!RULES.academicEnabled) return 0
  const rows = await prisma.studentStatusChange.findMany({where:{status:'CONFIRMED',effectiveOn:{lte:plus(day(now,'UTC'),1)},student:{deletedAt:null}},select:{id:true,studentId:true,student:{select:{campus:{select:{timezone:true}}}},effectiveOn:true}})
  let count = 0
  const failures: unknown[] = []
  for (const r of rows) {
    if (!RULES.academicEnabled) break
    if (r.effectiveOn! > day(now,r.student.campus.timezone)) continue
    try {
      const applied = await transaction(async tx => {
        const c = await tx.studentStatusChange.findFirst({where:{id:r.id,status:'CONFIRMED'}})
        return c && await applyChange(tx,c,now)
      })
      if (applied) { invalidatePrincipal('student',r.studentId); count++ }
    } catch (e) { if (await prisma.studentStatusChange.count({where:{id:r.id,status:'CONFIRMED'}})) failures.push(e) }
  }
  if (failures.length) throw new AggregateError(failures)
  return count
}
