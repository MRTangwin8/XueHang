/** 项目根目录：node --import tsx scripts/check-wage-sync.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-wage-sync-'))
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
let checks = 0
async function request(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const res = await app.inject({ method, url: '/api/' + path, payload, headers: token ? { authorization: 'Bearer ' + token } : {} })
  assert.equal(res.statusCode, expected, `${method} ${path}: ${res.statusCode} ${res.body.slice(0, 350)}`)
  checks++
  return res.json()
}
async function staff(name: string, campusId: number, perms: string[], readOnly = false) {
  const role = await db.role.create({ data: { name, dataScope: 'CAMPUS', readOnly, permissions: { create: perms.map(code => ({ code })) } } })
  const u = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
}
try {
  await app.ready()
  const { withLock } = await import('../server/src/lib/lock.ts')
  const { confirmSession, cancelSession } = await import('../server/src/modules/schedule/service.ts')
  const { saveWageConfig, retryWageSync, syncSessionWage, queueWageSync } = await import('../server/src/modules/service/wage-rules.ts')
  const campus = await db.campus.create({ data: { code: 'E', name: 'East', timezone: 'Asia/Tokyo' } })
  const west = await db.campus.create({ data: { code: 'W', name: 'West', timezone: 'Asia/Tokyo' } })
  const teacher = await staff('teacher', campus.id, ['wage.claim', 'schedule.own']), other = await staff('other', west.id, ['wage.claim'])
  const office = await staff('office', campus.id, ['wage.review', 'wage.rules']), viewer = await staff('viewer', campus.id, ['wage.review'])
  const ruler = await staff('ruler', campus.id, ['wage.rules'])
  await db.user.updateMany({ where: { id: { in: [teacher.id, other.id] } }, data: { hourlyWage: 3000, transportFee: 600 } })
  let n = 0
  const lesson = (at: string, minutes = 60, data: object = {}) => db.session.create({ data: {
    campusId: campus.id, kind: 'OTHER', title: 'L' + ++n, teacherId: teacher.id, startAt: new Date(at), endAt: new Date(+new Date(at) + minutes * 60_000), hours: minutes / 60, ...data } })
  const claims = (sessionId: number) => db.wageClaim.findMany({ where: { sessionId, deletedAt: null }, orderBy: { id: 'asc' } })
  const tasks = (sessionId: number) => db.wageSyncTask.findMany({ where: { sessionId } })
  const confirm = (id: number) => withLock('schedule', tx => confirmSession(tx, id, 'STAFF'))
  const breakWage = () => db.$executeRawUnsafe(`CREATE TRIGGER broken BEFORE INSERT ON WageClaim BEGIN SELECT RAISE(ABORT, 'broken'); END`)
  const fixWage = () => db.$executeRawUnsafe('DROP TRIGGER broken')
  const due = (sessionId: number) => db.wageSyncTask.updateMany({ where: { sessionId }, data: { nextAt: new Date(0) } })
  const check = (token: string, type: string, month = '2025-05', extra = '') => request(token, 'GET', `service/wage/check?type=${type}&month=${month}${extra}`)
  await saveWageConfig({ autoEnabled: true, transportEnabled: true, rules: [] })

  // 1. 提交后进程中断（没有立即处理）：定时任务补上，且只生成一笔
  const a = await lesson('2025-05-01T01:00:00Z')
  await confirm(a.id)
  assert.equal((await tasks(a.id)).length, 1)
  assert.equal((await claims(a.id)).length, 0)
  await retryWageSync()
  await retryWageSync()
  assert.equal((await claims(a.id)).length, 1)
  assert.equal((await tasks(a.id)).length, 0)
  // 业务回滚时登记也回滚
  const rolled = await lesson('2025-05-01T03:00:00Z')
  await assert.rejects(withLock('schedule', async tx => { await confirmSession(tx, rolled.id, 'STAFF'); throw new Error('rollback') }), /rollback/)
  assert.equal((await tasks(rolled.id)).length, 0)

  // 2. 同一天另有一节课：取消已通过的课，冲回失败后重试只生成一笔负差额，交通费不动
  const b = await lesson('2025-05-01T05:00:00Z')
  await confirm(b.id)
  await retryWageSync()
  await db.wageClaim.updateMany({ where: { deletedAt: null }, data: { status: 'APPROVED', reviewedAt: new Date() } })
  const transports = () => db.wageClaim.findMany({ where: { deletedAt: null, autoKey: { startsWith: 'transport:' } } })
  assert.equal((await transports()).length, 1)
  await breakWage()
  await withLock('schedule', tx => cancelSession(tx, b.id, 'CONFIRMED'))
  await retryWageSync()
  const [failedOnce] = await tasks(b.id)
  assert.equal(failedOnce.attempts, 1)
  assert.ok(+failedOnce.nextAt! > Date.now() + 50_000, '第一次失败后约 1 分钟再试')
  await retryWageSync()
  assert.equal((await tasks(b.id))[0].attempts, 1, '还没到重试时间不处理')
  const view = await check(office.token, 'failed')
  assert.deepEqual([view.counts.failed, view.counts.unsettled, view.items[0].session.id, view.items[0].attempts], [1, 1, b.id, 1])
  assert.equal((await check(office.token, 'unsettled')).items[0].reason, 'cancelled')

  // 3. 失败期间又有新变化：旧记录处理失败不影响新登记；连续失败 6 次后等人工
  for (let i = 0; i < 5; i++) { await due(b.id); await retryWageSync() }
  assert.deepEqual((await tasks(b.id)).map(t => [t.attempts, t.nextAt]), [[6, null]])
  await retryWageSync()
  await withLock('schedule', tx => queueWageSync(tx, b.id))
  assert.equal((await tasks(b.id)).length, 2)
  await fixWage()
  await Promise.all([retryWageSync(), syncSessionWage(b.id), request(office.token, 'POST', 'service/wage/recalc', { sessionIds: [b.id] })])
  assert.equal((await tasks(b.id)).length, 0)
  assert.deepEqual((await claims(b.id)).map(c => [c.source, c.status, c.amount]), [['AUTO', 'APPROVED', 3000], ['ADJUST', 'PENDING', -3000]])
  assert.equal(await db.wageClaim.count({ where: { deletedAt: null, source: 'ADJUST', transportFee: { not: 0 } } }), 0)
  let counts = (await check(office.token, 'unsettled')).counts
  assert.deepEqual([counts.failed, counts.unsettled], [0, 0], '已有待审核差额，不再列出')

  // 待审核的差额没有完全冲回（课时先改多、再取消，取消那次没算成功）：仍要列出
  await db.wageClaim.updateMany({ where: { sessionId: b.id, source: 'ADJUST' }, data: { amount: 2000, hours: 1 } })
  assert.equal((await check(office.token, 'unsettled')).counts.unsettled, 1)
  await syncSessionWage(b.id)
  assert.equal((await check(office.token, 'unsettled')).counts.unsettled, 0)

  // 4. 自动工资关掉后，取消仍能处理已有记录
  await saveWageConfig({ autoEnabled: false, transportEnabled: true, rules: [] })
  const old = await lesson('2025-05-02T01:00:00Z')
  await saveWageConfig({ autoEnabled: true, transportEnabled: true, rules: [] })
  await confirm(old.id)
  await retryWageSync()
  await saveWageConfig({ autoEnabled: false, transportEnabled: true, rules: [] })
  await withLock('schedule', tx => cancelSession(tx, old.id, 'CONFIRMED'))
  await retryWageSync()
  assert.equal((await claims(old.id)).length, 0)

  // 5. 旧数据：没有待处理记录也查得出来；换老师、本人申报、只有驳回记录分别归类
  const claimOf = (sessionId: number, source: string, status = 'PENDING', userId = teacher.id) => db.wageClaim.create({ data: {
    userId, sessionId, source, status, workDate: new Date('2025-06-03T01:00:00Z'), category: '授课', hours: 1, hourlyRate: 3000, amount: 3000, content: 'x' } })
  const cancelled = await lesson('2025-06-03T01:00:00Z', 60, { status: 'CANCELLED' }), moved = await lesson('2025-06-03T03:00:00Z', 60, { status: 'CONFIRMED', teacherId: other.id })
  const manual = await lesson('2025-06-03T05:00:00Z', 60, { status: 'CANCELLED' }), rejected = await lesson('2025-06-03T07:00:00Z', 60, { status: 'CONFIRMED' })
  const missing = await lesson('2025-06-03T09:00:00Z', 60, { status: 'CONFIRMED' })
  await claimOf(cancelled.id, 'AUTO'); await claimOf(moved.id, 'AUTO'); await claimOf(manual.id, 'MANUAL'); await claimOf(rejected.id, 'AUTO', 'REJECTED')
  const june = await check(office.token, 'unsettled', '2025-06')
  assert.deepEqual(june.counts, { failed: 0, unsettled: 2, claim: 1, missing: 1 })
  assert.deepEqual(june.items.map((i: any) => i.reason), ['cancelled', 'teacher'])
  assert.equal((await check(office.token, 'missing', '2025-06')).items[0].session.id, missing.id)
  assert.equal((await check(office.token, 'claim', '2025-06')).items[0].session.id, manual.id)
  assert.equal((await check(office.token, 'claim', '2025-06', `&campusId=${west.id}`)).total, 0)

  // 6. 审核范围：本校区审核人看不到、也不能重算别的校区老师的课；只有其中一个权限不能重算
  const far = await lesson('2025-06-04T01:00:00Z', 60, { status: 'CONFIRMED', teacherId: other.id, campusId: west.id })
  assert.equal((await check(office.token, 'missing', '2025-06')).total, 1)
  await request(office.token, 'POST', 'service/wage/recalc', { sessionIds: [far.id] }, 403)
  await request(office.token, 'POST', 'service/wage/recalc', { sessionIds: [moved.id] }, 403)
  await request(viewer.token, 'POST', 'service/wage/recalc', { sessionIds: [cancelled.id] }, 403)
  await request(ruler.token, 'POST', 'service/wage/recalc', { sessionIds: [cancelled.id] }, 403)
  await request(teacher.token, 'GET', 'service/wage/check', undefined, 403)
  assert.deepEqual(await request(office.token, 'POST', 'service/wage/recalc', { sessionIds: [cancelled.id, far.id, moved.id] }), { done: 1, failed: 0, skipped: 2 })
  assert.equal((await claims(cancelled.id)).length, 0)

  // 7. 补生成返回真实结果
  await saveWageConfig({ autoEnabled: true, transportEnabled: false, rules: [] })
  // 之前放弃重试的课，补生成后不再留在失败列表
  await db.wageSyncTask.create({ data: { sessionId: missing.id, attempts: 6, nextAt: null } })
  assert.deepEqual(await request(office.token, 'POST', 'service/wage/rules/backfill', { month: '2025-06' }), { sessions: 2, created: 2, skipped: 0, failed: 0 })

  assert.equal((await tasks(missing.id)).length, 0)

  // 8. 本人申报预览：50 分钟 2,500；同一天只计一次交通费；和提交一致
  await saveWageConfig({ autoEnabled: false, transportEnabled: false, rules: [] })
  const d1 = await lesson('2025-07-08T01:00:00Z', 50), d2 = await lesson('2025-07-08T03:00:00Z'), d3 = await lesson('2025-07-09T01:00:00Z')
  const preview = (month = '2025-07') => request(teacher.token, 'GET', 'service/wage/from-sessions?month=' + month)
  const send = (items: any[], total: number, extra: object = {}, code = 200) => request(teacher.token, 'POST', 'service/wage/from-sessions',
    { month: '2025-07', items: items.map(({ id, version }) => ({ id, version })), total, transportFee: 600, ...extra }, code)
  let p = await preview()
  assert.deepEqual(p.items.map((i: any) => [i.id, i.day, i.minutes, i.amount, i.dayPaid]), [[d1.id, '2025-07-08', 50, 2500, false], [d2.id, '2025-07-08', 60, 3000, false], [d3.id, '2025-07-09', 60, 3000, false]])
  assert.deepEqual([p.hourlyRate, p.transportFee], [3000, 600])
  // 时薪变了，按旧页面提交被拒，整批不写入
  await db.user.update({ where: { id: teacher.id }, data: { hourlyWage: 4000 } })
  await send(p.items, 9700, {}, 409)
  await db.user.update({ where: { id: teacher.id }, data: { hourlyWage: 3000 } })
  await send(p.items, 9699, {}, 409)
  assert.equal(await db.wageClaim.count({ where: { sessionId: { in: [d1.id, d2.id, d3.id] } } }), 0)
  // 不选当天第一节：交通费落在第二节；重复提交只生效一次
  const requestId = randomUUID(), once = { requestId }
  assert.deepEqual(await Promise.all([send([p.items[1]], 3600, once), send([p.items[1]], 3600, once)]), [{ created: 1 }, { created: 1 }])
  assert.deepEqual((await claims(d2.id)).map(c => [c.amount, c.transportFee]), [[3000, 600]])
  p = await preview()
  assert.deepEqual(p.items.map((i: any) => [i.id, i.dayPaid]), [[d1.id, true], [d3.id, false]])
  // 两个窗口同时提交同一批，只成功一次
  const payload = { month: '2025-07', items: p.items.map(({ id, version }: any) => ({ id, version })), total: 2500 + 3600, transportFee: 600 }
  const both = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url: '/api/service/wage/from-sessions', payload, headers: { authorization: 'Bearer ' + teacher.token } })))
  assert.deepEqual(both.map(r => r.statusCode).sort(), [200, 409])
  assert.deepEqual((await claims(d1.id)).map(c => [c.amount, c.transportFee]), [[2500, 0]])
  assert.equal((await claims(d3.id)).length, 1)
  // 不能替别人申报；没设时薪时能预览不能提交
  const notMine = await lesson('2025-07-10T01:00:00Z', 60, { teacherId: other.id })
  await send([{ id: notMine.id, version: 'x' }], 3600, {}, 409)
  const poor = await lesson('2025-08-01T01:00:00Z')
  await db.user.update({ where: { id: teacher.id }, data: { hourlyWage: null } })
  const unset = await preview('2025-08')
  assert.deepEqual([unset.hourlyRate, unset.items[0].id], [null, poor.id])
  await request(teacher.token, 'POST', 'service/wage/from-sessions', { month: '2025-08', sessionIds: [poor.id] }, 400)
  console.log(`PASS wage-sync: ${checks} requests`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
