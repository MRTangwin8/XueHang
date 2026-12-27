/** 项目根目录：node --import tsx scripts/check-exam-eligibility.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-exam-eligibility-'))
const file = join(dir, 'test.db')
Object.assign(process.env, {
  DATA_DIR: dir, DATABASE_URL: 'file:' + file.replaceAll('\\', '/'), JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'no-web'), PRISMA_HIDE_UPDATE_MESSAGE: '1',
})
const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema', '--script'], {
  cwd: server, encoding: 'utf8', windowsHide: true,
})
const sqlite = new (require('better-sqlite3'))(file)
try { sqlite.exec(sql) } finally { sqlite.close() }
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const { RULES } = await import('../server/src/dict.ts')
const { day,plus,runChanges } = await import('../server/src/modules/registrar/status.ts')
const app = await buildApp({ jobs: false })
let checks = 0
async function request(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const res = await app.inject({ method, url: '/api/' + path, payload, headers: token ? { authorization: 'Bearer ' + token } : {} })
  assert.equal(res.statusCode, expected, `${method} ${path}: ${res.statusCode} ${res.body.slice(0, 350)}`)
  checks++
  return res.json()
}
async function staff(name: string, campusId: number, perms: string[], readOnly = false) {
  const role = await db.role.create({ data: { name, dataScope: 'CAMPUS', readOnly, permissions: { create: perms.map(code => ({ code })) } } })
  const u = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
}
try {
  const { id: campusId } = await db.campus.create({ data: { name: 'East', code: 'E', timezone: 'Asia/Shanghai' } })
  const west = await db.campus.create({ data: { name: 'West', code: 'W' } })
  await app.ready()
  const manager=await staff('Office',campusId,['*']), outside=await staff('Outside',west.id,['academic.grade'])
  const teacher=await staff('Teacher',campusId,['gradebook.own'])
  const now=new Date(),today=day(now,'Asia/Shanghai'),at=(n:number)=>new Date(plus(today,n)+'T04:00:00Z')
  const program=await db.program.create({data:{name:'Engineering',campusId,code:'ENG',requirements:JSON.stringify({totalCredits:2,byCategory:[]}),promotionRules:JSON.stringify([{year:4,minCredits:2}])}})
  const programId=program.id
  async function learner(name:string,year=4){
    const s=await db.student.create({data:{name,studentNo:name,campusId,programId,academicYear:year,birthday:new Date('2001-05-06'),enrolledAt:at(-500),email:'private@example.org'}})
    return {...s,token:signToken(app,'student',s.id,null)}
  }
  const a=await learner('Zhao Wei'),studentId=a.id,b=await learner('B',2)
  const term=await db.academicTerm.create({data:{name:'Spring',campusId,status:'ACTIVE',startDate:at(-60),endDate:at(30),regStart:at(-20),regEnd:at(15)}}),termId=term.id
  async function section(name:string){
    const {id:courseId}=await db.academicCourse.create({data:{name,code:name,credits:2,category:'必修',campusId}})
    const {id:classGroupId}=await db.classGroup.create({data:{name,campusId,teacherId:teacher.id}})
    const s=await db.academicSection.create({data:{termId,courseId,classGroupId,seatsTaken:1,capacity:1}})
    await db.courseRegistration.create({data:{studentId,sectionId:s.id,termId,status:'CONFIRMED'}})
    await db.classGroupStudent.create({data:{studentId,classGroupId,joinedAt:at(-40)}})
    await db.classMembership.create({data:{studentId,classGroupId,startAt:at(-40)}})
    return s
  }
  async function lesson(classGroupId:number,n:number,status?:string){
    const startAt=at(n)
    return db.session.create({data:{campusId,classGroupId,kind:'CLASS',title:'Test',startAt,endAt:new Date(+startAt+3600000),...(status&&{attendances:{create:{studentId,status}}})}})
  }
  const get=(path:string,token=manager.token,expected=200)=>request(token,'GET','registrar/'+path,undefined,expected)
  const post=(path:string,data:object,expected=200,token=manager.token)=>request(token,'POST','registrar/'+path,data,expected)
  const current=()=>db.student.findUniqueOrThrow({where:{id:studentId}})
  const s=await section('Math'),sectionId=s.id,path='exams/'+sectionId,book='academic-grades/sections/'+sectionId
  await get(path,manager.token,403);RULES.academicEnabled=true
  await get(path,outside.token,403)
  const present=await lesson(s.classGroupId,-6,'PRESENT')
  await lesson(s.classGroupId,-5,'LATE');await lesson(s.classGroupId,-4,'LEAVE');await lesson(s.classGroupId,-3,'ABSENT');await lesson(s.classGroupId,-2)
  await lesson(s.classGroupId,-50,'ABSENT')
  const cancelled=await lesson(s.classGroupId,-1,'ABSENT');await db.session.update({where:{id:cancelled.id},data:{status:'CANCELLED'}})
  const excuse={studentId,sectionId,startOn:plus(today,-3),endOn:plus(today,-3),reason:'忌引'}
  const draft=await post('excuses',excuse)
  assert.equal((await get(path,teacher.token)).rows[0].rate,50)
  await post('excuses',{...excuse,id:draft.id,confirm:true})
  const stats=async()=>(await get(path)).rows[0]
  const a1=await stats()
  assert.deepEqual([a1.attended,a1.total,a1.excused,a1.missing,a1.rate,a1.eligible],[2,3,1,1,66.67,true])
  RULES.examLateRule=1;assert.equal((await stats()).rate,33.33);RULES.examLateRule=0
  await post(path,{action:'save',examRate:80,allowResit:true});assert.equal((await stats()).eligible,false)
  await post(path,{action:'override',studentId,override:true},400)
  await post(path,{action:'override',studentId,override:true,reason:'approved'})
  assert.equal((await stats()).eligible,true)
  await post(path,{action:'override',studentId,override:null})
  assert.equal((await get('portal/exams',a.token)).rows[0].eligible,null)
  await post(path,{action:'lock'},403,teacher.token);await post(path,{action:'lock'})
  await db.attendance.update({where:{sessionId_studentId:{studentId,sessionId:present.id}},data:{status:'ABSENT'}})
  assert.equal((await stats()).rate,66.67);assert.equal((await get('portal/exams',a.token)).rows[0].eligible,false)
  await post(path,{action:'save',examRate:0},409)
  const frozen=()=>db.examEligibility.findUniqueOrThrow({where:{sectionId_studentId:{sectionId,studentId}}})
  const before=await frozen()
  await post(path,{action:'save',examRate:0,allowResit:false},409)
  for(const allowResit of [false,true]) {
    await post(path,{action:'save',allowResit})
    const settings=await get(path)
    assert.ok(settings.lockedAt);assert.equal(settings.allowResit,allowResit);assert.equal(settings.examRate,80)
    assert.deepEqual(await frozen(),before)
  }
  const generate=()=>request(teacher.token,'POST',book+'/generate',{})
  const grade=()=>db.courseGrade.findUniqueOrThrow({where:{studentId_sectionId:{studentId,sectionId}}})
  const approve=async()=>{await request(teacher.token,'POST',book+'/submit',{});await request(manager.token,'POST',book+'/confirm',{})}
  await generate();assert.equal((await grade()).mark,'NE');await approve()
  const id=(await grade()).id,attempt='attempts/'+id
  await post(attempt,{type:'RESIT',score:88},400)
  const grades=()=>request(a.token,'GET','academic-grades/portal/grades')
  assert.equal((await grades()).gpa,null);assert.equal((await grades()).earned,0)
  await post(path,{action:'unlock'});assert.equal((await stats()).rate,33.33)
  await post(path,{action:'save',examRate:0,allowResit:true});await post(path,{action:'lock'})
  assert.equal((await stats()).eligible,true)
  const edit=(data:object)=>request(manager.token,'PUT','academic-grades/grades/'+id,{...data,reason:'review'})
  for(const mark of ['W','INC']){await edit({mark});assert.equal((await grades()).gpa,null);assert.equal((await grades()).earned,0)}
  await edit({score:31})
  const issued=await request(manager.token,'POST','academic-grades/issues',{studentId,lang:'ja'})
  const original=await db.transcriptIssue.findUniqueOrThrow({where:{id:issued.id}})
  await post(attempt,{type:'RESIT',score:99});assert.equal((await grade()).score,60);assert.equal((await grade()).status,'DRAFT')
  await generate();assert.equal((await grade()).score,60)
  await approve();assert.equal((await grades()).earned,2)
  const saved=await db.courseGradeAttempt.findMany({where:{gradeId:id},orderBy:{id:'asc'}})
  assert.deepEqual(saved.map(r=>[r.type,r.score]),[['ORIGINAL',31],['RESIT',60]])
  await post(attempt,{type:'RESIT',score:99},400)
  await request(manager.token,'PUT','academic-grades/settings',{includeFailed:true,retake:'latest',scale:[{letter:'P',min:72,pass:true},{letter:'F',min:0,pass:false}]})
  const history=async()=>(await get('portal/exams',a.token)).rows[0].attempts
  await edit({score:44})
  assert.deepEqual((await history()).at(-1),{type:'RESIT',score:44,letter:'F',mark:null})
  await post(attempt,{type:'RESIT',score:97});await approve();assert.equal((await grade()).score,72)
  await edit({mark:'INC'})
  assert.deepEqual((await history()).at(-1),{type:'RESIT',score:null,letter:null,mark:'INC'})
  await post(attempt,{type:'MAKEUP',score:96})
  await request(teacher.token,'PUT','academic-grades/grades/'+id,{mark:'W'})
  await approve()
  assert.deepEqual((await history()).at(-1),{type:'MAKEUP',score:null,letter:null,mark:'W'})
  await edit({score:96});assert.equal((await grade()).score,96)
  assert.equal((await history())[0].score,31)
  assert.equal((await db.transcriptIssue.findUniqueOrThrow({where:{id:issued.id}})).snapshot,original.snapshot)
  assert.equal((await get('portal/exams',a.token)).rows[0].attempts.at(-1).score,96)
  assert.deepEqual((await get('portal/exams',b.token)).rows,[])
  console.log('PASS exam eligibility',checks)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
