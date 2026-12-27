import { z } from 'zod'
import type { FastifyRequest } from 'fastify'
import type { BillingDocument, Prisma } from '../../generated/prisma/client'
import { RULES } from '../../dict'
import { audit } from '../../lib/audit'
import { prisma, type Tx } from '../../lib/prisma'
import { badRequest, conflict, notFound } from '../../lib/errors'
import { zId } from '../../lib/http'
import { fmtZoned } from '../../lib/time'
import { mailIfEnabled } from '../../lib/notify'
import { staff, type StaffPrincipal } from '../../plugins/auth'
import { allocation } from '../operations/service'
import { MAX, orderTitle, subtotal } from '../orders/lines'
import { orderScope } from '../orders/service'
import { honorific, issuer, lang, sample, settings, tax } from './settings'

const lines = z.array(z.object({name:z.string().trim().min(1).max(10000),amount:z.number().int().min(-MAX).max(MAX),tax})).min(1).max(100)
const common = z.object({addressee:z.string().trim().max(191).optional(),honorific:honorific.optional(),lang:lang.optional(),
  note:z.string().max(2000).optional(),lines:lines.optional(),notifyStudent:z.boolean().optional()})
export const invoice = common.extend({orderId:zId,source:z.enum(['installment','balance','custom']),dueOn:z.iso.date().nullish(),amount:z.number().int().positive().max(MAX).optional(),voidPrevious:z.boolean().optional()})
export const reissue = common.extend({proviso:z.string().max(2000).optional(),stampBox:z.boolean().optional()})
export const receipt = reissue.extend({paymentId:zId})
const snapshot = z.object({issuer,honorific,student:z.object({no:z.string(),name:z.string()}),orderNo:z.string(),lines,
  taxes:z.object({T10:z.number().int(),tax:z.number().int(),EXEMPT:z.number().int()}),note:z.string(),
  source:invoice.shape.source.optional(),bank:z.string().optional(),paidAmount:z.number().int().optional(),
  installment:z.object({index:z.number().int(),total:z.number().int(),amount:z.number().int().optional()}).optional(),
  method:z.string().optional(),proviso:z.string().optional(),paidOn:z.iso.date().optional(),paidAt:z.iso.datetime().optional(),stampBox:z.boolean().optional()})
export function readSnapshot(raw:string,mask=false) {
  try {
    const data = snapshot.safeParse(JSON.parse(raw)).data
    if (!data) return null
    return mask ? {...data,issuer:issuer.parse(sample),bank:sample.bank,note:'',proviso:sample.proviso} : data
  } catch { return null }
}
export function scope(me:StaffPrincipal,history=false):Prisma.OrderWhereInput {
  const s = orderScope(me)
  return {deletedAt:null,...(!history && {student:{deletedAt:null}}),...(s.kind==='all'?s.where:{OR:[{salesId:me.id},{student:{salesId:me.id}}]})}
}
export const plan = {orderBy:{dueDate:'asc'},select:{dueDate:true,amount:true}} as const
export const include = {installments:plan,items:{orderBy:[{sort:'asc'},{id:'asc'}]},package:{select:{name:true}},campus:{select:{timezone:true}},
  student:{select:{name:true,studentNo:true,status:true,portalEnabled:true,email:true}}} satisfies Prisma.OrderInclude
type Order = Prisma.OrderGetPayload<{include:typeof include}>
export const staleMessage = '分期合计与应收不符，请先调整分期计划'
export function portalAllowed(s:Order['student'] | Pick<Order['student'],'status'|'portalEnabled'>) {
  return RULES.billingPortal && s.portalEnabled && ['ENROLLED','SUSPENDED'].includes(s.status)
}
export async function serial(tx:Tx,on:string,isReceipt:boolean) {
  const year = +on.slice(0,4) - Number(on.slice(5,7)<'04')
  const key = `${isReceipt?'BR':'BI'}:${year}`
  const seq = await tx.registrarSequence.upsert({where:{key},create:{key,value:1},update:{value:{increment:1}}})
  if (seq.value>99999) throw conflict('本年度编号已用完')
  return `${isReceipt?'RCP':'INV'}-${year}-${String(seq.value).padStart(5,'0')}`
}
type Doc = {dueOn:string|null;settleAt:number|null;snapshot:string;amount:number}
type Billed = {payableAmount:number;paidAmount:number;installments:{amount:number;dueDate:string}[]}
/** 请求书开出后，应收金额或分期计划改过，单据上的金额已经对不上。 */
export function outdated(o:Billed,d:Doc) {
  if (d.settleAt==null) return false
  if (d.settleAt>o.payableAmount) return true
  const saved = readSnapshot(d.snapshot), source = saved?.source
  if ((source==='balance' || source==='custom') && o.paidAmount < (saved?.paidAmount ?? d.settleAt-d.amount)) return true
  if (source==='balance') return d.settleAt!==o.payableAmount
  if (source!=='installment') return false
  const i = o.installments.findIndex(r=>r.dueDate===d.dueOn)
  const amount = saved?.installment?.amount
  return i<0 || d.amount>o.installments[i].amount || (amount != null && (amount!==o.installments[i].amount ||
    (saved?.paidAmount != null && Math.max(o.paidAmount,d.settleAt-amount)<saved.paidAmount))) ||
    o.installments.slice(0,i+1).reduce((n,r)=>n+r.amount,0)!==d.settleAt
}
/** 这一期（或整张订单）是否已经有有效的请求书 */
export function covered(docs:Doc[],o:Billed,dueOn:string|null) {
  return docs.some(d=>{
    if (outdated(o,d)) return false
    const source = readSnapshot(d.snapshot)?.source
    if (source==='balance') return true
    return d.dueOn===dueOn || (source==='custom' && !dueOn)
  })
}
export const invoicePlan = {
  where: { kind: 'INVOICE', voidedAt: null },
  select: { settleAt: true, dueOn: true, snapshot: true, amount: true },
} as const

