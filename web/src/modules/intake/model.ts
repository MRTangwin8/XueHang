export const stages = ['APPLIED', 'DOCS', 'SCREENING', 'ACCEPTED', 'COE_SUBMITTED', 'COE_ISSUED', 'VISA_APPLIED', 'VISA_ISSUED', 'ARRIVED', 'ENROLLED']
export const closed = ['WITHDRAWN', 'REJECTED', 'COE_DENIED', 'VISA_DENIED']
export const categories = ['IDENTITY', 'EDUCATION', 'LANGUAGE', 'FINANCIAL', 'OTHER']
export const newItem = () => ({ name: '', category: 'IDENTITY', required: true, translation: false })
export const basic = [
  'name', 'nativeName', 'gender', 'birthday', 'nationality', 'email', 'phone', 'language', 'ownerId', 'organizationId', 'channelId', 'education', 'graduatedSchool', 'graduatedAt', 'languageSchool', 'hours', 'duration', 'course'
]
export const sponsor = ['sponsorName', 'relation', 'occupation', 'employer', 'income', 'incomeCurrency', 'deposit', 'depositCurrency']
export const nodes = [
  'submittedAt', 'receipt', 'bureau', 'issuedAt', 'delivery', 'expiresAt', 'tuitionAt', 'tuition', 'tuitionNote', 'sentAt', 'tracking', 'visaAppliedAt', 'visaIssuedAt', 'expectedAt', 'flight', 'airport', 'pickup', 'arrivedAt'
]
export const isDate = (k: string) => k.endsWith('At') || k.endsWith('Due') || k === 'date' || k === 'birthday'

export function normalize(a: any) {
  return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, isDate(k) && typeof v === 'string' ? v.slice(0, 10) : v]))
}
export const clean = (a: any) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v === '' ? null : v]))
