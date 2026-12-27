import { createHmac,randomBytes } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import type { CertificateIssue } from '../../generated/prisma/client'
import { audit } from '../../lib/audit'
import { badRequest,conflict,forbidden,notFound } from '../../lib/errors'
import { parse,zId,zIdParam } from '../../lib/http'
import { absoluteLink } from '../../lib/mail'
import { prisma,type Tx } from '../../lib/prisma'
import { reservePublicLink } from '../../lib/rateLimit'
import { startOfZonedDay } from '../../lib/time'
import { staff,student,studentOnly,type StaffPrincipal } from '../../plugins/auth'
import { transaction } from '../academic/registration'
import { reason,review } from '../academic-grades/service'
import { snapshot } from '../academic-grades/transcript'
import { birthdayDay,digest } from '../guardian/service'
import { attendance } from './exams'
import { date,day,invalid,person,serial,studentScope } from './status'

const body=z.object({studentId:zId,type:z.enum(['ENROLLMENT','GRADUATION','EXPECTED']),lang:z.enum(['zh-CN','ja','en']),expectedOn:date.nullish(),exception:reason.nullish(),applicationId:zId.nullish(),replacesId:zId.nullish()})
// salt 前缀固定签发时的密钥来源和版本；后来启用环境变量仍能重印数据库密钥签发的证书。
const key='registrar.certificate.secret.v1'
async function code(tx:Tx,salt:string,issuing=false) {
  const source=salt.split(':')[0]
  let secret=source==='env1' ? process.env.CERT_SECRET : undefined
  if (source==='db1') {
    let row=await tx.setting.findUnique({where:{key}})
    if (!row && issuing) {
      // 首次并发创建冲突由 transaction 在回滚后重跑，重新读取胜出的唯一键。
      await tx.setting.create({data:{key,value:randomBytes(32).toString('hex')}})
      row=await tx.setting.findUniqueOrThrow({where:{key}})
    }
    secret=row?.value
  }
  if (!secret) throw conflict('证明书核验密钥不可用')
  return createHmac('sha256',secret).update('certificate:'+salt).digest('base64url')
}
export async function printable(r:CertificateIssue) {
  const token=await code(prisma,r.salt)
  if (digest(token)!==r.tokenHash) throw conflict('证明书核验密钥不可用')
  const link=await absoluteLink('/verify#c='+token)
  const url=link && /^https?:\/\/[^?#]+\/verify#c=/.test(link) && URL.canParse(link) && !new URL(link).username ? link : null
  const {exception,...data}=JSON.parse(r.snapshot)
  return {id:r.id,serial:r.serial,type:r.type,lang:r.lang,issuedOn:r.issuedOn,snapshot:data,url}
}
async function eligible(tx:Tx,s:Awaited<ReturnType<typeof person>>,on:string) {
  const studentId=s.id,tz=s.campus.timezone,p=s.program!
  const data=await snapshot(tx,studentId), today=startOfZonedDay(new Date(),tz)
  const pending=await tx.courseRegistration.findMany({where:{studentId,status:'CONFIRMED',section:{classGroup:{deletedAt:null},term:{deletedAt:null,status:'ACTIVE',startDate:{lte:today},endDate:{gte:today}},grades:{none:{studentId,status:'CONFIRMED'}}}},select:{section:{select:{course:true}}}})
  const seen=new Set(data.grades.filter(g=>g.passed && !g.mark).map(g=>g.courseId)), cats=new Map(data.byCategory.map(c=>[c.category,c.credits]))
  let total=data.earned
  for (const {section:{course:c}} of pending) {
    if (seen.has(c.id)) continue
    seen.add(c.id); total+=c.credits; cats.set(c.category,(cats.get(c.category)??0)+c.credits)
  }
  const rules:{year:number;requiredCourseIds?:number[]}[]=JSON.parse(p.promotionRules ?? '[]')
  if (rules.some(r=>r.year<=p.durationYears && r.requiredCourseIds?.some(id=>!seen.has(id)))) return false
  if (p.minAttendance!=null) {
    const {rate}=await attendance(tx,studentId,tz,on,undefined,s.enrolledAt)
    if (rate==null || rate<p.minAttendance) return false
  }
  return !!data.graduation && total>=data.graduation.required && data.graduation.byCategory.every(c=>(cats.get(c.category)??0)>=c.required)
}
async function issue(tx:Tx,me:StaffPrincipal,b:z.infer<typeof body>) {
  const {studentId,type,lang,replacesId,applicationId}=b, s=await person(tx,studentId,me), tz=s.campus.timezone
  const issuedAt=new Date(), on=day(issuedAt,tz), p=s.program
  if (replacesId && !await tx.certificateIssue.count({where:{id:replacesId,studentId,type,voidedAt:{not:null}}})) throw forbidden()
  if (applicationId) {
    const a=await tx.application.findFirst({where:{id:applicationId,studentId,type:{preset:'CERTIFICATE'},status:'APPROVED',certificate:null}})
    if (!a) throw forbidden()
    const data=JSON.parse(a.data)
    if (data.kind!==type || data.lang!==lang) throw invalid()
    await tx.application.update({where:{id:a.id,status:'APPROVED'},data:{status:'DONE',doneAt:issuedAt}})
    await tx.applicationLog.create({data:{applicationId,action:'DONE',step:a.step,byUserId:me.id,byStudent:false}})
  }
  if (type==='ENROLLMENT' && !['ENROLLED','SUSPENDED'].includes(s.status)) throw invalid()
  if (type==='GRADUATION' && (s.status!=='GRADUATED' || !s.graduatedOn || !s.diplomaNo || !await tx.studentStatusChange.count({where:{studentId,status:'APPLIED',type:{in:['GRADUATE','COMPLETE']}}}))) throw invalid()
  if (type==='EXPECTED') {
    if (s.status!=='ENROLLED' || !b.expectedOn || b.expectedOn<on) throw invalid()
    if ((!p?.requirements || s.academicYear!==p.durationYears || !await eligible(tx,s,on)) && !b.exception) throw badRequest('请填写特批理由')
  }
  const data={name:lang==='en' && s.nameAlt || s.name,birthday:s.birthday && birthdayDay(s.birthday),program:lang==='en' && p?.nameEn || p?.name || '',academicYear:s.academicYear,enrolledOn:day(s.enrolledAt,tz),status:s.status,
    ...(type==='GRADUATION' && {graduatedOn:s.graduatedOn,diplomaNo:s.diplomaNo}),...(type==='EXPECTED' && {expectedOn:b.expectedOn,exception:b.exception})}
  const salt=(process.env.CERT_SECRET?'env1:':'db1:')+randomBytes(32).toString('hex'), number=await serial(tx,on)
  const tokenHash=digest(await code(tx,salt,true))
  const r=await tx.certificateIssue.create({data:{studentId,type,lang,replacesId,applicationId,issuedAt,issuedOn:on,issuedById:me.id,serial:number,salt,tokenHash,snapshot:JSON.stringify(data)}})
  await tx.operationLog.create({data:{userId:me.id,entity:'CertificateIssue',entityId:String(r.id),action:'issue',detail:JSON.stringify({studentId,number,replacesId,exception:b.exception})}})
  return r
}
export function certificates(app:FastifyInstance) {
  app.post('/verify',{bodyLimit:4096},async req=>{
    if (!RULES.academicEnabled) throw notFound()
    const release=reservePublicLink('certificate:'+req.ip)
    const input=z.object({token:z.string().min(16).max(256)}).safeParse(req.body)
    if (!input.success) throw notFound()
    const r=await prisma.certificateIssue.findUnique({where:{tokenHash:digest(input.data.token)},select:{type:true,serial:true,issuedOn:true,voidedAt:true,snapshot:true}})
    if (!r) throw notFound()
    const {name,program}=JSON.parse(r.snapshot)
    release()
    return {type:r.type,serial:r.serial,issuedOn:r.issuedOn,valid:!r.voidedAt,name:String(name).trim().split(/\s+/).map(w=>[...w][0]+'*'.repeat(Math.max(1,[...w].length-1))).join(' '),program}
  })
  app.get('/requests',review,async req=>{
    const rows=await prisma.application.findMany({where:{student:studentScope(staff(req)),status:'APPROVED',certificate:null,type:{preset:'CERTIFICATE'}},select:{id:true,studentId:true,student:{select:{name:true,studentNo:true}},data:true}})
    return rows.map(r=>({...r,data:JSON.parse(r.data)}))
  })
  app.post('/certificates',review,async(req,reply)=>{
    reply.header('Cache-Control','no-store')
    const b=parse(body,req.body)
    return printable(await transaction(tx=>issue(tx,staff(req),b)))
  })
  app.post('/certificates/:id/void',review,async req=>{
    const {id}=parse(zIdParam,req.params),me=staff(req),b=parse(z.object({reason}),req.body)
    if (!(await prisma.certificateIssue.updateMany({where:{id,student:studentScope(me),voidedAt:null},data:{voidedById:me.id,voidedAt:new Date(),voidReason:b.reason}})).count) throw forbidden()
    await audit(req,'void','CertificateIssue',id,b)
    return {id}
  })
  for (const portal of [false,true]) {
    const path=portal?'/portal/certificates':'/certificates', auth=portal?{preHandler:studentOnly}:review
    app.get(path,auth,req=>prisma.certificateIssue.findMany({where:portal?{studentId:student(req).id,voidedAt:null}:{student:studentScope(staff(req))},select:{id:true,studentId:true,student:{select:{name:true,studentNo:true}},serial:true,type:true,lang:true,issuedOn:true,voidedAt:true,replacesId:true},orderBy:{id:'desc'}}))
    app.get(path+'/:id',auth,async(req,reply)=>{
      reply.header('Cache-Control','no-store')
      const row=await prisma.certificateIssue.findFirst({where:{id:parse(zIdParam,req.params).id,voidedAt:null,...(portal?{studentId:student(req).id}:{student:studentScope(staff(req))})}})
      if (!row) throw notFound()
      return printable(row)
    })
  }
}
