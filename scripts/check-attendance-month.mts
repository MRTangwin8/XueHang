/** 项目根目录：node --import tsx scripts/check-attendance-month.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
// 禁止启动 esbuild 子进程的环境可用 Node 24：node --experimental-transform-types scripts/check-attendance-month.mts
if (process.execArgv.includes('--experimental-transform-types')) {
  registerHooks({ resolve(specifier, context, next) {
    try { return next(specifier, context) } catch (err) {
      if (!specifier.startsWith('.') && !specifier.startsWith('dayjs/')) throw err
      for (const ext of ['.ts', '/index.ts', '.js']) {
        try { return next(specifier + ext, context) } catch { /* 继续查找 */ }
      }
      throw err
    }
  } })
}
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-attendance-month-'))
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
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T00:01:00+09:00') })
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const app = await buildApp({ jobs: false })
app.addHook('onRequest', async () => { mock.timers.tick(1) })
let checks = 0
async function request(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const res = await app.inject({ method, url: '/api/' + path, payload, headers: token ? { authorization: 'Bearer ' + token } : {} })
  assert.equal(res.statusCode, expected, `${method} ${path}: ${res.statusCode} ${res.body.slice(0, 350)}`)
  checks++
  return res.json()
}
async function user(name:string, campusId:number, perms:string[], readOnly=false) {
  const role = await db.role.create({ data: { name, dataScope:'CAMPUS', readOnly, permissions:{ create:perms.map(code=>({code})) } } })
  const u = await db.user.create({ data:{name,staffNo:name,campusId,passwordHash:randomUUID(),roles:{create:{roleId:role.id}}} })
  return { id:u.id, token:signToken(app,'staff',u.id,u.passwordHash), type:'staff' as const, name, campusId, campusIds:[campusId], dataScope:'CAMPUS' as const, identity:'STAFF', roleNames:[name], perms, readOnly }
}
try {
  const { RULES } = await import('../server/src/dict.ts')
  const { attendanceMonthTodos } = await import('../server/src/modules/residence/month.ts')
  const { joinClass, leaveClass } = await import('../server/src/lib/membership.ts')
  const { withLock } = await import('../server/src/lib/lock.ts')
  const { digest } = await import('../server/src/modules/guardian/service.ts')
  const { id:campusId } = await db.campus.create({ data:{name:'East', code:'E', timezone:'Asia/Tokyo'} })
  const west = await db.campus.create({ data:{name:'West',code:'W',timezone:'Asia/Shanghai'} })
  const admin = await user('Manager',campusId,['residence.manage','attendance.manage','schedule.edit','schedule.view'])
  const viewer = await user('Viewer',campusId,['residence.view']), demo = await user('Demo',campusId,['residence.manage'],true)
  const other = await user('West',west.id,['residence.manage'])
  const both = await user('Both',campusId,['residence.manage'])
  await db.userCampus.create({data:{userId:both.id,campusId:west.id}})
  const month = '2026-11', root = 'residence/months', query = `?campusId=${campusId}&month=${month}`
  const read = () => request(admin.token,'GET',root+query)
  const post = (body:object, expected=200) => request(admin.token,'POST',root,body,expected)
  const input = {campusId,month,base:0}
  await request(admin.token,'GET',root+query,undefined,403)
  Object.assign(RULES,{residenceEnabled:true,residencePortal:true,guardianEnabled:true,residenceUnitMinutes:45,residenceLateRule:0,residenceIncludeVip:false})
  assert.deepEqual(await attendanceMonthTodos(admin),[])
  await request(other.token,'GET',root+query,undefined,403)
  await request(viewer.token,'POST',root,input,403)
  await request(demo.token,'POST',root,input,403)
  await request(other.token,'POST',root,{...input,campusId:west.id},400)
  await post({...input,month:'2026-12'},400)
  await post(input,400)
  const enrolledAt = new Date('2026-10-01'), at = new Date('2026-11-15T15:00Z')
  const group = await db.classGroup.create({data:{name:'A',campusId}}), next = await db.classGroup.create({data:{name:'B',campusId}})
  const a = await db.student.create({data:{campusId,name:'Alice',studentNo:'001',enrolledAt}})
  const b = await db.student.create({data:{campusId,name:'Bob',studentNo:'002',enrolledAt,status:'GRADUATED',leftAt:at}})
  const ids = [a.id,b.id]
  await withLock('schedule',async tx=>{
    await joinClass(tx,{classGroupId:group.id,studentIds:ids,source:'MANUAL',at:enrolledAt})
    await leaveClass(tx,{classGroupId:group.id,studentIds:ids,source:'MANUAL',at})
    await joinClass(tx,{classGroupId:next.id,studentIds:[a.id],source:'MANUAL',at})
  })
  async function lesson(classGroupId:number,startAt:Date,marked:boolean) {
    return db.session.create({data:{campusId,classGroupId,kind:'CLASS',startAt,endAt:new Date(+startAt+2700000),title:'Japanese',
      ...(marked && {status:'CONFIRMED',attendances:{create:{studentId:a.id,status:'PRESENT'}}})}})
  }
  const first = await lesson(group.id,new Date('2026-10-31T15:00Z'),false)
  await lesson(next.id,at,true)
  assert.equal((await attendanceMonthTodos(admin))[0]?.count,1)
  const dashboard = async () => (await request(admin.token,'GET','service/dashboard')).todos.find(t=>t.key==='attendanceMonth')
  assert.equal((await dashboard()).count,1)
  assert.deepEqual(await attendanceMonthTodos(viewer),[])
  const p = await read(), s = p.live.summary
  assert.deepEqual([s.total,s.missing,s.unmarked,s.pending,s.low],[2,2,1,1,2])
  assert.deepEqual(s.classes.map(g=>g.count),[2,1])
  await post({...input,reason:'  '},400)
  const save = {...input,reason:'Pending check',updatedAt:p.updatedAt}
  const race = await Promise.all([1,2].map(()=>app.inject({method:'POST',url:'/api/'+root,payload:save,headers:{authorization:'Bearer '+admin.token}})))
  assert.deepEqual(race.map(r=>r.statusCode).sort(),[200,409],race.map(r=>r.body.slice(0,200)).join(' '))
  assert.deepEqual(await attendanceMonthTodos(admin),[])
  assert.equal(await dashboard(),undefined)
  assert.equal(await db.attendanceMonthRow.count(),2)
  // 已带原因确认，实时新增一节漏点也应立即按确认版发月报。
  const extra = await lesson(next.id,new Date('2026-11-20T01:00Z'),false)
  const { saveSmtp } = await import('../server/src/lib/mail.ts')
  const { deliver } = await import('../server/src/modules/guardian/service.ts')
  await saveSmtp({enabled:true,host:'smtp.invalid',fromAddress:'school@example.org',fromName:'School',port:465,user:'',secure:true,notifyByEmail:false,siteUrl:'https://school.example.org/'})
  const contact = await db.guardianContact.create({data:{studentId:a.id,name:'Monthly',slot:2,relation:'Parent',email:'monthly@example.invalid',language:'zh-CN',monthly:true,createdById:admin.id}})
  const sent:string[]=[]
  assert.ok(await deliver(contact.id,'monthly',new Date(),async (_,__,text)=>{sent.push(text);return true}))
  assert.match(sent[0],/50\.00?%/); assert.doesNotMatch(sent[0],/点名核对中/)
  await db.session.delete({where:{id:extra.id}})
  await db.attendance.create({data:{sessionId:first.id,studentId:a.id,status:'PRESENT'}})
  await db.attendance.create({data:{sessionId:first.id,studentId:b.id,status:'ABSENT'}})
  const revised = await read()
  assert.equal(revised.saved.rows[0].rate,50); assert.equal(revised.live.rows[0].rate,100)
  assert.equal(revised.saved.rows[0].lessons[0].mark,null); assert.equal(revised.live.rows[0].lessons[0].mark,'PRESENT')
  assert.deepEqual(revised.saved.rows[0].classes.map(g=>g.name),['A','B'])
  const trial = await request(viewer.token,'GET','residence/students?month='+month+'&live=1&classId='+next.id)
  assert.equal(trial.total,1); assert.deepEqual(trial.items[0].changes.current,{saved:50,live:100})
  const list = await request(viewer.token,'GET','residence/students?month='+month)
  assert.equal(list.total,2); assert.equal(list.items[0].current,50); assert.equal(list.items[0].recent,100)
  const portal = signToken(app,'student',a.id,null)
  const student = await request(portal,'GET','residence/portal/months')
  assert.equal(student.months[1].rate,50); assert.equal(student.cumulative,100)
  const token = randomUUID()
  await db.guardianContact.create({data:{studentId:a.id,name:'Parent',slot:1,relation:'Parent',email:'test@example.invalid',language:'ja',createdById:admin.id,
    links:{create:{tokenHash:digest(token),expiresAt:new Date('2027-01-01')}}}})
  const shared = await request('','POST','guardian-view',{token})
  assert.equal(shared.attendance[1].rate,50); assert.doesNotMatch(JSON.stringify(shared),/Bob|Manager|Pending check|lessons/)
  const detail = await request(admin.token,'GET','residence/students/'+a.id)
  const missingUrl = `residence/students/${a.id}/missing?monthId=${detail.confirmed[1].monthId}`
  const filled = await request(admin.token,'GET',missingUrl)
  assert.deepEqual(filled.map(l=>[l.id,l.filled,l.canMark]),[[first.id,true,false]])
  await request(other.token,'GET',missingUrl,undefined,404)
  const originalThreshold = RULES.residenceThreshold
  RULES.residenceThreshold = 40
  const frozen = await request(viewer.token,'GET','residence/students?month='+month)
  assert.equal(frozen.items[0].thresholds.current,originalThreshold)
  async function sheet(path:string, auth = admin.token) {
    const res = await app.inject({url:'/api/residence/'+path,headers:{authorization:'Bearer '+auth}})
    assert.equal(res.statusCode,200,res.body.slice(0,160))
    const book = new (require('exceljs').Workbook)(); await book.xlsx.load(res.rawPayload)
    return book.worksheets[0]
  }
  assert.equal((await sheet('export/low?month='+month)).rowCount,3)
  assert.equal((await sheet('export/low?month='+month+'&low=40')).rowCount,2)
  assert.equal((await sheet('export/month?month='+month)).getCell('I2').font.color.argb,'FFCC0000')
  assert.equal((await sheet('months/export'+query+'&version=1')).getCell('F2').font.color.argb,'FFCC0000')
  RULES.residenceThreshold = originalThreshold
  await db.student.update({where:{id:a.id},data:{campusId:west.id}})
  await db.student.update({where:{id:b.id},data:{deletedAt:new Date()}})
  mock.timers.tick(3600000) // 上海也已跨月
  const westQuery = `?campusId=${west.id}&month=${month}`
  const westPreview = () => request(other.token,'GET',root+westQuery)
  const excluded = await westPreview()
  assert.equal(excluded.live.rows.length,0)
  assert.deepEqual(excluded.excluded,[{count:1}])
  for (const mode of ['0','1']) {
    assert.equal((await request(other.token,'GET',`residence/students?month=${month}&live=${mode}`)).total,0)
    assert.equal((await sheet(`export/month?month=${month}&live=${mode}`,other.token)).rowCount,1)
  }
  assert.deepEqual((await request(both.token,'GET',root+westQuery)).excluded,[{campus:'East',count:1}])
  await request(other.token,'POST',root,{...input,campusId:west.id},400)
  const prevQuery = '?month=2026-12&period=previous&low=75&q=001'
  const previous = async () => (await request(both.token,'GET','residence/students'+prevQuery)).items[0]
  assert.equal((await previous()).previous,50)
  const local = await db.student.create({data:{campusId:west.id,name:'West student',studentNo:'W001X',enrolledAt}})
  await db.attendance.create({data:{studentId:local.id,sessionId:first.id,status:'PRESENT'}})
  await db.attendance.create({data:{studentId:local.id,sessionId:(await db.session.findFirstOrThrow({where:{classGroupId:next.id}})).id,status:'PRESENT'}})
  await request(other.token,'POST',root,{...input,campusId:west.id,updatedAt:(await westPreview()).updatedAt})
  const prior = await previous()
  assert.deepEqual([prior.previous,prior.stamps.previous.campusId,prior.stamps.previous.version,prior.thresholds.previous],[50,campusId,1,originalThreshold])
  const restricted = (await request(other.token,'GET','residence/students'+prevQuery)).items[0]
  assert.deepEqual(restricted.stamps.previous,{version:1,other:true})
  assert.equal((await sheet('export/low'+prevQuery,both.token)).getCell('I2').value,0.5)
  assert.equal((await sheet('export/month?month='+month,both.token)).rowCount,4)
  const moved = await request(viewer.token,'GET','residence/students?month='+month)
  assert.equal(moved.total,2); assert.ok(moved.items.every(r=>!r.canOpen && r.recent===null && r.changes.current.removed))
  const all = await request(both.token,'GET','residence/students?month='+month)
  assert.equal(all.total,3); assert.equal(all.items.find(r=>r.id===a.id).canOpen,true)
  for (const path of ['months/export'+query+'&version=1','export/month?month='+month]) assert.equal((await sheet(path)).rowCount,3)
  assert.equal((await request(portal,'GET','residence/portal/months')).months.find(r=>r.month===month).rate,50)
  assert.equal((await request('','POST','guardian-view',{token})).attendance.find(r=>r.month===month).rate,50)
  await db.student.update({where:{id:a.id},data:{campusId}})
  await db.student.update({where:{id:b.id},data:{deletedAt:null}})
  await db.residenceInfo.create({data:{studentId:b.id,status:'Student',expiresAt:new Date('2026-12-15')}})
  assert.equal((await sheet(`export/expiry?month=${month}&classId=${group.id}&days=90`)).getCell('B2').value,'Bob')
  await post({...input,base:1,reason:'Corrected',updatedAt:p.updatedAt},409)
  await post({...input,base:1},400)
  assert.equal((await post({...input,base:1,reason:'Corrected',updatedAt:revised.updatedAt})).version,2)
  await request(admin.token,'GET',`residence/export/month?month=${month}&updatedAt=${list.updatedAt}`,undefined,409)
  assert.equal((await read()).saved.rows[0].rate,100)
  await db.session.update({where:{id:first.id},data:{status:'CONFIRMED'}})
  const statusChange = await read()
  assert.deepEqual(statusChange.changes,ids); assert.equal(statusChange.live.summary.pending,0)
  assert.equal(statusChange.saved.summary.lessons[0].canConfirm,true)
  assert.equal(statusChange.saved.rows[0].lessons[0].pending,true)
  await db.session.update({where:{id:first.id},data:{status:'SCHEDULED'}})
  const westGroup = await db.classGroup.create({data:{campusId:west.id,name:'Hidden group'}})
  await withLock('schedule',tx=>joinClass(tx,{classGroupId:westGroup.id,studentIds:ids,at:enrolledAt,source:'MANUAL'}))
  const remote = await db.session.create({data:{campusId:west.id,classGroupId:westGroup.id,kind:'CLASS',startAt:at,endAt:new Date(+at+2700000),title:'Hidden title'}})
  const cross = await read()
  assert.deepEqual(cross.live.rows.map(r=>[r.expected,r.lessons.length,r.missing]),[[3,3,1],[1,1,0]])
  assert.deepEqual(cross.live.rows[0].lessons.at(-1),{time:'2026-11-16',other:true})
  assert.equal(cross.live.summary.unmarked,1); assert.doesNotMatch(JSON.stringify(cross),/Hidden/)
  const liveMissing = `rollcall/students/${a.id}?month=${month}&compare=1`
  const limited = await request(admin.token,'GET',liveMissing)
  assert.equal(limited.currentMissing,1)
  assert.deepEqual(limited.lessons,[{time:'2026-11-16',other:true}])
  const visible = (await request(both.token,'GET',liveMissing)).lessons[0]
  assert.deepEqual([visible.id,visible.canMark],[remote.id,false])
  const full = await request(both.token,'GET',root+query)
  assert.equal(full.live.rows[0].lessons.at(-1).title,'Hidden title')
  assert.equal(full.live.summary.classes.at(-1).name,'Hidden group')
  assert.equal(full.live.rows[0].expected,cross.live.rows[0].expected)
  await request(admin.token,'GET',root+'/export'+query+'&live=1&updatedAt='+revised.updatedAt,undefined,409)
  await db.attendance.create({data:{sessionId:remote.id,studentId:b.id,status:'LATE'}})
  assert.equal((await read()).live.rows[1].late,1)
  await db.session.update({where:{id:remote.id},data:{status:'CANCELLED'}})
  const compact = await request(admin.token,'GET',root+query+'&compact=1')
  assert.equal(compact.saved.rows[0].lessons,undefined)
  const expanded = await request(admin.token,'GET',root+query+`&studentId=${a.id}&updatedAt=${compact.rowVersions[a.id]}`)
  assert.equal(expanded.saved.lessons.length,2)
  await request(admin.token,'GET',root+query+`&studentId=${a.id}&updatedAt=old`,undefined,409)
  await db.student.update({where:{id:a.id},data:{name:'New name'}})
  RULES.residenceUnitMinutes = 15
  const historical = await request(viewer.token,'GET',root+query+'&version=1')
  assert.equal(historical.saved.rows[0].expected,2); assert.equal(historical.live.rows[0].expected,6)
  assert.deepEqual([historical.saved.rules.residenceUnitMinutes,historical.live.rules.residenceUnitMinutes],[45,15])
  assert.equal(historical.saved.summary.timezone,'Asia/Tokyo')
  await db.campus.update({where:{id:campusId},data:{timezone:'Asia/Shanghai'}})
  assert.equal((await read()).saved.rows[0].lessons[0].time,'2026-11-01 00:00')
  await db.campus.update({where:{id:campusId},data:{timezone:'Asia/Tokyo'}})
  for (const path of [root+'/export'+query+'&version=1','residence/export/month?sort=studentNo&month='+month]) {
    const res = await app.inject({url:'/api/'+path,headers:{authorization:'Bearer '+admin.token}})
    assert.equal(res.statusCode,200,res.body.slice(0,120))
    const book = new (require('exceljs').Workbook)(); await book.xlsx.load(res.rawPayload)
    assert.equal(book.worksheets[0].getCell('B2').value,'Alice')
    assert.equal(book.worksheets[0].getCell(path.startsWith(root)?'F2':'I2').value,path.startsWith(root)?0.5:1)
    assert.match(book.worksheets[1].getCell('A1').value,/入管/)
  }
  await db.classGroup.update({where:{id:group.id},data:{deletedAt:new Date()}})
  const archived = await request(admin.token,'GET',`residence/students?month=${month}&classId=${group.id}`)
  assert.equal(archived.total,2); assert.ok(archived.classes.some(g=>g.name==='A'))
  await db.student.update({where:{id:a.id},data:{campusId:west.id}})
  const staleWest = await westPreview()
  await post({...input,base:2,reason:'Moved'})
  for (const row of [(await request(portal,'GET','residence/portal/months')).months.find(r=>r.month===month),(await request('','POST','guardian-view',{token})).attendance.find(r=>r.month===month)]) {
    assert.equal(row.rate,null); assert.equal(row.version,3)
  }
  const correctWest = {...input,campusId:west.id,base:1,reason:'Moved'}
  await request(other.token,'POST',root,{...correctWest,updatedAt:staleWest.updatedAt},409)
  const eligible = await westPreview()
  assert.ok(eligible.live.rows.some(r=>r.id===a.id))
  await request(other.token,'POST',root,{...correctWest,updatedAt:eligible.updatedAt})
  assert.equal((await request(portal,'GET','residence/portal/months')).months.find(r=>r.month===month).version,2)
  const {mysqlTextType} = await import('../server/src/lib/dbsetup.ts')
  assert.equal(mysqlTextType('AttendanceMonth','summary'),'LongText'); assert.equal(mysqlTextType('AttendanceMonthRow','detail'),'LongText')
  RULES.residenceUnitMinutes = 45
  for (let i=0;i<500;i+=50) {
    await db.student.createMany({data:Array.from({length:50},(_,j)=>({campusId,name:'Student '+(i+j),studentNo:'L'+(i+j),enrolledAt}))})
  }
  const many = await db.student.findMany({where:{studentNo:{startsWith:'L'}},select:{id:true},orderBy:{id:'asc'}})
  for (let i=0;i<20;i++) {
    const {id:classGroupId} = await db.classGroup.create({data:{name:'Large '+i,campusId}})
    const studentIds = many.slice(i*25,i*25+25).map(r=>r.id)
    await withLock('schedule',tx=>joinClass(tx,{classGroupId,studentIds,at:enrolledAt,source:'MANUAL'}))
    await db.session.createMany({data:Array.from({length:40},(_,j)=>{
      const startAt = new Date(Date.UTC(2026,9,2+Math.floor(j/2),j%2))
      return {campusId,classGroupId,kind:'CLASS',startAt,endAt:new Date(+startAt+2700000),title:'日本語 総合演習 '+j}
    })})
    const sessions = await db.session.findMany({where:{classGroupId},select:{id:true},orderBy:{id:'asc'}})
    const marks = sessions.flatMap(({id:sessionId},j)=>studentIds.map(studentId=>({studentId,sessionId,status:j===0?'ABSENT':'PRESENT'})))
    for (let j=0;j<marks.length;j+=100) await db.attendance.createMany({data:marks.slice(j,j+100)})
  }
  const start = performance.now(), clean = await post({...input,month:'2026-10'})
  console.log('500 students, 20 classes, 800 sessions, 20000 marks: confirmation',((performance.now()-start)/1000).toFixed(3),'s')
  assert.equal(await db.attendanceMonthRow.count({where:{monthId:clean.id}}),500)
  const bulk = await db.attendanceMonth.findUniqueOrThrow({where:{id:clean.id}})
  assert.ok(Buffer.byteLength(bulk.summary)>65535); assert.equal(JSON.parse(bulk.summary).pending,800)
  const oct = query.replace('2026-11','2026-10')
  assert.equal((await request(admin.token,'GET',root+oct+'&compact=1')).saved.rows.length,500)
  assert.equal((await sheet('months/export'+oct+'&version=1')).rowCount,501)
  const largeSheet = await sheet('export/month?month=2026-10')
  assert.equal(largeSheet.rowCount,501); assert.equal(largeSheet.getCell('I2').numFmt,'0.00%')
  const target = many[0]!, marks = await db.attendance.findMany({where:{studentId:target.id},orderBy:{id:'asc'}})
  await db.attendance.update({where:{id:marks[0]!.id},data:{status:'PRESENT'}})
  await db.attendance.update({where:{id:marks[1]!.id},data:{status:'ABSENT'}})
  const largeClass = (await db.session.findUniqueOrThrow({where:{id:marks[0]!.sessionId}})).classGroupId!
  await lesson(largeClass,at,false)
  const prev = await request(admin.token,'GET','residence/students?month=2026-11&live=1&q=l0')
  assert.deepEqual(prev.items[0].changes.previous,{saved:97.5,live:97.5})
  const added = await db.student.create({data:{campusId,studentNo:'NEW',name:'Added',enrolledAt}})
  await withLock('schedule',tx=>joinClass(tx,{classGroupId:largeClass,studentIds:[added.id],at:enrolledAt,source:'MANUAL'}))
  const addition = await request(admin.token,'GET','residence/students?month=2026-11&live=1&q=new')
  assert.equal(addition.items[0].changes.previous.added,true)
  assert.equal(addition.items[0].changes.current.added,true)
  assert.ok((await request(admin.token,'GET',root+oct+'&compact=1')).changes.includes(target.id))
  await db.attendance.update({where:{id:marks[1]!.id},data:{status:'LEAVE'}})
  await post({...input,month:'2026-10',base:1,reason:'Leave'})
  RULES.residenceLeaveCounts = true
  const ruleChange = await request(admin.token,'GET',root+oct+`&studentId=${target.id}`)
  assert.deepEqual(ruleChange.saved.lessons,ruleChange.live.lessons)
  assert.deepEqual([ruleChange.saved.attended,ruleChange.live.attended],[39,40])
  const rulesOnly = await request(admin.token,'GET',root+oct+'&compact=1')
  assert.deepEqual(rulesOnly.changes,[target.id])
  assert.deepEqual([rulesOnly.saved.rules.residenceLeaveCounts,rulesOnly.live.rules.residenceLeaveCounts],[false,true])
  await db.campus.update({where:{id:campusId},data:{deletedAt:new Date()}})
  assert.ok((await request(admin.token,'GET',root+'/campuses')).some(c=>c.id===campusId && c.deletedAt))
  assert.equal((await read()).live,null); assert.equal((await sheet('months/export'+query+'&version=1')).rowCount,3)
  await post({...input,base:3,reason:'Deleted'},404)
  console.log('PASS attendance month',checks,'HTTP checks, concurrent confirmation, guardian privacy, two exports and 500 students')
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
