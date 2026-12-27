/** 项目根目录：node --import tsx scripts/check-orders.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { lineAmount, productLines, splitPlan, outstanding, requestId, submission, originalSubmission } from '../web/src/modules/orders/charges.ts'
import { createRequire, stripTypeScriptTypes } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-orders-'))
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
const { once, cleanOnce } = await import('../server/src/lib/once.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const app = await buildApp({ jobs: false })
let checks = 0
async function request(token: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, payload?: object, expected = 200) {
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
  const me = await staff('Sales',campusId,['student.enroll','order.pay','order.view','order.refund','crm.customer.view'])
  const peer = await staff('Peer',campusId,['order.pay','crm.customer.view','crm.pool'])
  const other = await staff('West',west.id,['order.all','order.pay','crm.customer.all'])
  const teacher = await staff('Teacher',campusId,[])
  await db.user.update({ where:{id:teacher.id},data:{identity:'TEACHER'} })
  const {id:studentId} = await db.student.create({data:{campusId,name:'A',studentNo:'A',salesId:me.id}})
  const student2 = await db.student.create({data:{campusId,name:'B',studentNo:'B',salesId:me.id}})
  const {id:customerId} = await db.customer.create({data:{name:'A',campusId,ownerId:me.id,studentId}})
  const pkg = await db.courseProduct.create({data:{type:'PACKAGE',name:'Bundle',price:900,originalPrice:1200,vipHours:20,campusId}})
  const foreign = await db.courseProduct.create({data:{type:'SINGLE',name:'West',price:50,campusId:west.id}})
  const general = {kind:'GENERAL',name:'Custom',price:900,quantity:1,amount:900}
  const product = {...general,productId:pkg.id,listPrice:1}
  const vip = {kind:'VIP',name:'VIP',price:101,quantity:1,hours:0.5,amount:51,subject:'Math',teacherIds:[teacher.id]}
  const [bundle,included] = productLines({...pkg,type:'PACKAGE'})
  assert.equal(included.hours,20)
  assert.equal(included.amount,0)
  assert.equal(lineAmount({...vip,kind:'VIP'}),51)
  assert.deepEqual(splitPlan(100,3,'2027-01-31'),[{dueDate:'2027-01-31',amount:33},{dueDate:'2027-02-28',amount:33},{dueDate:'2027-03-31',amount:34}])
  const items = [{...bundle,listPrice:1},{...included,price:101,subject:'Math',teacherIds:[teacher.id]},vip]
  const plan = [{dueDate:'2027-01-01',amount:450},{dueDate:'2027-02-01',amount:450}]
  const firstPayment = {method:'现金',amount:400}
  const body = {studentId,currency:'JPY',items,discountAmount:51,discountReason:'其他',installments:plan,firstPayment}
  const post = (data:object,code=200)=>request(me.token,'POST','orders',{studentId,...data},code)
  for (const bad of [{items:[]},{items:Array(51).fill(general)},{items:[{...general,amount:2147483648}]},
    {items:[{...general,productId:foreign.id}]},{items:[{...vip,hours:0.255}]},{items:[{...general,name:'x'.repeat(192)}]},{items:[{...vip,teacherIds:[peer.id]}]},
    {items:[general],discountAmount:901,discountReason:'其他'},{items:[general],discountAmount:10},
    {items:[general],installments:[plan[0]]},{items:[general],installments:[plan[0],plan[0]]},
    {items:[general],firstPayment:{...firstPayment,amount:901}},{packageId:pkg.id,classMode:'CLASS'}]) await post(bad,400)
  for (const u of [peer,other]) await request(u.token,'POST','orders',body,403)
  const draft = structuredClone(body)
  const frozen = submission(draft)
  draft.items[2].teacherIds!.push(peer.id)
  draft.installments[0].amount = 1
  draft.firstPayment.amount = 1
  assert.deepEqual(frozen,body)
  const enroll = {...frozen,requestId:requestId()}
  await post({...enroll,firstPayment:{...firstPayment,amount:901}},400)
  const [o,again] = await Promise.all([post(enroll),post(enroll)]), path = 'orders/'+o.id
  assert.deepEqual(again,o)
  assert.deepEqual(await post(enroll),o)
  assert.equal((await post({...enroll,firstPayment:{...firstPayment,amount:399}},409)).details.originalId,o.id)
  assert.deepEqual(o.items.map((i:any)=>i.name),items.map(i=>i.name))
  assert.equal(await db.order.count({where:{studentId}}),1)
  assert.equal(await db.payment.count({where:{orderId:o.id}}),1)
  assert.equal(outstanding(o),500)
  const get = ()=>request(me.token,'GET',path)
  let d = await get()
  assert.deepEqual([o.packageId,o.classMode,o.vipHours,o.vipContent,o.listAmount,o.payableAmount,o.paidAmount],[pkg.id,'BOTH',20.5,'Math',1251,900,400])
  assert.equal(d.items[0].listPrice,1200)
  assert.equal(d.items[1].amount,0)
  assert.equal(d.items[2].amount,51)
  assert.equal(d.items[1].teachers[0].name,'Teacher')
  assert.equal(d.vipPackages.length,2)
  assert.equal(d.installments.length,2)
  assert.equal(d.access.canEditItems,true)
  const log = await db.operationLog.findFirstOrThrow({where:{entity:'Order',entityId:String(o.id),action:'create'}})
  assert.equal(JSON.parse(log.detail!).reductions[0].originalPrice,1200)
  const put = (data:object,code=200)=>request(me.token,'PUT',path,{updatedAt:d.updatedAt,...data},code)
  for (const u of [peer,other]) {
    await request(u.token,'GET',path,undefined,403)
    await request(u.token,'PUT',path,{updatedAt:d.updatedAt,note:'no'},403)
  }
  await db.courseProduct.update({where:{id:pkg.id},data:{active:false}})
  await post({items:[product]},400)
  const vid=d.items[1].vipPackageId
  await db.vipPackage.update({where:{id:vid},data:{totalHours:22,usedHours:5,pendingHours:1,name:'Manual',subject:'Manual'}})
  await put({items:[d.items[0],d.items[2]]},400)
  await put({items:[d.items[0],{...d.items[1],hours:3},d.items[2]]},400)
  await put({discountAmount:600,installments:[]},400)
  await put({discountAmount:52},400)
  await put({items:[d.items[0],{...d.items[1],hours:10},d.items[2]]})
  await put({note:'stale'},409)
  const newer=await get()
  assert.ok(newer.updatedAt>d.updatedAt)
  d=newer
  const v=await db.vipPackage.findUniqueOrThrow({where:{id:vid}})
  assert.deepEqual([v.totalHours,v.name,v.subject],[12,'Manual','Manual'])
  await put({discountAmount:52,installments:[]})
  d=await get()
  assert.equal(d.installments.length,0)
  assert.equal(d.payableAmount,899)
  const second=d.items[2].vipPackageId
  const session=await db.session.create({data:{campusId,kind:'VIP',title:'A',vipPackageId:second,startAt:new Date(),endAt:new Date(Date.now()+3600000)}})
  await put({items:d.items.slice(0,2)},400)
  await db.session.update({where:{id:session.id},data:{status:'CANCELLED'}})
  await db.vipPackage.update({where:{id:second},data:{deletedAt:new Date()}})
  await put({items:[...d.items.slice(0,2),{...d.items[2],hours:3}]},400)
  await put({items:d.items.slice(0,2)})
  await request(me.token,'POST',path+'/refunds',{amount:400})
  d=await get()
  assert.equal(d.access.canEditItems,false)
  await put({items:d.items},400)
  const legacy=await db.order.create({data:{orderNo:'OLD',studentId,campusId,salesId:me.id,listAmount:600,payableAmount:600,items:{create:{name:'Old',price:200,quantity:3}},
    vipPackages:{create:{name:'Gift',subject:'Old',studentId,totalHours:7}}},include:{items:true}})
  const oldPath='orders/'+legacy.id
  const old=await request(me.token,'PUT',oldPath,{updatedAt:legacy.updatedAt,note:'old'})
  assert.equal(old.payableAmount,600)
  const oldEdit=await request(me.token,'PUT',oldPath,{updatedAt:old.updatedAt,items:[{...legacy.items[0],amount:600}]})
  assert.deepEqual([oldEdit.classMode,oldEdit.vipHours,oldEdit.vipContent],['BOTH',7,'Old'])
  const toVoid=await post({items:[vip]})
  await db.vipPackage.updateMany({where:{orderId:toVoid.id},data:{pendingHours:0.5}})
  await request(me.token,'POST',`orders/${toVoid.id}/cancel`,{},400)
  assert.equal((await request(me.token,'GET','orders/'+toVoid.id)).status,'UNPAID')
  await db.vipPackage.updateMany({where:{orderId:toVoid.id},data:{pendingHours:0}})
  await request(me.token,'POST',`orders/${toVoid.id}/cancel`)
  assert.equal(await db.vipPackage.count({where:{orderId:toVoid.id,deletedAt:null}}),0)
  const cancelled=await request(me.token,'GET','orders/'+toVoid.id)
  assert.ok(cancelled.payableAmount>0)
  assert.equal(outstanding(cancelled),0)
  assert.match((await request(me.token,'POST',`orders/${toVoid.id}/payments`,{method:'现金',amount:1},400)).message,/登记到账/)
  await request(me.token,'PUT','orders/'+toVoid.id,{updatedAt:cancelled.updatedAt,items:[general]},400)
  const base='orders/quotes', quote={customerId,title:'A',items:[general],currency:'CNY',validUntil:'2020-01-01',installments:plan}
  const q=await request(me.token,'POST',base,quote), qp=base+'/'+q.id
  assert.equal(q.expired,true)
  assert.equal((await request(me.token,'GET',base+'?customerId='+customerId)).length,1)
  for (const u of [peer,other]) {
    await request(u.token,'GET',qp,undefined,403)
    await request(u.token,'POST',base,quote,403)
  }
  await request(me.token,'PUT',qp,{...quote,title:'B',version:0})
  await request(me.token,'PUT',qp,{...quote,version:0},409)
  await request(me.token,'POST',qp+'/status',{status:'ACCEPTED',version:0},409)
  await request(me.token,'POST',qp+'/status',{status:'ACCEPTED',version:1})
  const copy=await request(me.token,'POST',qp+'/copy')
  assert.equal(copy.status,'DRAFT')
  await db.quote.update({where:{id:copy.id},data:{items:'{',installments:'[null]'}})
  const broken=await request(me.token,'GET',base+'/'+copy.id)
  assert.deepEqual([broken.items,broken.installments],[[],[]])
  await request(me.token,'DELETE',base+'/'+copy.id)
  await request(me.token,'GET',base+'/'+copy.id,undefined,404)
  const pool = await db.customer.create({data:{name:'Pool',campusId}})
  assert.deepEqual(await request(peer.token,'GET',base+'?customerId='+pool.id),[])
  await request(peer.token,'POST',base,{...quote,customerId:pool.id},403)
  const plain=await post({items:[{...general,amount:0}]})
  assert.equal(plain.payableAmount,0)
  const changed=await request(me.token,'PUT','orders/'+plain.id,{updatedAt:plain.updatedAt,items:[{...vip,teacherIds:[]},general]})
  const added=await request(me.token,'GET','orders/'+plain.id)
  assert.equal(added.vipPackages.length,1)
  await request(me.token,'PUT','orders/'+plain.id,{updatedAt:changed.updatedAt,items:[added.items[1]]})
  assert.ok((await db.vipPackage.findUniqueOrThrow({where:{id:added.vipPackages[0].id}})).deletedAt)
  const conversion={items:[general],quoteId:q.id,quoteVersion:2,currency:'CNY',installments:plan}
  const beforeConvert=await db.order.count()
  await post({...conversion,quoteVersion:q.version},409)
  assert.equal(await db.order.count(),beforeConvert)
  assert.equal((await request(me.token,'GET',qp)).status,'ACCEPTED')
  await post({...conversion,studentId:student2.id},400)
  const converted=await post(conversion)
  assert.equal(converted.paidAmount,0)
  const count=await db.order.count()
  await post(conversion,409)
  assert.equal(await db.order.count(),count)
  const done=await request(me.token,'GET',qp)
  assert.equal(done.status,'CONVERTED')
  assert.deepEqual(done.order,{orderNo:converted.orderNo})
  await request(me.token,'DELETE',qp,undefined,409)
  await request(me.token,'PUT',qp,{...quote,version:done.version},409)
  // 多收：默认拒绝，确认后放行；多收的订单仍可改备注；待收不被多收抵掉
  const over=await post({items:[general]}), op='orders/'+over.id
  await request(me.token,'POST',op+'/payments',{method:'现金',amount:901},400)
  await request(me.token,'POST',op+'/payments',{method:'现金',amount:5000,allowOver:true})
  const paidOver=await request(me.token,'GET',op)
  await request(me.token,'PUT',op,{updatedAt:paidOver.updatedAt,note:'多收'})
  const unpaid=await post({items:[general]})
  const listed=await request(me.token,'GET','orders?studentId='+studentId)
  const owed=(await db.order.findMany({where:{studentId,currency:'JPY',status:{in:['UNPAID','PARTIAL']}}})).reduce((n,x)=>n+x.payableAmount-x.paidAmount,0)
  assert.equal(listed.sums.JPY.outstanding,owed)
  assert.ok(owed>=900)
  assert.deepEqual(listed.items.find((x:{id:number})=>x.id===unpaid.id).items,[{name:'Custom'}])
  // 全额退费时结束课时包
  const left=await post({items:[vip],firstPayment:{method:'现金',amount:51}})
  const refundPath=`orders/${left.id}/refunds`
  const before=await request(me.token,'GET','orders/'+left.id)
  // 逐包退费：跨单、旧摘要和已结束的包都不能混入；退完也不自动结束剩下的包。
  const split=await post({items:[vip,{...vip,subject:'English'}],firstPayment:{method:'现金',amount:102}})
  const splitPath='orders/'+split.id, splitRefund=splitPath+'/refunds'
  const snapshot=await request(me.token,'GET',splitPath)
  const [a,b]=snapshot.vipPackages.map((v:{id:number})=>v.id)
  await request(me.token,'POST',splitRefund,{amount:10,finishVipIds:[a,before.vipPackages[0].id]},409)
  await db.vipPackage.update({where:{id:a},data:{pendingHours:0.5}})
  await request(me.token,'POST',splitRefund,{amount:10,finishVipIds:[a],packVersion:snapshot.packVersion},409)
  const current=await request(me.token,'GET',splitPath)
  assert.equal(current.refundedAmount,0)
  await request(me.token,'POST',splitRefund,{amount:10,finishVipIds:[a],packVersion:current.packVersion,updatedAt:current.updatedAt})
  await request(me.token,'POST',splitRefund,{amount:10,finishVipIds:[a,b]},409)
  await request(me.token,'POST',splitRefund,{amount:10,finishVipIds:[]})
  await request(me.token,'POST',splitRefund,{amount:82})
  const afterSplit=await request(me.token,'GET',splitPath)
  assert.deepEqual(afterSplit.vipPackages.map((v:{status:string})=>v.status),['FINISHED','ACTIVE'])
  assert.equal(afterSplit.refundedAmount,102)
  const refund={amount:51,finishVip:true,updatedAt:before.updatedAt,packVersion:before.packVersion}
  await db.vipPackage.updateMany({where:{orderId:left.id},data:{pendingHours:0.5}})
  await request(me.token,'POST',refundPath,refund,409)
  assert.equal(await db.refund.count({where:{orderId:left.id}}),0)
  const refreshed=await request(me.token,'GET','orders/'+left.id)
  assert.equal(refreshed.vipPackages[0].status,'ACTIVE')
  await request(me.token,'POST',refundPath,{...refund,packVersion:refreshed.packVersion})
  assert.deepEqual((await db.vipPackage.findMany({where:{orderId:left.id}})).map(x=>x.status),['FINISHED'])
  // 退费后重新收正确的金额
  await request(me.token,'POST',`orders/${left.id}/payments`,{method:'现金',amount:51,updatedAt:before.updatedAt},409)
  await request(me.token,'POST',`orders/${left.id}/payments`,{method:'现金',amount:51})
  const demo=await staff('Demo',campusId,['*'],true)
  const demoOrder=await request(demo.token,'GET','orders/'+left.id)
  assert.ok(!Object.values(demoOrder.access).some(Boolean) && demoOrder.payments.every(p=>!p.deletable))
  // 订单有效期变化时，沿用它的课时包一起变；单独改过的不动
  const vips=async(orderId:number)=>(await db.vipPackage.findMany({where:{orderId,deletedAt:null},orderBy:{id:'asc'}})).map(x=>x.expireAt?.toISOString().slice(0,10)??null)
  const dated=await post({items:[vip,{...vip,expireAt:'2027-01-15'},vip],expireAt:'2027-03-31'}), dp='orders/'+dated.id
  const third=(await db.vipPackage.findMany({where:{orderId:dated.id},orderBy:{id:'asc'}}))[2]
  await db.vipPackage.updateMany({where:{orderId:dated.id,expireAt:new Date('2027-03-31')},data:{expireAt:new Date('2027-03-30T15:00:00Z')}})
  await db.vipPackage.update({where:{id:third.id},data:{expireAt:new Date('2028-01-01')}})
  let cur=await request(me.token,'GET',dp)
  await request(me.token,'PUT',dp,{updatedAt:cur.updatedAt,expireAt:'2027-04-30'})
  assert.deepEqual(await vips(dated.id),['2027-04-30','2027-01-15','2028-01-01'])
  cur=await request(me.token,'GET',dp)
  await request(me.token,'PUT',dp,{updatedAt:cur.updatedAt,expireAt:'2027-05-31',items:cur.items})
  assert.deepEqual(await vips(dated.id),['2027-05-31','2027-01-15','2028-01-01'])
  // 早期没有明细的订单只改备注，应收不变
  const bare=await db.order.create({data:{orderNo:'BARE',studentId,campusId,salesId:me.id,listAmount:550,discountAmount:50,payableAmount:500}})
  await request(me.token,'PUT','orders/'+bare.id,{updatedAt:bare.updatedAt,note:'x'})
  const bareNow=await db.order.findUniqueOrThrow({where:{id:bare.id}})
  assert.deepEqual([bareNow.payableAmount,bareNow.status],[500,'UNPAID'])
  // 商品删除、老师离职后，原行仍可保留
  await db.courseProduct.update({where:{id:pkg.id},data:{active:true}})
  const q0=await request(me.token,'POST','orders/quotes',{customerId,title:'Keep',items:[product,vip]})
  const keep=await post({items:[product,vip]})
  const manager=await staff('Manager',campusId,['student.all','order.all','product.manage'])
  const bonus=await db.courseProduct.create({data:{type:'PACKAGE',name:'Extra',price:100,campusId,packageItems:{create:{productId:foreign.id}}}})
  const multi=await post({items:[product,{...general,productId:bonus.id,amount:100,price:100}]})
  assert.equal((await request(me.token,'GET','orders?packageId='+bonus.id)).items[0].id,multi.id)
  await request(manager.token,'PATCH','orders/products/'+bonus.id,{active:false})
  const disabled=await db.courseProduct.findUniqueOrThrow({where:{id:bonus.id},include:{packageItems:true}})
  assert.deepEqual([disabled.active,disabled.price,disabled.packageItems[0].productId],[false,100,foreign.id])
  await db.courseProduct.update({where:{id:pkg.id},data:{deletedAt:new Date(),originalPrice:5000}})
  await db.user.update({where:{id:teacher.id},data:{status:'LOCKED'}})
  const keepDetail=await request(me.token,'GET','orders/'+keep.id)
  await request(me.token,'PUT','orders/'+keep.id,{updatedAt:keepDetail.updatedAt,items:keepDetail.items})
  assert.equal((await request(me.token,'GET','orders/'+keep.id)).items[0].listPrice,1200)
  const q1=await request(me.token,'PUT','orders/quotes/'+q0.id,{title:'Keep 2',items:q0.items,version:q0.version})
  assert.equal(q1.items[0].listPrice,1200)
  await post({items:[product]},400)
  await post({items:[vip]},400)
  // 销售能打开自己签的外校区订单
  const away=await db.order.create({data:{orderNo:'AWAY',studentId,campusId:west.id,salesId:me.id}})
  await request(me.token,'GET','orders/'+away.id)
  const viewer=await staff('Viewer',campusId,['student.all','order.view'])
  const students=async(token:string)=>(await request(token,'GET','students?scope=all')).items.find((s:any)=>s.id===studentId)
  assert.equal((await students(viewer.token)).latestOrder,undefined)
  assert.deepEqual((await request(viewer.token,'GET','students/'+studentId)).orders,[])
  assert.equal((await students(manager.token)).latestOrder.id,multi.id)
  assert.ok(!(await request(manager.token,'GET','students/'+studentId)).orders.some((r:any)=>r.id===away.id))
  // 原表单重发仍带第一次的版本；已经入账的请求先返回原结果，不再校验旧版本。
  const ordinary = {items:[general],requestId:requestId()}
  const order = await post(ordinary)
  assert.deepEqual(await post(ordinary),order)
  assert.equal((await post({...ordinary,items:[{...general,name:'Changed'}]},409)).details.originalId,order.id)
  const movement = async (kind:string, updatedAt:string) => {
    const payload = {amount:100,method:'现金',requestId:requestId(),updatedAt}
    const send = ()=>request(me.token,'POST',`orders/${order.id}/${kind}s`,payload)
    const [a,b] = await Promise.all([send(),send()])
    assert.deepEqual(a,b)
    assert.deepEqual(await send(),a)
    const retry = (change:object,status=409)=>request(me.token,'POST',`orders/${order.id}/${kind}s`,{...payload,...change},status)
    assert.deepEqual(await retry({updatedAt:a.order.updatedAt},200),a)
    assert.equal((await retry({amount:200})).details.originalId,a[kind].id)
    if(kind==='refund') assert.equal((await retry({finishVipIds:[1]})).details.originalId,a.refund.id)
    return a.order.updatedAt
  }
  await movement('refund',await movement('payment',order.updatedAt))
  assert.equal(await db.payment.count({where:{orderId:order.id}}),1)
  assert.equal(await db.refund.count({where:{orderId:order.id}}),1)
  // 直接执行弹窗的提交函数，冲突后原单可核对，下一次提交才换标识。
  const component = (name:string,start:string,end:string) => {
    const source = readFileSync(join(server,`../web/src/modules/orders/components/${name}.vue`),'utf8')
    return stripTypeScriptTypes(source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start))))
  }
  const conflict = {response:{status:409,data:{message:'Check',details:{originalId:order.id}}}}
  const createDialog = new Function('originalSubmission','conflict',`
    const original={}, reviewing={}, visible={value:true}, saving={}, props={student:{id:1}}, emit=()=>{}
    const draft={name:'Changed'}, formRef={value:{validate:()=>true,payload:()=>draft}}, submission=structuredClone
    let orderRequest='old'
    const ordersApi={create:async()=>{throw conflict}}, requestId=()=>'new'
    ${component('OrderCreateDialog','async function submit()', '</script>')}
    return async()=>{await submit();return [visible.value,reviewing.value,original.value.id,orderRequest,draft.name]}`)(originalSubmission,conflict)
  assert.deepEqual(await createDialog(),[true,true,order.id,'new','Changed'])
  const drawer = new Function('originalSubmission','conflict','paying',`
    let payRequest='pay',refundRequest='refund',loaded=0
    const payDlg={value:paying},refundDlg={value:!paying},original={},busy={},requestId=()=>'new',load=async()=>loaded++,emit=()=>{}
    ${component('OrderDrawer','async function run(', 'const editDlg')}
    return async()=>{await run(async()=>{throw conflict});return [original.value.id,loaded,payRequest,refundRequest,payDlg.value,refundDlg.value]}`)
  assert.deepEqual(await drawer(originalSubmission,conflict,true)(),[order.id,1,'new','refund',true,false])
  assert.deepEqual(await drawer(originalSubmission,conflict,false)(),[order.id,1,'pay','new',false,true])
  const key = requestId()
  let calls = 0
  const runOnce = (body:object={items:[{name:'A',price:10}],quoteVersion:1})=>db.$transaction(tx=>once(tx,'check',key,body,async()=>++calls))
  const results = await Promise.all([runOnce(),runOnce()])
  assert.deepEqual(results.map(r=>r.id),[1,1])
  assert.equal(results.filter(r=>r.repeated).length,1)
  assert.equal((await runOnce({quoteVersion:2,items:[{price:10,name:'A'}],packVersion:'v2',updatedAt:new Date(),requestId:key})).id,1)
  await assert.rejects(runOnce({items:[{price:11,name:'A'}]}), {statusCode:409,details:{originalId:1}})
  const now = Date.now()
  await cleanOnce(db,now+6*86400000)
  assert.equal((await runOnce()).id,1)
  await cleanOnce(db,now+8*86400000)
  assert.equal((await runOnce()).id,2)
  // 同一天跨页，超过旧导出上限时明细和合计都不能少。
  const paidAt=new Date('2026-06-01T03:00:00Z')
  for(let start=0;start<20001;start+=500) await db.payment.createMany({data:Array.from({length:Math.min(500,20001-start)},(_,i)=>({
    orderId:multi.id,method:'现金',amount:1,paidAt,note:String(start+i),
  }))})
  const exported=await app.inject({url:'/api/orders/payments/export?orderId='+multi.id,headers:{authorization:'Bearer '+manager.token}})
  assert.equal(exported.statusCode,200)
  const wb=new (require('exceljs')).Workbook()
  await wb.xlsx.load(exported.rawPayload)
  const sheet=wb.worksheets[0]
  assert.equal(sheet.rowCount,20003)
  assert.equal(sheet.getCell('I20003').value,20001)
  assert.equal(new Set(sheet.getColumn(12).values.slice(2,20003)).size,20001)
  console.log(`${checks} HTTP checks passed`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
