/**
 * 数据库冒烟测试（GitHub 自动检查用）：在空的 MySQL / PostgreSQL / SQLite 上建表、写入演示数据，
 * 再以管理员身份访问全部不带参数的查询接口，任何一个返回 5xx 即失败。
 *
 *   ALLOW_SMOKE=1 DATABASE_URL=mysql://… npx tsx ../scripts/smoke-database.mts   （在 server 目录运行）
 *
 * 会改写 prisma/schema 的数据库类型并写入数据，只用于临时环境；数据库里已有表时拒绝运行。
 */
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'

assert.equal(process.env.ALLOW_SMOKE, '1', '会写入演示数据，请只在临时环境运行，并设置 ALLOW_SMOKE=1')
const url = process.env.DATABASE_URL
assert.ok(url, '请设置 DATABASE_URL')
process.env.JWT_SECRET ??= 'smoke-test-secret-0123456789abcdef'

const { setupDatabase } = await import('../server/src/lib/dbsetup.ts')
await setupDatabase(url)
{
  const { prisma } = await import('../server/src/lib/prisma.ts')
  assert.equal(await prisma.campus.count(), 0, '数据库不是空的，拒绝运行')
}
execSync('npx tsx prisma/seed.ts', { stdio: 'inherit' })
// 第二次建表不能有改动，也不能要求确认丢数据（等于一次升级）
await setupDatabase(url)

const { buildApp } = await import('../server/src/app.ts')
const { prisma } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
// 模拟旧版留下的成员；首次启动应补期间，重复升级不再写入。
const campus = await prisma.campus.create({ data: { code: 'SMOKE', name: 'Smoke', timezone: 'Asia/Tokyo' } })
const enrolledAt = new Date('2025-01-01T00:00:00+09:00')
const pupil = await prisma.student.create({ data: { campusId: campus.id, name: 'Smoke', studentNo: 'SMOKE', enrolledAt } })
const legacy = await prisma.classGroup.create({ data: { campusId: campus.id, name: 'Legacy', students: { create: { studentId: pupil.id, joinedAt: enrolledAt } } } })
assert.equal(await prisma.setting.count({ where: { key: 'upgrade.1' } }), 0)
const app = await buildApp({ jobs: false })
await app.ready()
const { runUpgrades } = await import('../server/src/lib/upgrades.ts')
await runUpgrades()
assert.equal(await prisma.setting.count({ where: { key: 'upgrade.1' } }), 1)
assert.equal(await prisma.classMembership.count({ where: { classGroupId: legacy.id, studentId: pupil.id, source: 'UPGRADE', startAt: enrolledAt } }), 1)
const admin = await prisma.user.findUniqueOrThrow({ where: { staffNo: 'admin' } })
const student = await prisma.student.findFirstOrThrow({ where: { status: 'ENROLLED', deletedAt: null, portalEnabled: true } })
const staffToken = signToken(app, 'staff', admin.id, admin.passwordHash), studentToken = signToken(app, 'student', student.id, student.portalPasswordHash)
const call = (method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, token: string, payload?: object) => app.inject({ method, url: path, payload, headers: { authorization: 'Bearer ' + token } })

// 打开默认关闭的功能，让相关查询也被执行到
const { rules } = (await call('GET', '/api/rules', staffToken)).json()
const switches = Object.fromEntries(Object.keys(rules).filter(k => /^(academic|residence|guardian|intake|workHours|billing)Enabled$/.test(k)).map(k => [k, true]))
const saved = await call('PUT', '/api/rules', staffToken, { ...rules, ...switches })
assert.equal(saved.statusCode, 200, saved.body)

/** 一边确认 / 取消课次，一边重算工资：不能漏算、重复或互相卡住 */
async function checkWageSync() {
  const { retryWageSync, saveWageConfig } = await import('../server/src/modules/service/wage-rules.ts')
  const { withLock } = await import('../server/src/lib/lock.ts')
  const { confirmSession, cancelSession } = await import('../server/src/modules/schedule/service.ts')
  await saveWageConfig({ autoEnabled: true, transportEnabled: true, rules: [] })
  await prisma.user.update({ where: { id: admin.id }, data: { hourlyWage: 3000, transportFee: 600 } })
  const lessons = await Promise.all([1, 2, 3, 4, 5, 6].map(n => {
    const startAt = new Date(`2025-04-0${n}T09:00:00+09:00`)
    return prisma.session.create({ data: { campusId: campus.id, teacherId: admin.id, kind: 'OTHER', title: 'Pay', startAt, endAt: new Date(+startAt + 3_000_000) } })
  }))
  await Promise.all(lessons.flatMap(({ id }) => [withLock('schedule', tx => confirmSession(tx, id, 'STAFF')), retryWageSync()]))
  await Promise.all([withLock('schedule', tx => cancelSession(tx, lessons[0].id, 'CONFIRMED')), retryWageSync(), retryWageSync()])
  await retryWageSync()
  assert.equal(await prisma.wageSyncTask.count(), 0)
  const rows = await prisma.wageClaim.findMany({ where: { sessionId: { in: lessons.map(s => s.id) }, deletedAt: null } })
  assert.deepEqual(rows.map(r => r.amount), [2500, 2500, 2500, 2500, 2500])
  assert.equal(await prisma.wageClaim.count({ where: { userId: admin.id, deletedAt: null, autoKey: { startsWith: 'transport:' }, workDate: { gte: new Date('2025-04-01'), lt: new Date('2025-04-08') } } }), 5)
}

