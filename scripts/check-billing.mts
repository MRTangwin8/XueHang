/** 项目根目录：node --import tsx scripts/check-billing.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { homeFees } from '../web/src/modules/billing/homeFees.ts'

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
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-16T12:00:00+09:00') })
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
  const saveSettings=(body:object,status=200)=>request(admin,'PUT','billing/settings',body,status)
  const prior={campuses:{[campusId]:{}}}
  await saveSettings({original:prior,campuses:{[campusId]:{bank:'New'}}})
  await saveSettings({original:prior,campuses:{[campusId]:{invoiceNote:'Note'}}})
  await saveSettings({original:prior,campuses:{[campusId]:{bank:'Old'}}},409)
  assert.equal((await get('/settings')).campuses[campusId].bank,'New')
  await saveSettings({original:{campuses:{[campusId]:{bank:'New'}}},unset:{[campusId]:['bank']}})
  const retired=await db.campus.create({data:{name:'Retired',code:'R'}})
  await saveSettings({campuses:{[retired.id]:{bank:'Archive'}}})
  await db.campus.update({where:{id:retired.id},data:{deletedAt:new Date()}})
  assert.equal((await get('/settings')).campuses[retired.id],undefined)
  await saveSettings({base:{phone:'123'}})
  await db.campus.update({where:{id:retired.id},data:{deletedAt:null}})
  assert.equal((await get('/settings')).campuses[retired.id].bank,'Archive')
  const pending = await get('/pending?dueBefore=2027-02-01',sales.token)
  assert.equal(pending.total,4)
  const campusDay = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
  for (const item of pending.items) assert.equal(item.state,item.dueOn && item.dueOn<campusDay ? 'OVERDUE':'OPEN')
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
  const mismatch=await post('invoices/batch',[{orderId,dueOn:plan[1].dueDate,expectedAmount:99,notifyStudent:true}])
  assert.deepEqual([mismatch.failed.length,mismatch.success.length,await waiting(orderId)],[1,0,3])
  assert.equal(await db.notification.count({where:{title:'有新的请求书',studentId:s.id}}),1)
  const batch = await post('invoices/batch',[{orderId,dueOn:plan[1].dueDate,index:2,expectedAmount:100},{orderId,dueOn:plan[2].dueDate,index:3,expectedAmount:100},{orderId,dueOn:'2028-01-01'}])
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
  const paymentBody = { paidAt:'2026-03-31T04:00:00Z',amount:200,method:'银行转账',requestId:randomUUID() }
  await request(admin,'POST',`orders/${orderId}/payments`,paymentBody)
  const p = await db.payment.findFirstOrThrow({where:{orderId}})
  const changedDate = await request(admin,'POST',`orders/${orderId}/payments`,{...paymentBody,paidAt:'2026-04-01T04:00:00Z'},409)
  assert.equal(changedDate.details.originalId,p.id)
  assert.equal(await db.payment.count({where:{orderId}}),1)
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
  const enroll = await staff('Enroll',campusId,['student.enroll'])
  const learner = await db.student.create({data:{name:'New',studentNo:'NEW',campusId,salesId:enroll.id}})
  const draft = {studentId:learner.id,currency:'JPY',items:[{kind:'GENERAL',name:'Math',price:100,quantity:1,amount:100}]}
  const firstPayment = {method:'现金',amount:50}
  await request(enroll.token,'POST','orders',{...draft,firstPayment},403)
  await request(enroll.token,'POST','orders',{...draft,firstPayment,quoteId:1},403)
  assert.equal(await db.order.count({where:{studentId:learner.id}}),0)
  assert.equal((await request(enroll.token,'POST','orders',draft)).paidAmount,0)
  await db.student.update({where:{id:learner.id},data:{salesId:sales.id}})
  const paid = await request(sales.token,'POST','orders',{...draft,firstPayment})
  assert.equal(paid.paidAmount,50)
  assert.equal(await db.payment.count({where:{orderId:paid.id,amount:50}}),1)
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
  const changed = await db.order.create({ data: { ...data, orderNo: 'CHANGED', installments: { create: plan } } })
  const original = await inv({ orderId: changed.id, source: 'installment', dueOn: plan[2].dueDate })
  const saved = await db.billingDocument.findUniqueOrThrow({ where: { id: original.id } })
  await db.order.update({ where: { id: changed.id }, data: { payableAmount: 200, discountAmount: 110 } })
  await db.orderInstallment.updateMany({ where: { orderId: changed.id }, data: { amount: 60 } })
  await db.orderInstallment.updateMany({ where: { orderId: changed.id, dueDate: plan[2].dueDate }, data: { amount: 80 } })
  assert.equal((await get('?state=OUTDATED')).items[0].id, original.id)
  const portalDoc = await get('/portal/documents/' + original.id, token)
  assert.equal(portalDoc.state, 'OUTDATED')
  assert.equal(portalDoc.snapshot, null)
  assert.equal(portalDoc.amount, null)
  assert.equal(portalDoc.dueOn, null)
  const portal = await get('/portal', token)
  assert.equal(portal.orders.find((o:any) => o.id === changed.id).next, null)
  assert.equal(portal.documents.find((d:any) => d.id === original.id).snapshot, null)
  assert.equal(await waiting(changed.id), 3)
  await run('2027-02-01')
  assert.equal(await db.billingReminder.count({ where: { orderId: changed.id } }), 0)
  await db.order.update({ where: { id: changed.id }, data: { paidAmount: 200, status: 'PAID' } })
  assert.equal((await get('/portal/documents/' + original.id, token)).state, 'SETTLED')
  await db.order.update({ where: { id: changed.id }, data: { paidAmount: 0, status: 'UNPAID' } })
  const replacement = await inv({ orderId: changed.id })
  assert.equal(replacement.amount, 200)
  const archived = await db.billingDocument.findUniqueOrThrow({ where: { id: original.id } })
  assert.ok(archived.voidedAt)
  assert.equal(archived.snapshot, saved.snapshot)
  await run('2027-02-01')
  assert.equal(await db.billingReminder.count({ where: { orderId: changed.id } }), 1)
  // 降价后旧单的累计金额仍小于新应收，但这一期的金额已经变了
  const lower = await db.order.create({ data: { ...data, orderNo: 'LOWER', installments: { create: plan } } })
  const early = await inv({ orderId: lower.id, source: 'installment', dueOn: plan[0].dueDate })
  const stateOf = async (id: number) => (await get('/documents?ids=' + id))[0].state
  const before = await stateOf(early.id)
  assert.notEqual(before, 'OUTDATED')
  await db.order.update({ where: { id: lower.id }, data: { payableAmount: 240 } })
  await db.orderInstallment.updateMany({ where: { orderId: lower.id }, data: { amount: 80 } })
  assert.equal(await stateOf(early.id), 'OUTDATED')
  assert.equal(await waiting(lower.id), 3)
  // 只改后面的分期，前面的请求书仍然有效
  await db.order.update({ where: { id: lower.id }, data: { payableAmount: 260 } })
  await db.orderInstallment.updateMany({ where: { orderId: lower.id, dueDate: plan[0].dueDate }, data: { amount: 100 } })
  assert.equal(await stateOf(early.id), before)
  assert.equal(await waiting(lower.id), 2)
  const whole = await inv({ orderId: lower.id, lines: [{ name: 'Math', amount: 260, tax: 'NONE' }] })
  await db.order.update({ where: { id: lower.id }, data: { payableAmount: 300 } })
  assert.equal(await stateOf(whole.id), 'OUTDATED')
  // 累计不变、当期变化；旧快照缺字段，但票面不可能超过当前整期。
  const split=await db.order.create({data:{...data,orderNo:'SPLIT',installments:{create:plan}}})
  const target=await inv({orderId:split.id,source:'installment',dueOn:plan[1].dueDate})
  for(const [i,amount] of [150,50].entries()) await db.orderInstallment.updateMany({where:{orderId:split.id,dueDate:plan[i].dueDate},data:{amount}})
  assert.equal(await stateOf(target.id),'OUTDATED')
  const reopen = async () => (await get('?orderId='+split.id)).items.find((r:any)=>r.id===target.id).reopenDueOn
  assert.equal(await reopen(),plan[1].dueDate)
  await db.orderInstallment.updateMany({where:{orderId:split.id,dueDate:plan[1].dueDate},data:{dueDate:'2027-01-15'}})
  assert.equal(await reopen(),null)
  assert.equal((await get('/draft?orderId='+split.id)).amount,300)
  await db.orderInstallment.updateMany({where:{orderId:split.id,dueDate:'2027-01-15'},data:{dueDate:plan[1].dueDate}})
  assert.equal(await waiting(split.id),3)
  assert.equal((await get('/portal/documents/'+target.id,token)).amount,null)
  delete target.snapshot.installment.amount
  delete target.snapshot.paidAmount
  await db.billingDocument.update({where:{id:target.id},data:{snapshot:JSON.stringify(target.snapshot)}})
  assert.equal(await stateOf(target.id),'OUTDATED')
  await request(admin,'POST',`orders/${split.id}/payments`,{amount:150,method:'现金'})
  assert.equal(await reopen(),plan[1].dueDate)
  assert.equal((await get('/portal/documents/'+target.id,token)).amount,null)
  assert.equal((await get('/pending?dueBefore=2027-02-01')).items.find((r:any)=>r.orderId===split.id && r.dueOn===plan[1].dueDate).amount,50)
  assert.equal((await inv({orderId:split.id,source:'installment',dueOn:plan[1].dueDate})).amount,50)
  async function legacy(doc:any) {
    delete doc.snapshot.paidAmount
    if (doc.snapshot.installment) delete doc.snapshot.installment.amount
    await db.billingDocument.update({where:{id:doc.id},data:{snapshot:JSON.stringify(doc.snapshot)}})
  }
  const partialOrder=await db.order.create({data:{...data,orderNo:'OLD-PART',installments:{create:plan}}})
  const partBody={orderId:partialOrder.id,source:'installment',dueOn:plan[0].dueDate}
  const oldPart=await inv(partBody)
  await legacy(oldPart)
  await request(admin,'POST',`orders/${partialOrder.id}/payments`,{amount:40,method:'现金'})
  const home=await get('/portal',token)
  const homeDoc=home.documents.find((d:any)=>d.id===oldPart.id)
  assert.equal(homeDoc.amount,100)
  assert.equal(homeDoc.unpaid,60)
  const homeRows=homeFees({orders:home.orders.filter((o:any)=>o.id===partialOrder.id),documents:[homeDoc]})
  assert.deepEqual(homeRows.map(r=>[r.amount,r.to]),[[60,`/portal/billing/print/${oldPart.id}`]])
  const smaller=await inv(partBody)
  await legacy(smaller)
  assert.equal(smaller.amount,60)
  assert.notEqual(await stateOf(smaller.id),'OUTDATED')
  assert.equal(await waiting(partialOrder.id),2)
  const backdated=await db.order.create({data:{...data,orderNo:'REVERSE'}})
  const payment=await request(admin,'POST',`orders/${backdated.id}/payments`,{amount:40,method:'现金'})
  const remainder=await inv({orderId:backdated.id})
  assert.equal(remainder.amount,260)
  const extraPay=await request(admin,'POST',`orders/${backdated.id}/payments`,{amount:20,method:'现金'})
  assert.equal((await get('/portal/documents/'+remainder.id,token)).unpaid,240)
  await request(admin,'DELETE','orders/payments/'+extraPay.payment.id)
  await request(admin,'DELETE','orders/payments/'+payment.payment.id)
  assert.equal(await stateOf(remainder.id),'OUTDATED')
  await legacy(remainder)
  assert.equal(await stateOf(remainder.id),'OUTDATED')
  assert.equal(await waiting(backdated.id),1)
  const customOrder=await db.order.create({data:{...data,orderNo:'CUSTOM-REVERSE'}})
  const deposit=await request(admin,'POST',`orders/${customOrder.id}/payments`,{amount:40,method:'现金'})
  const custom=await inv({orderId:customOrder.id,source:'custom',amount:60})
  assert.notEqual(await stateOf(custom.id),'OUTDATED')
  const partPay=await request(admin,'POST',`orders/${customOrder.id}/payments`,{amount:20,method:'现金'})
  assert.equal((await get('/portal/documents/'+custom.id,token)).unpaid,40)
  await request(admin,'DELETE','orders/payments/'+partPay.payment.id)
  await request(admin,'DELETE','orders/payments/'+deposit.payment.id)
  assert.equal(await stateOf(custom.id),'OUTDATED')
  await legacy(custom)
  assert.equal(await stateOf(custom.id),'OUTDATED')
  assert.equal(await waiting(customOrder.id),1)
  // 扫描返回、逐单写提醒之前缴清，不能发出扫描时的旧金额。
  const race=await db.order.create({data:{...data,orderNo:'RACE',installments:{create:[{dueDate:'2030-03-01',amount:300}]}}})
  const scan=db.order.findMany
  let settled=false
  try {
    db.order.findMany=(async (args:any)=>{
      const orders=await scan(args)
      if (!settled && orders.some(r=>r.id===race.id)) {
        settled=true
        await request(admin,'POST',`orders/${race.id}/payments`,{amount:300,method:'现金'})
      }
      return orders
    }) as typeof scan
    await run('2030-03-01')
  } finally { db.order.findMany=scan }
  assert.ok(settled)
  assert.equal(await db.billingReminder.count({where:{orderId:race.id}}),0)
  // 学员删除后，仍能核销历史收据，不能再开单。
  await db.student.update({where:{id:s.id},data:{deletedAt:new Date()}})
  assert.ok((await get('?orderId='+orderId,local)).items.find((r:any)=>r.id===sameDay.id).student.deletedAt)
  await get('/documents?ids='+sameDay.id,remote,403)
  await post(`receipts/${sameDay.id}/reissue`,{},404)
  await inv({orderId:backdated.id},404)
  await post(`${sameDay.id}/void`,{reason:'duplicate'})
  await request(admin,'DELETE','orders/payments/'+next.id)
  RULES.billingPortal=false
  await get('/portal',token,403)
  console.log(`${checks} HTTP checks passed; concurrency and reminder assertions passed`)
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
