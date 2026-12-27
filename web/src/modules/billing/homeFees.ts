type Due = { dueOn: string; amount: number }
export type Billing = {
  orders: { id: number; currency: string; next: Due | null }[]
  documents: { id: number; orderId: number; currency: string; state: string; dueOn: string | null; unpaid: number | null; snapshot?: { source?: string } | null }[]
}

export function homeFees({ orders, documents }: Billing) {
  const invoices = documents.filter(d => ['OPEN', 'OVERDUE'].includes(d.state) && d.unpaid != null)
  const rows = invoices.map(d => ({ amount: d.unpaid!, dueOn: d.dueOn, currency: d.currency, id: d.id, state: d.state, to: `/portal/billing/print/${d.id}` }))
  for (const o of orders) {
    if (!o.next || invoices.some(d => d.orderId === o.id && (d.snapshot?.source === 'balance' || d.dueOn === o.next?.dueOn))) continue
    rows.push({ ...o.next, currency: o.currency, id: o.id, state: '', to: '/portal/billing' })
  }
  return rows.sort((a, b) => (a.dueOn ?? '9999-99-99').localeCompare(b.dueOn ?? '9999-99-99'))
}
