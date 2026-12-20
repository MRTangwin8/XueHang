import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { DICTS, RULES } from '../../dict'
import { audit } from '../../lib/audit'
import { badRequest, forbidden } from '../../lib/errors'
import { parse, zId, zIdParam } from '../../lib/http'
import { prisma, type Tx } from '../../lib/prisma'
import { zonedDateTime } from '../../lib/time'
import { staff, staffOnly, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import { transaction } from '../academic/registration'
import { change, grading, mark, reason, review, sections } from '../academic-grades/service'
import { date, day, invalid, person, plus, stale, studentScope } from './status'

/** 只统计入班后的实际课次；无点名时不推定为缺席。 */
export async function attendance(tx: Tx, studentId: number, tz: string, until: string, sectionId?: number, from?: Date) {
  const links = await tx.classGroupStudent.findMany({where:{studentId,classGroup:{deletedAt:null,section:{is:{id:sectionId}}}},select:{joinedAt:true,classGroupId:true,classGroup:{select:{section:{select:{id:true}}}}}})
  const groups = new Map(links.map(l => [l.classGroupId,l]))
  const excuses = await tx.excusedAbsence.findMany({where:{studentId,status:'CONFIRMED',startOn:{lte:until}}})
  const rows = await tx.session.findMany({where:{kind:'CLASS',classGroupId:{in:[...groups.keys()]},status:{not:'CANCELLED'},startAt:{gte:from,lt:zonedDateTime(plus(until,1),'00:00',tz),lte:new Date()}},select:{classGroupId:true,startAt:true,attendances:{where:{studentId},select:{status:true}}}})
  let total=0, attended=0, late=0, missing=0, excused=0
  for (const row of rows) {
    const link=groups.get(row.classGroupId!)!, on=day(row.startAt,tz)
    if (row.startAt < link.joinedAt) continue
    if (excuses.some(e => (!e.sectionId || e.sectionId === link.classGroup.section?.id) && e.startOn! <= on && e.endOn! >= on)) { excused++; continue }
    const status=row.attendances[0]?.status
    if (!status) { missing++; continue }
    total++
    if (['LATE','EARLY_LEAVE'].includes(status)) late++
    if (['PRESENT','LATE','EARLY_LEAVE'].includes(status)) attended++
  }
  if (RULES.examLateRule) attended -= Math.floor(late/RULES.examLateRule)
  return { total,attended,late,missing,excused,rate:total ? Math.round(attended*10000/total)/100 : null }
}
async function exam(tx:Tx,me:StaffPrincipal,id:number,asOf?:string) {
  if (!(await sections(tx,me,id)).length) throw forbidden()
  const s=await tx.academicSection.findUniqueOrThrow({where:{id},include:{term:{include:{campus:true}},eligibility:true}})
  const tz=s.term.campus.timezone, until=asOf ?? day(new Date(),tz), threshold=s.examRate ?? RULES.examEligibilityRate
  const regs=await tx.courseRegistration.findMany({where:{sectionId:id,status:'CONFIRMED',student:{deletedAt:null,campusId:s.term.campusId}},select:{student:{select:{id:true,name:true,studentNo:true}}}})
  const rows=[]
  for (const {student} of regs) {
    const e=s.eligibility.find(r => r.studentId===student.id)
    const a = s.examLockedAt ? (e?.snapshot ? JSON.parse(e.snapshot) : null) : await attendance(tx,student.id,tz,until,id)
    rows.push({student,...a,override:e?.override,reason:e?.reason,eligible:s.examLockedAt ? e?.eligible ?? null : e?.override ?? (threshold===0 || (a.rate!=null && a.rate>=threshold))})
  }
  return {rows,threshold:rows[0]?.threshold ?? threshold,examRate:s.examRate,allowResit:s.allowResit,lockedAt:s.examLockedAt,until:rows[0]?.until ?? until}
}
const settings=z.object({action:z.enum(['save','lock','unlock','override']),asOf:date.optional(),examRate:z.number().min(0).max(100).nullish(),allowResit:z.boolean().optional(),studentId:zId.optional(),override:z.boolean().nullish(),reason:reason.optional()})
const excuse=z.object({id:zId.optional(),studentId:zId,sectionId:zId.nullish(),startOn:date,endOn:date,reason,confirm:z.boolean().default(false)})
const attempt=z.object({type:z.enum(['MAKEUP','RESIT']),score:z.number().min(0).max(100),applicationId:zId.nullish(),note:z.string().max(1000).optional()})
export function exams(app:FastifyInstance) {
  app.get('/exams/:id',{preHandler:staffOnly},req => exam(prisma,staff(req),parse(zIdParam,req.params).id,parse(z.object({asOf:date.optional()}),req.query).asOf))
  app.post('/exams/:id',review,async req => {
    const {id}=parse(zIdParam,req.params), b=parse(settings,req.body), me=staff(req)
    await transaction(async tx => {
      const r=await exam(tx,me,id,b.asOf)
      if (r.lockedAt && b.action==='save') {
        if (b.allowResit===undefined || b.examRate!==undefined) throw stale()
        await tx.academicSection.update({where:{id,examLockedAt:r.lockedAt},data:{allowResit:b.allowResit}})
        return
      }
      if (!!r.lockedAt !== (b.action==='unlock')) throw stale()
      if (b.action==='save') await tx.academicSection.update({where:{id},data:{examRate:b.examRate,allowResit:b.allowResit}})
      if (b.action==='override') {
        const studentId=b.studentId
        if (!studentId || !r.rows.some(x => x.student.id===studentId)) throw forbidden()
        if (b.override!=null && !b.reason) throw badRequest('请填写理由')
        const data={override:b.override ?? null,reason:b.reason ?? null}
        await tx.examEligibility.upsert({where:{sectionId_studentId:{sectionId:id,studentId}},create:{sectionId:id,studentId,...data},update:data})
      }
      if (b.action==='lock') {
        await tx.academicSection.update({where:{id,examLockedAt:null},data:{examLockedAt:new Date(),examLockedById:me.id}})
        for (const {student,...stats} of r.rows) {
          const key={sectionId:id,studentId:student.id}, data={eligible:stats.eligible,snapshot:JSON.stringify({...stats,until:r.until,threshold:r.threshold})}
          await tx.examEligibility.upsert({where:{sectionId_studentId:key},create:{...key,...data},update:data})
        }
      }
      if (b.action==='unlock') {
        await tx.academicSection.update({where:{id},data:{examLockedAt:null,examLockedById:null}})
        await tx.examEligibility.updateMany({where:{sectionId:id},data:{snapshot:null,eligible:null}})
      }
    })
    await audit(req,b.action,'ExamEligibility',id,b)
    return {ok:true}
  })
  app.get('/excuses',review,req => prisma.excusedAbsence.findMany({where:{student:studentScope(staff(req))},include:{student:{select:{name:true,studentNo:true}},section:{select:{course:{select:{name:true}}}}},orderBy:{id:'desc'}}))
  app.post('/excuses',review,async req => {
    const {id,confirm,...b}=parse(excuse,req.body), me=staff(req)
    if (b.endOn<b.startOn || !(DICTS.excusedReasons as readonly string[]).includes(b.reason)) throw invalid()
    const row=await transaction(async tx => {
      const s=await person(tx,b.studentId,me)
      if (b.sectionId && !await tx.courseRegistration.count({where:{studentId:s.id,status:'CONFIRMED',sectionId:b.sectionId,section:{term:{campusId:s.campusId,deletedAt:null}}}})) throw forbidden()
      const data={...b,...(confirm && {status:'CONFIRMED',confirmedAt:new Date(),confirmedById:me.id})}
      return id ? tx.excusedAbsence.update({where:{id,studentId:s.id,status:'DRAFT'},data}) : tx.excusedAbsence.create({data})
    })
    await audit(req,confirm?'confirm':'draft','ExcusedAbsence',row.id)
    return row
  })
  app.post('/attempts/:id',review,async req => {
    const {id}=parse(zIdParam,req.params), b=parse(attempt,req.body),me=staff(req)
    const result=await transaction(async tx => {
      const g=await tx.courseGrade.findFirst({where:{id,kind:'GRADE',student:studentScope(me)},include:{section:true}})
      if (!g?.section || !await tx.courseRegistration.count({where:{studentId:g.studentId,sectionId:g.section.id,status:'CONFIRMED'}}) || !(await sections(tx,me,g.section.id)).length) throw forbidden()
      if (g.section.examLockedAt && await tx.examEligibility.count({where:{studentId:g.studentId,sectionId:g.section.id,eligible:false}})) throw invalid()
      if (g.status!=='CONFIRMED' || g.mark==='NE' || g.mark==='W' || (b.type==='RESIT' && (g.passed || g.mark || !g.section.allowResit))) throw invalid()
      if (b.applicationId && !await tx.application.count({where:{id:b.applicationId,studentId:g.studentId,status:{in:['APPROVED','DONE']}}})) throw forbidden()
      const {scale}=await grading(tx), lowest=scale.filter(s => s.pass).at(-1)!
      const score=b.type==='RESIT' ? Math.min(b.score,lowest.min) : b.score, values=mark(scale,score)
      if (!await tx.courseGradeAttempt.count({where:{gradeId:id}})) await tx.courseGradeAttempt.create({data:{gradeId:id,type:'ORIGINAL',score:g.score,letter:g.letter,mark:g.mark,byUserId:g.confirmedById ?? me.id}})
      await tx.courseGradeAttempt.create({data:{...b,gradeId:id,score,rawScore:b.score,letter:values.letter,byUserId:me.id}})
      const {section,...grade}=g
      return change(tx,me,grade,b.type,{...values,mark:null,status:'DRAFT',submittedAt:null,submittedById:null,confirmedAt:null,confirmedById:null},b.note)
    })
    await audit(req,b.type,'CourseGrade',id,b)
    return result
  })
  app.get('/portal/exams',{preHandler:studentOnly},async req => {
    const studentId=student(req).id
    const registrations=await prisma.courseRegistration.findMany({where:{studentId,status:'CONFIRMED',section:{term:{deletedAt:null},classGroup:{deletedAt:null}}},select:{section:{select:{id:true,course:{select:{name:true}},term:{select:{name:true}},examLockedAt:true,eligibility:{where:{studentId},select:{eligible:true}},grades:{where:{studentId,status:'CONFIRMED'},select:{mark:true,attempts:{select:{type:true,score:true,letter:true,mark:true},orderBy:{id:'asc'}}}}}}}})
    return {rows:registrations.map(({section:s})=>({name:s.course.name,term:s.term.name,eligible:s.examLockedAt ? s.eligibility[0]?.eligible ?? null : null,attempts:s.grades[0]?.attempts ?? []})),
      excuses:await prisma.excusedAbsence.findMany({where:{studentId,status:'CONFIRMED'},select:{startOn:true,endOn:true,reason:true,section:{select:{course:{select:{name:true}}}}}})}
  })
}
