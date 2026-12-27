import { money } from '@/utils/format'

export function financeMoney(amount: number | undefined | null, currency: string) {
  if (amount == null) return ''
  return currency === 'JPY' || currency === 'CNY'
    ? `${currency}\u00a0${Math.round(amount).toLocaleString('en-US')}`
    : money(amount, currency)
}
