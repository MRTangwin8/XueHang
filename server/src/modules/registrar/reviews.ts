import type { FastifyInstance } from 'fastify'
import { digest, stale } from '../../lib/version-guard'
import { z } from 'zod'
import type { PromotionReview } from '../../generated/prisma/client'
import { badRequest, forbidden } from '../../lib/errors'
import { parse,zId,zIdParam } from '../../lib/http'
import { prisma,type Tx } from '../../lib/prisma'
import { invalidatePrincipal,staff,type StaffPrincipal } from '../../plugins/auth'
import { transaction } from '../academic/registration'
import { scope,termFor } from '../academic/shared'
import { calculateGpa } from '../academic-grades/gpa'
import { grading,review } from '../academic-grades/service'
import { requirements,snapshot } from '../academic-grades/transcript'
import { attendance } from './exams'
import { cancel,confirm,date,day,draft,invalid,limits,person,record,studentScope } from './status'

const create=z.object({type:z.enum(['PROMOTION','GRADUATION']),programId:zId,termId:zId,year:zId.max(6),graduateOn:date.nullish(),complete:z.boolean().default(false),repeatFailed:z.boolean().default(false)})
const itemVersion=(i:{id:number;decision:string;note:string|null})=>digest([i.id,i.decision,i.note])
const batchVersion=(items:Parameters<typeof itemVersion>[0][])=>digest(items.map(itemVersion).sort())
const command=z.object({updatedAt:z.string().optional(),action:z.enum(['refresh','decide','lock','unlock','execute','undo']),acknowledged:z.boolean().default(false),
  decisions:z.array(z.object({studentId:zId,updatedAt:z.string().optional(),decision:z.enum(['PASS','FAIL','HOLD']),note:z.string().max(1000).nullish()})).min(1).optional(),reason:z.string().trim().max(1000).optional()})
