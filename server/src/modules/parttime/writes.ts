import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { Tx } from '../../lib/prisma'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { parse, zId, zIdParam } from '../../lib/http'
import { dayjs } from '../../lib/time'
import { perm, staff, student, studentOnly, scopeWhere } from '../../plugins/auth'
import { load, policy, recompute, withStudent } from './alerts'
import { stale, zVersion } from '../../lib/version-guard'
import { calculate, collision, holiday, plus, split, type Policy, type Shift } from './service'

export const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
const date = z.iso.date()
const text = z.string().trim().max(500).nullish()
const job = z.object({ employer: z.string().trim().min(1).max(191), workplace: text, phone: text, content: text, note: text, startedOn: date, endedOn: date.nullish() })
const minute = z.number().int().nonnegative().multipleOf(5)
const times = z.object({ jobId: zId, startMin: minute.max(1439), endMin: minute.max(2879), breakMinutes: minute.default(0), breakNext: minute.default(0), preview: z.boolean().default(false) })
const single = times.extend({ date, updatedAt: zVersion })
const batch = times.extend({ fromOn: date, toOn: date, weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7) })
const within = (j: z.infer<typeof job>, s: Shift) => s.date >= j.startedOn && (!j.endedOn || s.date <= j.endedOn)
function editable(s: Shift, p: Policy, closed: { kind: string; fromOn: string; toOn: string }[]) {
  const worked = split(s).flatMap((minutes, i) => minutes > 0 ? [plus(s.date, i)] : [])
  if (s.date < plus(p.today, -60) || closed.some(c => {
    const from = c.kind === 'WEEK' || c.kind === 'CHECK' ? plus(c.fromOn, -6) : c.fromOn
    return worked.some(d => from <= d && d <= c.toOn && (c.kind !== 'WEEK' || !holiday(p, d)))
  })) throw forbidden('已由老师处理，请联系老师更正')
}
function dates(b: z.infer<typeof batch>) {
  if (b.fromOn > b.toOn || b.toOn >= dayjs.utc(b.fromOn).add(3, 'month').format('YYYY-MM-DD')) throw badRequest('批量登记最多三个月')
  const list: string[] = []
  for (let d = b.fromOn; d <= b.toOn; d = plus(d, 1)) if (b.weekdays.includes(new Date(d).getUTCDay() || 7)) list.push(d)
  if (!list.length || list.length > 200) throw badRequest('请选择有效的重复日期，最多200条')
  return list
}
export function registerWrites(app: FastifyInstance, portal: boolean) {
  const base = portal ? '/portal' : '/students/:studentId', guard = { preHandler: portal ? studentOnly : perm('residence.manage') }
  async function mutate(req: FastifyRequest, fn: (ctx: { tx: Tx; studentId: number; today: string; check: (s: Shift) => void; p: ReturnType<typeof policy> }) => Promise<{ result: object; detail?: object; changed?: boolean }>) {
    const studentId = portal ? student(req).id : parse(z.object({ studentId: zId }), req.params).studentId
    return withStudent(studentId, portal ? {} : scopeWhere(staff(req)), async tx => {
      const s = await load(tx, studentId), p = policy(s)
      const closed = portal ? await tx.partTimeAlert.findMany({ where: { studentId, status: 'CLOSED', handledById: { not: null }, toOn: { gte: plus(p.today, -60) } } }) : []
      const out = await fn({ tx, studentId, today: p.today, p, check: shift => { if (portal) editable(shift, p, closed) } })
      if (out.changed !== false) {
        if (!portal) {
          const path = req.routeOptions.url ?? ''
          const action = path.endsWith('/batch') ? 'batch' : ((req.method === 'POST' ? 'create' : req.method === 'PUT' ? 'edit' : 'delete') + (path.includes('/jobs') ? 'Job' : 'Shift'))
          await tx.operationLog.create({ data: { userId: staff(req).id, ip: req.ip, entity: 'PartTime', entityId: String(studentId), action, detail: JSON.stringify(out.detail ?? out.result) } })
        }
        await recompute(tx, s, req.user)
      }
      return out.result
    })
  }
  for (const method of ['POST', 'PUT', 'DELETE'] as const) {
    const suffix = method === 'POST' ? '' : '/:id'
    app.route({
      method, url: base + '/jobs' + suffix, ...guard, handler: async req => mutate(req, async ({ tx, studentId, check }) => {
        const id = suffix ? parse(zIdParam, req.params).id : undefined
        const before = id ? await tx.partTimeJob.findFirst({ where: { id, studentId }, include: { shifts: true } }) : null
        if (id && !before) throw notFound()
        if (method === 'DELETE') {
          before!.shifts.forEach(check)
          await tx.partTimeJob.delete({ where: { id } })
          return { result: { ok: true }, detail: { before } }
        }
        const { updatedAt, ...data } = parse(job.extend({ updatedAt: zVersion }), req.body)
        if (before && updatedAt && +before.updatedAt !== Date.parse(updatedAt)) throw stale()
        for (const key of ['workplace', 'phone', 'content'] as const) {
          if ((data[key]?.length ?? 0) > 191 && data[key] !== before?.[key]) throw badRequest('输入内容不能超过 191 个字符')
        }
        // 改单位名称会影响已处理的记录；只补离职日期、电话等不受限制
        if (before && data.employer !== before.employer) before.shifts.forEach(check)
        if ((data.endedOn && data.endedOn < data.startedOn) || before?.shifts.some(s => !within(data, s))) throw badRequest('请检查工作起止日期和已有班次')
        const result = id ? await tx.partTimeJob.update({ where: { id }, data: { ...data, endedOn: data.endedOn ?? null } }) : await tx.partTimeJob.create({ data: { studentId, ...data } })
        return { result, detail: { before, after: result } }
      })
    })
    for (const repeat of method === 'POST' ? [false, true] : [false]) app.route({
      method, url: base + '/shifts' + (repeat ? '/batch' : suffix), ...guard, handler: async req => mutate(req, async ({ tx, studentId, today, check, p }) => {
        const id = suffix ? parse(zIdParam, req.params).id : undefined
        const before = id ? await tx.partTimeShift.findFirst({ where: { id, studentId } }) : null
        if (id && !before) throw notFound()
        if (before) check(before)
        if (method === 'DELETE') {
          await tx.partTimeShift.delete({ where: { id } })
          return { result: { ok: true }, detail: { before } }
        }
        const input = repeat ? parse(batch, req.body) : parse(single, req.body)
        if (before && 'updatedAt' in input && input.updatedAt && +before.updatedAt !== Date.parse(input.updatedAt)) throw stale()
        const list = 'date' in input ? [input.date] : dates(input)
        const { jobId, startMin, endMin, breakMinutes, breakNext } = input
        const employer = await tx.partTimeJob.findFirst({ where: { id: jobId, studentId } })
        if (!employer) throw notFound()
        const from = list[0]!, to = list.at(-1)!
        if (to > plus(today, 60)) throw badRequest('最多可预定未来60天的班次')
        const existing = await tx.partTimeShift.findMany({ where: { studentId, date: { gte: plus(from, -7), lte: plus(to, 7) }, ...(id && { id: { not: id } }) } })
        const add: (Shift & { studentId: number; jobId: number; staffId: number | null })[] = []
        for (const date of list) {
          const row = { studentId, jobId, date, startMin, endMin, breakMinutes, breakNext, staffId: portal ? null : staff(req).id }
          if (endMin <= startMin || endMin - startMin > 1440 || split(row).some(n => n < 0)) throw badRequest('请检查班次时间及两段休息时长')
          if (!within(employer, row)) throw badRequest('班次日期不在工作期间内')
          check(row)
          if (existing.some(s => collision(row, s))) {
            if (repeat) continue
            throw badRequest('这段时间已经登记了其他打工')
          }
          add.push(row)
        }
        const skipped = list.length - add.length
        if (input.preview) {
          const days = calculate([...existing, ...add], p, from, plus(to, 7))
          const warnings = days.flatMap(d => d.flags.filter(f => add.some(s => {
            if (f.kind === 'PERMIT') {
              const [first, second] = split(s)
              return (first > 0 && s.date === d.date) || (second > 0 && plus(s.date, 1) === d.date)
            }
            const last = split(s)[1] > 0 ? plus(s.date, 1) : s.date
            return s.date <= d.date && d.date <= plus(last, f.kind === 'DAY' ? 0 : 6)
          })).map(f => ({ ...f, date: d.date })))
          return { result: { warnings, skipped }, changed: false }
        }
        if (!add.length) return { result: { added: 0, skipped }, changed: false }
        const months = new Set(add.flatMap(s => [s.date.slice(0, 7), ...(split(s)[1] > 0 ? [plus(s.date, 1).slice(0, 7)] : [])]))
        await tx.partTimeReport.deleteMany({ where: { studentId, month: { in: [...months] }, worked: false } })
        const result = repeat ? await tx.partTimeShift.createMany({ data: add }) : id ? await tx.partTimeShift.update({ where: { id }, data: add[0]! }) : await tx.partTimeShift.create({ data: add[0]! })
        return { result: { ...result, added: add.length, skipped }, detail: { before, after: add } }
      })
    })
  }
  if (portal) app.post('/portal/report', guard, async req => mutate(req, async ({ tx, studentId, today }) => {
    const { month, worked } = parse(z.object({ month: monthSchema, worked: z.boolean() }), req.body)
    if (month > today.slice(0, 7)) throw badRequest('不能申报未来月份')
    if (!worked) {
      const previous = plus(month + '-01', -1)
      const shifts = await tx.partTimeShift.findMany({ where: { studentId, OR: [{ date: { startsWith: month } }, { date: previous, endMin: { gt: 1440 } }] } })
      if (shifts.some(s => s.date !== previous || split(s)[1] > 0)) throw badRequest('该月已有班次')
    }
    const result = await tx.partTimeReport.upsert({ where: { studentId_month: { studentId, month } }, create: { studentId, month, worked }, update: { worked, submittedAt: new Date() } })
    return { result, changed: false }
  }))
}
