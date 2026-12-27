import type { Line, Product, Installment } from './api'
import dayjs from 'dayjs'

export function originalSubmission(err: any): { id: number; message: string } | undefined {
  const data = err?.response?.data
  const id = data?.details?.originalId
  if (err?.response?.status === 409 && Number.isInteger(id) && id > 0) return { id, message: data.message }
}

export function courseNames(order: { items?: { name: string }[]; package?: { name: string } | null }) {
  return order.items?.map(i => i.name).join(' / ') || order.package?.name || ''
}

export function requestId() {
  if (crypto.randomUUID) return crypto.randomUUID()
  // 局域网 HTTP 页面没有 randomUUID。
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  return Array.from(bytes, (b,i) => ([4,6,8,10].includes(i) ? '-' : '') + b.toString(16).padStart(2,'0')).join('')
}

export function submission<T>(body: T): T {
  return JSON.parse(JSON.stringify(body))
}

export function outstanding(order: { status: string; payableAmount: number; paidAmount: number }) {
  return order.status === 'CANCELLED' ? 0 : Math.max(0, order.payableAmount - order.paidAmount)
}

export function paymentDefault(options: { value: string }[], preferred: string) {
  return options.some(o => o.value === preferred) ? preferred : options[0]?.value ?? ''
}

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
