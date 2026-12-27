/** 项目根目录：node --import tsx scripts/check-wage.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createRequire, stripTypeScriptTypes } from 'node:module'
import { mkdirSync, writeFileSync, readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))

function checkBackup() {
  const script = readFileSync(join(server, '../deploy.sh'), 'utf8').replaceAll('\r\n', '\n')
  assert.match(script, /trap finish_backup EXIT/)
  assert.match(script, /tar -czf "\$tmp" data\s+mv -- "\$tmp" "\$f"/)
  const syntax = spawnSync('bash', ['-n', 'deploy.sh'], { cwd: resolve(server, '..'), encoding: 'utf8' })
  if (syntax.error && ['ENOENT', 'EPERM'].includes((syntax.error as NodeJS.ErrnoException).code!)) {
    console.warn('SKIP backup runtime: Bash unavailable:', syntax.error.message)
    return
  }
  assert.equal(syntax.status, 0, syntax.stderr)
  for (const running of [true, false]) for (const fail of [true, false]) {
    const cwd = mkdtempSync(join(tmpdir(), 'xh-backup-'))
    mkdirSync(join(cwd, 'data'))
    writeFileSync(join(cwd, 'deploy.sh'), script)
    const mock = `
      docker() {
        case "$*" in
          info|'compose version') return 0 ;;
          'compose ps -q app') echo app-id ;;
          'ps -q --filter id=app-id') ${running ? 'echo app-id' : 'return 0'} ;;
          'compose stop app'|'compose start app') echo "$*" >> calls ;;
          *) exit 99 ;;
        esac
      }
      tar() {
        echo partial > "$2"
        ${fail ? 'return 17' : 'command tar "$@"'}
      }
      source ./deploy.sh backup
    `
    const result = spawnSync('bash', ['--noprofile', '--norc', '-c', mock, './deploy.sh'], { cwd, encoding: 'utf8' })
    assert.equal(result.status, fail ? 17 : 0, result.stderr)
    const calls = join(cwd, 'calls')
    if (running) {
      assert.equal(readFileSync(calls, 'utf8').trim(), 'compose stop app\ncompose start app')
      unlinkSync(calls)
    } else assert.ok(!readdirSync(cwd).includes('calls'))
    const backups = join(cwd, 'backups')
    const files = readdirSync(backups)
    assert.equal(files.length, fail ? 0 : 1)
    if (!fail) {
      assert.match(files[0], /\.tar\.gz$/)
      assert.equal(readFileSync(join(backups, files[0])).readUInt16BE(0), 0x1f8b)
      unlinkSync(join(backups, files[0]))
    }
    unlinkSync(join(cwd, 'deploy.sh'))
    rmdirSync(join(cwd, 'data'))
    rmdirSync(backups)
    rmdirSync(cwd)
  }
  console.log('PASS backup: bash -n and four fake Docker cases')
}
checkBackup()
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-wage-'))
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
  const { syncSessionWage } = await import('../server/src/modules/service/wage-rules.ts')
  const { id: campusId } = await db.campus.create({ data: { name: 'East', code: 'E', timezone: 'Asia/Shanghai' } })
  const teacher = await staff('Teacher', campusId, ['wage.claim'])
  const admin = await staff('Admin', campusId, ['*'])
  await db.user.update({ where: { id: teacher.id }, data: { hourlyWage: 1000, transportFee: 120 } })
  const path = 'service/wage'
  const claim = (body: object, status = 200) => request(teacher.token, 'POST', path, body, status)
  const edit = (id: number, body: object, status = 200) => request(teacher.token, 'PUT', `${path}/${id}`, body, status)
  const batch = (sessionIds: number[], status = 200) => request(teacher.token, 'POST', path + '/from-sessions', { sessionIds }, status)
  const review = (body: object, status = 200) => request(admin.token, 'POST', path + '/review', { status: 'APPROVED', ...body }, status)
  const lesson = (day: number, hour = 1) => db.session.create({ data: {
    campusId, kind: 'OTHER', teacherId: teacher.id, title: 'Math', status: 'CONFIRMED',
    startAt: new Date(Date.UTC(2025, 0, day, hour)), endAt: new Date(Date.UTC(2025, 0, day, hour + 1)),
  } })
  const a = await lesson(2), b = await lesson(2, 3)
  const body = { hours: 1, workDate: a.startAt.toISOString(), content: 'Math' }
  const first = await claim({ ...body, sessionId: a.id })
  assert.ok(await db.setting.findUnique({ where: { key: 'lock.wage' } }))
  const edited = await edit(first.id, { ...body, hours: 2 })
  assert.equal(edited.sessionId, a.id)
  await edit(first.id, { ...body, sessionId: null }, 400)
  await batch([a.id], 400)
  await batch([b.id])
  const second = await db.wageClaim.findFirstOrThrow({ where: { sessionId: b.id } })
  assert.equal(second.transportFee, 0)
  assert.match(second.content, /11:00-12:00/) // 按课次所在校区的时间
  await edit(first.id, { ...body, sessionId: b.id }, 400)
  await review({ ids: [first.id] }, 400)
  await review({ filter: {} }, 400)
  const item = (r: { id: number; updatedAt: Date | string }) => ({ id: r.id, updatedAt: r.updatedAt })
  assert.deepEqual(await review({ items: [item(first), item(second)] }), { updated: 1, skipped: 1 })
  await edit(second.id, body, 400)
  await request(teacher.token, 'DELETE', `${path}/${second.id}`, undefined, 400)
  const other = await claim({ ...body, transportFee: 0 })
  // 当天已计过交通费，不填时不再带出默认值
  const extra = await claim(body)
  assert.equal(extra.transportFee, 0)
  await request(teacher.token, 'DELETE', `${path}/${extra.id}`)
  const list = await request(admin.token, 'GET', path + '?month=2025-01')
  assert.ok(Date.parse(list.asOf))
  await edit(first.id, { ...body, hours: 3 })
  const filter = { month: '2025-01', campusId, userId: teacher.id, status: 'PENDING', source: 'MANUAL' }
  await review({ filter, asOf: list.asOf, snapshot: list.snapshot, status: 'REJECTED', reviewNote: 'Check' }, 409)
  assert.deepEqual(await review({ items: [item(other)], status: 'REJECTED', reviewNote: 'Check' }), { updated: 1, skipped: 0 })
  assert.equal((await db.wageClaim.findUniqueOrThrow({ where: { id: other.id } })).status, 'REJECTED')
  const query = new URLSearchParams(Object.entries(filter).map(([k, v]) => [k, String(v)]))
  const summary = await request(admin.token, 'GET', `${path}/summary?${query}`)
  assert.equal(summary.items[0].total, 3120)
  const fileRes = await app.inject({ url: `/api/${path}/export?${query}`, headers: { authorization: 'Bearer ' + admin.token } })
  const book = new (require('exceljs').Workbook)()
  await book.xlsx.load(fileRes.rawPayload)
  assert.deepEqual(book.worksheets.map((w: any) => w.rowCount), [2, 2])
  assert.equal(book.worksheets[0].getCell('O2').value, first.id)
  assert.equal(book.worksheets[0].getCell('P2').value, a.id)
  assert.equal(book.worksheets[1].getCell('G2').value, 3120)
  const allMonths = await app.inject({ url: `/api/${path}/export?status=PENDING`, headers: { authorization: 'Bearer ' + admin.token } })
  await book.xlsx.load(allMonths.rawPayload)
  assert.equal(book.worksheets[0].rowCount, 2)
  const source = (name: string) => readFileSync(join(server, '../web/src/modules', name), 'utf8')
  const page = source('service/views/WageReview.vue')
  const { claimDetail } = await import('../web/src/modules/wage/claim.ts')
  const detailText = claimDetail({ ...first, content: 'Afternoon', session: { ...a, title: 'Math' } }, s => new Date(s).toISOString().slice(11, 16), 'Session')
  assert.equal(detailText, `01:00–02:00 · Afternoon · Session #${a.id} Math`)
  const claimPage = source('service/views/WageClaim.vue')
  const saveCode = stripTypeScriptTypes(claimPage.slice(claimPage.indexOf('async function save()'), claimPage.indexOf('async function remove(')))
  const feeCode = stripTypeScriptTypes(claimPage.slice(claimPage.indexOf('async function refreshFee()'), claimPage.indexOf('watch(() => form.workDate')))
  const { originalSubmission, courseNames } = await import('../web/src/modules/orders/charges.ts')
  const formTest = new Function('wageApi', 'originalSubmission', `
    const form = {workDate:'2025-01-09'}, saving = {value:false}, editing = {}, suggestedFee = {}, feeEdited = {}, feeLoading = {}, show = {}
    let submissionId = 'same'
    const requestId = () => 'new', original = {}, previousClaim = {}, items = {value:[{id:7}]}
    const toApi = d => d, ElMessage = {success(){}}, tr = () => '', load = async () => {}
    let feeRequest = 0
    ${feeCode}\n${saveCode}
    return {save, refreshFee, form, feeEdited, saving, previousClaim}`)
  const sent: any[] = []
  const delayed = Promise.withResolvers<{ transportFee: number }>()
  const ui = formTest({ transport: (day: string) => day.endsWith('09') ? delayed.promise : { transportFee: 500 }, create: (b: object) => sent.push(b) })
  const late = ui.refreshFee()
  await ui.save()
  assert.equal(sent.length, 0)
  ui.form.workDate = '2025-01-10'
  await ui.refreshFee()
  delayed.resolve({ transportFee: 0 })
  await late
  assert.equal(ui.form.transportFee, 500)
  ui.form.transportFee = 0
  ui.feeEdited.value = true
  await Promise.all([ui.save(), ui.save()])
  assert.deepEqual(sent.map(b => [b.requestId, b.transportFee, b.suggestedFee]), [['same', 0, 500]])
  assert.equal(ui.saving.value, false)
  const conflict = { response: { status: 409, data: { details: { originalId: 7 }, message: 'Check' } } }
  const attempts: string[] = []
  const retryForm = formTest({ transport: () => ({ transportFee: 0 }), create: (b: any) => {
    attempts.push(b.requestId)
    if (attempts.length === 1) throw conflict
  } }, originalSubmission)
  await retryForm.refreshFee()
  Object.assign(retryForm.form, { content: 'Draft', transportFee: 200 })
  await retryForm.save()
  assert.deepEqual([retryForm.previousClaim.value.id, retryForm.form.content, retryForm.form.transportFee], [7, 'Draft', 200])
  await retryForm.save()
  assert.deepEqual(attempts, ['same', 'new'])
  assert.match(page, /wageApi\.summary\(filter\)/)
  assert.match(page, /Object\.entries\(filters\(\)\)/)
  assert.match(page, /reviewFilter\(current\.filter, current\.asOf, current\.digest,/)
  const enroll = source('students/views/Enroll.vue')
  const submit = stripTypeScriptTypes(enroll.slice(enroll.indexOf('async function submit()'), enroll.indexOf('async function copyAccount')))
  let orders = 0
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor
  const scopePage = source('service/views/WageScope.vue')
  const scopeCode = stripTypeScriptTypes(scopePage.slice(scopePage.indexOf('async function save()'), scopePage.indexOf('</script>')))
  const scopeCalls: any[] = []
  const scopeUi = new AsyncFunction('wageScopeApi', `
    const row = {id:7, updatedAt:'first', defaultMode:'ALL'}, editing = {value:row}, form = {value:{mode:'ALL'}}, saving = {}
    const ElMessage = {success(){}}, ElMessageBox = {confirm(){}}, MODE_LABEL = {value:{}}, tr = () => '', load = () => {}
    ${scopeCode}\nawait save(); await reset(row)`)
  await scopeUi({ save: (id: number, data: any) => { scopeCalls.push([id, data.updatedAt]); return { updatedAt: 'second' } },
    reset: (id: number, version: string) => scopeCalls.push([id, version]) })
  assert.deepEqual(scopeCalls, [[7, 'first'], [7, 'second']])
  let attempted = false
  const retry = new AsyncFunction('studentsApi', 'ordersApi', 'orderRef', 'created', 'saving', 'studentPayload', 'form', 'ElMessage', 't', `let savedProfile = ''\nconst submission = structuredClone, pending = { value: false }, existing = pending, failed = pending, route = { query: {} }, scrollTop = () => {}\n${submit}\nawait submit()`)
  await retry({ update: async () => { attempted = true; throw Error('update failed') } }, { create: () => orders++ },
    { value: { validate: () => true, payload: () => ({}) } }, { value: { id: 1 } }, { value: false }, () => ({}), {}, { warning() {} }, () => '')
  assert.ok(attempted)
  assert.equal(orders, 0)
  const retryOrder = new AsyncFunction('ordersApi', 'originalSubmission', `
    let savedProfile = '{}', orderRequest = 'same'
    const pending = {value:false}, existing = pending, failed = pending, saving = {}, route = {query:{}}, step = {value:1}
    const form = {}, studentPayload = () => ({}), created = {value:{id:1}}, submission = structuredClone, scrollTop = () => {}
    const orderRef = {value:{validate:()=>true, payload:()=>({items:[{name:'Draft'}]}), packageName:'Draft'}}
    const original = {}, payOpen = {}, result = {}, requestId = () => 'new'
    ${submit}\nawait submit()
    const first = [step.value, original.value.id, payOpen.value, orderRequest, orderRef.value.packageName]
    await submit()
    return {first, result:result.value}`)
  const retried = await retryOrder({ create: (b: any) => {
    if (b.requestId === 'same') throw conflict
    return { id: 8, items: [{ name: 'Saved' }] }
  } }, originalSubmission)
  assert.deepEqual(retried.first, [1, 7, true, 'new', 'Draft'])
  assert.equal(courseNames(retried.result), 'Saved')
  await db.setting.create({ data: { key: 'wage', value: JSON.stringify({ autoEnabled: true }) } })
  const c = await lesson(3)
  const sync = () => syncSessionWage(c.id)
  await Promise.all([sync(), sync()])
  const auto = await db.wageClaim.findFirstOrThrow({ where: { sessionId: c.id } })
  const transport = await db.wageClaim.findUniqueOrThrow({ where: { autoKey: `transport:${teacher.id}:2025-01-03` } })
  assert.equal(transport.workDate.toISOString(), '2025-01-03T04:00:00.000Z')
  await batch([(await lesson(3, 5)).id])
  assert.equal(await db.wageClaim.count({ where: { workDate: { gte: c.startAt }, transportFee: { gt: 0 } } }), 1)
  await review({ items: [item(auto)] })
  await db.session.update({ where: { id: c.id }, data: { endAt: new Date(+c.endAt + 3600000) } })
  await Promise.all([sync(), sync()])
  assert.equal(await db.wageClaim.count({ where: { sessionId: c.id, source: 'ADJUST' } }), 1)
  const getClaim = (id: number) => db.wageClaim.findUniqueOrThrow({ where: { id } })
  const reject = (r: Parameters<typeof item>[0]) => review({ items: [item(r)], status: 'REJECTED', reviewNote: 'Check' })
  const delta = await db.wageClaim.findFirstOrThrow({ where: { sessionId: c.id, source: 'ADJUST' } })
  await db.session.update({ where: { id: c.id }, data: { endAt: new Date(+c.endAt + 7200000) } })
  await sync()
  assert.deepEqual(await reject(delta), { updated: 0, skipped: 1 })
  const latest = await getClaim(delta.id)
  assert.equal(latest.amount, 2000)
  await review({ items: [item(await getClaim(auto.id))], status: 'REJECTED', reviewNote: 'Check' }, 400)
  assert.equal((await getClaim(auto.id)).status, 'APPROVED')
  await reject(latest)
  await db.session.update({ where: { id: c.id }, data: { endAt: new Date(+c.endAt + 10800000) } })
  await sync()
  const finalDelta = await db.wageClaim.findFirstOrThrow({ where: { sessionId: c.id, source: 'ADJUST', status: 'PENDING' } })
  assert.equal(finalDelta.amount, 3000)
  await review({ items: [item(finalDelta)] })
  await review({ items: [item(await getClaim(delta.id))] }, 400)

  const reapply = await lesson(6)
  const old = await claim({ ...body, sessionId: reapply.id })
  await reject(old)
  const rejected = await getClaim(old.id)
  const replacement = await claim({ ...body, sessionId: reapply.id })
  await review({ items: [item(rejected)] }, 400)
  await reject(replacement)
  await review({ items: [item(rejected), item(await getClaim(replacement.id))] }, 400)
  const submitted = await edit(old.id, { ...body, updatedAt: rejected.updatedAt, hours: 2 })
  assert.deepEqual([submitted.reviewNote, submitted.status], [null, 'PENDING'])
  await request(teacher.token, 'DELETE', `${path}/${old.id}?updatedAt=${rejected.updatedAt.toISOString()}`, undefined, 409)
  await edit(old.id, { ...body, updatedAt: rejected.updatedAt }, 409)
  await edit(old.id, { ...body, updatedAt: submitted.updatedAt, startAt: a.endAt, endAt: a.startAt }, 400)
  const saved = await edit(old.id, { ...body, updatedAt: submitted.updatedAt })
  await review({ items: [item(saved)] })
  await review({ items: [item(await getClaim(replacement.id))] }, 400)
  await request(teacher.token, 'DELETE', `${path}/${replacement.id}`)
  const wrong = await lesson(7)
  const invalid = await claim({ ...body, sessionId: wrong.id, transportFee: 0 })
  await db.session.update({ where: { id: wrong.id }, data: { status: 'CANCELLED' } })
  await review({ items: [item(invalid)] }, 400)
  const pending = await request(admin.token, 'GET', path + '?status=PENDING&source=MANUAL')
  const bulkResult = await review({ filter: { status: 'PENDING', source: 'MANUAL' }, asOf: pending.asOf, snapshot: pending.snapshot })
  assert.equal(bulkResult.skipped, 1)
  assert.equal((await getClaim(invalid.id)).status, 'PENDING')
  await reject(invalid)
  await db.session.update({ where: { id: wrong.id }, data: { status: 'CONFIRMED' } })
  await request(teacher.token, 'POST', path + '/from-sessions', { month: '2025-02', sessionIds: [wrong.id] }, 400)
  await db.session.update({ where: { id: wrong.id }, data: { endAt: new Date(Date.now() + 3600000) } })
  await batch([wrong.id], 400)
  const mixed = await lesson(8)
  const office = await claim({ ...body, workDate: mixed.startAt })
  assert.equal(office.transportFee, 120)
  await syncSessionWage(mixed.id)
  assert.equal(await db.wageClaim.count({ where: { autoKey: `transport:${teacher.id}:2025-01-08` } }), 0)
  assert.equal((await claim({ ...body, workDate: mixed.startAt, transportFee: 70 })).transportFee, 70)
  const rules = (payload: object, status = 200) => request(admin.token, 'PUT', path + '/rules', payload, status)
  const cancelled = await lesson(9)
  await syncSessionWage(cancelled.id)
  const fare = await db.wageClaim.findUniqueOrThrow({ where: { autoKey: `transport:${teacher.id}:2025-01-09` } })
  const salary = await db.wageClaim.findFirstOrThrow({ where: { sessionId: cancelled.id } })
  await review({ items: [item(fare), item(salary)] })
  await rules({ autoEnabled: false, transportEnabled: false })
  await db.session.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED' } })
  await syncSessionWage(cancelled.id)
  const reversal = await db.wageClaim.findMany({ where: { source: 'ADJUST', workDate: { in: [fare.workDate, salary.workDate] }, deletedAt: null } })
  assert.deepEqual(reversal.map(r => r.amount + r.transportFee).sort((a,b) => a-b), [-1000, -120])
  await review({ items: reversal.map(item) })
  const suggest = () => request(teacher.token, 'GET', `${path}/transport?workDate=${cancelled.startAt.toISOString()}`)
  const suggestion = { transportFee: (await suggest()).transportFee, suggestedFee: 120 }
  assert.equal(suggestion.transportFee, 120)
  const restored = await claim({ ...body, workDate: cancelled.startAt, ...suggestion })
  assert.equal(restored.transportFee, 120)
  assert.equal((await suggest()).transportFee, 0)
  await claim({ ...body, workDate: cancelled.startAt, ...suggestion }, 409)
  await request(teacher.token, 'DELETE', `${path}/${restored.id}`)
  await review({ items: [item(await getClaim(fare.id))], status: 'REJECTED', reviewNote: 'Check' }, 400)
  const again = await lesson(9, 6)
  await syncSessionWage(again.id) // 开关还关着：不恢复交通费
  assert.equal(await db.wageClaim.count({ where: { source: 'ADJUST', workDate: fare.workDate, status: 'PENDING' } }), 0)
  await rules({ autoEnabled: true, transportEnabled: true })
  await db.user.update({ where: { id: teacher.id }, data: { transportFee: 300 } }) // 恢复按当时的金额，不按新的默认值
  await syncSessionWage(again.id)
  await db.user.update({ where: { id: teacher.id }, data: { transportFee: 120 } })
  assert.equal(await db.wageClaim.count({ where: { source: 'ADJUST', workDate: fare.workDate, status: 'PENDING', transportFee: 120 } }), 1)

  const reviewer = await staff('Reviewer', campusId, ['wage.review'])
  await db.wageReviewScope.create({ data: { reviewerId: reviewer.id, mode: 'CUSTOM', users: { create: { userId: teacher.id } } } })
  const extraUser = await staff('Other', campusId, ['wage.claim'])
  await request(extraUser.token, 'POST', path, { ...body, hourlyRate: null }, 400)
  await request(extraUser.token, 'POST', path, { ...body, hourlyRate: 0 })
  const screen = await request(reviewer.token, 'GET', path)
  const bulk = { filter: {}, asOf: screen.asOf, snapshot: screen.snapshot, status: 'APPROVED' }
  await db.wageReviewUser.create({ data: { reviewerId: reviewer.id, userId: extraUser.id } })
  await request(reviewer.token, 'POST', path + '/review', bulk, 409)
  const refreshed = await request(reviewer.token, 'GET', path)
  assert.equal((await request(reviewer.token, 'POST', path + '/review', { ...bulk, asOf: refreshed.asOf, snapshot: refreshed.snapshot })).updated, refreshed.pendingCount)
  const add = { id: 'a', name: 'A', rate: 100 }
  await rules({ changes: { order: ['a'] }, before: { order: [] }, edits: [{ id: 'a', changes: add, before: {} }] })
  const changeRate = (rate: number) => ({ changes: {}, before: {}, edits: [{ id: 'a', before: { rate: 100 }, changes: { rate } }] })
  await rules(changeRate(200))
  const merged = await rules({ changes: { holidays: ['2025-01-01'] }, before: { holidays: [] }, edits: [{ id: 'a', before: { name: 'A' }, changes: { name: 'B' } }] })
  assert.deepEqual([merged.rules[0].rate, merged.rules[0].name, merged.autoEnabled], [200, 'B', true])
  await rules(changeRate(300), 409)
  assert.equal((await getClaim(auto.id)).amount, 1000)
  const missing = await lesson(3, 8)
  await db.user.update({ where: { id: teacher.id }, data: { transportFee: 250 } })
  const beforeFill = await db.wageClaim.count({ where: { workDate: transport.workDate, source: 'ADJUST' } })
  await request(admin.token, 'POST', path + '/rules/backfill', { month: '2025-01' })
  assert.equal(await db.wageClaim.count({ where: { sessionId: missing.id, source: 'AUTO' } }), 1)
  assert.equal(await db.wageClaim.count({ where: { workDate: transport.workDate, source: 'ADJUST' } }), beforeFill)
  assert.equal((await getClaim(transport.id)).transportFee, 120)
  const pendingLesson = await lesson(10)
  await syncSessionWage(pendingLesson.id)
  await rules({ changes: { transportEnabled: false }, before: { transportEnabled: true } })
  await db.session.update({ where: { id: pendingLesson.id }, data: { status: 'CANCELLED' } })
  await syncSessionWage(pendingLesson.id)
  assert.equal(await db.wageClaim.count({ where: { deletedAt: null, OR: [{ sessionId: pendingLesson.id }, { autoKey: `transport:${teacher.id}:2025-01-10` }] } }), 0)
  const race = await lesson(4)
  const send = (suffix: string, payload: object) => app.inject({ method: 'POST', url: '/api/' + path + suffix, payload,
    headers: { authorization: 'Bearer ' + teacher.token } })
  const [manual, quick] = await Promise.all([
    send('', { ...body, workDate: race.startAt, sessionId: race.id }), send('/from-sessions', { sessionIds: [race.id] }), syncSessionWage(race.id),
  ])
  assert.ok([manual, quick].every(r => [200, 400].includes(r.statusCode)))
  assert.equal(await db.wageClaim.count({ where: { sessionId: race.id, userId: teacher.id, deletedAt: null } }), 1)
  for (const method of ['PUT', 'DELETE'] as const) {
    const pending = await claim(body)
    const [decision, change] = await Promise.all([
      review({ items: [item(pending)] }),
      app.inject({ method, url: `/api/${path}/${pending.id}`, headers: { authorization: 'Bearer ' + teacher.token },
        payload: method === 'PUT' ? { ...body, hours: 4 } : undefined }),
    ])
    const final = await db.wageClaim.findUniqueOrThrow({ where: { id: pending.id } })
    if (decision.updated) {
      assert.equal(change.statusCode, 400)
      assert.deepEqual([final.status, final.hours, final.deletedAt], ['APPROVED', 1, null])
    } else {
      assert.equal(change.statusCode, 200)
      assert.equal(decision.skipped, 1)
      assert.equal(final.status, 'PENDING')
      assert.ok(method === 'PUT' ? final.hours === 4 : final.deletedAt)
    }
  }
  const { setBusinessTimezone } = await import('../server/src/lib/time.ts')
  setBusinessTimezone('America/New_York')
  for (const workDate of ['2025-04-01T04:30:00Z', '2025-11-01T04:30:00Z', '2025-12-01T04:30:00Z'])
    await claim({ ...body, workDate, category: 'DST', transportFee: 0 })
  for (const [month, count] of [['2025-03', 0], ['2025-04', 1], ['2025-11', 2], ['2025-12', 0]] as const)
    assert.equal((await request(admin.token, 'GET', `${path}?category=DST&month=${month}`)).total, count)
  const allSummary = await request(admin.token, 'GET', `${path}/summary?category=DST&month=all`)
  assert.equal(allSummary.items[0].total, 3000)
  const session = await lesson(16)
  const sessionId = session.id
  const group = await db.classGroup.create({ data: { campusId, name: 'Math' } })
  await db.session.update({ where: { id: sessionId }, data: {
    kind: 'CLASS', classGroupId: group.id, checkInAt: session.startAt, checkOutAt: new Date(+session.startAt + 52 * 60000),
  } })
  for (const status of ['PRESENT', 'LATE', 'EARLY_LEAVE', 'ABSENT', 'LEAVE']) {
    const student = await db.student.create({ data: { campusId, studentNo: status, name: status } })
    await db.attendance.create({ data: { sessionId, studentId: student.id, status } })
  }
  const hourly = { id: 'h', name: 'Hourly', rate: 3000 }
  const perStudent = { ...hourly, mode: 'studentHour' }
  const actual = { autoEnabled: true, transportEnabled: false, studentBasis: 'present', hoursBasis: 'actual', actualRoundMin: 5 }
  const preview = (config: object) => request(admin.token, 'POST', path + '/rules/preview', { sessionId, config: { ...actual, ...config } })
  const result = await preview({ rules: [{ ...hourly, minStudents: 3 }] })
  await db.user.update({ where: { id: teacher.id }, data: { hourlyWage: 3000 } })
  await db.session.update({ where: { id: sessionId }, data: { checkOutAt: new Date(+session.startAt + 66 * 60000) } })
  assert.equal((await preview({ actualRoundMin: 1, rounding: 10, rules: [{ ...hourly, rateType: 'teacher', rate: 1.15 }] })).amount, 3800)
  await db.user.update({ where: { id: teacher.id }, data: { hourlyWage: 1000 } })
  for (const [minutes, expected] of [[69, 3500], [123, 6200]]) {
    await db.session.update({ where: { id: sessionId }, data: { checkOutAt: new Date(+session.startAt + minutes * 60000) } })
    assert.equal((await preview({ actualRoundMin: 1, rounding: 100, rules: [hourly] })).amount, expected)
  }
  await db.session.update({ where: { id: sessionId }, data: { checkOutAt: new Date(+session.startAt + 52 * 60000) } })
  assert.deepEqual([result.students, result.hours, result.amount], [3, 0.83, 2500])
  assert.match(result.note, /50 分钟 ÷ 60/)
  assert.equal((await preview({ rules: [] })).amount, 833)
  assert.equal((await preview({ rules: [hourly, { ...perStudent, id: 'b', role: 'bonus', bonusType: 'amount' }] })).amount, 10000)
  assert.equal((await preview({ hoursBasis: 'scheduled', rules: [hourly] })).amount, 3000)
  // 排课时长同样按分钟：自动、一键申报、手动申报、修改备注结果一致
  const short = await lesson(17)
  await db.session.update({ where: { id: short.id }, data: { endAt: new Date(+short.startAt + 50 * 60000) } })
  const scheduled = await request(admin.token, 'POST', path + '/rules/preview', { sessionId: short.id, config: { ...actual, hoursBasis: 'scheduled', rules: [hourly] } })
  assert.deepEqual([scheduled.hours, scheduled.amount], [0.83, 2500])
  assert.match(scheduled.note, /^计薪 50 分钟；/)
  const missing50 = await request(admin.token, 'POST', path + '/rules/preview', { sessionId: short.id, config: { ...actual, rules: [hourly] } })
  assert.equal(missing50.amount, 2500)
  await db.session.update({ where: { id: short.id }, data: { kind: 'VIP', hours: 1.5 } })
  const vip = await request(admin.token, 'POST', path + '/rules/preview', { sessionId: short.id, config: { ...actual, hoursBasis: 'scheduled', rules: [hourly] } })
  assert.deepEqual([vip.hours, vip.amount], [1.5, 4500])
  assert.match(vip.note, /1.5 小时 × 3,000/)
  for (const [hours, amount] of [[0.83, 2500], [1.11, 3330]]) {
    await db.session.update({ where: { id: short.id }, data: { hours } })
    const pay = await request(admin.token, 'POST', path + '/rules/preview', { sessionId: short.id, config: { ...actual, rules: [hourly] } })
    assert.deepEqual([pay.hours, pay.amount], [hours, amount])
  }
  await db.session.update({ where: { id: short.id }, data: { kind: 'OTHER', hours: 0 } })
  await db.user.update({ where: { id: teacher.id }, data: { hourlyWage: 3000 } })
  await batch([short.id])
  const claimed = await db.wageClaim.findFirstOrThrow({ where: { sessionId: short.id } })
  assert.deepEqual([claimed.hours, claimed.amount], [0.83, 2500])
  const same = { workDate: claimed.workDate, startAt: claimed.startAt, endAt: claimed.endAt, hours: 0.83, hourlyRate: 3000 }
  assert.equal((await edit(claimed.id, { ...same, content: 'note only' })).amount, 2500)
  assert.equal((await edit(claimed.id, { ...same, hours: 1, content: 'typed hours' })).amount, 3000) // 自己填的工时与起止时间不符：按工时
  await db.user.update({ where: { id: teacher.id }, data: { hourlyWage: 1000 } })
  // 升级前按 0.83 小时算好并已通过的工资：课次有无关改动时不产生差额
  await rules({ ...actual, hoursBasis: 'scheduled', rules: [hourly] })
  const vipOld = await lesson(19)
  const vipSession = await db.session.update({ where: { id: vipOld.id }, data: { kind: 'VIP', hours: 1.11 } })
  const { calcWage, getWageConfig } = await import('../server/src/modules/service/wage-rules.ts')
  let seed = 7919
  const random = (max: number) => (seed = seed * 16807 % 2147483647) % max
  const config = await getWageConfig()
  for (let i = 0; i < 1000; i++) {
    const rate = 1 + random(500000), multiple = random(3000), count = 1 + random(50), minutes = 1 + random(300), percent = random(2000)
    const rounding = ([1, 10, 100] as const)[random(3)]
    const exact = (n: bigint, d: bigint) => Number((n + d * BigInt(rounding) / 2n) / (d * BigInt(rounding))) * rounding
    const base = exact(BigInt(rate) * BigInt(multiple) * BigInt(count) * BigInt(minutes), 100n * 1000n * 60n)
    const rule = { ...config.rules[0], mode: 'studentHour' as const, rateType: 'teacher' as const, rate: multiple / 1000 }
    const test = calcWage({ ...config, studentBasis: 'enrolled', rounding, rules: [rule, { ...rule, role: 'bonus', bonusType: 'percent', rate: percent / 10 }] }, {
      ...vipSession, kind: 'CLASS', endAt: new Date(+vipSession.startAt + minutes * 60000), campus: { timezone: 'Asia/Shanghai' },
      teacher: { ...teacher, name: 'Test', hourlyWage: rate / 100, transportFee: null }, classGroup: { ...group, memberships: Array.from({ length: count }, (_, studentId) => ({ studentId, startAt: new Date(0), endAt: null })) }, attendances: [],
    })
    assert.equal(test.amount, base + exact(BigInt(base) * BigInt(percent), 1000n))
  }
  const oldCalc = calcWage(await getWageConfig(), { ...vipSession, campus: { timezone: 'Asia/Shanghai' }, teacher: null, classGroup: null, attendances: [] }, true)
  assert.deepEqual([oldCalc.hours, oldCalc.amount], [1.11, 3330])
  await syncSessionWage(vipOld.id)
  const vipBase = await db.wageClaim.findFirstOrThrow({ where: { sessionId: vipOld.id } })
  assert.deepEqual([vipBase.hours, vipBase.amount], [1.11, 3330])
  await review({ items: [item(vipBase)] })
  await db.session.update({ where: { id: vipOld.id }, data: { checkInAt: vipOld.startAt, checkOutAt: vipOld.endAt } })
  await syncSessionWage(vipOld.id)
  assert.equal(await db.wageClaim.count({ where: { sessionId: vipOld.id, source: 'ADJUST' } }), 0)
  const oldLesson = await lesson(18)
  await db.session.update({ where: { id: oldLesson.id }, data: { endAt: new Date(+oldLesson.startAt + 50 * 60000) } })
  await syncSessionWage(oldLesson.id)
  const oldWage = await db.wageClaim.findFirstOrThrow({ where: { sessionId: oldLesson.id, source: 'AUTO' } })
  assert.equal(oldWage.amount, 2500)
  await db.wageClaim.update({ where: { id: oldWage.id }, data: { amount: 2490, calcNote: '规则「Hourly」：0.83 小时 × 3,000 = 2,490', status: 'APPROVED' } })
  await syncSessionWage(oldLesson.id)
  assert.equal(await db.wageClaim.count({ where: { sessionId: oldLesson.id, source: 'ADJUST', deletedAt: null } }), 0)
  await rules({ ...actual, rules: [perStudent] })
  const recalc = () => syncSessionWage(sessionId)
  const wage = () => db.wageClaim.findFirstOrThrow({ where: { sessionId, source: 'AUTO' } })
  const adjustments = () => db.wageClaim.findMany({ where: { sessionId, source: 'ADJUST', deletedAt: null } })
  await recalc()
  const id = (await wage()).id
  const legacy = { hours: 0.83, amount: 4980, hourlyRate: 6000, calcNote: '实际授课 09:00–09:52（按 5 分钟取整）；规则「Hourly」：2 人 × 0.83 小时 × 3,000 = 4,980' }
  await db.wageClaim.update({ where: { id }, data: legacy })
  await recalc()
  const current = await wage()
  assert.deepEqual([current.hours, current.amount, current.hourlyRate], [0.83, 7500, 9000])
  assert.match(current.calcNote!, /出勤、迟到、早退/)
  const detail = await request(admin.token, 'GET', `${path}?month=2025-01&source=AUTO`)
  assert.equal(detail.items.find((r: any) => r.id === id).paidMinutes, 50)
  const exported = await app.inject({ url: `/api/${path}/export?month=2025-01&source=AUTO`, headers: { authorization: 'Bearer ' + admin.token } })
  await book.xlsx.load(exported.rawPayload)
  assert.ok(book.worksheets[0].getColumn(14).values.includes(current.calcNote))
  await db.wageClaim.update({ where: { id }, data: legacy })
  await review({ items: [item(await wage())] })
  await db.session.update({ where: { id: sessionId }, data: { title: 'Updated title' } })
  await recalc()
  assert.deepEqual(await adjustments(), [])
  assert.equal((await wage()).amount, 4980)
  const absent = await db.student.findFirstOrThrow({ where: { studentNo: 'ABSENT' } })
  const mark = (status: string, note: string) => request(admin.token, 'PUT', `service/attendance/sessions/${sessionId}`, { records: [{ studentId: absent.id, status, note }] })
  await mark('ABSENT', 'note only')
  await recalc()
  assert.deepEqual(await adjustments(), [])
  await mark('EARLY_LEAVE', 'corrected')
  await recalc()
  assert.equal((await adjustments())[0]?.amount, 5020)
  await mark('ABSENT', 'reverted')
  await recalc()
  assert.deepEqual(await adjustments(), [])
  await db.attendance.updateMany({ where: { sessionId, status: 'ABSENT' }, data: { status: 'PRESENT' } })
  await recalc()
  assert.equal((await adjustments())[0].amount, 5020)
  await db.attendance.updateMany({ where: { sessionId, status: 'PRESENT', student: { studentNo: 'ABSENT' } }, data: { status: 'ABSENT' } })
  await recalc()
  assert.deepEqual(await adjustments(), [])
  // 旧单真实时长改变后，按新口径计算；通过后再改早退人数也应产生差额。
  await db.session.update({ where: { id: sessionId }, data: { checkOutAt: session.endAt } })
  await recalc()
  const changed = (await adjustments())[0]
  assert.equal(changed.amount, 4020)
  await review({ items: [item(changed)] })
  await db.attendance.updateMany({ where: { sessionId, status: 'LEAVE' }, data: { status: 'EARLY_LEAVE' } })
  await recalc()
  assert.equal((await adjustments()).find(r => r.status === 'PENDING')?.amount, 3000)
  // 旧单审核时已有部分点名、整节未点名、审核后新入班。
  for (const [day, initial, joinedLater, expected] of [[21, 1, 0, 3000], [22, 0, 0, -3000], [23, 0, 1, 3000]]) {
    const lessonRow = await lesson(day)
    const cls = await db.classGroup.create({ data: { campusId, name: `Backfill ${day}` } })
    const sid = lessonRow.id
    await db.session.update({ where: { id: sid }, data: { kind: 'CLASS', classGroupId: cls.id } })
    const students = await db.student.findMany({ where: { studentNo: { in: ['PRESENT', 'LATE'] } } })
    for (const st of students.slice(0, 2 - joinedLater)) await db.classGroupStudent.create({ data: { classGroupId: cls.id, studentId: st.id, joinedAt: lessonRow.startAt } })
    for (const st of students.slice(0, 2 - joinedLater)) await db.classMembership.create({ data: { classGroupId: cls.id, studentId: st.id, createdAt: lessonRow.startAt, startAt: lessonRow.startAt } })
    if (initial) await db.attendance.create({ data: { sessionId: sid, studentId: students[0].id, status: 'PRESENT', recordedAt: lessonRow.startAt } })
    await syncSessionWage(sid)
    const original = await db.wageClaim.findFirstOrThrow({ where: { sessionId: sid, source: 'AUTO' } })
    await db.wageClaim.update({ where: { id: original.id }, data: { calcNote: '旧工资', status: 'APPROVED', reviewedAt: lessonRow.endAt } })
    if (joinedLater) await db.classGroupStudent.create({ data: { classGroupId: cls.id, studentId: students[1].id } })
    if (joinedLater) await db.classMembership.create({ data: { classGroupId: cls.id, startAt: new Date(), studentId: students[1].id } })
    const records = [{ studentId: students[1].id, status: 'EARLY_LEAVE' }]
    if (joinedLater) records.push({ studentId: students[0].id, status: 'PRESENT' })
    await request(admin.token, 'PUT', `service/attendance/sessions/${sid}`, { beforeJoin: true, records })
    await syncSessionWage(sid)
    const rows = await db.wageClaim.findMany({ where: { sessionId: sid, source: 'ADJUST', deletedAt: null } })
    assert.deepEqual(rows.map(r => r.amount), [expected])
  }
  const scope = `${path}/review-scopes/${admin.id}`
  const custom = { mode: 'CUSTOM', userIds: [teacher.id, admin.id], updatedAt: null }
  const original = await request(admin.token, 'PUT', scope, custom)
  await request(admin.token, 'PUT', scope, custom, 409)
  const reduced = await request(admin.token, 'PUT', scope, { ...custom, userIds: [teacher.id], updatedAt: original.updatedAt })
  await request(admin.token, 'PUT', scope, { ...custom, updatedAt: original.updatedAt }, 409)
  await request(admin.token, 'DELETE', `${scope}?updatedAt=${original.updatedAt}`, undefined, 409)
  await request(admin.token, 'DELETE', `${scope}?updatedAt=${reduced.updatedAt}`)
  const single = { ...body, requestId: randomUUID(), transportFee: 0 }
  const [one, two] = await Promise.all([claim(single), claim(single)])
  assert.equal(one.id, two.id)
  assert.equal((await claim({ ...single, hours: 2 }, 409)).details.originalId, one.id)
  assert.equal((await request(teacher.token, 'GET', `${path}/mine/${one.id}`)).id, one.id)
  await request(admin.token, 'GET', `${path}/mine/${one.id}`, undefined, 404)
  assert.equal((await claim({ ...body, hours: 1.15, hourlyRate: 50 })).amount, 58)
  assert.notEqual((await claim({ ...single, requestId: randomUUID() })).id, one.id)
  console.log(`PASS wage: ${checks} HTTP checks, concurrent claims, adjustments, XLSX and enrollment retry`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
