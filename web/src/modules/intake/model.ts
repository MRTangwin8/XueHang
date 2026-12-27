export const stages = ['APPLIED', 'DOCS', 'SCREENING', 'ACCEPTED', 'COE_SUBMITTED', 'COE_ISSUED', 'VISA_APPLIED', 'VISA_ISSUED', 'ARRIVED', 'ENROLLED']
export const acceptsUploads = (status: string) => stages.slice(0, 4).includes(status)
export function stageTab(status: string, full: boolean) {
  if (status === 'ARRIVED') return 'profile'
  if (!full) return 'docs'
  if (status === 'SCREENING') return 'screening'
  if (stages.slice(3, 8).includes(status)) return 'nodes'
  return status === 'ENROLLED' ? 'history' : 'docs'
}
export function sortDocs(docs: any[], student = false) {
  const order = student ? ['NEEDS_FIX', 'MISSING', 'SUBMITTED'] : ['SUBMITTED', 'NEEDS_FIX', 'MISSING']
  order.push('CONFIRMED', 'NOT_NEEDED')
  return [...docs].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))
}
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
  return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, k !== 'updatedAt' && isDate(k) && typeof v === 'string' ? v.slice(0, 10) : v]))
}
export const clean = (a: any) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v === '' ? null : v]))
export const phases: Record<string, string[]> = {
  prepare: stages.slice(0, 3), coe: stages.slice(3, 6), arrival: stages.slice(6, 9),
  finished: ['ENROLLED', ...closed],
}
export const phaseOf = (status: string) => Object.keys(phases).find(k => phases[k].includes(status))
export const phaseColor = (status: string) => {
  switch (phaseOf(status)) {
    case 'prepare': return 'primary'
    case 'coe': return 'warning'
    case 'arrival': return 'success'
    default: return 'info'
  }
}
export const stepFields: Record<string, string[]> = {
  COE_SUBMITTED: ['submittedAt', 'bureau', 'receipt'],
  COE_ISSUED: ['issuedAt', 'delivery', 'expiresAt'],
  VISA_APPLIED: ['visaAppliedAt', 'sentAt', 'tracking'],
  VISA_ISSUED: ['visaIssuedAt', 'expectedAt'],
  ARRIVED: ['arrivedAt', 'flight', 'airport', 'pickup'],
}
export const sections = {
  coeInfo: ['submittedAt', 'receipt', 'bureau', 'issuedAt', 'delivery', 'expiresAt', 'sentAt', 'tracking'],
  fees: ['tuitionAt', 'tuition', 'tuitionNote'],
  visa: ['visaAppliedAt', 'visaIssuedAt'],
  entry: ['expectedAt', 'flight', 'airport', 'pickup', 'arrivedAt'],
}