async function refresh(tx:Tx,r:PromotionReview,me:StaffPrincipal) {
  const term=await termFor(tx,r.termId,me), tz=term.campus.timezone, until=day(term.endDate,tz)
  const program=await tx.program.findFirst({where:{id:r.programId,deletedAt:null,OR:[{campusId:null},{campusId:r.campusId}]}})
  if (!program) throw forbidden()
  const rules: {year:number;minCredits:number;requiredCourseIds?:number[]}[]=JSON.parse(program.promotionRules ?? '[]')
  const rule=rules.find(x=>x.year===r.year), grad=r.type==='GRADUATION', req=requirements(program.requirements), scale=await grading(tx)
  const roster=await tx.student.findMany({where:{campusId:r.campusId,programId:r.programId,academicYear:r.year,status:'ENROLLED',deletedAt:null},select:{id:true}})
  await tx.promotionReviewItem.deleteMany({where:{reviewId:r.id}})
  for (const {id:studentId} of roster) {
    const s=await person(tx,studentId,me), data=await snapshot(tx,studentId,me)
    const grades=data.grades.filter(g=>!g.term || g.term.startDate<=term.endDate)
    const {earned,gpa,byCategory,graduation}=calculateGpa(grades,scale,req,0)
    const required=grad ? [...new Set(rules.filter(x=>x.year<=r.year).flatMap(x=>x.requiredCourseIds??[]))] : rule?.requiredCourseIds ?? []
    const missing=required.filter(id=>!grades.some(g=>g.courseId===id && g.passed && !g.mark))
    const stats=await attendance(tx,studentId,tz,until,undefined,s.enrolledAt), duration=await limits(tx,s,until)
    const reasons:string[]=[]
    if (grad ? !program.requirements : !rule) reasons.push('requirements')
    if (grad ? graduation!.remaining>0 || graduation!.byCategory.some(c=>c.remaining>0) : earned<(rule?.minCredits ?? 0)) reasons.push('credits')
    if (missing.length) reasons.push('required')
    if (program.minAttendance!=null && (stats.rate==null || stats.rate<program.minAttendance)) reasons.push('attendance')
    const snap={earned,gpa,byCategory,missing,attendance:stats,...duration,version:s.registrarVersion}
    await tx.promotionReviewItem.create({data:{reviewId:r.id,studentId,snapshot:JSON.stringify(snap),recommended:!reasons.length,reasons:JSON.stringify(reasons)}})
  }
}
async function act(tx:Tx,id:number,me:StaffPrincipal,b:z.infer<typeof command>) {
  await tx.promotionReview.updateMany({where:{id},data:{year:{increment:0}}})
  const r=await tx.promotionReview.findFirst({where:{id,...scope(me),term:{deletedAt:null,campus:{deletedAt:null}}},include:{items:true,term:{include:{campus:true}}}})
  if (!r) throw forbidden()
  const {action}=b, userId=me.id, now=new Date(), today=day(now,r.term.campus.timezone)
  if (r.status !== (action==='undo'?'EXECUTED':['execute','unlock'].includes(action)?'LOCKED':'DRAFT')) throw stale()
  if (action!=='decide' && b.updatedAt) {
    // 详情不含已删除或转出范围的学生；仍须能解锁、重新统计以清理失效明细。
    const items=action==='refresh'||action==='unlock'
      ? await tx.promotionReviewItem.findMany({where:{reviewId:id,student:studentScope(me)}}) : r.items
    if (b.updatedAt!==batchVersion(items)) throw stale()
  }
  const where={id,status:r.status}
  if (action==='refresh') await refresh(tx,r,me)
  if (action==='decide' || action==='lock') {
    const count=await tx.student.count({where:{...studentScope(me),id:{in:r.items.map(i=>i.studentId)}}})
    if (count!==r.items.length) throw forbidden()
  }
  if (action==='decide' || (action==='lock' && b.decisions)) {
    if (!b.decisions) throw invalid()
    for (const d of b.decisions) {
      const item=r.items.find(i=>i.studentId===d.studentId)
      if (d.updatedAt && (!item || itemVersion(item)!==d.updatedAt)) throw stale()
      if (!(await tx.promotionReviewItem.updateMany({where:{reviewId:id,studentId:d.studentId,student:studentScope(me)},data:{decision:d.decision,note:d.note}})).count) throw forbidden()
    }
  }
  if (action==='lock' || action==='unlock') {
    if (!r.items.length && action==='lock') throw invalid()
    await tx.promotionReview.update({where,data:action==='lock'?{status:'LOCKED',lockedById:userId,lockedAt:now}:{status:'DRAFT',lockedById:null,lockedAt:null}})
  }
  if (action==='execute' || action==='undo') {
    const undo=action==='undo', grad=r.type==='GRADUATION'
    if (!undo && grad && (!r.graduateOn || r.graduateOn>today)) throw invalid()
    if (undo && !b.reason) throw badRequest('请填写理由')
    await tx.promotionReview.update({where,data:undo?{status:'LOCKED',executedAt:null,executedById:null}:{status:'EXECUTED',executedAt:now,executedById:userId}})
    for (const item of r.items) {
      const pass=item.decision==='PASS', promote=!grad && pass
      const repeat=!grad && r.repeatFailed && item.decision==='FAIL'
      if (!pass && !repeat) continue
      const studentId=item.studentId,s=await person(tx,studentId,me),snap=JSON.parse(item.snapshot)
      if (s.campusId!==r.campusId || s.programId!==r.programId) throw stale()
      if (undo) {
        if (item.appliedVersion!==s.registrarVersion || await tx.studentStatusChange.count({where:{studentId,status:{not:'CANCELLED'},createdAt:{gte:r.executedAt!},OR:[{reviewId:null},{reviewId:{not:id}}]}}) || await tx.certificateIssue.count({where:{studentId,issuedAt:{gte:r.executedAt!}}})) throw stale()
        const c=await tx.studentStatusChange.findFirst({where:{studentId,reviewId:id,status:'APPLIED'}})
        if (c) await cancel(tx,c,userId,b.reason!,id)
        if (promote) await tx.student.update({where:{id:studentId},data:{academicYear:r.year,registrarVersion:{increment:1}}})
      } else {
        if (s.status!=='ENROLLED' || s.academicYear!==r.year || s.registrarVersion!==(item.baseVersion ?? snap.version) || await tx.studentStatusChange.count({where:{pendingFor:studentId}})) throw stale()
        if (promote) {
          if (r.year>=6) throw invalid()
          if ((snap.exceeded || (await limits(tx,s,today)).exceeded) && !b.acknowledged) throw badRequest('请确认在籍或休学年限超限')
          await tx.student.update({where:{id:studentId},data:{academicYear:r.year+1,registrarVersion:{increment:1}}})
        } else {
          const type=grad?(r.complete?'COMPLETE':'GRADUATE'):'REPEAT'
          const c=await draft(tx,studentId,type,userId,{reviewId:id,effectiveOn:grad?r.graduateOn:today,reason:item.note})
          await confirm(tx,c,userId)
        }
      }
      const {registrarVersion}=await tx.student.findUniqueOrThrow({where:{id:studentId},select:{registrarVersion:true}})
      await tx.promotionReviewItem.update({where:{id:item.id},data:undo?{appliedVersion:null,baseVersion:registrarVersion}:{appliedVersion:registrarVersion}})
      await record(tx,userId,action,studentId,{reviewId:id,decision:item.decision,acknowledged:b.acknowledged})
    }
  }
  await tx.operationLog.create({data:{userId,action,entity:'PromotionReview',entityId:String(id),detail:JSON.stringify(b)}})
  return {id}
}
export function reviews(app:FastifyInstance) {
  app.get('/reviews',review,req=>prisma.promotionReview.findMany({where:{...scope(staff(req)),term:{deletedAt:null},program:{deletedAt:null}},include:{program:{select:{name:true}},term:{select:{name:true}}},orderBy:{id:'desc'}}))
  app.get('/reviews/:id',review,async req=>{
    const me=staff(req),{id}=parse(zIdParam,req.params)
    const r=await prisma.promotionReview.findFirst({where:{id,...scope(me)},include:{items:{where:{student:studentScope(me)},include:{student:{select:{name:true,studentNo:true}}}}}})
    if (!r) throw forbidden()
    return {...r,updatedAt:batchVersion(r.items),items:r.items.map(i=>({...i,updatedAt:itemVersion(i),snapshot:JSON.parse(i.snapshot),reasons:JSON.parse(i.reasons)}))}
  })
  app.post('/reviews',review,req=>transaction(async tx=>{
    const b=parse(create,req.body),me=staff(req)
    await tx.academicTerm.updateMany({where:{id:b.termId},data:{campusId:{increment:0}}})
    const term=await termFor(tx,b.termId,me)
    if (!await tx.program.count({where:{id:b.programId,deletedAt:null,OR:[{campusId:null},{campusId:term.campusId}]}})) throw forbidden()
    if (b.type==='GRADUATION' && !b.graduateOn) throw invalid()
    const row=await tx.promotionReview.create({data:{...b,campusId:term.campusId,createdById:me.id}})
    return act(tx,row.id,me,{action:'refresh',acknowledged:false})
  }))
  app.post('/reviews/:id',review,async req=>{
    const b=parse(command,req.body),{id}=parse(zIdParam,req.params)
    const result=await transaction(tx=>act(tx,id,staff(req),b))
    if (['execute','undo'].includes(b.action)) invalidatePrincipal()
    return result
  })
}