export function waitingForInvoice(o: Billed & { paidAmount: number; billingDocuments: Doc[] }, dueOn: string) {
  const unpaid = o.billingDocuments.filter(d => d.settleAt != null && d.settleAt > o.paidAmount)
  return unpaid.some(d => outdated(o, d)) && !covered(unpaid, o, dueOn)
}
// 在事务外只定位订单。事务的第一条语句是写入，避免先建立旧的读快照。
export async function locked<T>(me:StaffPrincipal,id:number,fn:(tx:Tx,o:Order)=>Promise<T>,history=false) {
  const version = await prisma.order.findFirst({where:{id,...scope(me,history)},select:{updatedAt:true}})
  if (!version) throw notFound()
  try {
    return await prisma.$transaction(async tx=>{
      const lock = await tx.order.updateMany({where:{id,deletedAt:null,updatedAt:version.updatedAt},data:{updatedAt:new Date(Math.max(Date.now(),+version.updatedAt+1))}})
      if (!lock.count) throw conflict('订单已变更，请刷新后重试')
      const o = await tx.order.findFirst({where:{id,...scope(me,history)},include})
      if (!o) throw notFound()
      return fn(tx,o)
    })
  } catch(e) {
    if (['P2002','P2034'].includes((e as {code:string}).code)) throw conflict('单据已变更，请刷新后重试')
    throw e
  }
}
export async function locate(id:number) {
  const doc = await prisma.billingDocument.findUnique({where:{id},select:{orderId:true}})
  if (!doc) throw notFound()
  return doc.orderId
}
export async function voidDoc(tx:Tx,orderId:number,id:number,userId:number,reason:string) {
  const old = await tx.billingDocument.findFirst({where:{id,orderId}})
  if (!old) throw notFound()
  if (old.voidedAt) throw conflict('单据已作废')
  await tx.billingDocument.update({where:{id},data:{activeKey:null,voidedAt:new Date(),voidedById:userId,voidReason:reason}})
  return old
}
type Input = z.infer<typeof invoice> | z.infer<typeof receipt> | (z.infer<typeof reissue> & {replacesId:number})
export async function prepare(tx:Tx,o:Order,b:Input,old?:BillingDocument) {
  const config = await settings(tx), cfg = {...config.base,...config.campuses[o.campusId]}
  if (o.currency!=='JPY' && cfg.defaultTax==='T10') cfg.defaultTax='NONE'
  if (!cfg.issuerName) throw badRequest('请先填写开具方信息')
  const prior = old && readSnapshot(old.snapshot)
  const {balance,installments,stale} = allocation(o)
  let amount = balance, settleAt:number|null = o.payableAmount, issuedOn = fmtZoned(new Date(),'YYYY-MM-DD',o.campus.timezone)
  let paymentId:number|null = null, dueOn:string|null = null
  let extra:Partial<z.infer<typeof snapshot>> = {}
  if ('source' in b) {
    if (!['UNPAID','PARTIAL'].includes(o.status) || !balance) throw badRequest('订单无待缴金额')
    dueOn = b.dueOn ?? null
    extra = {source:b.source,bank:cfg.bank,paidAmount:o.paidAmount}
    if (b.source==='installment') {
      if (stale) throw badRequest(staleMessage)
      const i = installments.findIndex(r=>r.dueDate===dueOn)
      if (!installments[i]?.unpaid) throw badRequest('该期不存在或已付清')
      amount = installments[i].unpaid
      settleAt = installments.slice(0,i+1).reduce((n,r)=>n+r.amount,0)
      extra.installment = {index:i+1,total:installments.length,amount:installments[i].amount}
    } else if (b.source==='custom') {
      if (!b.amount || b.amount>balance) throw badRequest('金额须大于零且不能超过未收金额')
      amount = b.amount
      settleAt = o.paidAmount+amount
    }
  } else {
    paymentId = 'paymentId' in b ? b.paymentId : old?.paymentId ?? null
    if (!paymentId) throw notFound()
    const p = await tx.payment.findFirst({where:{id:paymentId,orderId:o.id}})
    if (!p) throw notFound()
    if (await tx.billingDocument.count({where:{activeKey:`P:${paymentId}`}})) throw conflict('该缴费已开领收书')
    issuedOn = fmtZoned(p.paidAt,'YYYY-MM-DD',o.campus.timezone)
    amount = p.amount
    settleAt = null
    extra = {method:p.method,paidOn:issuedOn,paidAt:p.paidAt.toISOString(),proviso:b.proviso ?? prior?.proviso ?? cfg.proviso,stampBox:b.stampBox ?? prior?.stampBox ?? false}
  }
  const name = orderTitle(o)||o.orderNo
  let detail = b.lines ?? prior?.lines
  if (!detail) {
    detail = [{name,amount,tax:cfg.defaultTax}]
    if (extra.source==='balance' && amount===o.payableAmount && o.items.length) {
      detail = o.items.map(i=>({name:i.name,amount:subtotal(i),tax:cfg.defaultTax}))
      if (o.discountAmount) detail.push({name:'割引',amount:-o.discountAmount,tax:cfg.defaultTax})
    }
  }
  if (detail.reduce((n,l)=>n+l.amount,0)!==amount) throw badRequest('明细合计与单据金额不符')
  if (o.currency!=='JPY' && detail.some(l=>l.tax==='T10')) throw badRequest('非日元单据不能选择内税 10%')
  const sum = (rate:string)=>detail.filter(l=>l.tax===rate).reduce((n,l)=>n+l.amount,0)
  const T10 = sum('T10')
  const data = snapshot.parse({...extra,issuer:cfg,student:{no:o.student.studentNo,name:o.student.name},orderNo:o.orderNo,
    honorific:b.honorific ?? prior?.honorific ?? cfg.honorific,note:b.note ?? prior?.note ?? (paymentId?cfg.receiptNote:cfg.invoiceNote),
    lines:detail,taxes:{T10,tax:Math.floor(T10*10/110),EXEMPT:sum('EXEMPT')}})
  return {kind:paymentId?'RECEIPT':'INVOICE',orderId:o.id,campusId:o.campusId,studentId:o.studentId,paymentId,dueOn,issuedOn,amount,settleAt,
    currency:o.currency,lang:b.lang ?? old?.lang ?? cfg.defaultLang,addressee:b.addressee || old?.addressee || o.student.name,snapshot:data}
}
export async function issue(req:FastifyRequest,b:Input,batch?:{expectedAmount?:number;index?:number|null;currency?:string}) {
  const me = staff(req)
  const orderId = 'orderId' in b ? b.orderId : 'replacesId' in b ? await locate(b.replacesId) :
    (await prisma.payment.findUnique({where:{id:b.paymentId},select:{orderId:true}}))?.orderId
  if (!orderId) throw notFound()
  const result = await locked(me,orderId,async (tx,o)=>{
    const old = 'replacesId' in b ? await voidDoc(tx,o.id,b.replacesId,me.id,'补发') : undefined
    if (old && old.kind!=='RECEIPT') throw badRequest('只能补发领收书')
    const {snapshot,...data} = await prepare(tx,o,b,old)
    const replaced:number[] = []
    if ('source' in b) {
      const previous = await tx.billingDocument.findMany({where:{orderId,kind:'INVOICE',voidedAt:null,settleAt:{gt:o.paidAmount}}})
      if (batch && (covered(previous,o,data.dueOn) || (!data.dueOn && o.installments.length) ||
        (batch.expectedAmount!=null && batch.expectedAmount!==data.amount) || (batch.currency && batch.currency!==data.currency) ||
        (batch.index!=null && batch.index!==snapshot.installment?.index))) throw conflict('待开项目已变更，请刷新')
      if (b.voidPrevious ?? b.source!=='custom') {
        for (const d of previous) {
          // 「全部未收」已包含各分期；开某一期时只替换同一期和「全部未收」的旧单
          if (b.source==='installment' && d.dueOn!==data.dueOn && readSnapshot(d.snapshot)?.source!=='balance') continue
          await voidDoc(tx,o.id,d.id,me.id,'重新开具')
          replaced.push(d.id)
        }
      }
    }
    const doc = await tx.billingDocument.create({data:{...data,snapshot:JSON.stringify(snapshot),issuedById:me.id,
      serial:await serial(tx,data.issuedOn,!!data.paymentId),activeKey:data.paymentId?`P:${data.paymentId}`:null,replacesId:old?.id}})
    const notice = b.notifyStudent && portalAllowed(o.student) ? {title:data.paymentId?'有新的领收书':'有新的请求书',content:doc.serial,link:'/portal/billing'} : null
    if (notice) await tx.notification.create({data:{studentId:o.studentId,...notice}})
    return {doc:{...doc,snapshot},notice,email:o.student.email,replaced}
  })
  if (result.notice) void mailIfEnabled(result.email,result.notice.title,result.notice)
  await audit(req,'replacesId' in b?'reissue':'create','BillingDocument',result.doc.id,{replacesId:result.doc.replacesId,voided:result.replaced})
  return result.doc
}
