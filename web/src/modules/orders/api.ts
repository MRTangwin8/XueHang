import { api, type Paged } from '@/api/http'

export interface UserLite { id: number; name: string }
export interface StudentLite { id: number; name: string; studentNo: string }

export interface Product {
  id: number
  campusId: number | null
  campus?: { id: number; name: string } | null
  type: 'SINGLE' | 'PACKAGE'
  name: string
  category: string | null
  price: number
  originalPrice: number | null
  vipHours: number | null
  description: string | null
  active: boolean
  sort: number
  items: { id: number; name: string; price: number }[]
  itemIds: number[]
}

export interface ProductInput {
  type: 'SINGLE' | 'PACKAGE'
  name: string
  category: string | null
  price: number
  originalPrice: number | null
  vipHours: number | null
  description: string | null
  active: boolean
  sort: number
  campusId: number | null
  itemIds: number[]
}

export interface Payment {
  id: number
  orderId: number
  kind: string
  amount: number
  currency: string
  method: string
  paidAt: string
  payee?: UserLite | null
  receiptUrl: string | null
  note: string | null
  createdAt: string
  deletable?: boolean
  order?: { id: number; orderNo: string; campus?: { name: string }; student: StudentLite; items?: { name: string }[]; package?: { name: string } | null }
}

export interface Refund {
  id: number
  orderId: number
  amount: number
  currency: string
  method: string | null
  refundedAt: string
  reason: string | null
  operator?: UserLite | null
  order?: { id: number; orderNo: string; campus?: { name: string }; student: StudentLite; items?: { name: string }[]; package?: { name: string } | null }
}

export interface OrderRow {
  id: number
  orderNo: string
  studentId: number
  student: StudentLite
  campus?: { id: number; name: string }
  sales?: UserLite | null
  package?: { id: number; name: string } | null
  classMode: string
  vipHours: number | null
  vipContent: string | null
  currency: string
  listAmount: number
  discountAmount: number
  discountReason: string | null
  payableAmount: number
  paidAmount: number
  refundedAmount: number
  status: string
  signedAt: string
  expireAt: string | null
  createdAt: string
  note: string | null
  /** 列表里只有名称 */
  items?: { name: string }[]
}

export interface Line {
  id?: number; productId?: number | null; kind: 'VIP' | 'GENERAL'; name: string; price: number; quantity: number
  amount: number; hours?: number | null; subject?: string | null; expireAt?: string | null; teacherIds?: number[]
  listPrice?: number | null; teachers?: UserLite[]; included?: boolean
  vipPackage?: { id: number; status?: string; usedHours: number; pendingHours: number; totalHours: number; deletedAt: string | null } | null
}
export interface Installment { dueDate: string; amount: number }
export interface Quote {
  id: number; customerId: number; title: string; currency: string; items: Line[]; installments: Installment[]
  discountAmount: number; discountReason: string | null; payableAmount: number; validUntil: string | null
  status: 'DRAFT' | 'ACCEPTED' | 'VOID' | 'CONVERTED'; orderNo?: string; updatedAt: string; expired: boolean; version: number; note: string | null
}
export interface OrderDetail extends OrderRow {
  studentDeleted?: boolean
  packVersion?: string
  items: Line[]
  updatedAt: string
  installments: Installment[]
  payments: Payment[]
  refunds: Refund[]
  vipPackages: { id: number; name: string; subject: string | null; totalHours: number; usedHours: number; pendingHours: number; status: string }[]
  access: { canPay: boolean; canRefund: boolean; canEdit: boolean; canEditItems: boolean; canCancel: boolean }
}

export interface PaymentInput {
  amount: number | null
  method: string
  kind: string
  paidAt: string | null
  note: string | null
  receiptUrl: string | null
}

export interface OrderInput {
  requestId?: string
  studentId: number
  items: Line[]
  installments: Installment[]
  quoteId?: number
  quoteVersion?: number
  currency: string
  discountAmount: number
  discountReason: string | null
  signedAt: string | null
  expireAt: string | null
  note: string | null
  salesId?: number | null
  firstPayment?: PaymentInput | null
}

