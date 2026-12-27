import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import ExcelJS from 'exceljs'
import type { Prisma } from '../../generated/prisma/client'
import { RULES } from '../../dict'
import { prisma } from '../../lib/prisma'
import { audit } from '../../lib/audit'
import { AppError, forbidden, notFound } from '../../lib/errors'
import { pageArgs, paged, pageQuery, parse, zId, zIdParam } from '../../lib/http'
import { dayjs, fmtZoned } from '../../lib/time'
import { workbookBuffer } from '../../lib/excel'
import { perm, staff, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import { allocation } from '../operations/service'
import { registerSettings } from './settings'
import { covered, include, invoice, invoicePlan, issue, locate, locked, outdated, plan, prepare, readSnapshot, receipt, reissue, scope, staleMessage, voidDoc, waitingForInvoice } from './service'

const view = {preHandler:perm('order.view','order.pay','order.all')}
const pay = {preHandler:perm('order.pay','order.all')}
const manage = {preHandler:perm('order.all')}
const portal = {preHandler:[studentOnly,async()=>{if (!RULES.billingPortal) throw forbidden('功能未启用')}]}
const query = pageQuery.extend({campusId:zId.optional(),q:z.string().trim().optional()})
const filters = query.extend({kind:z.enum(['RECEIPT','INVOICE']).optional(),state:z.string().optional(),orderId:zId.optional(),from:z.iso.date().optional(),to:z.iso.date().optional()})
const relation = {order:{select:{status:true,paidAmount:true,payableAmount:true,installments:plan,orderNo:true,campus:{select:{timezone:true}},refunds:{orderBy:{refundedAt:'desc'},select:{refundedAt:true,createdAt:true}},payments:{select:{id:true,createdAt:true}}}},student:{select:{name:true,studentNo:true,deletedAt:true}}} satisfies Prisma.BillingDocumentInclude
const cancelled = ['CANCELLED','REFUNDED']
function dueState(dueOn:string|null, timezone:string) {
  return dueOn && dueOn<fmtZoned(new Date(),'YYYY-MM-DD',timezone) ? 'OVERDUE':'OPEN'
}
function document({order,snapshot:raw,activeKey, ...d}:Prisma.BillingDocumentGetPayload<{include:typeof relation}>,mask=false) {
  const snapshot = readSnapshot(raw,mask)
  // 缴费和退费都只选日期，同一天的按登记先后判断
  const paid = snapshot?.paidAt ? Date.parse(snapshot.paidAt) : NaN, payment = order.payments.find(p=>p.id===d.paymentId)
  const refunded = order.refunds.some(r=>+r.refundedAt>paid || (+r.refundedAt===paid && !!payment && r.createdAt>payment.createdAt))
  const state = d.voidedAt ? 'VOID' : d.kind==='RECEIPT' ?
    (refunded ? 'REFUNDED':'VALID') :
    cancelled.includes(order.status) ? 'CANCELLED' :
    order.paidAmount >= order.payableAmount || order.paidAmount >= d.settleAt! ? 'SETTLED' :
    outdated(order,{...d,snapshot:raw}) ? 'OUTDATED' :
    dueState(d.dueOn,order.campus.timezone)
  const unpaid = state==='OPEN' || state==='OVERDUE' ? Math.min(d.amount,d.settleAt!-order.paidAmount) : null
  return {...d,orderNo:order.orderNo,state,snapshot,unpaid}
}
async function ledger(me:StaffPrincipal,q:z.infer<typeof filters>) {
  const search = {contains:q.q}
  const rows = await prisma.billingDocument.findMany({where:{order:scope(me,true),campusId:q.campusId,kind:q.kind,orderId:q.orderId,issuedOn:{gte:q.from,lte:q.to},
    ...(q.q && {OR:[{serial:search},{student:{name:search}},{student:{studentNo:search}},{addressee:search},{order:{orderNo:search}}]})},include:relation,orderBy:{id:'desc'}})
  return rows.map(r=>{
    const doc = document(r,me.readOnly)
    if (doc.state!=='OUTDATED' || doc.snapshot?.source!=='installment') return doc
    const {stale,installments} = allocation(r.order)
    const current = !stale && installments.some(i=>i.dueDate===doc.dueOn && i.unpaid>0)
    return {...doc,reopenDueOn:current ? doc.dueOn : null}
  }).filter(r=>!q.state || r.state===q.state)
}
function sendXlsx(reply:FastifyReply,buf:ArrayBuffer|Buffer) {
  return reply.header('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .header('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent('学费单据.xlsx')}`).send(Buffer.from(buf as ArrayBuffer))
}
const states:Record<string,string> = {VOID:'作废',CANCELLED:'已取消',SETTLED:'结清',OUTDATED:'金额已变更',OPEN:'待缴',OVERDUE:'逾期',VALID:'有效',REFUNDED:'此后有退费'}
export default async function(app:FastifyInstance) {
  app.addHook('preHandler',async req=>{
    if (!RULES.billingEnabled) throw forbidden('功能未启用')
  })
  registerSettings(app)
  app.get('/pending',view,async req=>{
    const q = parse(query.extend({dueBefore:z.iso.date().optional(),classGroupId:zId.optional()}),req.query)
    const search = {contains:q.q}
    const orders = await prisma.order.findMany({where:{AND:[scope(staff(req)),{campusId:q.campusId,status:{in:['UNPAID','PARTIAL']},
      ...(q.classGroupId && {student:{classLinks:{some:{classGroupId:q.classGroupId,classGroup:{deletedAt:null}}}}}),
      ...(q.q && {OR:[{orderNo:search},{student:{name:search}},{student:{studentNo:search}}]})}]},orderBy:{id:'asc'},select:{
      id:true,orderNo:true,student:{select:{name:true,studentNo:true,id:true}},campus:{select:{timezone:true}},currency:true,paidAmount:true,payableAmount:true,installments:plan,
      billingDocuments: invoicePlan }})
    const items = orders.flatMap(o=>{
      const {balance,installments,stale} = allocation(o)
      const limit = q.dueBefore ?? dayjs().tz(o.campus.timezone).add(30,'day').format('YYYY-MM-DD')
      const active = o.billingDocuments.filter(d=>d.settleAt!>o.paidAmount)
      const dues = installments.length && !stale ? installments.map((i,n)=>({dueOn:i.dueDate,amount:i.unpaid,index:n+1})) : [{dueOn:null,amount:balance,index:null}]
      return dues.filter(i=>i.amount && (!i.dueOn || i.dueOn<=limit) && !covered(active,o,i.dueOn)).map(i=>({...i,state:dueState(i.dueOn,o.campus.timezone),orderId:o.id,orderNo:o.orderNo,student:o.student,currency:o.currency,stale,reason:stale?staleMessage:null}))
    }).sort((a,b)=>(a.dueOn??'Z').localeCompare(b.dueOn??'Z'))
    const {skip,take} = pageArgs(q)
    return paged(items.slice(skip,skip+take),items.length,q)
  })
  app.get('/classes',view,async req=>prisma.classGroup.findMany({where:{deletedAt:null,students:{some:{student:{orders:{some:scope(staff(req))}}}}},select:{id:true,name:true},orderBy:{name:'asc'}}))
  app.get('/draft',pay,async req=>{
    const q = parse(z.object({orderId:zId,paymentId:zId.optional(),dueOn:z.iso.date().optional()}),req.query)
    const o = await prisma.order.findFirst({where:{id:q.orderId,...scope(staff(req))},include})
    if (!o || staff(req).readOnly) throw notFound()
    const draft = await prepare(prisma,o,q.paymentId?{paymentId:q.paymentId}:{orderId:o.id,source:q.dueOn?'installment':'balance',dueOn:q.dueOn})
    return {...draft,balance:allocation(o).balance}
  })
  app.post('/invoices',pay,async req=>issue(req,parse(invoice,req.body)))
  app.post('/invoices/batch',pay,async req=>{
    const rows = parse(z.array(z.object({orderId:zId,dueOn:z.iso.date().nullable(),expectedAmount:z.number().int().positive().optional(),index:zId.nullish(),currency:z.string().optional(),notifyStudent:z.boolean().optional()})).min(1).max(100),req.body)
    const success = [], failed = []
    for (const row of rows) {
      try { success.push(await issue(req,{...row,source:row.dueOn?'installment':'balance'},row)) }
      catch(e) { if (!(e instanceof AppError)) throw e; failed.push({...row,reason:e.message}) }
    }
    return {success,failed}
  })
  app.post('/receipts',pay,async req=>issue(req,parse(receipt,req.body)))
  app.post('/receipts/:id/reissue',manage,async req=>issue(req,{...parse(reissue,req.body??{}),replacesId:parse(zIdParam,req.params).id}))
  app.post('/:id/void',manage,async req=>{
    const {id} = parse(zIdParam,req.params), me = staff(req)
    const {reason} = parse(z.object({reason:z.string().trim().min(1,'请填写作废原因').max(500)}),req.body)
    await locked(me,await locate(id),(tx,o)=>voidDoc(tx,o.id,id,me.id,reason),true)
    await audit(req,'void','BillingDocument',id)
    return {ok:true}
  })
  app.get('/',view,async req=>{
    const q = parse(filters,req.query), rows = await ledger(staff(req),q)
    const sums:Record<string,number> = {}
    for (const r of rows) if (!r.voidedAt && r.state !== 'OUTDATED') sums[r.currency]=(sums[r.currency]??0)+r.amount
    const {skip,take} = pageArgs(q)
    return {...paged(rows.slice(skip,skip+take),rows.length,q),sums}
  })
  app.get('/export',view,async (req,reply)=>{
    const rows = await ledger(staff(req),parse(filters,req.query))
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('学费单据')
    ws.addRow(['编号','类型','开具日','到期日','订单号','学号','学生','抬头','币种','金额','状态','作废原因'])
    for (const r of rows) ws.addRow([r.serial,r.kind==='RECEIPT'?'领收书':'请求书',r.issuedOn,r.dueOn,r.orderNo,r.student.studentNo,r.student.name+(r.student.deletedAt?'（已删除）':''),r.addressee,r.currency,r.amount,states[r.state],r.voidReason])
    ws.columns.forEach(c=>c.width=20)
    return sendXlsx(reply,await workbookBuffer(wb))
  })
  app.get('/documents',view,async req=>{
    const {ids} = parse(z.object({ids:z.preprocess(s=>typeof s==='string'?s.split(','):s,z.array(zId).min(1).max(100))}),req.query)
    const me = staff(req)
    const rows = await prisma.billingDocument.findMany({where:{id:{in:ids},order:scope(me,true)},include:relation})
    if (rows.length!==new Set(ids).size) throw forbidden()
    return ids.map(id=>document(rows.find(d=>d.id===id)!,me.readOnly))
  })
  async function own(studentId:number,id?:number) {
    const docs = await prisma.billingDocument.findMany({where:{studentId,id,voidedAt:null,order:{studentId,deletedAt:null,student:{deletedAt:null}}},include:relation,orderBy:{id:'desc'}})
    return docs.map(d => document(d)).filter(d => d.state !== 'CANCELLED').map(({ issuedById, voidedById, voidReason, ...d }) =>
      d.state === 'OUTDATED' ? { ...d, snapshot: null, dueOn: null, amount: null, settleAt: null } : d)
  }
  app.get('/portal',portal,async req=>{
    const studentId = student(req).id
    const orders = await prisma.order.findMany({where:{studentId,deletedAt:null,status:{not:'CANCELLED'}},select:{id:true,orderNo:true,currency:true,paidAmount:true,payableAmount:true,status:true,installments:plan,
      billingDocuments: invoicePlan }})
    return {documents:await own(studentId),orders:orders.map(o=>{
      const {stale,installments} = allocation(o)
      const due = installments.find(r => r.unpaid)
      const next = stale || cancelled.includes(o.status) || !due || waitingForInvoice(o, due.dueDate) ? null : due
      const {installments:_, billingDocuments, ...row} = o
      return {...row,stale,next:next?{dueOn:next.dueDate,amount:next.unpaid}:null}
    })}
  })
  app.get('/portal/documents/:id',portal,async req=>{
    const [doc] = await own(student(req).id,parse(zIdParam,req.params).id)
    if (!doc) throw notFound()
    return doc
  })
}
