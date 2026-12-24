import type { FastifyInstance } from 'fastify'
import { RULES } from '../../dict'
import { prisma } from '../../lib/prisma'
import { fmtZoned } from '../../lib/time'
import { mailIfEnabled } from '../../lib/notify'
import { allocation } from '../operations/service'
import { plan, portalAllowed } from './service'

function latest(days:number) {
  const {billingRemindBefore:before,billingRemindLate:late} = RULES
  if (days>late+3) return null
  if (late && days>=late) return 'LATE'
  if (days>=0) return 'DUE'
  return before && days>=-before ? 'BEFORE' : null
}
export async function runBilling(now=new Date()) {
  if (!RULES.billingEnabled) return
  const campuses = await prisma.campus.findMany({where:{deletedAt:null},select:{id:true,timezone:true}})
  for (const {id:campusId,timezone} of campuses) {
    const hour = +fmtZoned(now,'HH',timezone)
    if (hour<9 || hour>=20) continue
    const today = Date.parse(fmtZoned(now,'YYYY-MM-DD',timezone))
    const orders = await prisma.order.findMany({where:{campusId,deletedAt:null,status:{in:['UNPAID','PARTIAL']},student:{deletedAt:null},installments:{some:{}}},
      select:{id:true,orderNo:true,currency:true,payableAmount:true,paidAmount:true,installments:plan,student:{select:{id:true,email:true,status:true,portalEnabled:true}},sales:{select:{id:true,email:true,status:true,deletedAt:true}}}})
    for (const o of orders) {
      const {stale,installments} = allocation(o)
      if (stale) continue
      for (const {dueDate:dueOn,unpaid} of installments) {
        if (!RULES.billingEnabled) return
        const step = latest((today-Date.parse(dueOn))/86400000)
        if (!step || !unpaid) continue
        const title = '学费缴纳提醒',content = `${dueOn}　${o.currency==='JPY'?'¥':o.currency+' '}${unpaid.toLocaleString('en-US')}`
        const notices: { studentId?:number; userId?:number; email:string|null; link:string }[] = []
        if (portalAllowed(o.student)) notices.push({studentId:o.student.id,email:o.student.email,link:'/portal/billing'})
        if (step==='LATE' && o.sales?.status==='ACTIVE' && !o.sales.deletedAt) notices.push({userId:o.sales.id,email:o.sales.email,link:'/orders/list?q='+encodeURIComponent(o.orderNo)})
        if (!notices.length) continue
        try {
          await prisma.$transaction(async tx=>{
            await tx.billingReminder.create({data:{orderId:o.id,dueOn,step}})
            for (const {email,...to} of notices) await tx.notification.create({data:{...to,title,content}})
          })
        } catch(e) {
          if ((e as {code:string}).code==='P2002') continue
          throw e
        }
        for (const {email,link} of notices) void mailIfEnabled(email,title,{content,link})
      }
    }
  }
}
export default function(app:FastifyInstance) {
  let running = false
  async function tick() {
    if (running) return
    running = true
    try { await runBilling() } catch(e) { app.log.error(e) } finally { running=false }
  }
  const timer = setInterval(tick,3600000).unref()
  void tick()
  app.addHook('onClose',async()=>{clearInterval(timer)})
}