export type Sums = Record<string, number>

export const ordersApi = {
  quotes: (customerId: number) => api.get<Quote[]>('/orders/quotes', { customerId }),
  quote: (id: number) => api.get<Quote>('/orders/quotes/' + id),
  saveQuote: (body: object, id?: number) => id ? api.put<Quote>('/orders/quotes/' + id,body) : api.post<Quote>('/orders/quotes',body),
  copyQuote: (id: number) => api.post<Quote>('/orders/quotes/' + id + '/copy'),
  quoteStatus: (q: Quote, status: string) => api.post('/orders/quotes/' + q.id + '/status',{ status, version: q.version }),
  deleteQuote: (id: number) => api.delete('/orders/quotes/' + id),
  products: (params: { type?: 'SINGLE' | 'PACKAGE'; q?: string; active?: boolean; campusId?: number }) => api.get<Product[]>('/orders/products', params),
  createProduct: (body: ProductInput) => api.post<Product>('/orders/products', body),
  updateProduct: (id: number, body: ProductInput) => api.put(`/orders/products/${id}`, body),
  setProductActive: (id: number, active: boolean) => api.patch(`/orders/products/${id}`, { active }),
  deleteProduct: (id: number) => api.delete(`/orders/products/${id}`),

  list: (params: Record<string, unknown>) =>
    api.get<Paged<OrderRow> & { scope: string; sums: Record<string, { payable: number; paid: number; refunded: number; outstanding: number }> }>('/orders', params),
  get: (id: number) => api.get<OrderDetail>(`/orders/${id}`),
  create: (body: OrderInput) => api.post<OrderRow & { salesId: number | null }>('/orders', body),
  update: (id: number, body: { updatedAt: string; items?: Line[]; installments?: Installment[]; note?: string | null; expireAt?: string | null; discountAmount?: number; discountReason?: string | null }) =>
    api.put<OrderRow>(`/orders/${id}`, body),
  cancel: (id: number) => api.post(`/orders/${id}/cancel`),
  pay: (id: number, body: PaymentInput & { requestId?: string; allowOver?: boolean; updatedAt?: string }) => api.post<{ payment: Payment }>(`/orders/${id}/payments`, body),
  deletePayment: (pid: number) => api.delete(`/orders/payments/${pid}`),
  refund: (id: number, body: { requestId?: string; amount: number | null; method: string | null; refundedAt: string | null; reason: string | null; finishVipIds?: number[]; finishVip?: boolean; updatedAt?: string; packVersion?: string }) =>
    api.post(`/orders/${id}/refunds`, body),

  payments: (params: Record<string, unknown>) => api.get<Paged<Payment> & { sums: Sums }>('/orders/payments', params),
  refunds: (params: Record<string, unknown>) => api.get<Paged<Refund> & { sums: Sums }>('/orders/refunds', params),
}

/** 把 URL query 里的值清理为接口参数（去空） */
export function cleanParams(o: Record<string, unknown>) {
  const r: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(o)) if (v !== '' && v != null && !(Array.isArray(v) && !v.length)) r[k] = v
  return r
}

/** 金额合计文字：{JPY: 1000, CNY: 20} → ¥1,000 / ￥20 */
export function sumsText(sums: Sums | undefined, fmt: (v: number, c: string) => string) {
  const e = Object.entries(sums ?? {})
  return e.length ? e.map(([c, v]) => fmt(v, c)).join(' / ') : fmt(0, 'JPY')
}

/** 订单内容：收费明细名称，超过两项时缩写；没有明细的旧订单用套餐名 */
export function itemNames(o?: { items?: { name: string }[]; package?: { name: string } | null } | null) {
  const all = (o?.items ?? []).map((i) => i.name)
  const names = all.filter((n) => !all.some((m) => n === `${m} VIP`))
  return names.length ? names.slice(0, 2).join('、') + (names.length > 2 ? ` +${names.length - 2}` : '') : o?.package?.name ?? ''
}
