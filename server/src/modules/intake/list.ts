import { z } from 'zod'
import { RULES } from '../../dict'
import { pageArgs, paged, pageQuery, zId } from '../../lib/http'
import { prisma } from '../../lib/prisma'
import { dayjs, fmtZoned } from '../../lib/time'
import type { StaffPrincipal } from '../../plugins/auth'
import { parse } from './parse'
import { closed, linkStages, name, scope, stages } from './service'

const groups = {
  prepare: stages.slice(0, 3), coe: stages.slice(3, 6), arrival: stages.slice(6, 9),
  finished: ['ENROLLED', ...closed], active: stages.slice(0, 9), all: [...stages, ...closed],
}
const query = pageQuery.extend({
  termId: zId, ownerId: zId.optional(), organizationId: zId.optional(), nationality: name.optional(),
  status: name.optional(), q: name.optional(), todo: z.enum(['true', 'false', '1', '0']).optional(),
  phase: z.enum(['active', 'all', 'prepare', 'coe', 'arrival', 'finished']).default('active'),
})
export const summary = {
  id: true, name: true, nativeName: true, nationality: true, status: true,
  owner: { select: { id: true, name: true } }, organization: { select: { id: true, name: true } },
  term: { select: { name: true, docsDue: true, submissionDue: true } },
} as const
interface Dates {
  status: string
  term: { docsDue: Date; submissionDue: Date }
  tuitionAt: Date | null
  issuedAt: Date | null
  expiresAt: Date | null
  expectedAt: Date | null
}
function deadline(a: Dates, today: number): [Date | null, string | null] {
  switch (a.status) {
    case 'APPLIED': case 'DOCS': case 'SCREENING': return [a.term.docsDue, 'docsDue']
    case 'ACCEPTED': return [a.term.submissionDue, 'submissionDue']
    case 'COE_ISSUED': {
      // 已确认的学费不再提醒。尚未登记时与定时提醒使用相同的交付后天数。
      const tuition = a.tuitionAt ? (+a.tuitionAt > today ? a.tuitionAt : null)
        : a.issuedAt && dayjs.utc(a.issuedAt).add(RULES.intakeTuitionRemindDays, 'day').toDate()
      if (tuition && (!a.expiresAt || tuition < a.expiresAt)) return [tuition, 'tuitionAt']
      break
    }
    case 'VISA_ISSUED': if (a.expectedAt) return [a.expectedAt, 'expectedAt']; break
    case 'VISA_APPLIED': break
    default: return [null, null]
  }
  return [a.expiresAt, a.expiresAt ? 'expiresAt' : null]
}

export async function applicants(me: StaffPrincipal, input: unknown, allPages = false) {
  const q = parse(query, input)
  const search = q.q && { contains: q.q }
  const rows = await prisma.applicant.findMany({
    where: { AND: [scope(me), {
      termId: q.termId, ownerId: q.ownerId, organizationId: q.organizationId,
      nationality: q.nationality && { contains: q.nationality },
      ...(search && { OR: [{ name: search }, { nativeName: search }, { phone: search }, { email: search }] }),
    }] },
    select: {
      ...summary, campus: { select: { timezone: true } }, submittedAt: true, issuedAt: true,
      tuitionAt: true, expiresAt: true, expectedAt: true,
      docs: { where: { status: { not: 'NOT_NEEDED' } }, select: { status: true, required: true } },
      _count: { select: { docs: { where: { required: true, status: 'SUBMITTED', files: '[]' } } } },
    },
  })
  // 同一入学期属于同一校区。日期字段按日历日保存，不对 UTC 零点再次换时区。
  const today = Date.parse(fmtZoned(new Date(), 'YYYY-MM-DD', rows[0]?.campus.timezone ?? 'Asia/Tokyo'))
  const days = (d: Date) => (today - +d) / 86400000
  const counts: Record<string, number> = {}
  const filtered = rows.map(row => {
    const { docs, _count, campus, submittedAt, issuedAt, tuitionAt, expiresAt, expectedAt, ...a } = row
    const [due, dueKind] = deadline(row, today)
    const rank = stages.indexOf(a.status)
    const confirmed = docs.filter(d => d.status === 'CONFIRMED').length
    const missingRequired = docs.filter(d => d.required && d.status !== 'CONFIRMED').length
    const countRequired = (status: string) => docs.filter(d => d.required && d.status === status).length
    // 与学生上传页一致：旧数据中已提交但文件已清空的材料仍可补交。
    const empty = linkStages.includes(a.status) ? _count.docs : 0
    const waitingDays = a.status === 'COE_SUBMITTED' && submittedAt ? Math.max(0, days(submittedAt)) : null
    return {
      coeDue: a.status === 'VISA_ISSUED' && expectedAt && expiresAt && expectedAt > expiresAt ? expiresAt : null,
      pendingReview: countRequired('SUBMITTED') - empty, needsFix: countRequired('NEEDS_FIX'), notSubmitted: countRequired('MISSING') + empty,
      requiredTotal: docs.filter(d => d.required).length,
      ...a, due, dueKind, overdueDays: due ? days(due) : null, waitingDays, missingRequired,
      nextStatus: rank < 0 ? null : stages[rank + 1] ?? null,
      confirmed, docTotal: docs.length, progress: `${confirmed}/${docs.length}`,
    }
  }).filter(a => {
    if (q.todo === 'true' || q.todo === '1') {
      // 提交入管之后再缺材料已无法补交，不再算待办
      const missing = a.missingRequired > 0 && stages.indexOf(a.status) < stages.indexOf('COE_SUBMITTED')
      if (!a.nextStatus || (!missing && !(a.coeDue && days(a.coeDue) >= -7) && (a.overdueDays ?? -Infinity) < -7)) return false
    }
    counts[a.status] = (counts[a.status] ?? 0) + 1
    return q.status ? a.status === q.status : groups[q.phase].includes(a.status)
  })
  const phaseCounts = Object.fromEntries(Object.entries(groups).map(([key, values]) =>
    [key, values.reduce((sum, status) => sum + (counts[status] ?? 0), 0)]))
  // 在整期候选集上排序后分页，相同日期以 id 稳定排序。
  filtered.sort((a, b) => (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity) || b.id - a.id)
  const { skip, take } = pageArgs(q)
  return { ...paged(allPages ? filtered : filtered.slice(skip, skip + take), filtered.length, q), counts, phaseCounts }
}
