import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma, type Tx } from '../../lib/prisma'
import { parse } from '../../lib/http'
import { forbidden, badRequest } from '../../lib/errors'
import { campusLimit, perm, staff } from '../../plugins/auth'
import { audit } from '../../lib/audit'
import { withLock } from '../../lib/lock'
import { digest, stale } from '../../lib/version-guard'

export const lang = z.enum(['ja','zh-CN','en'])
export const honorific = z.enum(['様','御中','殿'])
export const tax = z.enum(['NONE','EXEMPT','T10'])
const text = z.string().trim().max(2000)
export const issuer = z.object({
  issuerName: text, representative: text, address: text, phone: text,
  registrationNo: z.string().trim().regex(/^(?:T\d{13})?$/, '登録番号应为 T 加 13 位数字'),
  sealUrl: z.string().regex(/^(?:\/uploads\/(?:[\w-]+\/)*[\w-]+\.(?:png|jpe?g|webp|gif))?$/i,'请上传角印图片'),
})
const fields = issuer.extend({ bank: text, invoiceNote: text, receiptNote: text, honorific, proviso: text, defaultTax: tax, defaultLang: lang })
const defaults: z.infer<typeof fields> = { issuerName:'', representative:'', address:'', phone:'', registrationNo:'', sealUrl:'', bank:'', invoiceNote:'', receiptNote:'', honorific:'様', proviso:'授業料として', defaultTax:'NONE', defaultLang:'ja' }
export const sample = { ...defaults, issuerName:'示例学校', representative:'山田 太郎', address:'東京都新宿区 1-2-3', phone:'03-0000-0000', registrationNo:'T0000000000000', bank:'示例银行 0000000' }
const config = z.object({ base: fields.partial().optional(), campuses: z.record(z.string().regex(/^[1-9]\d{0,9}$/),fields.partial()).default({}) })
export async function settings(tx: Tx = prisma) {
  const row = await tx.setting.findUnique({ where:{key:'billing'} })
  const data = config.parse(JSON.parse(row?.value ?? '{}'))
  return { base:{ ...defaults,...data.base }, campuses:data.campuses }
}
export function registerSettings(app:FastifyInstance) {
  const guard = { preHandler:perm('order.billing') }
  app.get('/settings',guard,async req => {
    const me = staff(req), limit = campusLimit(me)
    const { base, campuses } = await settings()
    const options = await prisma.campus.findMany({where:{deletedAt:null,...(limit && {id:{in:limit}})},select:{id:true,name:true}})
    const visible = Object.entries(campuses).filter(([key])=>options.some(c=>c.id===+key))
    return { options, canEditBase:!limit, base:me.readOnly ? sample : base,
      campuses:Object.fromEntries(visible.map(([key,v])=>[key,me.readOnly ? sample : v])) }
  })
  app.put('/settings',guard,async req => {
    const unset = z.record(z.string().regex(/^[1-9]\d{0,9}$/),z.array(fields.keyof()))
    const limit = campusLimit(staff(req)), input = parse(config.extend({original:config.optional(),unset:unset.default({})}),req.body)
    const ids = [...new Set([...Object.keys(input.campuses),...Object.keys(input.unset)])].map(Number)
    if (limit && (input.base || ids.some(id=>!limit.includes(id)))) throw forbidden('只能修改本校区设置')
    const changed = await withLock('setting',async tx=>{
      if (ids.length !== await tx.campus.count({where:{id:{in:ids},deletedAt:null}})) throw badRequest('校区不存在')
      const changed = new Set<string>()
      const key = 'billing'
      const data = await settings(tx)
      type Fields = Partial<typeof defaults>
      function merge(target:Fields,patch:Fields,original?:Fields,remove:(keyof Fields)[]=[]) {
        for (const k of Object.keys(defaults) as (keyof Fields)[]) {
          if (!(k in patch) && !remove.includes(k)) continue
          const value = remove.includes(k) ? undefined : patch[k]
          if (target[k]===value) continue
          if (input.original && digest(target[k])!==digest(original?.[k])) throw stale()
          changed.add(k)
          if (value===undefined) delete target[k]
          else Object.assign(target,{[k]:value})
        }
      }
      if (input.base) merge(data.base,input.base,input.original?.base)
      for (const id of ids) merge(data.campuses[id]??={},input.campuses[id]??{},input.original?.campuses[id],input.unset[id])
      const value = JSON.stringify(data)
      await tx.setting.upsert({where:{key},create:{key,value},update:{value}})
      return changed
    })
    await audit(req,'update','Setting','billing',{fields:[...changed],...(changed.has('bank') && {bankChanged:true})})
    return {ok:true}
  })
}
