import type { Line, Product, Installment } from './api'
import dayjs from 'dayjs'

export function productLines(p: Pick<Product,'type'|'id'|'price'|'name'|'originalPrice'|'vipHours'>): Line[] {
  const rows: Line[] = [{ kind:'GENERAL', name:p.name, price:p.price, quantity:1, amount:p.price,
    productId:p.id, listPrice:p.originalPrice ?? p.price }]
  if (p.type==='PACKAGE' && p.vipHours && p.vipHours>0) rows.push({ kind:'VIP', name:`${p.name} VIP`,
    price:0, quantity:1, amount:0, hours:p.vipHours, teacherIds:[], included:true })
  return rows
}
export function lineAmount(i: Pick<Line,'kind'|'price'|'hours'|'quantity'>) {
  return Math.round(i.price * (i.kind==='VIP' ? i.hours ?? 0 : i.quantity))
}
export function splitPlan(due:number, count:number, first:string): Installment[] {
  const amount = Math.floor(due/count)
  return Array.from({length:count},(_,i)=>({dueDate:dayjs(first).add(i,'month').format('YYYY-MM-DD'),
    amount:i===count-1 ? due-amount*i : amount}))
}
