import type { FastifyInstance } from 'fastify'
import ExcelJS from 'exceljs'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { audit } from '../../lib/audit'
import { workbookBuffer } from '../../lib/excel'
import { notFound } from '../../lib/errors'
import { parse } from './parse'
import { zId } from '../../lib/http'
import { perm, staff } from '../../plugins/auth'
import { dateOnly } from '../learning/residence'
import { applicants } from './list'
import { campuses, scope, stages } from './service'
const query = z.object({ termId: zId, group: z.enum(['all', 'nationality', 'organization']).default('all') })
const pct = (n: number, d: number) => d ? Math.round(10000 * n / d) / 100 : null

async function stats(termId: number, campusId: number, capacity: number, group: string) {
  const rows = await prisma.applicant.findMany({
    where: { termId, campusId, deletedAt: null }, select: { status: true, closedFrom: true, coeResult: true, nationality: true, organizationId: true, organization: { select: { name: true } } }
  })
  const groups = new Map<string, typeof rows>()
  if (group === 'all')
    groups.set('all', rows)
  else
    for (const a of rows) {
      const key = group === 'nationality' ? a.nationality || '—' : String(a.organizationId)
      if (!groups.has(key))
        groups.set(key, [])
      groups.get(key)!.push(a)
    }
  return [...groups].map(([key, list]) => {
    const count = (test: (a: typeof rows[number]) => boolean) => list.filter(test).length
    const reached = (i: number) => count(a => stages.indexOf(a.closedFrom ?? a.status) >= i)
    const issued = count(a => a.coeResult === 'ISSUED'), denied = count(a => a.coeResult === 'DENIED')
    const arrived = count(a => a.status === 'ARRIVED' || a.status === 'ENROLLED')
    return {
      group: group === 'organization' ? list[0]?.organization?.name ?? '—' : key, applied: list.length, accepted: reached(3), submitted: reached(4), issued, denied,
      takenBack: count(a => a.coeResult === 'WITHDRAWN'), pending: count(a => a.status === 'COE_SUBMITTED'), denialRate: pct(denied, issued + denied),
      refused: count(a => a.status === 'VISA_DENIED'), withdrawn: count(a => a.status === 'WITHDRAWN'), arrived, enrolled: count(a => a.status === 'ENROLLED'), fillRate: pct(arrived, capacity)
    }
  })
}

export function reports(app: FastifyInstance) {

  app.get('/stats', { preHandler: perm('intake.view', 'intake.manage') }, async (req) => {
    const { termId, group } = parse(query, req.query)
    const term = await prisma.intakeTerm.findFirst({ where: { id: termId, ...campuses(staff(req)) } })
    if (!term)
      throw notFound()
    return stats(termId, term.campusId, term.capacity, group)
  })

  app.get('/export', { preHandler: perm('intake.manage') }, async (req, reply) => {
    const { termId, group, kind, filtered } = parse(query.extend({ filtered: z.literal('1').optional(), kind: z.enum(['list', 'stats']) }), req.query)
    const term = await prisma.intakeTerm.findFirst({ where: { id: termId, ...campuses(staff(req)) } })
    if (!term)
      throw notFound()
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(kind)
    if (kind === 'stats') {
      ws.addRow([
        '区分 / 分组', '出願 / 出愿', '合格 / 合格', 'COE申請 / 申请', '交付 / 交付', '不交付 / 不交付', '取下げ / 取下', '審査中 / 审查中', '不交付率 (%)', '査証拒否 / 拒签', '辞退 / 辞退', '入国 / 入国', '在籍 / 已转在读', '定員充足率 / 定员达成率 (%)'
      ])
      for (const r of await stats(termId, term.campusId, term.capacity, group))
        ws.addRow(Object.values(r))
      ws.addRow(['不交付率 = 不交付 ÷ (交付 + 不交付)；審査中・取下げを除く / 不含审查中和取下'])
    }
    else {
      ws.addRow([
        '氏名 / 罗马字姓名', '母語氏名 / 本国文字姓名', '性別 / 性别', '生年月日 / 生日', '国籍 / 国籍', '在籍予定期間 / 预定在籍期间', '最終学歴 / 最终学历', '卒業年月 / 毕业年月', '日本語教育機関 / 日语学习机构', '学習時間 / 日语学习小时', '日本語試験 / 日语考试', '経費支弁者続柄 / 经费支弁者关系'
      ])
      const selected = filtered ? new Set((await applicants(staff(req), req.query, true)).items.map(r => r.id)) : null
      const list = await prisma.applicant.findMany({
        where: { termId, ...scope(staff(req)) }, select: {
          id: true, name: true, nativeName: true, gender: true, birthday: true, nationality: true, duration: true, education: true, graduatedAt: true, languageSchool: true, hours: true, exams: true, relation: true
        }
      })
      for (const a of list) {
        if (selected && !selected.has(a.id)) continue
        ws.addRow([
          a.name, a.nativeName, a.gender, dateOnly(a.birthday), a.nationality, a.duration, a.education, dateOnly(a.graduatedAt)?.slice(0, 7), a.languageSchool, a.hours, JSON.parse(a.exams).map((e: object) => Object.values(e).join(' ')).join('; '), a.relation
        ])
      }
    }
    ws.columns.forEach(c => { c.width = 30; })
    ws.getRow(1).font = { bold: true }
    await audit(req, 'export', 'Applicant', termId, { kind, group })
    return reply.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').header('Content-Disposition', `attachment; filename="intake-${kind}.xlsx"`).send(await workbookBuffer(wb))
  })
}
