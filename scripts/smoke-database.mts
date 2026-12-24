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
const app = await buildApp({ jobs: false })
await app.ready()
const admin = await prisma.user.findUniqueOrThrow({ where: { staffNo: 'admin' } })
const student = await prisma.student.findFirstOrThrow({ where: { status: 'ENROLLED', deletedAt: null, portalEnabled: true } })
const staffToken = signToken(app, 'staff', admin.id, admin.passwordHash), studentToken = signToken(app, 'student', student.id, student.portalPasswordHash)
const call = (method: 'GET' | 'PUT', path: string, token: string, payload?: object) => app.inject({ method, url: path, payload, headers: { authorization: 'Bearer ' + token } })

// 打开默认关闭的功能，让相关查询也被执行到
const { rules } = (await call('GET', '/api/rules', staffToken)).json()
const switches = Object.fromEntries(Object.keys(rules).filter(k => /^(academic|residence|guardian|intake|workHours|billing)Enabled$/.test(k)).map(k => [k, true]))
const saved = await call('PUT', '/api/rules', staffToken, { ...rules, ...switches })
assert.equal(saved.statusCode, 200, saved.body)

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
