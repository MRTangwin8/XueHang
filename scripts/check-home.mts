/** 项目根目录：node --import tsx scripts/check-home.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { createRequire } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-home-'))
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
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-16T12:00:00+09:00') })
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const app = await buildApp({ jobs: false })
try {
  const { id: campusId } = await db.campus.create({ data: { code: 'H', name: 'Home' } })
  const role = await db.role.create({ data: { name: 'Staff', dataScope: 'SELF', permissions: { create: [{ code: 'crm.customer.view' }] } } })
  const user = await db.user.create({ data: { campusId, name: 'A', staffNo: 'A', passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  const token = signToken(app, 'staff', user.id, user.passwordHash)
  const { id: classGroupId } = await db.classGroup.create({ data: { campusId, name: 'Group A' } })
  const startAt = new Date()
  const lesson = { campusId, teacherId: user.id, startAt, endAt: new Date(+startAt + 3600000), title: 'Math', kind: 'CLASS', classGroupId }
  await db.session.createMany({ data: [lesson, { ...lesson, status: 'CANCELLED' }, { ...lesson, kind: 'OTHER', classGroupId: null }] })
  await db.customer.create({ data: { campusId, name: 'B', ownerId: user.id, nextFollowAt: startAt } })
  const res = await app.inject({ method: 'GET', url: '/api/service/dashboard', headers: { authorization: 'Bearer ' + token } })
  assert.equal(res.statusCode, 200, res.body)
  const { todaySessions, todos } = res.json()
  assert.equal(todaySessions.length, 2)
  assert.equal(todaySessions.find(s => s.kind === 'CLASS').classGroupName, 'Group A')
  assert.equal(todaySessions.find(s => s.kind === 'OTHER').classGroupName, null)
  assert.equal(todos.find(t => t.key === 'followDue').link, '/crm/customers?due=1&sort=nextFollowAt')
  assert.equal(res.json().campusExceptions, undefined)
  const west = await db.campus.create({ data: { code: 'W', name: 'Home' } })
  const third = await db.campus.create({ data: { code: 'T', name: 'Third' } })
  const { joinClass } = await import('../server/src/lib/membership.ts')
  const { withLock } = await import('../server/src/lib/lock.ts')
  const at = new Date(+startAt - 86400000)
  for (const id of [campusId, west.id, third.id]) {
    const student = await db.student.create({ data: { name: 'Sam', studentNo: 'S' + id, campusId: id, enrolledAt: at } })
    const group = await db.classGroup.create({ data: { name: 'Math', campusId: id } })
    await withLock('schedule', tx => joinClass(tx, { classGroupId: group.id, studentIds: [student.id], source: 'MANUAL', at }))
    await db.session.create({ data: { ...lesson, campusId: id, classGroupId: group.id, startAt: new Date(+startAt - 7200000), endAt: new Date(+startAt - 3600000) } })
    await db.printRequest.create({ data: { studentId: student.id, fileName: 'a.pdf', fileUrl: '/uploads/a.pdf', pages: 2,
      fee: 20, colorMode: 'BW', readyAt: startAt, note: 'Double-sided' } })
  }
  async function account(name: string, scope: string, extra: boolean, codes: string[]) {
    const role = await db.role.create({ data: { name, dataScope: scope, permissions: { create: codes.map(code => ({ code })) } } })
    const u = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } },
      manageCampuses: extra ? { create: { campusId: west.id } } : undefined } })
    const authorization = 'Bearer ' + signToken(app, 'staff', u.id, u.passwordHash)
    return async (path: string) => {
      const r = await app.inject({ method: 'GET', url: '/api/' + path, headers: { authorization } })
      assert.equal(r.statusCode, 200, r.body)
      return r.json()
    }
  }
  const codes = ['attendance.manage', 'schedule.edit', 'print.manage']
  const single = await account('single', 'CAMPUS', false, codes)
  assert.equal((await single('service/dashboard')).campusExceptions, undefined)
  const get = await account('multi', 'CAMPUS', true, codes)
  const dashboard = await get('service/dashboard'), group = dashboard.campusExceptions
  assert.deepEqual(group.columns, ['rollcall'])
  assert.deepEqual(group.items.map(r => [r.campusId, r.rollcall, 'renewDue' in r]), [[campusId, 1, false], [west.id, 1, false]])
  assert.equal(group.items.reduce((n, r) => n + r.rollcall, 0), dashboard.todos.find(t => t.key === 'rollcall').count)
  assert.deepEqual(await get('rollcall/review?campusId=' + third.id), [])
  const prints = await get('service/prints?campusId=' + west.id + '&q=S' + west.id)
  assert.deepEqual([prints.total, prints.totalFee, prints.items[0].note, prints.items[0].student.studentNo], [1, 20, 'Double-sided', 'S' + west.id])
  assert.equal((await get('service/prints?campusId=' + campusId + '&q=S' + west.id)).total, 0)
  const hidden = await get('service/prints?campusId=' + third.id)
  assert.deepEqual([hidden.total, hidden.totalFee, hidden.totalSheets, hidden.counts], [0, 0, 0, {}])
  const all = await account('all', 'ALL', false, codes)
  assert.equal((await all('service/dashboard')).campusExceptions.items.length, 3)
  await db.userCampus.create({ data: { userId: user.id, campusId: west.id } })
  await db.role.update({ where: { id: role.id }, data: { permissions: { create: { code: 'attendance.manage' } } } })
  const { invalidatePrincipal } = await import('../server/src/plugins/auth.ts')
  invalidatePrincipal()
  const own = (await app.inject({ method: 'GET', url: '/api/service/dashboard', headers: { authorization: 'Bearer ' + token } })).json()
  assert.deepEqual(own.campusExceptions.remainder, { rollcall: 1 })
  assert.equal(own.todos.find(t => t.key === 'rollcall').count, 3)
  console.log('PASS: dashboard classes and customer follow-up link')
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
