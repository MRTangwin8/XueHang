/** 项目根目录：node --import tsx scripts/check-operations.mts。使用进程内请求和空白临时 SQLite。 */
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
const dir = mkdtempSync(join(tmpdir(), 'xh-operations-'))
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
  const booking = { sessionId:a.id,status:'BOOKED' }
  const reserved = await send(sales,'POST',trial,booking)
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
  assert.equal(await recycleIdleCustomers(),1)
  await db.customer.update({where:{id:c.id},data:{ownerId}})
  const again = await send(sales,'POST',trial,{...booking,updatedAt:cancelled.updatedAt})
  await db.session.update({where:{id:a.id},data:{startAt:new Date(Date.now()-5000)}})
  await send(sales,'POST',trial,{...attended,updatedAt:again.updatedAt})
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
  assert.equal((await send(sales,'GET',renew+'?hours=2&due=1')).total,0)
  const contact = {lastId:null,status:'CONTACTED',note:'Call',nextDate:day(1)}
  for(const token of [peer,other]) {
    assert.equal((await send(token,'GET',renew)).total,0)
    await send(token,'POST',path,contact,403)
  }
  const saved = await send(sales,'POST',path,contact)
  assert.equal((await send(sales,'GET',renew+'?due=1')).total,0)
  await send(sales,'POST',path,contact,409)
  const reached = await send(sales,'POST',path,{...contact,lastId:saved.id,nextDate:day(0)})
  assert.equal((await send(sales,'GET',renew+'?due=1')).total,1)
  await send(sales,'POST',path,{...contact,lastId:reached.id,status:'RENEWED'})
  assert.equal((await send(sales,'GET',renew)).renewed,1)
  assert.equal((await send(sales,'GET',path)).length,3)
  assert.equal(await db.order.count(),0)
  const order = {studentId,campusId,salesId:ownerId,payableAmount:1000,listAmount:1000,orderNo:'J'}
  const o = await db.order.create({data:order})
  await db.order.create({data:{...order,orderNo:'C',currency:'CNY'}})
  const debts='operations/debts', plan=debts+'/'+o.id
  const input={updatedAt:o.updatedAt.toISOString(),rows:[{dueDate:day(0),amount:600},{dueDate:day(-1),amount:400}]}
  for(const token of [peer,other]) assert.equal((await send(token,'GET',debts)).total,0)
  await send(sales,'PUT',plan,input,403)
  await send(other,'PUT',plan,input,403)
  await send(manage,'PUT',plan,{...input,rows:input.rows.slice(1)},400)
  await send(manage,'PUT',plan,{...input,rows:input.rows.map(r=>({...r,dueDate:day(0)}))},400)
  await send(manage,'PUT',plan,input)
  await send(manage,'PUT',plan,input,409)
  const initial = await send(sales,'GET',debts)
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
  assert.equal(timers.length,3)
  assert.ok(timers.every(timer=>timer._destroyed))
  console.log(`PASS: ${checks} HTTP checks — trials, scope, renewal reminders, plans and payment allocation`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
