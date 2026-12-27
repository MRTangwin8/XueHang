/** 项目根目录：node --import tsx scripts/check-notices.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
// 禁止启动 esbuild 子进程的环境可用 Node 24：node --experimental-transform-types scripts/check-notices.mts
if (process.execArgv.includes('--experimental-transform-types')) {
  registerHooks({ resolve(specifier, context, next) {
    try { return next(specifier, context) } catch (err) {
      if (!specifier.startsWith('.') && !specifier.startsWith('dayjs/')) throw err
      for (const ext of ['.ts', '/index.ts', '.js']) {
        try { return next(specifier + ext, context) } catch { /* 继续查找 */ }
      }
      throw err
    }
  } })
}
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-notices-'))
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
        cols.push(`"${key}" ${sqlType}` + (line.includes('@id') ? (line.includes('autoincrement()') ? ' PRIMARY KEY AUTOINCREMENT' : ' PRIMARY KEY') : '') + (line.includes('@unique')?' UNIQUE':'') +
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

const { dispatchScheduledClassNotices } = await import('../server/src/modules/service/notices.ts')
const { enqueue } = await import('../server/src/modules/line/jobs.ts')
const { change } = await import('../server/src/modules/line/service.ts')
try {
  const { id: campusId } = await db.campus.create({ data: { code: 'A', name: 'East' } })
  const role = await db.role.create({ data: { name: 'Admin', dataScope: 'ALL', permissions: { create: { code: '*' } } } })
  const u = await db.user.create({ data: { staffNo: 'T', name: 'Teacher', campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  const jwt = signToken(app, 'staff', u.id, u.passwordHash)
  const group = async (name: string) => {
    const student = await db.student.create({ data: { name, studentNo: name, campusId } })
    const g = await db.classGroup.create({ data: { name, campusId, students: { create: { studentId: student.id } } } })
    return { id: g.id, sid: student.id, token: signToken(app, 'student', student.id, null) }
  }
  const a = await group('A'), b = await group('B')
  const base = 'service/notices', bell = 'common/notifications'
  const body = { title: '学费缴纳提醒', content: '通知', classGroupId: a.id }
  await request(jwt, 'POST', base, { ...body, content: '学'.repeat(21667) }, 400)
  const hidden = await db.notification.create({ data: { studentId: a.sid, title: body.title, link: '/portal/billing' } })
  await db.lineBinding.create({ data: { studentId: a.sid, lineUserId: 'a', lang: 'en', boundAt: new Date(0) } })
  await change(s => { s.enabled = true; s.kinds = ['notice'] })
  // 第二位收件人写入失败，公告和第一位的通知也必须一起回滚。
  const extra = await db.classGroupStudent.create({ data: { classGroupId: a.id, studentId: b.sid } })
  await db.$executeRawUnsafe(`CREATE TRIGGER fail_note BEFORE INSERT ON Notification WHEN NEW.studentId = ${b.sid} BEGIN SELECT RAISE(ABORT, 'injected failure'); END`)
  try {
    await assert.rejects((await import('../server/src/lib/classnotice.ts')).createClassNotice(body))
    assert.equal(await db.notice.count(), 0)
    assert.equal(await db.notification.count(), 1)
  } finally {
    await db.$executeRawUnsafe('DROP TRIGGER fail_note')
    await db.classGroupStudent.deleteMany({ where: { studentId: extra.studentId, classGroupId: a.id } })
  }
  const first = await request(jwt, 'POST', base, { ...body, content: '学'.repeat(21666) + 'ab' })
  const visible = await request(a.token, 'GET', bell)
  assert.equal(visible.unread, 1)
  assert.equal(visible.items[0].title, body.title)
  await enqueue(new Date(Date.now() + 1000))
  const task = { notificationId: visible.items[0].id }
  assert.equal((await db.linePush.findUniqueOrThrow({ where: task })).status, 'PENDING')
  await request(a.token, 'POST', bell + '/read-all')
  assert.equal((await db.notification.findUniqueOrThrow({ where: { id: hidden.id } })).readAt, null)
  await request(jwt, 'DELETE', base + '/' + first.id)
  assert.equal((await db.linePush.findUniqueOrThrow({ where: task })).status, 'SKIPPED')
  assert.equal((await request(a.token, 'GET', bell)).items.length, 0)
  const future = new Date(Date.now() + 3600000)
  const pending = await request(jwt, 'POST', base, { ...body, publishedAt: future })
  const path = base + '/' + pending.id
  const unchanged = await request(jwt, 'PUT', path, { ...body, updatedAt: pending.updatedAt })
  assert.equal(unchanged.publishedAt, future.toISOString())
  await db.$executeRawUnsafe(`CREATE TRIGGER fail_edit BEFORE INSERT ON Notification BEGIN SELECT RAISE(ABORT, 'injected failure'); END`)
  try {
    const failed = await request(jwt, 'PUT', path, { ...body, publishedAt: null, updatedAt: unchanged.updatedAt }, 409)
    assert.equal(failed.code, 'FK')
    assert.equal((await request(jwt, 'GET', path)).publishedAt, future.toISOString())
  } finally { await db.$executeRawUnsafe('DROP TRIGGER fail_edit') }
  const sent = await request(jwt, 'PUT', path, { ...body, publishedAt: null, updatedAt: unchanged.updatedAt })
  assert.ok(sent.dispatchedAt)
  await request(jwt, 'PUT', path, { ...body, updatedAt: '2000-01-01T00:00:00.000Z' }, 409)
  assert.equal((await request(a.token, 'GET', bell)).unread, 1)
  await request(jwt, 'DELETE', path + '?updatedAt=' + unchanged.updatedAt, undefined, 409)
  const revised = await request(jwt, 'PUT', path, { ...body, title: '改期', updatedAt: sent.updatedAt })
  assert.deepEqual((await request(a.token, 'GET', bell)).items.map((n: any) => n.title), ['改期'])
  const later = await request(jwt, 'PUT', path, { ...body, publishedAt: future, updatedAt: revised.updatedAt })
  assert.equal((await request(a.token, 'GET', bell)).unread, 0)
  assert.equal(await dispatchScheduledClassNotices(future), 1)
  assert.equal((await request(jwt, 'GET', path)).updatedAt, later.updatedAt)
  await request(jwt, 'PUT', path, { ...body, classGroupId: b.id, publishedAt: future, updatedAt: later.updatedAt })
  assert.equal((await request(a.token, 'GET', bell)).unread, 0)
  assert.equal((await request(b.token, 'GET', bell)).unread, 0)
  assert.equal(await dispatchScheduledClassNotices(future), 1)
  assert.equal(await dispatchScheduledClassNotices(future), 0)
  const oldest = (await request(b.token, 'GET', bell)).items[0]
  await db.notification.createMany({ data: Array.from({ length: 50 }, () => ({ studentId: b.sid, title: 'New', readAt: new Date() })) })
  const page = await request(b.token, 'GET', bell)
  assert.ok(page.hasMore && page.items.length === 50 && page.unread === 1)
  const next = await request(b.token, 'GET', bell + '?before=' + page.items.at(-1).id)
  assert.deepEqual(next.items.map((n: any) => n.id), [oldest.id])
  await request(jwt, 'DELETE', path)
  assert.equal((await request(b.token, 'GET', bell)).unread, 0)
  console.log(`${checks} HTTP checks passed`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
