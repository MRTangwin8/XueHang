import ExcelJS from 'exceljs'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { DICTS,RULES } from '../../dict'
import { audit } from '../../lib/audit'
import { forbidden } from '../../lib/errors'
import { workbookBuffer } from '../../lib/excel'
import { parse,zId,zIdParam } from '../../lib/http'
import { prisma } from '../../lib/prisma'
import { invalidatePrincipal,perm,staff } from '../../plugins/auth'
import { studentFields,transaction } from '../academic/registration'
import { scope,termFor } from '../academic/shared'
import { reason,review } from '../academic-grades/service'
import { certificates } from './certificates'
import { exams } from './exams'
import { reviews } from './reviews'
import { cancel,confirm,date,day,draft,invalid,limits,person,stale,studentScope,types } from './status'

const fields=z.object({effectiveOn:date.nullish(),endOn:date.nullish(),reason:reason.nullish(),note:z.string().max(2000).nullish(),targetProgramId:zId.nullish()})
export default async function(app:FastifyInstance) {
  app.addHook('preHandler',async req=>{
    if (!RULES.academicEnabled && !req.routeOptions.url?.endsWith('/verify')) throw forbidden('学期制教务未开启')
  })
  certificates(app); reviews(app); exams(app)
  app.get('/terms',review,req=>prisma.academicTerm.findMany({where:{...scope(staff(req)),deletedAt:null,campus:{deletedAt:null}},select:{id:true,name:true,campusId:true},orderBy:{startDate:'desc'}}))
  app.get('/changes',review,async req=>{
    const me=staff(req),q=parse(z.object({type:types.optional(),status:z.enum(['DRAFT','CONFIRMED','APPLIED','CANCELLED']).optional(),termId:zId.optional(),programId:zId.optional(),studentId:zId.optional()}),req.query)
    const term=q.termId?await termFor(prisma,q.termId,me):null
    return prisma.studentStatusChange.findMany({where:{type:q.type,status:q.status,studentId:q.studentId,student:{...studentScope(me),programId:q.programId,...(term && {campusId:term.campusId})},
      ...(term && {effectiveOn:{gte:day(term.startDate,term.campus.timezone),lte:day(term.endDate,term.campus.timezone)}})},include:{student:{select:studentFields}},orderBy:{id:'desc'}})
  })
  app.get('/students/:id',review,async req=>{
    const s=await person(prisma,parse(zIdParam,req.params).id,staff(req))
    const history=await prisma.operationLog.findMany({where:{entity:'Student',entityId:String(s.id),action:{in:['statusDraft','statusConfirmed','statusApplied','statusCancelled','yearCorrection','execute','undo']}},select:{action:true,createdAt:true,detail:true},orderBy:{id:'desc'}})
    return {program:s.program?.name,year:s.academicYear,diplomaNo:s.diplomaNo,graduatedOn:s.graduatedOn,history,...await limits(prisma,s,day(s.leftAt??new Date(),s.campus.timezone))}
  })
  app.post('/changes',review,req=>transaction(async tx=>{
    const b=parse(fields.extend({studentId:zId,type:types,applicationId:zId.nullish()}),req.body),me=staff(req)
    const s=await person(tx,b.studentId,me)
    if (!b.effectiveOn || (b.type==='LEAVE' && (!b.endOn || b.endOn<b.effectiveOn))) throw invalid()
    if (b.type!=='TRANSFER') b.targetProgramId=null
    if (b.type!=='LEAVE') b.endOn=null
    if (b.applicationId && !await tx.application.count({where:{id:b.applicationId,studentId:s.id,status:{in:['APPROVED','DONE']}}})) throw forbidden()
    if (b.targetProgramId && !await tx.program.count({where:{id:b.targetProgramId,deletedAt:null,OR:[{campusId:null},{campusId:s.campusId}]}})) throw forbidden()
    if (b.reason && !(DICTS.statusChangeReasons as readonly string[]).includes(b.reason)) throw invalid()
    return draft(tx,s.id,b.type,me.id,b)
  }))
  app.post('/changes/:id',review,async req=>{
    const {id}=parse(zIdParam,req.params),me=staff(req),b=parse(fields.extend({action:z.enum(['confirm','cancel']),version:zId,acknowledged:z.boolean().optional(),cancelReason:reason.nullish()}),req.body)
    const row=await transaction(async tx=>{
      const c=await tx.studentStatusChange.findFirst({where:{id,student:studentScope(me)}})
      if (!c) throw forbidden()
      if (c.version!==b.version) throw stale()
      if (b.action==='cancel') {
        if (!b.cancelReason) throw invalid()
        return cancel(tx,c,me.id,b.cancelReason)
      }
      if (c.status!=='DRAFT') throw stale()
      const data=fields.parse(b)
      if (c.type!=='TRANSFER') data.targetProgramId=null
      if (c.type!=='LEAVE') data.endOn=null
      if (data.reason && data.reason!==c.reason && !(DICTS.statusChangeReasons as readonly string[]).includes(data.reason)) throw invalid()
      const edited=await tx.studentStatusChange.update({where:{id,version:b.version},data})
      return confirm(tx,edited,me.id,b.acknowledged)
    })
    invalidatePrincipal('student',row.studentId)
    return row
  })
  app.get('/register.xlsx',review,async(req,reply)=>{
    const wb=new ExcelJS.Workbook(),sheet=wb.addWorksheet('学籍簿')
    sheet.addRow(['学籍番号 / 学号','氏名 / 姓名','ローマ字 / 罗马字','生年月日 / 出生日期','国籍 / 国籍','学科 / 学科','学年 / 学年','入学日 / 入学日','在籍状況 / 状态','異動履歴 / 异动历史','卒業日 / 毕业日','卒業証書番号 / 毕业证书编号'])
    const rows=await prisma.student.findMany({where:studentScope(staff(req)),select:{...studentFields,nameAlt:true,birthday:true,nationality:true,enrolledAt:true,status:true,graduatedOn:true,diplomaNo:true,campus:{select:{timezone:true}},program:{select:{name:true}},statusChanges:{where:{status:'APPLIED'},orderBy:{id:'asc'},select:{type:true,effectiveOn:true,reason:true}}},orderBy:{studentNo:'asc'}})
    for (const s of rows) sheet.addRow([s.studentNo,s.name,s.nameAlt,s.birthday && day(s.birthday,s.campus.timezone),s.nationality,s.program?.name,s.academicYear,day(s.enrolledAt,s.campus.timezone),s.status,s.statusChanges.map(c=>[c.type,c.effectiveOn,c.reason].join(' / ')).join('\n'),s.graduatedOn,s.diplomaNo])
    sheet.columns.forEach((c,i)=>{ c.width=i===9?52:24; c.alignment={wrapText:true,vertical:'middle'} })
    sheet.getRow(1).font={bold:true}; sheet.views=[{state:'frozen',ySplit:1}]
    await audit(req,'export','StudentRegister',null,{count:rows.length})
    return reply.header('Cache-Control','no-store').header('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('Content-Disposition','attachment; filename=register.xlsx').send(await workbookBuffer(wb))
  })
  const manage={preHandler:perm('residence.manage')}
  app.get('/filings',manage,req=>{
    if (!RULES.residenceEnabled) throw forbidden()
    return prisma.immigrationFiling.findMany({where:{cancelled:false,student:studentScope(staff(req))},include:{student:{select:{...studentFields,campus:{select:{timezone:true}}}},change:{select:{type:true,effectiveOn:true}}},orderBy:{dueOn:'asc'}})
  })
  app.post('/filings/:id',manage,async req=>{
    if (!RULES.residenceEnabled) throw forbidden()
    const {id}=parse(zIdParam,req.params),b=parse(z.object({filedOn:date,note:z.string().max(2000).optional()}),req.body)
    if (!(await prisma.immigrationFiling.updateMany({where:{id,cancelled:false,filedOn:null,student:studentScope(staff(req))},data:b})).count) throw forbidden()
    await audit(req,'file','ImmigrationFiling',id,b)
    return {id}
  })
}
