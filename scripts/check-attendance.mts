/** 项目根目录：node --import tsx scripts/check-attendance.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { createRequire } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-attendance-'))
const file = join(dir, 'test.db')
Object.assign(process.env, {
  DATA_DIR: dir, DATABASE_URL: 'file:' + file.replaceAll('\\', '/'), JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'no-web'), PRISMA_HIDE_UPDATE_MESSAGE: '1',
})
// 仅从本地 schema 读取 SQLite 标量、默认值和唯一键，在空白文件建测试表，不调用 Prisma 迁移或生成命令。
const sqlite = new (require('better-sqlite3'))(file)
const schemaDir = join(server,'prisma/schema')
try {
  for (const f of readdirSync(schemaDir).filter(x=>x.endsWith('.prisma'))) {
    const src = readFileSync(join(schemaDir,f),'utf8')
    for (const [,name,body] of src.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
      const cols:string[]=[]
      for (const line of body.split('\n')) {
        const field = /^\s*(\w+)\s+(String|Int|Float|DateTime|Boolean|BigInt|Bytes|Json)(\??)(?:\s|$)/.exec(line)
        if (!field) continue
        const [,key,type,opt] = field
        const sqlType = type==='String'||type==='Json'?'TEXT':type==='Float'?'REAL':type==='Bytes'?'BLOB':type==='DateTime'?'DATETIME':'INTEGER'
        const def = /@default\(("(?:\\.|[^"\\])*"|[\d.-]+|true|false|now\(\))\)/.exec(line)?.[1]
        const value = def?.startsWith('"') ? "'"+JSON.parse(def).replaceAll("'","''")+"'" : def==='now()'?'(unixepoch()*1000)':def
        cols.push(`"${key}" ${sqlType}` + (line.includes('@id')?' PRIMARY KEY':'') + (line.includes('@unique')?' UNIQUE':'') +
          (opt?'':' NOT NULL') + (value?` DEFAULT ${value}`:''))
      }
      for (const [,keys] of body.matchAll(/@@(?:unique|id)\(\[([^\]]+)\]/g)) cols.push(`UNIQUE (${keys.split(',').map(k=>'"'+k.trim()+'"').join(',')})`)
      sqlite.exec(`CREATE TABLE "${name}" (${cols.join(',')})`)
    }
  }
} finally { sqlite.close() }
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-16T12:00:00+09:00') })
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const app = await buildApp({ jobs: false })
app.addHook('onRequest', async () => { mock.timers.tick(1) })
let checks = 0
async function request(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const res = await app.inject({ method, url: path.startsWith('/') ? path : '/api/service/' + path, payload, headers: token ? { authorization: 'Bearer ' + token } : {} })
  assert.equal(res.statusCode, expected, `${method} ${path}: ${res.statusCode} ${res.body.slice(0, 350)}`)
  checks++
  return res.json()
}
try {
  const { RULES } = await import('../server/src/dict.ts')
  const { computeAlerts } = await import('../server/src/modules/learning/alerts.ts')
  const { setBusinessTimezone } = await import('../server/src/lib/time.ts')
  const { campusTz, computePrintReadyAt } = await import('../server/src/modules/service/util.ts')
  const { id: campusId } = await db.campus.create({ data: { code: 'E', name: 'East', timezone: 'Asia/Tokyo' } })
  async function staff(name: string, admin: boolean) {
    const role = await db.role.create({ data: { name, dataScope: admin ? 'ALL' : 'SELF', permissions: {
      create: (admin ? ['attendance.manage','schedule.edit','student.edit','student.all','document.manage','interview.manage','print.manage'] : ['attendance.manage','document.review']).map(code => ({ code })),
    } } })
    const u = await db.user.create({ data: { campusId, name, identity: admin ? 'STAFF' : 'TEACHER', staffNo: name, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
    return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
  }
  const { token: admin } = await staff('admin', true), teacher = await staff('teacher', false)
  const student = (name: string) => db.student.create({ data: { campusId, name, studentNo: name, portalPasswordHash: randomUUID() } })
  const a = await student('A'), b = await student('B')
  const portal = signToken(app, 'student', a.id, a.portalPasswordHash)
  const { id: classGroupId } = await db.classGroup.create({ data: { campusId, name: 'Class' } })
  const lesson = { title: 'Class', kind: 'CLASS', campusId, teacherId: teacher.id, classGroupId, startAt: new Date(Date.now()-7200000), endAt: new Date(Date.now()-3600000) }
  const { id: sessionId } = await db.session.create({ data: lesson })
  await db.classGroupStudent.createMany({ data: [{ classGroupId, studentId: a.id, joinedAt: lesson.startAt }, { classGroupId, studentId: b.id, joinedAt: new Date() }] })
  await db.classMembership.createMany({ data: [{ classGroupId, studentId: a.id, startAt: lesson.startAt }, { classGroupId, studentId: b.id, startAt: new Date() }] })
  const list = 'attendance/sessions', path = `${list}/${sessionId}`
  assert.equal((await request(admin,'GET',list)).items[0].expected,1)
  assert.deepEqual((await request(admin,'GET',path)).students.map(s=>s.id),[a.id])
  assert.equal((await request(admin,'GET',path+'?beforeJoin=1')).students.length,2)
  assert.equal((await request(teacher.token,'GET',path+'?beforeJoin=1')).students.length,1)
  const mark = { studentId:b.id, status:'PRESENT', originalStatus:null, originalNote:null }
  await request(admin,'PUT',path,{records:[mark]},400)
  await request(teacher.token,'PUT',path,{beforeJoin:true,records:[mark]},400)
  await request(admin,'PUT',path,{beforeJoin:true,records:[mark,{...mark,studentId:a.id}]})
  assert.equal((await request(admin,'GET',list)).items[0].expected,2)
  const pending = `${list}?progress=pending&pageSize=1`
  assert.equal((await request(admin,'GET',pending)).total,0)
  // 上课校区仍是 15 日，学生校区已经是 16 日。当天已有点名可更正，空白课不能补点。
  const west = await db.campus.create({ data: { code: 'W', name: 'West', timezone: 'America/New_York' } })
  const after = await db.session.create({ data: { ...lesson, campusId: west.id } })
  const vip = await db.vipPackage.create({ data: { name: 'VIP', studentId: a.id, totalHours: 5 } })
  const individual = await db.session.create({ data: { ...lesson, classGroupId: null, kind: 'VIP', vipPackageId: vip.id } })
  const { newSecret, codeAt, stepOf } = await import('../server/src/modules/learning/checkin.ts')
  const { attendance } = await import('../server/src/modules/learning/residence.ts')
  const secret = newSecret(), check = '/api/learning/portal/checkin'
  await db.sessionCheckin.create({ data: { sessionId: after.id, secret, expiresAt: new Date(Date.now()+60000) } })
  Object.assign(RULES, { academicEnabled: false, studentCheckIn: true, residenceEnabled: true, residenceIncludeVip: true })
  const missing = async () => (await request(admin,'GET','dashboard')).todos.find(t=>t.key==='rollcall')?.count ?? 0
  const review = async () => (await request(admin,'GET','/api/rollcall/review')).map(g=>g.missing)
  const monthly = async () => (await attendance([{ id: a.id, enrolledAt: null }], 'Asia/Tokyo', '2026-12', 1, new Date())).get(a.id)![0].missing
  assert.equal(await missing(),2)
  assert.equal(await monthly(),2)
  const statusPath = `/api/students/${a.id}/status`
  await request(admin,'POST',statusPath,{status:'LEFT',leftAt:'2026-12-16T19:00:00+09:00'})
  assert.equal(await missing(),0)
  assert.ok((await review()).every(n=>n===0))
  assert.equal(await monthly(),0)
  assert.equal((await request(admin,'GET',pending)).total,0)
  for (const id of [after.id, individual.id]) {
    assert.equal((await request(admin,'GET',`${list}/${id}`)).students.length,0)
    await request(admin,'PUT',`${list}/${id}`,{beforeJoin:true,records:[{studentId:a.id,status:'ABSENT'}]},400)
  }
  assert.equal((await request(admin,'GET',`attendance/stats?studentId=${a.id}`)).students[0].total,2)
  assert.equal((await request(admin,'GET',path)).students.length,2)
  await request(admin,'PUT',path,{records:[{studentId:a.id,status:'LATE'}]})
  assert.equal((await request(admin,'GET',path)).students[0].status,'LATE')
  await request(admin,'PUT',path,{records:[{studentId:a.id,status:'PRESENT'}]})
  assert.equal((await request(admin,'GET',`/api/learning/checkin/sessions/${after.id}`)).total,0)
  assert.ok(!(await request(portal,'GET',check)).sessions.some(s=>s.id===after.id))
  await request(portal,'POST',check,{sessionId:after.id,code:codeAt(secret,stepOf(Date.now()))},400)
  await request(admin,'POST',statusPath,{status:'ENROLLED'})
  assert.equal(await missing(),2)
  assert.equal(await monthly(),2)
  assert.ok((await request(portal,'GET',check)).sessions.some(s=>s.id===after.id))
  await db.sessionCheckin.delete({where:{sessionId:after.id}})
  await db.session.deleteMany({where:{id:{in:[after.id,individual.id]}}})
  Object.assign(RULES, { residenceEnabled: false, residenceIncludeVip: false })
  const earlier = await db.session.create({data:{...lesson,startAt:new Date(+lesson.startAt-60000)}})
  const future = await db.session.create({data:{...lesson,startAt:new Date(Date.now()+3600000),endAt:new Date(Date.now()+7200000)}})
  const todo = await request(teacher.token,'GET',pending)
  assert.equal(todo.total,1)
  assert.equal(todo.items[0].id,earlier.id)
  assert.equal(todo.items[0].expected,1)
  const ongoing = await db.session.create({data:{...lesson,startAt:new Date(+lesson.startAt-120000),endAt:future.startAt,
    attendances:{create:{studentId:a.id,status:'PRESENT'}}}})
  const firstPage = await request(admin,'GET',pending)
  assert.equal(firstPage.total,2)
  assert.equal(firstPage.items[0].id,ongoing.id)
  assert.equal(firstPage.items[0].recorded,1)
  assert.equal((await request(admin,'GET',pending+'&page=2')).items[0].id,earlier.id)
  assert.deepEqual((await request(admin,'GET',list+'?progress=future')).items.map(s=>s.id),[future.id])
  await db.attendance.deleteMany({where:{sessionId:ongoing.id}})
  await db.session.deleteMany({where:{id:{in:[earlier.id,future.id,ongoing.id]}}})
  const old = { ...mark, originalStatus:'PRESENT' }
  const version = async () => +(await db.session.findUniqueOrThrow({ where: { id: sessionId } })).updatedAt
  const before = await version()
  await request(admin,'PUT',path,{records:[{...old,status:'LEAVE'}]})
  assert.equal(await version(), before) // 点名不改课次版本，打开着的排课表单不会误报冲突
  await request(teacher.token,'PUT',path,{records:[{...old,note:'approved'}]})
  const result = await request(admin,'PUT',path,{records:[{...old,status:'ABSENT'},{...old,studentId:a.id,status:'LATE'}]})
  assert.deepEqual(result.conflicts,[b.id]); assert.equal(result.saved,1)
  const sheet = await request(admin,'GET',path)
  assert.deepEqual(sheet.students.map(s=>[s.status,s.note]),[['LATE',null],['LEAVE','approved']])
  assert.equal(sheet.changes,4)
  const noteConflict = await request(admin,'PUT',path,{records:[{...old,status:'LEAVE',originalStatus:'LEAVE',note:'different'}]})
  assert.deepEqual(noteConflict.conflicts,[b.id])
  const retry = await request(admin,'PUT',path,{records:[{...old,status:'LEAVE',originalStatus:'LEAVE',originalNote:'approved',note:'verified'}]})
  assert.equal(retry.saved,1); assert.deepEqual(retry.conflicts,[])
  await db.classGroupStudent.deleteMany({where:{studentId:b.id}})
  await db.classMembership.deleteMany({where:{studentId:b.id}})
  assert.equal((await request(admin,'GET',`attendance/stats?studentId=${b.id}`)).students[0].leave,1)
  Object.assign(RULES,{alertEnabled:true,alertLowRateMin:5,alertLowRate:80})
  for (const status of ['PRESENT','PRESENT','PRESENT','LEAVE']) {
    await db.session.create({data:{...lesson,attendances:{create:{studentId:b.id,status}}}})
  }
  const low = async () => {
    await computeAlerts({studentIds:[b.id]})
    return db.studentAlert.count({where:{studentId:b.id,kind:'LOW_RATE',resolvedAt:null}})
  }
  assert.equal(await low(),0)
  for (let i=0;i<2;i++) await db.session.create({data:{...lesson,attendances:{create:{studentId:b.id,status:'ABSENT'}}}})
  assert.equal(await low(),1)

  const later = new Date(Date.now()+86400000)
  const doc = await db.documentRequest.create({data:{studentId:a.id,title:'Draft',fileName:'v1.txt',fileUrl:'/uploads/v1.txt',lockAt:later,dueAt:later}})
  const edited = await request(portal,'PUT',`portal/documents/${doc.id}`,{fileName:'v2.txt',fileUrl:'/uploads/v2.txt',updatedAt:doc.updatedAt.toISOString()})
  const giveBack = `documents/${doc.id}/return`
  const direct = `documents?id=${doc.id}&mine=1`
  assert.equal((await request(teacher.token,'GET',direct)).total,0)
  await request(admin,'POST',`documents/${doc.id}/assign`,{teacherId:teacher.id,updatedAt:doc.updatedAt.toISOString()},409)
  const assigned = await request(admin,'POST',`documents/${doc.id}/assign`,{teacherId:teacher.id,updatedAt:edited.updatedAt})
  assert.equal((await request(teacher.token,'GET',direct+'&status=ASSIGNED')).items[0].canManage,false)
  await request(admin,'POST',giveBack,{updatedAt:doc.updatedAt.toISOString(),returnNote:'old'},409)
  assert.equal((await request(admin,'POST',giveBack,{updatedAt:assigned.updatedAt,returnNote:'new'})).fileName,'v2.txt')
  assert.equal((await request(teacher.token,'GET',direct+'&status=ASSIGNED')).total,0)
  assert.equal((await request(teacher.token,'GET',direct)).items[0].status,'RETURNED')
  const mine = (await request(admin,'GET','dashboard')).todos.find(t=>t.key==='docAssigned')
  assert.equal((await request(admin,'GET',mine.link.slice('/service/'.length))).total,mine.count)

  const batch = {hostId:teacher.id,kind:'CONSULT',title:'Online',online:true,location:'https://example.invalid/room',campusId:null,dates:['2099-03-10'],times:[{start:'10:00',end:'10:30'}]}
  const publish = () => app.inject({method:'POST',url:'/api/service/interviews/slots/batch',headers:{authorization:'Bearer '+admin},payload:batch})
  const pair = await Promise.all([publish(),publish()])
  assert.deepEqual(pair.map(r=>r.statusCode).sort(),[200,400])
  const slots = await request(admin,'GET','interviews/slots')
  assert.equal(slots.total,1); assert.equal(slots.items[0].campusId,null)
  const slotId = slots.items[0].id, slot = `interviews/slots/${slotId}`
  const first = await request(admin,'POST',slot+'/book',{studentId:a.id})
  await request(admin,'DELETE',slot+'?status=OPEN',undefined,409)
  await request(portal,'POST',`portal/interview-slots/${slotId}/cancel`,{bookedAt:'2000-01-01T00:00:00.000Z'},409)
  assert.equal((await request(portal,'GET','portal/interviews')).bookings[0].location,batch.location)
  await request(admin,'POST',slot+'/cancel-booking',{})
  const second = await request(admin,'POST',slot+'/book',{studentId:b.id})
  await request(admin,'POST',slot+'/cancel-booking',{studentId:a.id,bookedAt:first.bookedAt},409)
  await request(admin,'DELETE',`${slot}?status=BOOKED&studentId=${a.id}`,undefined,409)
  const records = 'interviews/records'
  await request(admin,'POST',records,{slotId,studentId:a.id,bookedAt:first.bookedAt,guidance:'A'},409)
  assert.equal(await db.interviewRecord.count(),0)
  setBusinessTimezone('America/New_York')
  await db.interviewSlot.create({data:{hostId:teacher.id,kind:'CONSULT',title:'Evening',campusId,
    startAt:new Date('2099-01-02T01:00:00Z'),endAt:new Date('2099-01-02T01:30:00Z')}})
  assert.equal((await request(portal,'GET','portal/interview-slots')).days[0].date,'2099-01-01')
  const date = '?from=2026-12-10&to=2026-12-10', heldAt = '2026-12-11T04:30:00.000Z'
  const rec = await request(admin,'POST',records,{slotId,studentId:b.id,bookedAt:second.bookedAt,heldAt})
  const record = `${records}/${rec.id}`
  assert.equal((await request(admin,'GET',`${records}?id=${rec.id}&studentId=${b.id}`)).items[0].id,rec.id)
  assert.equal((await request(admin,'GET',`${records}?id=${rec.id+1}&studentId=${b.id}`)).total,0)
  const saved = await request(admin,'PUT',record,{updatedAt:rec.updatedAt,guidance:'B'})
  await request(admin,'PUT',record,{updatedAt:rec.updatedAt,guidance:'stale'},409)
  await request(admin,'DELETE',record+'?updatedAt='+rec.updatedAt,undefined,409)
  assert.equal((await db.interviewSlot.findUniqueOrThrow({where:{id:slotId}})).status,'DONE')
  assert.equal((await request(admin,'PUT',record,{updatedAt:saved.updatedAt,content:'extra'})).guidance,'B')
  assert.equal((await request(admin,'GET',records+date)).total,1)
  const time = new Date('2026-12-10T03:30:00Z')
  const readyAt = computePrintReadyAt(time,await campusTz(campusId))
  await db.campus.update({where:{id:campusId},data:{timezone:'Asia/Shanghai'}})
  assert.ok(computePrintReadyAt(time,await campusTz(campusId)) < readyAt)
  const print = await db.printRequest.create({data:{studentId:a.id,fileUrl:'/uploads/file.pdf',fileName:'thesis.pdf',pages:1,fee:10,colorMode:'BW',readyAt,submittedAt:new Date(heldAt),status:'PRINTED'}})
  await request(admin,'POST',`prints/${print.id}/status`,{status:'PICKED_UP'})
  assert.equal((await request(admin,'GET','prints'+date+'&q=thesis&status=PICKED_UP')).total,1)
  const { startOfZonedDay } = await import('../server/src/lib/time.ts')
  const host = await staff('host',false)
  const midnight = +startOfZonedDay(new Date())
  for (const offset of [-1,0,22,26]) {
    const startAt = new Date(midnight+offset*3600000), endAt = new Date(+startAt+1800000)
    await db.session.create({data:{...lesson,teacherId:host.id,startAt,endAt}})
    await db.interviewSlot.create({data:{hostId:host.id,kind:'EXAM',title:'Exam',status:'BOOKED',studentId:a.id,startAt,endAt}})
  }
  const dashboard = await request(host.token,'GET','dashboard')
  for (const rows of [dashboard.todaySessions,dashboard.todayInterviews]) {
    assert.deepEqual(rows.map(r=>Date.parse(r.startAt)),[midnight,midnight+22*3600000])
  }
  assert.equal(dashboard.todos.find(t=>t.key==='todayInterviews').link,'#today')
  console.log(`PASS: ${checks} service requests, attendance, alerts, documents, interviews and printing`)
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
