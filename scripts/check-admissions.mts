/** 项目根目录：node --import tsx scripts/check-admissions.mts。使用进程内请求和空白临时 SQLite。 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/)
const dir = mkdtempSync(join(tmpdir(), 'xh-admissions-'))
const file = join(dir, 'test.db')
Object.assign(process.env, { DATA_DIR: dir, DATABASE_URL: 'file:' + file.replaceAll('\\', '/'), JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'no-web'), PRISMA_HIDE_UPDATE_MESSAGE: '1' })
const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema', '--script'], {
  cwd: server, encoding: 'utf8', windowsHide: true,
})
const sqlite = new (require('better-sqlite3'))(file)
try { sqlite.exec(sql) } finally { sqlite.close() }
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const app = await buildApp({ jobs: false })
let checks = 0
async function send(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const url = '/api/' + path
  const res = await app.inject({ method, url, payload, headers: { authorization: 'Bearer ' + token } })
  assert.equal(res.statusCode, expected, `${method} ${url}: ${res.statusCode} ${res.body.slice(0, 350)}`)
  checks++
  return res.json()
}
try {
  const { id: campusId } = await db.campus.create({ data: { name: 'East', code: 'E' } })
  async function staff(name: string, campusId: number, codes: string[]) {
    const role = await db.role.create({ data: { name, readOnly: name === 'reader', dataScope: name === 'admin' ? 'ALL' : 'CAMPUS', permissions: { create: codes.map(code => ({ code })) } } })
    const u = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
    return signToken(app, 'staff', u.id, u.passwordHash)
  }
  const west = await db.campus.create({ data: { code: 'W', name: 'West' } })
  const { RULES } = await import('../server/src/dict.ts')
  const admin = await staff('admin', campusId, ['student.all','document.manage','interview.manage'])
  const manager = await staff('manager', campusId, ['student.all'])
  const teacher = await staff('teacher', campusId, ['teacher.students','document.review'])
  const peer = await staff('peer',campusId,['teacher.students'])
  const reader = await staff('reader',campusId,['student.all'])
  const sales = await staff('sales',campusId,['crm.customer.view'])
  const {id:teacherId} = await db.user.findUniqueOrThrow({where:{staffNo:'teacher'}})
  const {id:studentId} = await db.student.create({data:{name:'A',studentNo:'A',campusId,mainTeacherId:teacherId}})
  const b = await db.student.create({data:{name:'B',studentNo:'B',campusId:west.id}})
  const mine = signToken(app,'student',studentId,null), other = signToken(app,'student',b.id,null)
  const guides = 'admissions/guides', add = guides+'/0', path = 'admissions/students/'+studentId
  const overview = 'admissions/overview', portal = 'admissions/portal/targets'
  const guide = {university:'國學院大學',faculty:'文学部',department:'',round:'A',year:2028,conditions:'EJU',
    opens:'2027-10-01',deadline:'2027-10-20',exam:'2027-11-04',interview:null,result:'2027-11-30',
    archived:false,url:'https://example.org/guide',version:0,materials:['ID','Photo']}
  await send(manager,'PUT',add,guide,403)
  await send(teacher,'PUT',add,guide,403)
  await send(sales,'GET',guides,undefined,403)
  await send(mine,'GET',overview,undefined,403)
  for(const invalid of [{url:'javascript:alert(1)'},{deadline:'2027-02-30'},{deadline:'2027-09-01'},{result:'2027-11-01'},{materials:['ID','ID']}])
    await send(admin,'PUT',add,{...guide,...invalid},400)
  const {id:guideId} = await send(admin,'PUT',add,guide)
  const update = guides+'/'+guideId
  await send(admin,'PUT',add,guide,409)
  assert.equal((await send(teacher,'GET',guides+'?q='+encodeURIComponent('国学院大学')))[0].id,guideId)
  assert.deepEqual(await send(manager,'GET',guides+'?year=2029'),[])
  const target = {guideId,guideVersion:1,version:0,status:'PREPARING',tier:'REACH',completed:['ID'],internal:'staff-secret',feedback:'public'}
  for(const token of [sales,peer,reader,mine]) await send(token,'PUT',path,target,403)
  for(const token of [manager,teacher]) {
    assert.deepEqual((await send(token,'GET',overview)).map((s:any)=>s.id),[studentId])
    await send(token,'GET','admissions/students/'+b.id,undefined,403)
    await send(token,'PUT','admissions/students/'+b.id,target,403)
  }
  assert.deepEqual(await send(peer,'GET',overview),[])
  for(const invalid of [{tier:'OTHER'},{completed:['secret']},{completed:['ID','ID']},{status:'UNKNOWN'}])
    await send(teacher,'PUT',path,{...target,...invalid},400)
  await send(teacher,'PUT',path,target)
  await send(teacher,'PUT',path,target,409)
  assert.equal((await send(admin,'GET',guides))[0].used,true)
  await send(admin,'PUT',update,{...guide,version:1,year:2029},409)
  const [visible] = await send(mine,'GET',portal)
  assert.equal(visible.feedback,'public'); assert.ok(!('internal' in visible)); assert.deepEqual(visible.completed,['ID'])
  assert.deepEqual(await send(other,'GET',portal),[])
  await db.studentExam.create({data:{studentId,examType:'EJU',scores:'{"math":170}'}})
  await db.interviewRecord.create({data:{studentId,teacherId,kind:'EXAM',heldAt:new Date(),guidance:'review'}})
  const doc = {studentId,title:'essay',fileName:'secret',fileUrl:'secret',lockAt:new Date(),dueAt:new Date()}
  await db.documentRequest.create({data:doc})
  await db.documentRequest.create({data:{...doc,assignedTeacherId:teacherId}})
  const profile = await send(teacher,'GET',path)
  assert.equal(profile.exams[0].scores,'{"math":170}'); assert.equal(profile.targets[0].internal,target.internal)
  assert.deepEqual(profile.interviewRecords,[]); assert.equal(profile.documents.length,1); assert.ok(!('fileUrl' in profile.documents[0]))
  assert.deepEqual((await send(manager,'GET',path)).documents,[])
  const full = await send(admin,'GET',path)
  assert.equal(full.interviewRecords[0].guidance,'review'); assert.equal(full.documents.length,2)
  const archived = {...guide,version:1,archived:true,materials:['Photo']}
  await send(admin,'PUT',update,archived)
  await send(peer,'PUT',path,target,403)
  await send(admin,'PUT',update,archived,409)
  await send(admin,'PUT','admissions/students/'+b.id,{...target,guideVersion:2,completed:[]},409)
  assert.deepEqual((await send(mine,'GET',portal))[0].completed,[])
  await send(teacher,'PUT',path,{...target,version:1},409)
  const result = {...target,guideVersion:2,version:1,completed:['Photo'],status:'PASSED'}
  await send(teacher,'PUT',path,result)
  await send(manager,'PUT',path,{...result,status:'FAILED'},409)
  assert.equal((await send(manager,'GET',overview+'?year=2028'))[0].targets[0].status,'PASSED')
  assert.deepEqual((await send(manager,'GET',overview+'?year=2029'))[0].targets,[])
  assert.equal(await db.operationLog.count({where:{detail:{contains:target.internal}}}),0)
  await db.student.create({data:{name:'Left',studentNo:'Left',campusId,status:'GRADUATED',academicYear:3}})
  assert.equal((await send(manager,'GET',overview)).length,1)
  assert.equal((await send(manager,'GET',overview+'?status=GRADUATED&academicYear=3'))[0].name,'Left')
  assert.deepEqual(await send(manager,'GET',guides+'?archived=0'),[])
  await db.admissionGuide.createMany({data:Array.from({length:501},(_,i)=>({ ...guide, university:'Campus '+i, year:2030, materials:'[]' }))})
  assert.equal((await send(manager,'GET',guides)).length,500)
  assert.equal((await send(manager,'GET',guides+'?q='+encodeURIComponent('国学院大学')))[0].id,guideId)
  await db.admissionGuide.createMany({data:Array.from({length:9499},(_,i)=>({ ...guide, university:'Limit '+i, year:2031, materials:'[]' }))})
  const [lastGuide] = await send(manager,'GET',guides+'?archived=0&year=2030&q=Campus%200')
  assert.equal(lastGuide.university, 'Campus 0')
  await db.student.createMany({ data: Array.from({length: 501}, (_, i) => ({ campusId, studentNo: 'Z' + i.toString().padStart(3,'0'), name: 'Pupil ' + i })) })
  const [last] = await send(manager, 'GET', 'admissions/choices?q=Z500')
  const rounds = await db.admissionGuide.findMany({ where: { year: 2030 }, take: 101 })
  await db.admissionTarget.createMany({ data: rounds.map(g => ({ guideId: g.id, studentId: last.id, tier: 'MATCH', status: 'PASSED' })) })
  const report = 'admissions/report?year=2030'
  const totals = await send(manager, 'GET', report + '&page=3&pageSize=50')
  assert.deepEqual([totals.people, totals.total, totals.items.length], [1, 101, 1])
  assert.equal((await send(peer, 'GET', report)).total, 0)
  const calendar = await send(manager, 'GET', report + '&month=' + guide.deadline.slice(0,7))
  assert.ok(calendar.counts[guide.deadline] >= 101)
  const descending = await send(manager, 'GET', report + '&month=2027-10&order=desc&pageSize=50')
  assert.equal(descending.items[0].date, guide.deadline)
  assert.equal((await send(manager, 'GET', report + '&month=2027-10&order=desc&pageSize=50&page=3')).items[1].date, guide.opens)
  const keyword = encodeURIComponent('国学院大学')
  assert.deepEqual(await send(manager,'GET',guides+'?q='+keyword),[])
  assert.equal((await send(manager,'GET',guides+'?year=2028&q='+keyword))[0].id,guideId)
  const detail = readFileSync(join(server,'../web/src/modules/students/views/StudentDetail.vue'),'utf8')
  assert.match(detail,/admission.plan.*name="admissionPlan"/)
  assert.equal(detail.match(/name="admissions"/g)?.length,1)
  RULES.portalModules = RULES.portalModules.filter(m=>m!=='admissions')
  await send(mine,'GET',portal,undefined,403)
  console.log(`PASS: ${checks} HTTP checks — guides, scope, versions, student privacy and results`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
