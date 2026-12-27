/** 项目根目录：node --import tsx scripts/check-line.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHmac, randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
// 禁止启动 esbuild 子进程的环境可用 Node 24：node --experimental-transform-types scripts/check-line.mts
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
const dir = mkdtempSync(join(tmpdir(), 'xh-line-'))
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
        cols.push(`"${key}" ${sqlType}` + (line.includes('@id')? (line.includes('autoincrement()') ? ' PRIMARY KEY AUTOINCREMENT' : ' PRIMARY KEY'):'') + (line.includes('@unique')?' UNIQUE':'') +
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
const { getSmtp, saveSmtp } = await import('../server/src/lib/mail.ts')
const { category, textFor, transport, settings, change } = await import('../server/src/modules/line/service.ts')
const { runLine, enqueue } = await import('../server/src/modules/line/jobs.ts')
const secret = randomUUID(), token = randomUUID()
let checks = 0, status = 200, error = ''
const pushes: { key: string; text: string; to: string }[] = [], replies: string[] = []
transport.fetch = async (url, init) => {
  const body = JSON.parse(String(init.body ?? '{}'))
  if (url.endsWith('/reply')) {
    replies.push(body.messages[0].text)
    return Response.json({}, { status: 500 })
  }
  if (url.endsWith('/push')) {
    pushes.push({ key: new Headers(init.headers).get('X-Line-Retry-Key')!, text: body.messages[0].text, to: body.to })
    if (!status) throw Error('timeout')
    return Response.json({ message: error }, { status })
  }
  return Response.json(url.endsWith('/info') ? { basicId: '@school', displayName: 'School' } : url.endsWith('/quota') ? { value: 500 } : { totalUsage: 24 })
}
function verify(res: { statusCode: number; body: string }, expected: number) {
  assert.ok(!res.body.includes(secret) && !res.body.includes(token))
  assert.equal(res.statusCode, expected, res.body.slice(0, 300))
  checks++
  return res.body ? JSON.parse(res.body) : null
}
async function api(jwt: string, method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, payload?: object, expected = 200) {
  return verify(await app.inject({ url: '/api/line/' + path, method, headers: { authorization: 'Bearer ' + jwt }, payload }), expected)
}
async function hook(events: object[], expected = 200, key = secret) {
  const payload = `{ "note": "中文\\n\\u4e2d", "events" : ${JSON.stringify(events)} }\n`
  const signature = createHmac('sha256', key).update(payload).digest('base64')
  return verify(await app.inject({ method: 'POST', url: '/api/line/webhook', payload,
    headers: { 'content-type': 'application/json; charset=utf-8', 'x-line-signature': signature } }), expected)
}
const msg = (userId: string, text: string) => ({ type: 'message', mode: 'active', source: { type: 'user', userId }, timestamp: Date.now(),
  webhookEventId: randomUUID(), message: { type: 'text', text }, replyToken: randomUUID() })
const issue = async (jwt: string) => (await api(jwt, 'POST', 'me/code')).code as string
try {
  const { id: campusId } = await db.campus.create({ data: { code: 'A', name: 'East' } })
  async function staff(name: string, readOnly = false) {
    const role = await db.role.create({ data: { name, readOnly, dataScope: 'ALL', permissions: { create: { code: 'system.line' } } } })
    const u = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
    return { id: u.id, jwt: signToken(app, 'staff', u.id, u.passwordHash) }
  }
  const { id: userId, jwt } = await staff('Admin'), reader = await staff('Reader', true)
  const student = await db.student.create({ data: { campusId, studentNo: 'S', name: 'Student' } })
  const sj = signToken(app, 'student', student.id, null)
  await hook([], 404)
  await api(sj, 'GET', 'settings', undefined, 403)
  assert.match((await api(jwt, 'PUT', 'settings', { enabled: true, secret, token }, 400)).message, /邮件（SMTP）设置/)
  await saveSmtp({ ...await getSmtp(), siteUrl: 'https://school.invalid/' })
  await api(jwt, 'PUT', 'settings', { enabled: true }, 400)
  const cfg = await api(jwt, 'PUT', 'settings', { enabled: true, secret, token })
  assert.deepEqual(cfg.kinds, ['schedule', 'notice', 'billing', 'residence'])
  assert.equal(cfg.webhook, 'https://school.invalid/api/line/webhook')
  const bot = await api(jwt, 'POST', 'check')
  assert.equal(bot.quota.totalUsage, 24)
  const demo = await api(reader.jwt, 'GET', 'settings')
  for (const k of ['basicId', 'displayName', 'webhook']) assert.notEqual(bot[k], demo[k])
  await api(reader.jwt, 'POST', 'me/code', undefined, 403)
  await api(jwt, 'POST', 'test', undefined, 400)
  await hook([], 401, 'wrong')
  await hook([])
  const old = await issue(jwt), expired = await issue(jwt)
  await hook([msg('U', old)])
  assert.equal(await db.lineBinding.count(), 0)
  await db.lineBindCode.updateMany({ data: { expiresAt: new Date(0) } })
  await hook([msg('U', expired)])
  assert.equal(await db.lineBinding.count(), 0)
  const code = await issue(jwt)
  assert.match(code, /^[2-9A-HJ-NP-Z]{8}$/)
  assert.equal((await db.lineBindCode.findFirstOrThrow()).codeHash.length, 64)
  await hook([{ ...msg('U', code), mode: 'standby' }, { ...msg('U', code), source: { type: 'group', userId: 'U' } }])
  assert.equal(await db.lineBinding.count(), 0)
  const full = [...code.toLowerCase()].map(ch => String.fromCharCode(ch.charCodeAt(0) + 65248)).join(' ')
  await Promise.all([hook([msg('U', full)]), hook([msg('V', full)])])
  assert.equal(replies.filter(r => r === '绑定成功：Admin').length, 1)
  const first = await db.lineBinding.findFirstOrThrow()
  await hook([msg('W', code)])
  assert.equal((await db.lineBinding.findFirstOrThrow()).id, first.id)
  await hook([msg(first.lineUserId, await issue(sj))])
  assert.equal(replies.at(-1), '这个 LINE 已绑定其他账号，请先在原账号解绑')
  const event = msg('Staff', await issue(jwt))
  await hook([event, event])
  assert.equal(replies.at(-1), '绑定成功：Admin')
  const bound = await db.lineBinding.findFirstOrThrow()
  assert.notEqual(first.id, bound.id)
  const unfollow = { ...msg('Staff', ''), type: 'unfollow', timestamp: +bound.boundAt - 1 }
  await hook([unfollow])
  assert.equal((await api(jwt, 'GET', 'me')).bound, true)
  await api(jwt, 'POST', 'test')
  assert.equal(pushes.pop()?.to, 'Staff')
  await hook([{ ...unfollow, webhookEventId: randomUUID(), timestamp: +bound.boundAt + 1 }])
  assert.equal(await db.lineBinding.count(), 0)
  await hook([msg('Staff', await issue(jwt)), msg('Student', await issue(sj))])
  for (let i = 0; i < 5; i++) await issue(jwt)
  await api(jwt, 'POST', 'me/code', undefined, 429)
  const before = replies.length
  await hook(Array.from({ length: 7 }, () => msg('spam', 'AAAAAAAA')))
  await hook([msg('guide', 'hello'), msg('guide', 'hello')])
  assert.equal(replies.length - before, 6)
  const links = {
    schedule: ['portal/vip', 'portal/timetable', 'portal/academic/timetable?termId=1', 'portal/academic/timetable?termId=1&noticeId=12', 'teacher/schedule', 'schedule/timetable'],
    notice: ['portal/notices?id=2', 'portal/notices/1'], study: ['portal/course/2?unit=1', 'portal/homework/1', 'portal/quiz/attempt/2',
      'portal/makeup/1', 'portal/survey', 'portal/reports/3', 'portal/academic/grades', 'portal/academic/registration', 'portal/grades'],
    service: ['service/interviews', 'service/exams', 'service/documents?mine=1', 'service/applications?id=3', 'portal/interviews', 'portal/applications', 'portal/documents', 'portal/prints'],
    billing: ['orders/list?q=1', 'portal/billing'], residence: ['students/1?tab=residence', 'portal/residence', 'academic/filings', 'students/worktime?tab=alerts', 'portal/worktime'],
    work: ['crm/customers', 'crm/pool', 'crm/all', 'teacher/alerts', 'teacher/wage', 'intake/1', 'system/line'],
  }
  for (const [kind, paths] of Object.entries(links)) for (const path of paths) {
    const n = { link: '/' + path, title: '姓名', content: '敏感正文' }
    assert.equal(category(n), kind, path)
    const out = textFor(n, 'zh-CN', 'https://school.invalid')
    if (path.includes('noticeId=')) assert.ok(out.includes(path + '&openExternalBrowser=1'))
    assert.equal(/姓名|敏感正文/.test(out), ['schedule', 'notice'].includes(kind))
  }
  assert.equal(category({ title: '课前提醒：数学' }), 'schedule')
  assert.equal(category({ title: '请确认学费', link: '/intake/2' }), 'billing')
  RULES.residenceEnabled = false
  let now = Date.now() + 1000
  const clock = () => new Date(now), run = () => runLine(clock)
  const add = (data = {}) => db.notification.create({ data: { userId, title: '公告', content: '正文', link: '/portal/notices?id=1#detail', createdAt: clock(), ...data } })
  await add({ createdAt: new Date(+bound.boundAt - 1000) })
  await add({ readAt: clock() })
  await add({ title: '护照期限提醒', link: '/portal/residence' })
  const paused = await api(jwt, 'PUT', 'settings', { enabled: false })
  const during = await add({ createdAt: new Date() })
  await api(jwt, 'PUT', 'settings', { enabled: true, versions: cfg.versions }, 409)
  await api(jwt, 'PUT', 'settings', { enabled: true, versions: paused.versions })
  await enqueue(clock())
  assert.equal(await db.linePush.count({ where: { notificationId: during.id } }), 0)
  const n = await add()
  await enqueue(clock())
  assert.equal(await db.linePush.count(), 1)
  const task = (notificationId: number) => db.linePush.findUniqueOrThrow({ where: { notificationId } })
  const key = (await task(n.id)).retryKey
  await db.linePush.updateMany({ data: { nextAt: new Date(now + 120000) } })
  await run()
  assert.equal(pushes.length, 0)
  now += 120001
  status = 409
  await run()
  assert.equal(pushes.at(-1)?.key, key)
  assert.ok(pushes.at(-1)?.text.includes('?id=1&openExternalBrowser=1#detail'))
  assert.equal((await task(n.id)).status, 'SENT')
  const read = await add()
  await enqueue(clock())
  await db.notification.update({ where: { id: read.id }, data: { readAt: clock() } })
  await run()
  assert.equal((await task(read.id)).status, 'SKIPPED')
  const removed = await add({ userId: null, studentId: student.id, link: '/portal/academic/timetable?termId=1&noticeId=12' })
  await run()
  assert.equal((await task(removed.id)).status, 'SKIPPED')
  for (const failure of [0, 500, 429, 401, 400]) {
    const row = await add()
    status = failure
    await run()
    const p = await task(row.id)
    if (failure === 400) { assert.equal(p.status, 'FAILED'); continue }
    assert.equal(p.status, 'PENDING')
    assert.equal(+p.nextAt - now, failure === 401 ? 600000 : 60000)
    if (failure === 401) {
      const count = pushes.length
      await add()
      now += 100000
      await run()
      assert.equal(pushes.length, count)
    }
    now = +p.nextAt + 1
    status = 200
    await run()
    assert.equal((await task(row.id)).status, 'SENT')
    assert.ok(pushes.filter(x => x.key === p.retryKey).length === 2)
  }
  const stale = await add({ userId: null, studentId: student.id })
  await enqueue(clock())
  await hook([msg('Student2', await issue(sj))])
  await run()
  assert.equal((await task(stale.id)).status, 'SKIPPED')
  const excluded = await add()
  await enqueue(clock())
  await api(jwt, 'PUT', 'settings', { enabled: true, kinds: ['schedule'] })
  await run()
  assert.equal((await task(excluded.id)).status, 'SKIPPED')
  await api(jwt, 'PUT', 'settings', { enabled: true, kinds: cfg.kinds })
  const exhausted = await add()
  status = 503
  for (let i = 0; i < 6; i++) {
    await run()
    const p = await task(exhausted.id)
    assert.equal(p.attempts, i + 1)
    if (i < 5) { assert.equal(+p.nextAt - now, 60000 * 2 ** i); now = +p.nextAt }
    else assert.equal(p.status, 'FAILED')
  }
  status = 429; error = 'You have reached your monthly limit.'
  await add(); await add(); await run()
  const until = new Date((await settings()).quotaBlockedUntil!)
  assert.equal(new Date(+until + 9 * 3600000).toISOString().slice(8), '01T00:00:00.000Z')
  assert.equal(await db.notification.count({ where: { link: '/system/line', userId } }), 1)
  const count = pushes.length
  now = Math.min(+until - 1, now + 120000)
  await run()
  assert.equal(pushes.length, count)
  await change(s => { delete s.quotaBlockedUntil })
  await api(jwt, 'PUT', 'settings', { enabled: false })
  await run()
  assert.equal(pushes.length, count)
  const list = await api(jwt, 'GET', 'bindings?q=Student')
  assert.equal(list.total, 1)
  await api(jwt, 'DELETE', 'bindings/' + list.items[0].id)
  await db.lineBinding.create({ data: { studentId: student.id, lineUserId: 'Test', lang: 'ja' } })
  await db.student.update({ where: { id: student.id }, data: { portalEnabled: false } })
  await db.user.update({ where: { id: userId }, data: { status: 'LOCKED' } })
  await run()
  assert.equal(await db.lineBinding.count(), 0)
  const logs = JSON.stringify(await db.operationLog.findMany()) + JSON.stringify(await settings())
  for (const value of [secret, token, code]) assert.ok(!logs.includes(value))
  console.log(`PASS LINE: ${checks} HTTP checks, ${Object.values(links).flat().length} links, queue, privacy, retries, quota and cleanup`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
