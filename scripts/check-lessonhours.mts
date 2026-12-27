/** 项目根目录：node --import tsx scripts/check-lessonhours.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-lessonhours-'))
const file = join(dir, 'test.db')
Object.assign(process.env, {
  DATA_DIR: dir, DATABASE_URL: 'file:' + file.replaceAll('\\', '/'), JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'no-web'), PRISMA_HIDE_UPDATE_MESSAGE: '1',
})
// 仅从本地 schema 读取 SQLite 标量、默认值和唯一键，在空白文件建测试表，不调用 Prisma 迁移或生成命令。
const sqlite = new (require('better-sqlite3'))(file)
const schemaDir = join(server,'prisma/schema')
try {
  for (const f of readdirSync(schemaDir).filter(x=>x.endsWith('.prisma'))) {
    const src = readFileSync(join(schemaDir,f),'utf8')
    for (const [,name,body] of src.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
      const cols:string[]=[]
      for (const line of body.split('\n')) {
        const field = /^\s*(\w+)\s+(String|Int|Float|DateTime|Boolean|BigInt|Bytes|Json)(\??)(?:\s|$)/.exec(line)
        if (!field) continue
        const [,key,type,opt] = field
        const sqlType = type==='String'||type==='Json'?'TEXT':type==='Float'?'REAL':type==='Bytes'?'BLOB':type==='DateTime'?'DATETIME':'INTEGER'
        const def = /@default\(("(?:\\.|[^"\\])*"|[\d.-]+|true|false|now\(\))\)/.exec(line)?.[1]
        const value = def?.startsWith('"') ? "'"+JSON.parse(def).replaceAll("'","''")+"'" : def==='now()'?'(unixepoch()*1000)':def
        cols.push(`"${key}" ${sqlType}` + (line.includes('@id')?' PRIMARY KEY':'') + (line.includes('@unique')?' UNIQUE':'') +
          (opt?'':' NOT NULL') + (value?` DEFAULT ${value}`:''))
      }
      for (const [,keys] of body.matchAll(/@@(?:unique|id)\(\[([^\]]+)\]/g)) cols.push(`UNIQUE (${keys.split(',').map(k=>'"'+k.trim()+'"').join(',')})`)
      sqlite.exec(`CREATE TABLE "${name}" (${cols.join(',')})`)
    }
  }
} finally { sqlite.close() }
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const app = await buildApp({ jobs: false })
const { RULES } = await import('../server/src/dict.ts')
const { units } = await import('../server/src/modules/lessonhours/service.ts')
const { zonedDateTime } = await import('../server/src/lib/time.ts')
let checks = 0
async function get(token: string, path: string, expected = 200) {
  const res = await app.inject({ method: 'GET', url: '/api/lessonhours/' + path, headers: { authorization: 'Bearer ' + token } })
  assert.equal(res.statusCode, expected, `${path}: ${res.statusCode} ${res.body.slice(0, 300)}`)
  checks++
  return path.startsWith('export') && expected === 200 ? res.rawPayload : res.json()
}
async function staff(name: string, campusId: number, code: string, dataScope = 'CAMPUS') {
  const role = await db.role.create({ data: { name, dataScope, permissions: { create: [{ code }] } } })
  const user = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  return signToken(app, 'staff', user.id, user.passwordHash)
}
try {
  await app.ready()
  Object.assign(RULES, { residenceEnabled: true, residenceUnitMinutes: 45, lessonBreakMinutes: 0, lessonHoursYear: 760, lessonHoursWeeks: 35, lessonHoursWeekly: 20 })
  assert.deepEqual([45, 90, 50, 44].map(n => units(n)), [1, 2, 1, 0])
  assert.equal(units(195, 45, 5), 4)
  assert.equal(units(90, 45, 5), 1)
  const timezone = 'Asia/Shanghai'
  const { id: campusId } = await db.campus.create({ data: { code: 'E', name: 'East', timezone } })
  const west = await db.campus.create({ data: { code: 'W', name: 'West' } })
  const manager = await staff('manager', campusId, 'residence.manage')
  const reader = await staff('reader', campusId, 'residence.view')
  const self = await staff('self', campusId, 'residence.manage', 'SELF')
  const admin = await staff('admin', west.id, 'residence.manage', 'ALL')
  const student = await db.student.create({ data: { campusId, studentNo: 'S', name: 'S' } })
  const group = (name: string, id = campusId) => db.classGroup.create({ data: { campusId: id, name } })
  const a = await group('Alpha'), b = await group('Beta'), other = await group('Other', west.id)
  await group('None')
  async function lesson(g: typeof a, date: string, time: string, minutes: number, status = 'SCHEDULED', kind = 'CLASS') {
    const startAt = zonedDateTime(date, time, timezone)
    return db.session.create({ data: { campusId: g.campusId, classGroupId: g.id, title: g.name, kind, startAt,
      endAt: new Date(+startAt + minutes * 60000), status } })
  }
  const sun = await lesson(a, '2024-04-07', '23:10', 45, 'CONFIRMED')
  const mon = await lesson(a, '2024-04-08', '00:05', 90)
  await db.attendance.create({ data: { sessionId: mon.id, studentId: student.id, status: 'ABSENT' } })
  await lesson(b, '2024-04-08', '00:05', 90)
  await lesson(a, '2024-04-08', '16:30', 90)
  await lesson(b, '2024-04-09', '17:20', 45)
  await lesson(b, '2024-04-10', '08:00', 40)
  await lesson(a, '2024-04-15', '09:00', 90, 'CANCELLED')
  await lesson(a, '2024-04-15', '09:00', 90, 'SCHEDULED', 'VIP')
  await lesson(other, '2024-04-11', '10:00', 45)
  await lesson(a, '2090-04-10', '08:00', 45)
  const range = 'from=2024-04-03&to=2024-04-24', query = `${range}&classIds=${a.id},${b.id}`
  const list = await get(reader, `classes?${range}`)
  assert.deepEqual(list.map((x: any) => [x.name, x.total]), [['Alpha', 5], ['Beta', 3]])
  assert.equal((await get(reader, `classes?${range}&q=Al`)).length, 1)
  const r = await get(reader, `summary?${query}`)
  assert.deepEqual([r.total, r.done, r.planned, r.weekCount, r.average], [6, 6, 0, 2, 3])
  assert.deepEqual(r.weeks.map((w: any) => [w.total, w.days, w.low, w.partial, w.empty]), [
    [1, 1, false, true, false], [5, 3, true, false, false], [0, 0, false, false, true], [0, 0, false, true, true],
  ])
  assert.deepEqual(r.counts, { short: 1, outside: 4, missing: 5, overlap: 1 })
  assert.equal(r.sessions.find((s: any) => s.id === sun.id).missing, true)
  assert.equal(r.sessions.find((s: any) => s.id === mon.id).missing, false)
  assert.deepEqual([r.days, r.target, r.weekTarget, r.scaled, r.gap], [22, 46, 3, true, 40])
  const future = await get(manager, `summary?from=2090-04-01&to=2091-03-31&classIds=${a.id}`)
  assert.deepEqual([future.planned, future.done, future.counts.missing, future.target, future.months.length], [1, 0, 0, 760, 12])
  await get(reader, `summary?${query}&campusId=${west.id}`, 403)
  await get(reader, `classes?${range}&campusId=${west.id}`, 403)
  await get(reader, `summary?${query},${other.id}`, 404)
  await get(manager, `export?${query},${other.id}`, 404)
  assert.equal((await get(admin, `summary?${query},${other.id}`)).total, 7)
  await get(reader, `export?${query}`, 403)
  await get(manager, `summary?classIds=${Array(31).fill(a.id).join(',')}`, 400)
  await get(manager, 'classes?from=2024-04-01&to=2025-05-06', 400)
  await get(manager, 'classes?from=2024-04-01&to=2025-05-05')
  const wb = new (require('exceljs').Workbook)()
  await wb.xlsx.load(await get(manager, `export?${query}`))
  assert.deepEqual(['A5', 'D1', 'B1'].map((cell, i) => wb.worksheets[i].getCell(cell).value), ['已结束', '已结束', '已结束'])
  assert.deepEqual(wb.worksheets.map((ws: any) => ws.name), ['汇总', '按周', '按月', '异常'])
  assert.deepEqual([wb.worksheets[0].getCell('B2').value, wb.worksheets[1].getCell('F3').value, wb.worksheets[2].getCell('D2').value], [r.total, r.weeks[1].total, r.months[0].total])
  assert.equal(wb.worksheets[3].rowCount, 12)
  assert.equal(await db.operationLog.count({ where: { action: 'export', entity: 'ClassGroup' } }), 1)
  const first = +zonedDateTime('2091-04-01', '07:15', timezone)
  await db.session.createMany({ data: Array.from({ length: 51 }, (_, i) => ({ campusId, classGroupId: a.id, kind: 'CLASS', title: 'Early',
    startAt: new Date(first + i * 86400000), endAt: new Date(first + i * 86400000 + 45 * 60000) })) })
  const early = `from=2091-04-01&to=2091-05-31&classIds=${a.id}`
  const capped = await get(manager, `summary?${early}`)
  assert.deepEqual([capped.counts.outside, capped.outsideIds.length, capped.total], [51, 50, 51])
  await wb.xlsx.load(await get(manager, `export?${early}`))
  assert.equal(wb.worksheets[3].rowCount, 51)
  // 30 个平行班，每班 336 节；跨月、跨周汇总与合并结果必须相等。
  const parallel: number[] = []
  const start = +zonedDateTime('2092-04-01', '08:00', timezone)
  for (let i = 0; i < 30; i++) {
    const g = await group(`Parallel ${i}`)
    parallel.push(g.id)
    await db.session.createMany({ data: Array.from({ length: 336 }, (_, j) => ({ campusId, classGroupId: g.id, kind: 'CLASS', title: 'Parallel',
      startAt: new Date(start + j * 86400000), endAt: new Date(start + j * 86400000 + 90 * 60000) })) })
  }
  const large = await get(manager, `summary?from=2092-04-01&to=2093-03-31&classIds=${parallel.join(',')}`)
  assert.deepEqual([large.sessions.length, large.counts.overlap, large.total], [10080, 9744, 672])
  for (const rows of [large.weeks, large.months]) assert.equal(rows.reduce((n: number, row: any) => n + row.total, 0), large.total)
  const paths = ['classes', `summary?${query}`, `export?${query}`]
  for (const path of paths) await get(self, path, 403)
  RULES.residenceEnabled = false
  for (const path of paths) await get(manager, path, 403)
  console.log(`PASS lessonhours: ${checks} HTTP checks, unit conversion, local weeks, totals, permissions, workbook and audit`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