async function checkWrites() {
  const { once } = await import('../server/src/lib/once.ts')
  const requestId = randomUUID(), campusId = campus.id, studentId = pupil.id
  const create = () => prisma.$transaction(tx => once(tx, 'smoke', requestId, { campusId }, async () =>
    (await tx.classGroup.create({ data: { campusId, name: 'Once' } })).id))
  const [first, retry] = await Promise.all([create(), create()])
  assert.equal(first.id, retry.id)
  assert.notEqual(first.repeated, retry.repeated)
  assert.equal(await prisma.classGroup.count({ where: { campusId, name: 'Once' } }), 1)
  const from = first.id, to = (await prisma.classGroup.create({ data: { campusId, name: 'Next' } })).id
  async function api(method: 'GET' | 'POST' | 'DELETE', path: string, payload?: object) {
    const res = await call(method, '/api/' + path, staffToken, payload)
    assert.equal(res.statusCode, 200, `${path}: ${res.body.slice(0, 300)}`)
    return res.json()
  }
  const current = (classGroupId: number) => prisma.classGroupStudent.count({ where: { classGroupId, studentId } })
  await api('POST', `schedule/classes/${from}/students`, { studentIds: [studentId], date: '2025-02-01' })
  assert.equal(await current(from), 1)
  await api('POST', `schedule/roster/${from}/transfer`, { targetId: to, date: '2025-02-15', students: [{ id: studentId }] })
  assert.deepEqual(await Promise.all([current(from), current(to)]), [0, 1])
  await api('DELETE', `schedule/classes/${to}/students/${studentId}?date=2025-03-01`)
  assert.equal(await current(to), 0)
  const lesson = (classGroupId: number, date: string) => {
    const startAt = new Date(date + 'T09:00:00+09:00')
    return prisma.session.create({ data: { campusId, classGroupId, kind: 'CLASS', title: 'Smoke', startAt, endAt: new Date(+startAt + 2700000) } })
  }
  const before = await lesson(from, '2025-02-14')
  await lesson(from, '2025-02-15')
  const after = await lesson(to, '2025-02-15')
  await prisma.attendance.create({ data: { sessionId: before.id, studentId, status: 'PRESENT' } })
  const path = 'residence/months', month = '2025-02', query = `${path}?campusId=${campusId}&month=${month}`
  for (const base of [0, 1]) {
    if (base) await prisma.attendance.create({ data: { sessionId: after.id, studentId, status: 'PRESENT' } })
    const preview = await api('GET', query)
    assert.equal(preview.live.rows[0].rate, base ? 100 : 50)
    const result = await api('POST', path, { campusId, month, base, reason: base ? 'Corrected' : 'Pending', updatedAt: preview.updatedAt })
    assert.equal(result.version, base + 1)
  }
  assert.equal((await api('GET', query + '&version=1')).saved.rows[0].rate, 50)
  assert.equal((await api('GET', query)).saved.rows[0].rate, 100)
}
await checkWrites()
await checkWageSync()

// 演示数据里没有学期，补一条，让学期制教务和入学管理的查询也能执行
const campusId = student.campusId
const term = await prisma.academicTerm.create({ data: { campusId, name: '冒烟测试', startDate: new Date('2026-10-01'), endDate: new Date('2027-03-31') } })
await prisma.intakeTerm.create({ data: { campusId, name: '冒烟测试', startsAt: new Date('2027-04-01'), docsDue: new Date('2026-10-31'), submissionDue: new Date('2026-11-30'), capacity: 20 } })
const params = `q=a&month=2026-12&from=2026-12-01&to=2026-12-07&day=2026-12-01&date=2026-12-01&campusId=${campusId}&page=1`

/** 从路由树取出全部不带参数的 GET 接口 */
function routes() {
  const out: string[] = [], stack: string[] = []
  for (const line of app.printRoutes({ commonPrefix: false }).split('\n')) {
    const m = /^([│ ]*)[├└]── (.*?)(?: \((.+)\))?$/.exec(line)
    if (!m) continue
    const depth = m[1]!.length / 4
    stack.length = depth
    stack[depth] = m[2]!
    if (m[3]?.split(', ').includes('GET')) out.push(stack.join(''))
  }
  return [...new Set(out)].filter(p => p.startsWith('/api/') && !p.includes(':') && !p.includes('*'))
}
const list = routes()
assert.ok(list.length > 100, `只找到 ${list.length} 个接口`)
const errors: string[] = [], skipped: string[] = []
let ok = 0
for (const path of list) {
  // 学生端接口用学生身份，其余用管理员；先带常用筛选条件，参数不合适时再不带参数试一次
  const token = path.includes('/portal') ? studentToken : staffToken
  let done = false, last = ''
  for (const query of ['?' + params + '&termId=' + term.id, '?' + params, '']) {
    const res = await call('GET', path + query, token)
    if (res.statusCode >= 500) errors.push(`${path + query} → ${res.statusCode} ${res.body.slice(0, 300)}`)
    if (res.statusCode < 400) { ok++; done = true } else last = `${path} ${res.statusCode}${process.env.SMOKE_DEBUG ? ' ' + res.body : ''}`
  }
  if (!done) skipped.push(last)
}
if (process.env.SMOKE_DEBUG) console.log(skipped.join('\n'))
else if (skipped.length) console.log('未返回数据（缺少必填参数或未开放）：' + skipped.join('、'))
await app.close()
await prisma.$disconnect()
console.log(`${list.length} 个查询接口，成功 ${ok} 次`)
if (errors.length) { console.error(errors.join('\n')); process.exit(1) }
console.log('PASS 数据库冒烟测试')
process.exit(0)
