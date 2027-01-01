/** 项目根目录：node --import tsx scripts/check-operations.mts。使用进程内请求和空白临时 SQLite。 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/)
const dir = mkdtempSync(join(tmpdir(), 'xh-operations-'))
const file = join(dir, 'test.db')
Object.assign(process.env, { DATA_DIR: dir, DATABASE_URL: 'file:' + file.replaceAll('\\', '/'), JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'web'), PRISMA_HIDE_UPDATE_MESSAGE: '1' })
// 模拟构建好的前端：app.js 带 .gz，raw.js 没有压缩版本
const script = 'export default 1 // web\n', assets = join(dir, 'web/assets')
mkdirSync(assets, { recursive: true })
const webFiles = { [join(dir, 'web/index.html')]: '<!doctype html>', [join(assets, 'app.js')]: script, [join(assets, 'app.js.gz')]: gzipSync(script), [join(assets, 'raw.js')]: script }
for (const [path, body] of Object.entries(webFiles)) writeFileSync(path, body)
const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema', '--script'], {
  cwd: server, encoding: 'utf8', windowsHide: true,
})
const sqlite = new (require('better-sqlite3'))(file)
try { sqlite.exec(sql) } finally { sqlite.close() }
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-16T12:00:00+09:00') })
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const app = await buildApp({ jobs: false })
app.addHook('onRequest', async () => { mock.timers.tick(1) })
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
    const role = await db.role.create({ data: { name, dataScope: 'CAMPUS', permissions: { create: codes.map(code => ({ code })) } } })
    const u = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
    return signToken(app, 'staff', u.id, u.passwordHash)
  }
  const west = await db.campus.create({ data: { code: 'W', name: 'West' } })
  const sales = await staff('sales', campusId, ['crm.customer.view','order.view'])
  const manage = await staff('boss', campusId, ['crm.customer.all','order.all','order.pay'])
  const other = await staff('other', west.id, ['crm.customer.all','order.all','order.pay'])
  const peer = await staff('peer', campusId, ['crm.customer.view','order.view'])
  const { id: ownerId } = await db.user.findUniqueOrThrow({ where: { staffNo: 'sales' } })
  const { fmtZoned } = await import('../server/src/lib/time.ts')
  const day = (offset: number) => fmtZoned(new Date(Date.now()+offset*86400000), 'YYYY-MM-DD')
  const c = await db.customer.create({ data: { name: 'Lead', campusId, ownerId, nextFollowAt: new Date() } })
  const group = await db.classGroup.create({ data: { name: 'Group', campusId } })
  const slot = { title: 'Trial', kind: 'CLASS', classGroupId: group.id, campusId, startAt: new Date(Date.now()+86400000), endAt: new Date(Date.now()+90000000) }
  const a = await db.session.create({data:slot}), b = await db.session.create({data:slot})
  const pipeline = 'operations/pipeline', trial = `operations/customers/${c.id}/trials`
  assert.equal((await send(sales,'GET',pipeline+'?day='+day(0))).days[day(0)], 1)
  for (const token of [peer,other]) {
    assert.equal((await send(token,'GET',pipeline)).total,0)
    await send(token,'GET',trial+'?day='+day(1),undefined,403)
  }
  assert.equal((await send(manage,'GET',trial+'?day='+day(1))).sessions.length,2)
  const booking = { sessionId:a.id,status:'BOOKED',note:'Bring parent' }
  const reserved = await send(sales,'POST',trial,booking)
  const detail = await send(sales,'GET',`crm/customers/${c.id}`)
  assert.equal(detail.updatedAt,c.updatedAt.toISOString())
  assert.equal(detail.lastTrial.status,'BOOKED')
  assert.equal(detail.lastTrial.note,booking.note)
  await send(peer,'GET',`crm/customers/${c.id}`,undefined,403)
  const { RULES } = await import('../server/src/dict.ts')
  const { recycleIdleCustomers } = await import('../server/src/modules/crm/jobs.ts')
  RULES.customerRecycleEnabled = true; RULES.customerRecycleDays = 7
  await db.customer.update({where:{id:c.id},data:{createdAt:new Date(Date.now()-30*86400000)}})
  assert.equal(await recycleIdleCustomers(),0)
  await send(sales,'POST',trial,booking,409)
  await send(sales,'POST',trial,{...booking,sessionId:b.id},409)
  assert.equal((await send(sales,'GET',pipeline)).counts.BOOKED,1)
  const attended = {...booking,updatedAt:reserved.updatedAt,status:'ATTENDED',note:'OK'}
  await send(sales,'POST',trial,attended,409)
  const cancelled = await send(sales,'POST',trial,{...attended,status:'CANCELLED'})
  assert.match(cancelled.note,/^Bring parent\n【\d{4}-\d{2}-\d{2} 试听反馈】OK$/)
  assert.equal(await recycleIdleCustomers(),1)
  await db.customer.update({where:{id:c.id},data:{ownerId}})
  const again = await send(sales,'POST',trial,{...booking,updatedAt:cancelled.updatedAt})
  await db.session.update({where:{id:a.id},data:{startAt:new Date(Date.now()-5000)}})
  await send(sales,'POST',trial,attended,409)
  const feedback = await send(sales,'POST',trial,{...attended,updatedAt:again.updatedAt,note:'Needs practice'})
  assert.ok(feedback.note.startsWith(cancelled.note))
  assert.match(feedback.note,/试听反馈】Needs practice$/)
  assert.equal(await recycleIdleCustomers(),0)
  assert.equal((await send(sales,'GET',pipeline)).counts.ATTENDED,1)
  assert.equal(await db.classGroupStudent.count(),0)
  await db.customer.update({where:{id:c.id},data:{status:'SIGNED'}})
  assert.equal((await send(sales,'GET',pipeline)).counts.SIGNED,1)
  assert.equal((await send(sales,'GET',pipeline+'?day='+day(0))).total,0)
  const {id:studentId} = await db.student.create({data:{name:'Student',studentNo:'S1',campusId,salesId:ownerId}})
  const pkg = await db.vipPackage.create({data:{studentId,name:'Math',totalHours:10,usedHours:5,pendingHours:2}})
  const renew = 'operations/renewals', path = renew+'/'+pkg.id
  assert.equal((await send(sales,'GET',renew+'?due=1')).items[0].hours,3)
  assert.equal((await send(sales,'GET',renew)).items[0].student.canView,false)
  assert.equal((await send(sales,'GET',renew+'?hours=2&due=1')).total,0)
  const contact = {lastId:null,status:'CONTACTED',note:'Call',nextDate:day(1)}
  for(const token of [peer,other]) {
    assert.equal((await send(token,'GET',renew)).total,0)
    await send(token,'POST',path,contact,403)
  }
  const attempts = await Promise.all([1,2].map(() => app.inject({method:'POST',url:'/api/'+path,payload:contact,headers:{authorization:'Bearer '+sales}})))
  assert.deepEqual(attempts.map(r=>r.statusCode).sort(),[200,409])
  const saved = attempts.find(r=>r.statusCode===200)!.json()
  assert.equal((await send(sales,'GET',renew+'?due=1')).total,0)
  await send(sales,'POST',path,contact,409)
  const reached = await send(sales,'POST',path,{...contact,lastId:saved.id,nextDate:day(0)})
  assert.equal((await send(sales,'GET',renew+'?due=1')).total,1)
  const markedContact = await send(sales,'POST',path,{...contact,lastId:reached.id,status:'RENEWED'})
  const marked = await send(sales,'GET',renew+'?orderState=marked')
  assert.deepEqual([marked.total,marked.pending,marked.renewed,marked.marked,marked.ordered],[1,0,1,1,0])
  assert.equal((await send(sales,'GET',renew+'?due=1')).total,0)
  assert.equal((await send(sales,'GET',path)).length,3)
  assert.equal(await db.order.count(),0)
  const order = {studentId,campusId,salesId:ownerId,payableAmount:1000,listAmount:1000,orderNo:'J'}
  const at = (days:number) => new Date(Date.parse(markedContact.createdAt)+days*86400000)
  const paidOrder = {...order,status:'PAID',paidAmount:1000}
  const source = await db.order.create({data:{...paidOrder,orderNo:'Source',createdAt:at(-1)}})
  await db.vipPackage.update({where:{id:pkg.id},data:{createdAt:at(-10),orderId:source.id}})
  await db.order.createMany({data:[
    {...paidOrder,orderNo:'Too early',createdAt:at(-8)},
    {...paidOrder,orderNo:'Void',status:'CANCELLED',createdAt:at(-1)},
    {...paidOrder,orderNo:'Deleted',deletedAt:at(0),createdAt:at(-1)},
  ]})
  assert.equal((await send(sales,'GET',renew+'?orderState=ordered')).total,0)
  const prior = await db.order.create({data:{...paidOrder,orderNo:'Prior',campusId:west.id,createdAt:at(-7)}})
  const restricted = (await send(manage,'GET',renew+'?orderState=ordered')).items[0]
  assert.equal(restricted.ordered,true)
  const match = renew+'?packageId='+pkg.id
  assert.equal((await send(manage,'GET',match)).items[0].orderId,undefined)
  assert.equal((await send(sales,'GET',match)).items[0].orderId,prior.id)
  assert.equal((await send(peer,'GET',match)).total,0)
  assert.equal((await send(sales,'GET',renew+'?packageId='+(pkg.id+1))).total,0)
  for (const key of ['orderId','orderNo','payableAmount','paidAmount']) assert.ok(!(key in restricted))
  assert.equal((await send(sales,'GET',renew)).items[0].orderId,prior.id)
  const o = await db.order.create({data:order})
  const ordered = await send(sales,'GET',renew+'?orderState=ordered')
  assert.deepEqual([ordered.total,ordered.marked,ordered.ordered,ordered.items[0].orderId],[1,0,1,o.id])
  assert.equal((await send(sales,'GET',renew+'?orderState=marked')).total,0)
  assert.equal((await send(sales,'GET',path)).length,3)
  await db.order.create({data:{...order,orderNo:'C',currency:'CNY'}})
  const debts='operations/debts', plan=debts+'/'+o.id
  const input={updatedAt:o.updatedAt.toISOString(),rows:[{dueDate:day(0),amount:600},{dueDate:day(-1),amount:400}]}
  for(const token of [peer,other]) assert.equal((await send(token,'GET',debts)).total,0)
  await send(sales,'PUT',plan,input,403)
  await send(other,'PUT',plan,input,403)
  await send(manage,'PUT',plan,{...input,rows:input.rows.slice(1)},400)
  await send(manage,'PUT',plan,{...input,rows:input.rows.map(r=>({...r,dueDate:day(0)}))},400)
  const version = await send(manage,'PUT',plan,input)
  assert.notEqual(version.updatedAt,input.updatedAt)
  await send(manage,'PUT',plan,{...input,updatedAt:version.updatedAt})
  await send(manage,'PUT',plan,input,409)
  const initial = await send(sales,'GET',debts)
  assert.deepEqual(initial.items[0].student,{name:'Student',studentNo:'S1'})
  const viewer = await staff('debtViewer',campusId,['order.all','student.all'])
  assert.deepEqual((await send(viewer,'GET',debts)).items[0].student,{id:studentId,name:'Student',studentNo:'S1'})
  assert.deepEqual(initial.totals,{JPY:{balance:1000,overdue:400},CNY:{balance:1000,overdue:0}})
  assert.equal((await send(sales,'GET','service/dashboard')).todos.find(t=>t.key==='lateOrders').count,1)
  const pay = (amount:number)=>send(manage,'POST',`orders/${o.id}/payments`,{amount,method:'现金'})
  await pay(250)
  const partial = await send(sales,'GET',debts+'?due=1')
  assert.equal(partial.items[0].overdue,150)
  assert.deepEqual(partial.items[0].installments.map(i=>i.unpaid),[150,600])
  await pay(150)
  assert.equal((await send(sales,'GET',debts+'?due=1')).total,0)
  await db.order.update({where:{id:o.id},data:{payableAmount:950}})
  assert.equal((await send(sales,'GET',debts+'?q=J')).items[0].stale,true)
  await pay(550)
  assert.equal((await send(sales,'GET',debts)).total,1)
  assert.equal(await db.operationLog.count({where:{entity:'RenewalContact',action:'create',userId:ownerId}}),3)
  const tz = ['Pacific/Kiritimati','Pacific/Pago_Pago'].find(z=>fmtZoned(new Date(),'YYYY-MM-DD',z)!==day(0))!
  const local = fmtZoned(new Date(),'YYYY-MM-DD',tz)
  await db.campus.update({where:{id:campusId},data:{timezone:tz}})
  const lead = await db.customer.create({data:{campusId,ownerId,name:'Local',nextFollowAt:new Date()}})
  const localDay = fmtZoned(slot.startAt,'YYYY-MM-DD',tz)
  assert.equal((await send(sales,'GET',trial+'?day='+localDay)).sessions[0].id,b.id)
  const filtered = await send(sales,'GET',pipeline+'?stage=NEW&day='+local+'&month='+local.slice(0,7))
  assert.equal(filtered.items[0].id,lead.id)
  assert.equal(filtered.days[local],1)
  assert.equal(filtered.items[0].timezone,tz)
  assert.equal((await send(sales,'GET',pipeline+'?pageSize=1&page=2')).items.length,1)
  const second = await db.vipPackage.create({data:{studentId,name:'Local',totalHours:10}})
  const later = [day(0),local].sort()[1], earlier = [day(0),local].sort()[0]
  await send(sales,'POST',renew+'/'+second.id,{...contact,nextDate:later})
  const due = Number(local===later)
  const page = await send(sales,'GET',renew+'?pageSize=1&page=2')
  assert.equal(page.items.length,1); assert.equal(page.total,2); assert.equal(page.pending,due)
  const localOrder = await db.order.create({data:{...order,orderNo:'Local',installments:{create:{amount:1000,dueDate:earlier}}}})
  const localDebts = await send(sales,'GET',debts+'?pageSize=1&page=2')
  assert.equal(localDebts.items.length,1); assert.equal(localDebts.total,2)
  assert.equal(localDebts.totals.JPY.overdue,1000*due)
  assert.equal(localDebts.items[0].today,local)
  assert.equal((await send(sales,'GET',debts+'?due=1')).total,due)
  const tasks = (await send(sales,'GET','service/dashboard')).todos
  for (const key of ['renewDue','lateOrders']) assert.equal(tasks.find(t=>t.key===key)?.count ?? 0,due)
  assert.equal((await send(sales,'GET',debts+'?q=Local')).items[0].id,localOrder.id)
  for (const route of [renew,debts]) {
    assert.equal((await send(sales,'GET',route+'?q=lOcAL')).total,1)
    for (const symbol of ['%','_','\\']) assert.equal((await send(sales,'GET',route+'?q='+encodeURIComponent(symbol))).total,0)
  }
  await db.vipPackage.update({where:{id:second.id},data:{name:'Local%_\\'}})
  for (const symbol of ['%','_','\\']) assert.equal((await send(sales,'GET',renew+'?q='+encodeURIComponent(symbol))).total,1)
  const old = new Date(Date.now()-30*86400000)
  await db.customer.createMany({data:Array.from({length:51},(_,i)=>({name:'Idle'+i,campusId,ownerId,createdAt:old}))})
  assert.equal(await recycleIdleCustomers(),51)
  const logs = await db.operationLog.findMany({where:{action:'recycle'},orderBy:{id:'desc'},take:2})
  assert.deepEqual(logs.map(l=>JSON.parse(l.detail!).count),[1,50])
  RULES.customerRecycleEnabled = false
  await db.customer.create({data:{campusId,ownerId,name:'Lost',status:'LOST',nextFollowAt:old}})
  assert.equal((await send(sales,'GET',pipeline+'?calendar=0&pageSize=1')).items[0].id,lead.id)
  assert.deepEqual((await send(sales,'GET',pipeline+'?calendar=0&pageSize=2')).items.map(r=>r.status),['NEW','LOST'])
  assert.equal((await send(sales,'GET',pipeline+'?calendar=0&pageSize=2&page=2')).items[0].id,c.id)
  await db.customer.create({data:{campusId,ownerId,name:'Outside',nextFollowAt:new Date('2001-01-01')}})
  assert.deepEqual((await send(sales,'GET',pipeline+'?calendar=1&q=Outside')).days,{})
  const nextFollowAt = new Date('2032-02-10T12:00:00Z')
  await db.customer.createMany({data:Array.from({length:10000},()=>({name:'Calendar',campusId,ownerId,nextFollowAt}))})
  const cal = pipeline+'?calendar=1&month=2032-02'
  assert.equal((await send(sales,'GET',cal)).truncated,false)
  await db.customer.create({data:{campusId,ownerId,name:'Extra',nextFollowAt}})
  const overflow = await send(sales,'GET',cal)
  assert.equal(overflow.truncated,true)
  assert.equal(overflow.total,10001)
  assert.deepEqual(Object.values(overflow.days),[10000])
  assert.equal((await send(sales,'GET',cal+'&q=Extra')).truncated,false)
  // 只读账号：操作日志等处的 IP 只留首尾，也不能按 IP 搜索
  const codes = ['system.log','system.user','system.rules']
  const full = await staff('auditor', campusId, codes), demo = await staff('demo', campusId, codes)
  await db.role.update({ where: { name: 'demo' }, data: { readOnly: true } })
  const { invalidatePrincipal } = await import('../server/src/plugins/auth.ts')
  invalidatePrincipal()
  const { maskIp } = await import('../server/src/lib/ipmatch.ts')
  assert.deepEqual(['1.22.33.41','::ffff:10.0.0.7','2001:db8::a',null].map(maskIp), ['1.**.**.1','1.**.**.7','2:**:**:a',null])
  // 按校区管理日志的人只看得到本校区操作人的记录
  const { id: userId } = await db.user.findUniqueOrThrow({ where: { staffNo:'auditor' } })
  await db.operationLog.createMany({ data: [{ userId, action:'login', entity:'Probe', ip:'203.0.113.45' },
    { userId, action:'update', entity:'Rules', ip:null, detail:'{"studentCheckInIps":"203.0.113.0/24","x":1}' }] })
  await db.user.update({ where: { staffNo:'auditor' }, data: { lastLoginIp:'203.0.113.45' } })
  RULES.studentCheckInIps = '203.0.113.0/24'
  for (const [token, ip, hits] of [[full,'203.0.113.45',2],[demo,'2.**.**.5',0]] as const) {
    assert.equal((await send(token,'GET','system/logs?entity=Probe')).items[0].ip, ip)
    assert.equal((await send(token,'GET','system/logs?q=203.0.113')).total, hits)
    const rules = JSON.stringify([await send(token,'GET','system/logs?entity=Rules'), await send(token,'GET','rules')])
    assert.equal(rules.includes('203.0.113'), hits > 0)
    const user = (await send(token,'GET','system/users?q=auditor')).items[0]
    assert.equal(user.lastLoginIp, ip)
    assert.equal((await send(token,'GET','system/users/'+user.id)).lastLoginIp, ip)
  }
  // 压缩：较大的 JSON 按请求头 gzip，内容不变；太小、不接受 gzip 的照原样
  const dicts = (encoding?: string, method: 'GET' | 'HEAD' = 'GET') => app.inject({ method, url: '/api/common/dicts', headers: { authorization: 'Bearer ' + manage, ...(encoding ? { 'accept-encoding': encoding } : {}) } })
  const plain = await dicts()
  assert.equal(plain.statusCode, 200); assert.ok(plain.rawPayload.length > 1024)
  assert.match(String(plain.headers.vary), /accept-encoding/i)
  for (const encoding of ['gzip, deflate, br', 'br;q=1, gzip;q=0.5']) {
    const zipped = await dicts(encoding)
    assert.equal(zipped.headers['content-encoding'], 'gzip'); assert.equal(Number(zipped.headers['content-length']), zipped.rawPayload.length)
    assert.ok(zipped.rawPayload.length < plain.rawPayload.length / 2)
    assert.equal(gunzipSync(zipped.rawPayload).toString(), plain.body); checks++
  }
  for (const encoding of ['gzip;q=0', 'br', 'identity']) { assert.equal((await dicts(encoding)).headers['content-encoding'], undefined); checks++ }
  assert.equal((await dicts('gzip', 'HEAD')).headers['content-encoding'], undefined)
  assert.equal((await app.inject({ url: '/api/health', headers: { 'accept-encoding': 'gzip' } })).headers['content-encoding'], undefined)
  const asset = (name: string, encoding: string) => app.inject({ url: '/assets/' + name, headers: { 'accept-encoding': encoding } })
  const packed = await asset('app.js', 'gzip')
  assert.equal(packed.headers['content-encoding'], 'gzip'); assert.equal(gunzipSync(packed.rawPayload).toString(), script)
  assert.match(String(packed.headers['content-type']), /javascript/); assert.match(String(packed.headers['cache-control']), /immutable/)
  for (const [name, encoding] of [['app.js', 'identity'], ['raw.js', 'gzip']]) {
    const res = await asset(name!, encoding!)
    assert.equal(res.headers['content-encoding'], undefined); assert.equal(res.body, script); checks++
  }
  assert.equal((await app.inject('/customers')).body, '<!doctype html>')
  // 数据清理：默认不清理；只清理日常操作日志，学籍、收费等记录和未到期的都保留
  {
    const { cleanup } = await import('../server/src/modules/system/jobs.ts')
    const { RULES: rules } = await import('../server/src/dict.ts')
    const now = new Date('2026-12-24T00:00:00Z'), old = new Date('2026-05-01T00:00:00Z'), recent = new Date('2026-07-01T00:00:00Z')
    const log = (entity: string, action: string, createdAt: Date) => ({ entity, action, createdAt, entityId: 'cleanup' })
    await db.operationLog.createMany({ data: [
      ...Array.from({ length: 501 }, () => log('Session', 'update', old)), log('User', 'login', old),
      log('Session', 'update', recent), log('User', 'update', old), log('Student', 'statusApplied', old), log('Order', 'pay', old),
    ] })
    const user = await db.user.findFirstOrThrow({ select: { id: true } })
    await db.notification.createMany({ data: [{ userId: user.id, title: 'cleanup', createdAt: old }, { userId: user.id, title: 'cleanup', createdAt: recent }] })
    assert.deepEqual(await cleanup(now), { logs: 0, notices: 0 })
    Object.assign(rules, { logKeepMonths: 6, noticeKeepMonths: 6 })
    try {
      assert.deepEqual(await cleanup(now), { logs: 502, notices: 1 })
      assert.deepEqual((await db.operationLog.findMany({ where: { entityId: 'cleanup' }, orderBy: { id: 'asc' } })).map(l => l.entity), ['Session', 'User', 'Student', 'Order'])
      assert.equal(await db.notification.count({ where: { title: 'cleanup' } }), 1)
      assert.deepEqual(await cleanup(now), { logs: 0, notices: 0 }); checks += 5
    } finally { Object.assign(rules, { logKeepMonths: 0, noticeKeepMonths: 0 }) }
  }
  const timers: NodeJS.Timeout[] = []
  const original = globalThis.setInterval
  const jobs = [await import('../server/src/modules/crm/jobs.ts'),await import('../server/src/modules/application/jobs.ts'),
    await import('../server/src/modules/academic/jobs.ts')]
  const standalone = (await import('fastify')).default()
  try {
    globalThis.setInterval = ((fn,ms)=>{const timer=original(fn,ms);timers.push(timer);return timer}) as typeof setInterval
    for (const job of jobs) job.default(standalone)
  } finally { globalThis.setInterval = original }
  await standalone.close()
  assert.equal(timers.length,4)
  assert.ok(timers.every(timer=>timer._destroyed))
  const reviewer = await staff('reviewer', campusId, ['wage.review','document.manage'])
  const { id: reviewerId } = await db.user.findUniqueOrThrow({where:{staffNo:'reviewer'}})
  await db.wageReviewScope.create({data:{reviewerId,mode:'CUSTOM',users:{create:{userId:ownerId}}}})
  const wage = {workDate:new Date('2001-01-10'),hours:1,hourlyRate:1000,amount:1000,content:'Lesson'}
  await db.wageClaim.createMany({data:[{...wage,userId:ownerId},{...wage,userId:reviewerId}]})
  const outside = await db.student.create({data:{name:'West',studentNo:'West',campusId:west.id}})
  const doc = {title:'Draft',fileName:'draft.txt',fileUrl:'/uploads/draft.txt',lockAt:new Date(),dueAt:new Date()}
  await db.documentRequest.createMany({data:[{...doc,studentId},{...doc,studentId:outside.id},{...doc,studentId,status:'RETURNED'}]})
  const todos = (await send(reviewer,'GET','service/dashboard')).todos
  const pending = todos.find(t=>t.key==='wagePending'), unassigned = todos.find(t=>t.key==='docUnassigned')
  assert.equal(pending.link,'/hr/wage-review?status=PENDING&month=all')
  assert.equal(pending.count,1)
  assert.equal((await send(reviewer,'GET','service/wage?status=PENDING')).total,pending.count)
  assert.equal(unassigned.link,'/service/documents?status=SUBMITTED')
  assert.equal(unassigned.count,1)
  assert.equal((await send(reviewer,'GET',unassigned.link.slice(1))).total,unassigned.count)
  const multi = await staff('multi',campusId,['order.all'])
  await db.user.update({where:{staffNo:'multi'},data:{manageCampuses:{create:{campusId:west.id}}}})
  await db.vipPackage.create({data:{studentId:outside.id,name:'Local',totalHours:2}})
  await db.order.create({data:{...order,orderNo:'West',campusId:west.id,salesId:null,installments:{create:{amount:1000,dueDate:day(-5)}}}})
  const dashboard = await send(multi,'GET','service/dashboard')
  const matrix = dashboard.campusExceptions
  assert.deepEqual(matrix.columns,['lateOrders','renewDue'])
  assert.equal(matrix.items.length,2)
  for (const [route,key] of [[debts,'lateOrders'],[renew,'renewDue']]) {
    const url = route+'?due=1&campusId='
    assert.equal((await send(manage,'GET',url+west.id)).total,0)
    assert.equal((await send(peer,'GET',url+campusId)).total,0)
    assert.equal((await send(other,'GET',url+west.id)).total,1)
    for (const item of matrix.items) {
      assert.equal('rollcall' in item,false)
      assert.equal((await send(multi,'GET',url+item.campusId)).total,item[key])
    }
    assert.equal(matrix.items.reduce((n,item)=>n+item[key],0),dashboard.todos.find(t=>t.key===key).count)
  }
  console.log(`PASS: ${checks} HTTP checks — trials, scope, renewal reminders, plans and payment allocation`)
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  for (const path of Object.keys(webFiles)) unlinkSync(path)
  rmdirSync(assets); rmdirSync(join(dir,'web'))
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
