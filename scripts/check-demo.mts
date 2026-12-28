import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readdir, rename, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const root = await mkdtemp(path.join(tmpdir(), 'xh-demo-'))
const server = path.resolve(import.meta.dirname, '../server')
const web = path.join(root, 'web')
const demo = path.resolve(root, 'demo')
await mkdir(web)
await writeFile(path.join(web, 'index.html'), '<html><head></head></html>')
// 上次留下的样板可能是旧版本的表结构，启动后必须换掉
const oldGold = 'gold-2020-01-01-' + '0'.repeat(32)
await mkdir(path.join(demo, oldGold), { recursive: true })
const gateway = fork(path.join(server, 'src/demo/index.ts'), [], {
  cwd: server, execArgv: ['--import', 'tsx'], windowsHide: true,
  env: { ...process.env, WEB_DIST: web, DATA_DIR: root, DEMO_DIR: demo, HOST: '127.0.0.1', PORT: '0', TRUST_PROXY: '1',
    DEMO_MAX: '2', DEMO_WARM: '1', DEMO_PER_IP: '3', DEMO_PER_IP_HOUR: '4', DEMO_IDLE_MINUTES: '0.25', DEMO_MAX_MINUTES: '2', DEMO_FALLBACK_URL: 'https://example.org/' },
})
const workers: number[] = []
let base = '', port = 0
gateway.on('message', (m: any) => {
  if (m.address) base = m.address
  if (m.worker) { workers.push(m.worker); port = m.port }
})
const closed = once(gateway, 'exit')
const boxes = async () => (await readdir(demo)).filter(n => n.startsWith('box-'))
async function until(check: () => Promise<boolean>, ms = 60_000) {
  const end = Date.now() + ms
  while (!await check()) {
    assert.equal(gateway.exitCode, null, '网关提前退出')
    assert(Date.now() < end, '等待体验站超时')
    await wait(150)
  }
}
function visitor() {
  const jar = new Map<string, string>()
  let token = ''
  async function call(route: string, body?: object, status = 200, bearer = token) {
    const multipart = body instanceof FormData
    const res = await fetch(base + route, {
      method: body ? 'POST' : 'GET', headers: { cookie: [...jar.values()].join('; '), 'accept-language': 'en', 'x-forwarded-proto': 'https',
        'x-demo-key': 'forged', ...(bearer && !route.startsWith('/uploads/') && { authorization: `Bearer ${bearer}` }), ...(body && !multipart && { 'content-type': 'application/json' }) },
      body: multipart ? body : JSON.stringify(body), signal: AbortSignal.timeout(35_000),
    })
    for (const c of res.headers.getSetCookie()) {
      assert.match(c, /HttpOnly/i)
      assert.match(c, /; Secure/i)
      jar.set(c.split('=')[0], c.split(';')[0])
    }
    if (res.status === status && res.headers.get('content-type')?.includes('spreadsheetml')) return Buffer.from(await res.arrayBuffer())
    const text = await res.text()
    assert.equal(res.status, status, `${route} ${res.status}: ${text.slice(0, 200)}`)
    return res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text
  }
  async function enter(role: string, reset = false) {
    const login = await call(reset ? '/api/demo/reset' : '/api/demo/enter', { role })
    assert.equal(login.path, role === 'student' ? '/portal' : '/')
    assert(jar.has('xh_demo') && jar.has('xh_demo_file'))
    token = login.token
  }
  return { call, enter, token: () => token }
}

