/** 项目根目录：node --import tsx scripts/check-seed.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'

import { createRequire } from 'node:module'
import { copyFileSync, readdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-seed-'))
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
const { seedDemo } = await import('../server/prisma/seed.ts')
const { previewSession } = await import('../server/src/modules/service/wage-rules.ts')
const { printUnitPrice, countPdfPages } = await import('../server/src/modules/service/util.ts')
const { fmtZoned } = await import('../server/src/lib/time.ts')
let app: Awaited<ReturnType<typeof buildApp>> | undefined
try {
  const { verifyPassword } = await import('../server/src/lib/password.ts')
  for (const [demoData, keepDemoPasswords] of [[false, false], [true, false], [true, true]]) {
    const target = join(dir, `install-${demoData}-${keepDemoPasswords}.db`)
    copyFileSync(file, target)
    const payload = { demoData, keepDemoPasswords, campus: { name: 'East', code: 'E', timezone: 'Asia/Tokyo' },
      admin: { name: 'Admin', staffNo: 'admin', password: randomUUID() } }
    execFileSync(process.execPath, [...process.execArgv, join(server, 'scripts/bootstrap.ts')], {
      env: { ...process.env, DATABASE_URL: 'file:' + target.replaceAll('\\', '/'), INSTALL_PAYLOAD: JSON.stringify(payload) },
      stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true,
    })
    const installed = new (require('better-sqlite3'))(target, { readonly: true })
    try {
      const rules = JSON.parse(installed.prepare("SELECT value FROM Setting WHERE key='rules'").get().value)
      assert.deepEqual([rules.readOnlyCanSchedule, rules.classAutoExtendWeeks], [false, 0])
      const demo = installed.prepare("SELECT passwordHash FROM User WHERE staffNo='demo'").get()
      assert.equal(!!demo, demoData)
      if (demo) assert.equal(await verifyPassword('demo123456', demo.passwordHash), keepDemoPasswords)
    } finally { installed.close() }
  }
  // 东京周日月末，生成和查询共用同一个时刻，避免运行途中跨月。
  mock.timers.enable({ apis: ['Date'], now: new Date('2027-02-28T23:50:00+09:00') })
  const today = fmtZoned(new Date(), 'YYYY-MM-DD', 'Asia/Tokyo')
  await seedDemo()
  app = await buildApp({ jobs: false, logger: false })
  await app.ready()
  const api = app
  const users = await db.user.findMany()
  const tokens = new Map(users.map(u => [u.staffNo, signToken(api, 'staff', u.id, u.passwordHash)]))
  let checks = 0
  async function get(path: string, account = 'admin') {
    const res = await api.inject({ method: 'GET', url: '/api/' + path, headers: { authorization: 'Bearer ' + tokens.get(account) } })
    assert.equal(res.statusCode, 200, `${account} ${path}: ${res.statusCode} ${res.body.slice(0, 240)}`)
    checks++
    return res.json()
  }
  async function list(path: string, key?: string, account = 'admin') {
    const result = await get(path, account)
    const rows = key ? result[key] : result.items ?? result
    assert.ok(Array.isArray(rows) && rows.length, `${path} 列表为空：${JSON.stringify(result).slice(0, 180)}`)
    return rows
  }
  const rules = JSON.parse((await db.setting.findUniqueOrThrow({ where: { key: 'rules' } })).value)
  for (const key of ['academicEnabled','intakeEnabled','billingEnabled','residenceEnabled','workHoursEnabled','guardianEnabled']) assert.equal(rules[key], true, key)
  for (const key of ['line','smtp']) assert.ok(!JSON.parse((await db.setting.findUnique({ where: { key } }))?.value ?? '{}').enabled)
  assert.equal(await db.student.count(), 20)
  for (const path of ['orders/', 'operations/debts?due=1', 'operations/renewals?due=1', 'operations/renewals?orderState=marked', 'operations/renewals?orderState=ordered',
    'billing/?kind=INVOICE', 'billing/?kind=RECEIPT', 'service/wage', 'service/interviews/slots', 'service/interviews/records', 'service/documents', 'service/prints',
    'service/files', 'gradebook/classes', 'report/', 'survey/surveys', 'academic/terms', 'academic/courses', 'academic-grades/sections?pending=1', 'academic-grades/issues',
    'registrar/reviews', 'registrar/certificates', 'registrar/requests', 'application/requests', 'admissions/guides', 'admissions/report', 'intake/terms', 'intake/templates',
    'residence/students', 'parttime/', 'crm/daily']) await list(path)
  await list('learning/alerts', 'rows')
  await list('survey/mine', undefined, 't01')
  await list('service/wage?status=PENDING', undefined, 'sw01')
  await list('academic/terms', undefined, 'jw01')
  await list('quiz/questions', undefined, 'jw01')
  await get('quiz/papers/1/analysis', 'jw01')
  const group = await db.classGroup.findFirstOrThrow({ where: { name: '6月留考日语对策A班' } })
  await list(`course/classes/${group.id}`, 'units', 't01')
  await list(`course/classes/${group.id}/copy-targets`, undefined, 't01')
  // 最近两节挂有预习单元，批量调课会保留它们。选两周后的普通课次验证实际落库。
  const lesson = await db.session.findFirstOrThrow({ where: { classGroupId: group.id, seriesId: { not: null }, startAt: { gt: new Date(Date.now() + 14 * 86400000) } }, orderBy: { startAt: 'asc' } })
  const preview = { kind: 'CLASS', sessionId: lesson.id, scope: 'following', date: fmtZoned(lesson.startAt, 'YYYY-MM-DD', 'Asia/Tokyo'), startTime: '09:05', endTime: '11:00' }
  const plan = (payload: object, account = 't01') => api.inject({ method: 'POST', url: '/api/schedule/sessions/plan', payload, headers: { authorization: 'Bearer ' + tokens.get(account) } })
  const result = await plan(preview)
  assert.equal(result.statusCode, 200, result.body.slice(0, 180))
  assert.ok(result.json().changes.moved > 1)
  assert.equal((await plan(preview, 't02')).statusCode, 403)
  assert.equal((await plan({ ...preview, repeat: { interval: 1, weekdays: [2], end: { mode: 'COUNT', count: 2 } } })).statusCode, 403)
  const moved = await api.inject({ method: 'PUT', url: `/api/schedule/sessions/${lesson.id}`, headers: { authorization: 'Bearer ' + tokens.get('t01') },
    payload: { scope: 'following', startTime: preview.startTime, endTime: preview.endTime, updatedAt: lesson.updatedAt.toISOString(), notify: false } })
  assert.equal(moved.statusCode, 200, moved.body.slice(0, 180))
  assert.equal(moved.json().updated, result.json().changes.moved)
  assert.equal(fmtZoned((await db.session.findUniqueOrThrow({ where: { id: lesson.id } })).startAt, 'HH:mm', 'Asia/Tokyo'), '09:05')
  checks += 4
  await list('intake/terms', undefined, 'jw01')
  await list('service/prints?status=PENDING', undefined, 'jw02')
  for (const account of ['sales01', 'sales02']) await list('operations/renewals?due=1', undefined, account)
  const students = await db.student.findMany({ orderBy: { studentNo: 'asc' } })
  for (const s of students) tokens.set(s.studentNo, signToken(api, 'student', s.id, s.portalPasswordHash))
  for (const path of ['report/portal/list', 'gradebook/portal/list', 'service/portal/documents', 'service/portal/prints',
    'survey/portal/list', 'admissions/portal/targets', 'registrar/portal/certificates']) await list(path, undefined, students[0].studentNo)
  await list('billing/portal', 'documents', students[0].studentNo)
  await list('service/portal/interview-slots', 'days', students[0].studentNo)
  await list('makeup/portal/list', undefined, students[2].studentNo)
  await list('admissions/overview')
  await list('academic-grades/options', 'programs')
  const customer = await db.trialBooking.findFirstOrThrow({ where: { status: 'BOOKED' }, include: { session: { include: { campus: true } } } })
  const day = fmtZoned(customer.session.startAt, 'YYYY-MM-DD', customer.session.campus.timezone)
  await list(`operations/customers/${customer.customerId}/trials?day=${day}`, 'history')
  assert.ok((await list(`orders/quotes?customerId=${customer.customerId}`))[0].items.length)
  const term = await db.academicTerm.findFirstOrThrow({ where: { status: 'ACTIVE' } })
  await list(`academic/periods/${term.campusId}`)
  await list(`academic/sections?termId=${term.id}`, 'sections')
  const sections = await list(`academic/registration?termId=${term.id}`, 'sections', 'jw01')
  assert.ok(sections.length >= 4)
  assert.ok(sections.some(s => s.waiting > 0 && s.seatsTaken === s.capacity))
  assert.ok(sections.some(s => s.selectionMode === 'FCFS' && s.seatsTaken < s.capacity))
  assert.ok(sections.some(s => s.selectionMode === 'LOTTERY' && !s.lotteryAt && s.applied > 0))
  for (const s of await db.academicSection.findMany({ include: { classGroup: { include: { students: true } } } })) {
    const rows = await list(`academic/registration/${s.id}`, 'rows')
    const enrolled = rows.filter(r => r.status === 'CONFIRMED').map(r => r.studentId).sort()
    assert.equal(enrolled.length, s.seatsTaken)
    assert.deepEqual(enrolled, s.classGroup.students.map(r => r.studentId).sort())
    if (s.termId === term.id) continue
    const book = await get(`gradebook/class/${s.classGroupId}`)
    for (const row of await list(`academic-grades/sections/${s.id}`, 'rows')) {
      assert.equal(row.grade.score, book.rows.find((r: { studentId: number }) => r.studentId === row.student.id).total)
    }
  }
  const cert = await db.certificateIssue.findFirstOrThrow()
  assert.ok((await get(`registrar/certificates/${cert.id}`)).snapshot.name)
  const survey = await db.survey.findFirstOrThrow({ where: { kind: 'EVAL' } })
  assert.ok((await get(`survey/surveys/${survey.id}/report`)).count >= survey.minShow)
  const pack = await db.makeupPack.findFirstOrThrow()
  assert.ok((await get(`makeup/sessions/${pack.sessionId}`)).pack.note)
  const contact = await db.guardianContact.findFirstOrThrow()
  await list(`guardian/${contact.studentId}`)
  const applicant = await db.applicant.findFirstOrThrow({ where: { status: 'COE_ISSUED' } })
  const open = (await list('intake/terms')).find(t => t.status === 'OPEN')
  await list(`intake/applicants?termId=${open.id}`)
  await list(`intake/applicants?termId=${applicant.termId}`)
  assert.ok((await get(`intake/applicants/${applicant.id}`)).docs.length)
  // 模拟检查途中跨入下月，收款、退款和到期日仍按生成日核对。
  const seededAt = Date.now()
  mock.timers.tick(15 * 60_000)
  assert.notEqual(fmtZoned(new Date(), 'YYYY-MM', 'Asia/Tokyo'), today.slice(0, 7))
  const range = `from=${today.slice(0, 7)}-01&to=${today}`
  const payments = await list(`orders/payments?${range}`, undefined, 'sw01')
  assert.ok(payments.length >= 3 && payments.length <= 5 && payments.every(p => Date.parse(p.paidAt) <= seededAt))
  assert.equal((await list(`orders/refunds?${range}`, undefined, 'sw01')).length, 1)
  mock.timers.setTime(seededAt)
  assert.ok(applicant.expiresAt && +applicant.expiresAt > Date.parse(today) && +applicant.expiresAt <= Date.parse(today) + 14 * 86400000)
  assert.equal(await db.residenceInfo.count({ where: { expiresAt: { gte: new Date(today), lte: new Date(Date.parse(today) + 90 * 86400000) } } }), 1)
  const invoices = await list('billing/?kind=INVOICE')
  assert.equal(invoices.filter(r => r.state === 'OVERDUE').length, 1)
  assert.ok(invoices.some(r => r.state === 'OPEN' && Date.parse(r.dueOn) - Date.parse(today) <= 7 * 86400000))
  const [low] = await list('residence/cases')
  assert.equal(low.rate, low.currentRate)
  assert.ok(low.rate < rules.residenceThreshold)
  const over = await list('parttime/alerts?kind=WEEK')
  assert.equal(over.length, 1)
  assert.equal(over[0].minutes, 30 * 60)
  await list(`parttime/students/${over[0].studentId}`, 'jobs')
  for (const u of users) {
    const { todos } = await get('service/dashboard', u.staffNo)
    const total = todos.reduce((sum: number, t: { count: number }) => sum + t.count, 0)
    assert.ok(total >= 2, `${u.staffNo} 待办只有 ${total} 条`)
  }
  for (const o of await db.order.findMany({ include: { payments: true, refunds: true, installments: true, billingDocuments: true } })) {
    assert.equal(o.refundedAmount, o.refunds.reduce((n, r) => n + r.amount, 0))
    assert.ok(o.refundedAmount <= o.paidAmount)
    assert.equal(o.paidAmount, o.payments.reduce((n, p) => n + p.amount, 0))
    assert.equal(o.status, !o.paidAmount ? 'UNPAID' : o.paidAmount === o.payableAmount ? 'PAID' : 'PARTIAL')
    assert.equal(o.payableAmount, o.listAmount - o.discountAmount)
    if (o.installments.length) assert.equal(o.payableAmount, o.installments.reduce((n, p) => n + p.amount, 0))
    for (const b of o.billingDocuments) {
      assert.equal(b.currency, o.currency)
      assert.equal(b.amount, b.kind === 'RECEIPT' ? o.payments.find(p => p.id === b.paymentId)?.amount : o.installments.find(p => p.dueDate === b.dueOn)?.amount)
      assert.equal(b.amount, JSON.parse(b.snapshot).lines.reduce((sum: number, l: { amount: number }) => sum + l.amount, 0))
    }
  }
  for (const p of await db.vipPackage.findMany({ include: { sessions: true } })) {
    const hours = (status: string) => p.sessions.filter(l => l.status === status).reduce((n, l) => n + l.hours, 0)
    assert.equal(p.usedHours, hours('CONFIRMED'))
    assert.equal(p.pendingHours, hours('SCHEDULED'))
    assert.ok(p.totalHours >= p.usedHours + p.pendingHours)
  }
  for (const p of await db.printRequest.findMany()) {
    assert.equal(p.pages, await countPdfPages(p.fileUrl))
    assert.equal(p.fee, p.pages * p.copies * printUnitPrice(p.colorMode))
  }
  const claims = await db.wageClaim.findMany({ where: { deletedAt: null } })
  for (const source of ['MANUAL', 'AUTO', 'ADJUST']) assert.ok(claims.some(c => c.source === source))
  for (const status of ['APPROVED','PENDING','REJECTED']) assert.ok(claims.some(c => c.status === status))
  for (const c of claims) {
    if (c.source === 'MANUAL') assert.equal(c.amount, Math.round(c.hours * c.hourlyRate))
    if (c.source !== 'AUTO' || !c.sessionId) continue
    const net = claims.filter(r => r.sessionId === c.sessionId && r.status !== 'REJECTED').reduce((n, r) => n + r.amount, 0)
    assert.equal(net, (await previewSession(c.sessionId))?.amount)
  }
  console.log(`演示数据检查通过：${checks} 次接口请求，${users.length} 个教职工首页，金额、课时、成绩及预警一致。`)
} finally {
  mock.timers.reset()
  await app?.close()
  await db.$disconnect()
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
}
