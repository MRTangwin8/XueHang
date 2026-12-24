/** 项目根目录：node --import tsx scripts/check-billing.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'

import { createRequire } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-billing-'))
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
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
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

  const { RULES } = await import('../server/src/dict.ts')
  const { runBilling } = await import('../server/src/modules/billing/jobs.ts')
  await app.ready()
  Object.assign(RULES,{billingEnabled:true,billingPortal:true,billingRemindBefore:7,billingRemindLate:3})
  const admin = (await staff('Admin',campusId,['*'])).token
  const perms = ['order.all','order.billing']
  const local = (await staff('Local',campusId,perms)).token
  const remote = (await staff('Remote',west.id,perms)).token
  const reader = (await staff('Reader',campusId,perms,true)).token
  const sales = await staff('Sales',campusId,['order.pay','order.view'])
  const peer = (await staff('Peer',campusId,['order.view','order.pay'])).token
  const s = await db.student.create({data:{name:'Student',studentNo:'A',campusId}})
  const other = await db.student.create({data:{name:'Other',studentNo:'B',campusId}})
  const token = signToken(app,'student',s.id,null), outsider = signToken(app,'student',other.id,null)
  const plan = ['2026-12-10','2027-01-01','2027-02-01'].map(dueDate=>({dueDate,amount:100}))
  const data = {studentId:s.id,campusId,salesId:sales.id,payableAmount:300,listAmount:310,discountAmount:10,items:{create:[{name:'Math',price:310}]}}
  const {id:orderId} = await db.order.create({data:{...data,orderNo:'SO1',installments:{create:plan}}})
  const plain = await db.order.create({data:{...data,orderNo:'SO2',currency:'CNY'}})
  const get = (path:string,who=admin,status=200)=>request(who,'GET','billing'+path,undefined,status)
  const post = (path:string,body:object,status=200,who=admin)=>request(who,'POST','billing/'+path,body,status)
  const inv = (body:object,status=200,who=admin)=>post('invoices',{orderId,source:'balance',...body},status,who)
  await inv({},400)
  await request(local,'PUT','billing/settings',{base:{issuerName:'No'}},403)
  await request(local,'PUT','billing/settings',{campuses:{[west.id]:{bank:'No'}}},403)
  await request(admin,'PUT','billing/settings',{base:{sealUrl:'/uploads/../fake.png'}},400)
  await request(admin,'PUT','billing/settings',{base:{issuerName:'School',bank:'secret-account',registrationNo:'T1234567890123'}})
  await request(local,'PUT','billing/settings',{campuses:{[campusId]:{issuerName:'East Campus'}}})
  const logs = await db.operationLog.findMany({where:{entityId:'billing'}})
  assert.ok(JSON.stringify(logs).includes('bankChanged') && !JSON.stringify(logs).includes('secret-account'))
  assert.ok(!JSON.stringify(await get('/settings',reader)).includes('secret-account'))
  assert.equal((await get('/pending?dueBefore=2027-02-01',sales.token)).total,4)
  for (const who of [peer,remote]) {
    assert.equal((await get('/pending',who)).total,0)
    await inv({},404,who)
  }
  const full = await inv({},200,sales.token)
  assert.equal(full.snapshot.lines[1].amount,-10)
  assert.equal(full.snapshot.issuer.issuerName,'East Campus')
  assert.equal(full.snapshot.bank,'secret-account')
  assert.ok(!JSON.stringify(await get('/documents?ids='+full.id,reader)).includes('secret-account'))
  await get('/documents?ids='+full.id,peer,403)
  const lines = [6,6].map(amount=>({name:'Fee',tax:'T10',amount}))
  await inv({source:'custom',amount:301},400)
  await inv({source:'custom',amount:13,lines},400)
  await inv({source:'custom',amount:12,lines,orderId:plain.id},400)
  const partial = await inv({source:'custom',amount:12,lines,notifyStudent:true})
  assert.equal(partial.snapshot.taxes.tax,1)
  assert.equal(partial.settleAt,12)
  assert.equal(+partial.serial.slice(-5),+full.serial.slice(-5)+1)
  assert.equal(await db.notification.count({where:{title:'有新的请求书',studentId:s.id}}),1)
  // 已开过「全部未收」的，各期不再算待开，批量也不能重复开
  const waiting = async (id:number)=>(await get('/pending?dueBefore=2027-02-01')).items.filter((i:any)=>i.orderId===id).length
  assert.equal(await waiting(orderId),0)
  assert.equal((await post('invoices/batch',[{orderId,dueOn:plan[1].dueDate}])).failed.length,1)
  await post(`${full.id}/void`,{reason:'redo'})
  assert.equal(await waiting(orderId),3)
  // 没有分期的订单填了缴费期限后，也不再待开
  assert.equal(await waiting(plain.id),1)
  const dated = await inv({orderId:plain.id,dueOn:'2026-12-31'})
  assert.equal(await waiting(plain.id),0)
  assert.equal((await post('invoices/batch',[{orderId:plain.id,dueOn:null}])).failed.length,1)
  assert.equal((await get('/documents?ids='+dated.id))[0].voidedAt,null)
  const batch = await post('invoices/batch',[{orderId,dueOn:plan[1].dueDate},{orderId,dueOn:plan[2].dueDate},{orderId,dueOn:'2028-01-01'}])
  assert.equal(batch.failed.length,1)
  const [second,third] = batch.success
  assert.deepEqual([second.settleAt,third.settleAt],[200,300])
  await get('/portal/documents/'+second.id,outsider,404)
  await get('/portal/documents/'+second.id,token)
  assert.equal((await get('/portal',outsider)).documents.length,0)
  const run = (date:string)=>runBilling(new Date(date+'T03:00:00Z'))
  await runBilling(new Date('2026-12-03T00:00:00Z'))
  assert.equal(await db.billingReminder.count(),0)
  await run('2026-12-03')
  await db.orderInstallment.deleteMany({where:{orderId}})
  await db.orderInstallment.createMany({data:plan.map(r=>({...r,orderId}))})
  await run('2026-12-04')
  assert.equal(await db.billingReminder.count(),1)
  await run('2026-12-10')
  await run('2026-12-13')
  assert.equal(await db.billingReminder.count(),3)
  assert.equal(await db.notification.count({where:{userId:sales.id,title:'学费缴纳提醒'}}),1)
  const pay = async (paidAt:string,amount:number)=>request(admin,'POST',`orders/${orderId}/payments`,{paidAt,amount,method:'银行转账'})
  await pay('2026-03-31T04:00:00Z',200)
  const p = await db.payment.findFirstOrThrow({where:{orderId}})
  const docs = await get(`/documents?ids=${second.id},${third.id}`)
  assert.equal(docs[0].state,'SETTLED')
  assert.ok(['OPEN','OVERDUE'].includes(docs[1].state))
  await run('2027-01-01')
  assert.equal(await db.billingReminder.count(),3)
  const issue = ()=>app.inject({url:'/api/billing/receipts',method:'POST',headers:{authorization:'Bearer '+admin},payload:{paymentId:p.id}})
  const results = await Promise.all([issue(),issue()])
  assert.deepEqual(results.map(r=>r.statusCode).sort(),[200,409])
  const first = results.find(r=>r.statusCode===200)!.json()
  assert.equal(first.serial,'RCP-2025-00001')
  const del = (status:number)=>request(admin,'DELETE','orders/payments/'+p.id,undefined,status)
  await del(409)
  assert.equal((await request(admin,'GET','orders/'+orderId)).payments[0].deletable,false)
  assert.equal((await request(admin,'GET','orders/payments')).items[0].deletable,false)
  await post(`receipts/${first.id}/reissue`,{lines},400)
  await del(409)
  const copy = await post(`receipts/${first.id}/reissue`,{addressee:'New'})
  assert.equal(copy.replacesId,first.id)
  assert.equal(copy.serial,'RCP-2025-00002')
  await get('/portal/documents/'+first.id,token,404)
  await pay('2026-04-01T04:00:00Z',100)
  const next = await db.payment.findFirstOrThrow({where:{orderId,amount:100}})
  assert.equal((await post('receipts',{paymentId:next.id})).serial,'RCP-2026-00001')
  // 同一天先缴费后退费，领收书要显示「此后有退费」
  const sameDay = (await get('')).items.find((d:any)=>d.paymentId===next.id)
  assert.equal(sameDay.state,'VALID')
  const back = await db.refund.create({data:{orderId,amount:1,refundedAt:next.paidAt}})
  assert.equal((await get('/documents?ids='+sameDay.id))[0].state,'REFUNDED')
  await db.refund.delete({where:{id:back.id}})
  await run('2027-02-01')
  assert.equal(await db.billingReminder.count(),3)
  RULES.billingEnabled=false
  await del(409)
  await get('',admin,403)
  await get('/portal',token,403)
  await inv({},403)
  RULES.billingEnabled=true
  await post(`${copy.id}/void`,{reason:'wrong'})
  await post(`${copy.id}/void`,{reason:'again'},409)
  await del(200)
  assert.equal((await get('/documents?ids='+copy.id))[0].state,'VOID')
  await db.order.update({where:{id:orderId},data:{payableAmount:400}})
  await inv({source:'installment',dueOn:plan[2].dueDate},400)
  await run('2027-02-04')
  assert.equal(await db.billingReminder.count(),3)
  await db.order.update({where:{id:orderId},data:{payableAmount:300}})
  RULES.billingEnabled=false
  await run('2027-02-04')
  assert.equal(await db.billingReminder.count(),3)
  RULES.billingEnabled=true
  await run('2027-02-04')
  assert.equal(await db.billingReminder.count(),4)
  RULES.billingPortal=false
  await get('/portal',token,403)
  console.log(`${checks} HTTP checks passed; concurrency and reminder assertions passed`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