try {
  await until(async () => !!base && (await fetch(base + '/api/health')).ok)
  assert(!(await readdir(demo)).includes(oldGold))
  const a = visitor(), b = visitor(), c = visitor()
  assert.match(await a.call('/'), /<head><meta name="xh-demo" content="1">/)
  assert.equal((await a.call('/api/demo/status')).active, false)
  assert((await a.call('/api/common/dicts')).edu)
  assert((await a.call('/api/site')).siteName)
  await Promise.all([a.enter('teacher'), a.enter('teacher')])
  assert.equal((await a.call('/api/demo/status')).role, 'teacher')
  await a.call('/api/demo/internal', { role: 'admin' }, 404)
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/demo/internal`, { method: 'POST', headers: { 'x-demo-key': 'forged' } })).status, 404)
  await b.enter('student')
  await until(async () => workers.length >= 2)
  assert.equal(workers.length, 2)
  // 拿 A 的令牌访问 B 的数据必须失败
  await b.call('/api/auth/me', undefined, 401, a.token())
  assert.equal((await boxes()).length, 2)
  const full = await c.call('/api/demo/enter', { role: 'admin' }, 503)
  assert.equal(full.code, 'DEMO_FULL')
  assert.equal(full.details.fallbackUrl, 'https://example.org/')
  const title = '体验站独立作业'
  const groups = (await a.call('/api/homework/meta')).classGroups
  for (const group of groups) await a.call('/api/homework/assignments', { classGroupId: group.id, title, dueAt: new Date(Date.now() + 86400000), publish: true })
  const find = async (v: typeof a) => (await v.call('/api/homework/portal/list')).todo.find((r: any) => r.title === title)
  await a.enter('student')
  const assignment = await find(a)
  assert(assignment)
  assert.equal(await find(b), undefined)
  const sub = await a.call(`/api/homework/portal/${assignment.id}/submit`, { text: '已完成' })
  await a.enter('teacher')
  await a.call(`/api/homework/submissions/${sub.id}/grade`, { action: 'grade', feedback: '通过' })
  for (const role of ['office', 'affairs', 'sales', 'admin']) await a.enter(role)
  assert.match((await a.call('/api/mail/test', { to: 'demo@example.org' }, 400)).message, /does not send email/)
  await a.call('/api/line/check', {}, 403)
  await a.call('/api/auth/forgot', { type: 'staff', account: 'admin' }, 403)
  const campus = (await a.call('/api/common/campuses'))[0]
  const excel = await a.call(`/api/batch/template?kind=students&id=${campus.id}`)
  assert.equal(excel.subarray(0, 2).toString(), 'PK')
  const template = await a.call('/api/quiz/import/template')
  const questions = new FormData()
  questions.append('file', new Blob([template]), 'questions.xlsx')
  assert((await a.call('/api/quiz/import/excel', questions)))
  const broken = new FormData()
  broken.append('file', new Blob([template.subarray(0, -10)]), 'broken.xlsx')
  await a.call('/api/quiz/import/excel', broken, 400)
  const form = new FormData()
  form.append('file', new Blob(['demo']), 'demo.txt')
  const file = await a.call('/api/common/upload', form)
  assert.equal(await a.call(file.url), 'demo')
  await b.call(file.url, undefined, 404)
  const big = new FormData()
  big.append('file', new Blob([new Uint8Array(5 * 1024 ** 2 + 1)]), 'big.txt')
  await a.call('/api/common/upload', big, 413)
  const huge = new FormData()
  huge.append('file', new Blob([new Uint8Array(10 * 1024 ** 2)]), 'huge.txt')
  assert.equal((await a.call('/api/common/upload', huge, 413)).code, 'DEMO_SIZE')
  // 满员且样板暂时不可读，仍须保留旧库、旧令牌和文件。
  const name = (await readdir(demo)).find(n => /^gold-\d{4}-\d{2}-\d{2}-[a-f0-9]{32}$/.test(n))!
  const original = path.resolve(demo, name), hidden = path.resolve(demo, 'unavailable')
  assert.equal(path.dirname(original), demo)
  assert.equal(path.dirname(hidden), demo)
  await rename(original, hidden)
  try { assert.equal((await a.call('/api/demo/reset', { role: 'admin' }, 503)).code, 'DEMO_START') }
  finally { await rename(hidden, original) }
  assert.equal(await a.call(file.url), 'demo')
  assert.equal((await a.call('/api/auth/me')).staffNo, 'admin')
  await b.call('/api/homework/portal/list')
  await a.enter('student', true)
  assert.equal((await a.call('/api/demo/reset', { role: 'admin' }, 429)).code, 'DEMO_LIMIT')
  assert.equal(await find(a), undefined)
  assert.equal((await b.call('/api/auth/me')).type, 'student')
  const start = Date.now()
  await until(async () => {
    if (!(await a.call('/api/demo/status')).active) return true
    if (Date.now() - start < 13000) await a.call('/api/common/notifications')
    await b.call('/api/homework/portal/list')
    await wait(450)
    return false
  }, 20000)
  assert.equal((await a.call('/api/homework/portal/list', undefined, 401)).code, 'DEMO_EXPIRED')
  // 进程意外退出后不应反复代理到旧端口；启动顺序不等于访客顺序，全部结束掉
  for (const pid of workers) try { process.kill(pid, 'SIGKILL') } catch { /* 已退出 */ }
  await until(async () => !(await b.call('/api/demo/status')).active, 5000)
  assert.equal((await b.call('/api/auth/me', undefined, 401)).code, 'DEMO_EXPIRED')
  // 数据库写得过大的那份要收回
  const seen = workers.length
  await until(async () => workers.length > seen, 20_000)
  const [large] = await boxes()
  await truncate(path.join(demo, large, 'xuehang.db'), 101 * 1024 ** 2)
  await until(async () => !(await boxes()).includes(large), 10_000)
} finally {
  if (gateway.connected) gateway.disconnect()
  const [code] = await closed
  try {
    assert.equal(code, 0)
    assert.deepEqual(await boxes(), [])
    for (const pid of workers) assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' })
  } finally {
    assert.equal(path.dirname(root), path.resolve(tmpdir()))
    assert(path.basename(root).startsWith('xh-demo-'))
    await rm(root, { recursive: true, force: true, maxRetries: 8 })
  }
}
console.log('体验站检查通过')
