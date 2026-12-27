import type { FastifyInstance, FastifyRequest } from 'fastify'
import ExcelJS from 'exceljs'
import { z } from 'zod'
import { RULES } from '../../dict'
import { audit } from '../../lib/audit'
import { forbidden } from '../../lib/errors'
import { workbookBuffer } from '../../lib/excel'
import { parse, zId, zIdList } from '../../lib/http'
import { perm, staff } from '../../plugins/auth'
import { load, summarize } from './service'

const dates = { from: z.iso.date().optional(), to: z.iso.date().optional() }
const paired = (q: { from?: string; to?: string }) => !!q.from === !!q.to
const filter = z.object({ ...dates, campusId: zId.optional(), q: z.string().trim().max(100).optional() }).refine(paired, '请同时指定起止日期')
const selected = z.object({ ...dates, campusId: zId.optional(), classIds: zIdList.pipe(z.array(z.number().int().positive().max(2147483647)).min(1).max(30))
  .transform(ids => [...new Set(ids)]) }).refine(paired, '请同时指定起止日期')
const report = async (req: FastifyRequest) => summarize(await load(staff(req), parse(selected, req.query)))

function workbook(r: Awaited<ReturnType<typeof report>>) {
  const wb = new ExcelJS.Workbook()
  function sheet(name: string, header: string[], widths: number[]) {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] })
    ws.columns = header.map((header, i) => ({ header, width: widths[i] }))
    const row = ws.getRow(1)
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF414A92' } }
    return ws
  }
  const main = sheet('汇总', ['项目', '数值', r.scaled ? '目标（按期间折算）' : '目标', '还差'], [24, 30, 25, 16])
  main.addRows([['单位时间', r.total, r.target, r.gap], ['周数', r.weekCount, r.weekTarget, r.weekGap], ['周平均', r.average, r.weekly, r.averageGap],
    ['已结束', r.done], ['已排', r.planned], ['期间', `${r.from} – ${r.to}`], ['未点名', r.counts.missing], ['过短课次', r.counts.short],
    ['时段外（列前 50 条）', r.counts.outside], ['重叠未计', r.counts.overlap], ['已结束按排课结束时间统计，不代表老师已确认。正式报告以学校核实为准。']])
  main.mergeCells('A12:D12')
  for (const c of r.classes) main.addRow(['班级', c.name, c.campus, c.timezone])
  const weeks = sheet('按周', ['开始', '结束', '上课天数', '已结束', '已排', '单位时间', '标记'], [16, 16, 14, 12, 12, 14, 28])
  for (const w of r.weeks) weeks.addRow([w.from, w.to, w.days, w.done, w.planned, w.total,
    [w.partial && '不满周', w.empty && '无课', w.low && `不足 ${r.weekly - w.total}`].filter(Boolean).join('、')])
  const months = sheet('按月', ['月份', '已结束', '已排', '单位时间'], [16, 14, 14, 16])
  for (const m of r.months) months.addRow([m.month, m.done, m.planned, m.total])
  const issues = sheet('异常', ['类型', '校区', '班级', '开始', '结束', '单位时间', '课次编号'], [18, 24, 30, 22, 22, 14, 14])
  const groups = new Map(r.classes.map(c => [c.id, c]))
  const outside = new Set(r.outsideIds)
  for (const s of r.sessions) {
    const c = groups.get(s.classId)!
    for (const label of [s.missing && '未点名', !s.units && '过短课次', outside.has(s.id) && '时段外', s.overlap && '重叠未计']) {
      if (label) issues.addRow([label, c.campus, c.name, s.start, s.end, s.overlap ? 0 : s.units, s.id])
    }
  }
  return workbookBuffer(wb)
}

export default async function (app: FastifyInstance) {
  app.addHook('preHandler', async () => { if (!RULES.residenceEnabled) throw forbidden('该功能暂未开放') })
  const view = { preHandler: perm('residence.view', 'residence.manage') }
  app.get('/classes', view, async req => (await load(staff(req), parse(filter, req.query))).classes)
  app.get('/summary', view, report)
  app.get('/export', { preHandler: perm('residence.manage') }, async (req, reply) => {
    const r = await report(req), data = await workbook(r)
    await audit(req, 'export', 'ClassGroup', null, { classIds: r.classes.map(c => c.id), from: r.from, to: r.to })
    return reply.header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename="lessonhours-${r.from}.xlsx"`).send(data)
  })
}
