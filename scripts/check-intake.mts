/** 项目根目录：node --import tsx scripts/check-intake.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, basename, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-intake-'))
const file = join(dir, 'test.db')
Object.assign(process.env, {
  DATA_DIR: dir, DATABASE_URL: 'file:' + file.replaceAll('\\', '/'), JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'no-web'), PRISMA_HIDE_UPDATE_MESSAGE: '1',
})
const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema', '--script'], {
  cwd: server, encoding: 'utf8', windowsHide: true,
})
const sqlite = new (require('better-sqlite3'))(file)

try {
  sqlite.exec(sql)
}
finally {
  sqlite.close()
}
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-16T12:00:00+09:00') })
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const { RULES } = await import('../server/src/dict.ts')
const { runIntake } = await import('../server/src/modules/intake/jobs.ts')
const { EDU } = await import('../server/src/lib/educonfig.ts')
const { getSmtp } = await import('../server/src/lib/mail.ts')
const { uploadPath } = await import('../server/src/lib/upload.ts')
const { queueRemoval, cleanup } = await import('../server/src/modules/intake/files.ts')
const { mysqlTextType, LONG_TEXT_FIELDS } = await import('../server/src/lib/dbsetup.ts')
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
const session = async (token: string, expected = 200, ip = '127.0.0.1') => {
  const r = await app.inject({ method: 'POST', url: '/api/intake-public/session', remoteAddress: ip, headers: { 'x-intake-token': token } })
  assert.equal(r.statusCode, expected, r.body)
  assert.equal(r.headers['referrer-policy'], 'no-referrer')
  assert.equal(r.headers['cache-control'], 'no-store')
  assert.equal(r.headers['x-robots-tag'], 'noindex, nofollow')
  checks++
  return r.json()
}

async function upload(token: string, doc: number, expected = 200, content = '%PDF-1.4', staffPath?: string) {
  const boundary = randomUUID()
  const r = await app.inject({ method: 'POST', url: staffPath ? `/api/${staffPath}/upload?docId=${doc}` : `/api/intake-public/docs/${doc}/files`,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, ...(staffPath ? { authorization: 'Bearer ' + token } : { 'x-intake-token': token }) },
    payload: `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="private.pdf"\r\nContent-Type: application/pdf\r\n\r\n${content}\r\n--${boundary}--\r\n` })
  assert.equal(r.statusCode, expected, r.body.slice(0, 200))
  checks++
  return r.json()
}

async function download(token: string, url: string, expected = 404) {
  const r = await app.inject({ method: 'GET', url, headers: token ? { authorization: 'Bearer ' + token } : {} })
  assert.equal(r.statusCode, expected, url)
  checks++
}

try {
  const { id: campusId } = await db.campus.create({ data: { name: 'East', code: 'E', timezone: 'Asia/Tokyo' } })
  const west = await db.campus.create({ data: { name: 'West', code: 'W' } })
  const manager = await staff('Manager', campusId, ['student.edit', 'student.all', 'student.enroll', 'crm.customer.all'])
  const m = manager.token, reader = (await staff('Audit', campusId, ['intake.manage'], true)).token
  const sales = await staff('Sales', campusId, ['crm.customer.view']), other = await staff('Other', campusId, ['crm.customer.view'])
  const view = (await staff('View', campusId, ['intake.view'])).token, cross = (await staff('West', west.id, ['intake.manage'])).token
  for (const url of ['/intake/upload', '/intake/upload/?x=1', '/guardian/view', '/guardian/view/?x=1']) {
    const r = await app.inject({ url })
    assert.equal(r.headers['referrer-policy'], 'no-referrer')
    assert.equal(r.headers['x-robots-tag'], 'noindex, nofollow')
    if (url.startsWith('/intake/')) assert.equal(r.headers['cache-control'], 'no-store')
    checks++
  }
  assert.ok(LONG_TEXT_FIELDS.IntakeChecklist.includes('countries'))
  assert.equal(mysqlTextType('IntakeChecklist', 'countries'), 'LongText')
  await request(m, 'GET', 'intake/terms', undefined, 403)
  await session('bad', 404)
  await runIntake()
  assert.equal(await db.intakeReminder.count(), 0)
  RULES.intakeEnabled = true
  RULES.intakeUploadMB = 1
  EDU.profileFields = {}
  const term = { campusId, name: 'Spring', capacity: 4, startsAt: '2027-04-01', docsDue: '2027-01-09', submissionDue: '2027-01-10', status: 'OPEN' }
  await request(reader, 'POST', 'intake/terms', term, 403)
  const termId = (await request(m, 'POST', 'intake/terms', term)).id
  const next = (await request(m, 'POST', 'intake/terms', { ...term, name: 'Fall', startsAt: '2027-10-01', docsDue: '2027-07-01', submissionDue: '2027-07-05' })).id
  const org = await db.organization.create({ data: { name: 'Agency', campusId } })
  const customer = await db.customer.create({ data: { campusId, name: 'ZHANG WEI', ownerId: sales.id, email: 'test@example.com', organizationId: org.id, updatedAt: new Date(Date.now() + 60000) } })
  const list = 'intake/applicants', customerId = customer.id
  await request(other.token, 'POST', list, { termId, customerId }, 404)
  const { id } = await request(sales.token, 'POST', list, { termId, customerId, nationality: 'CN' })
  assert.ok((await db.customer.findUniqueOrThrow({ where: { id: customerId } })).updatedAt > customer.updatedAt)
  await request(m, 'POST', list, { termId, customerId }, 409)
  const path = list + '/' + id, read = () => request(m, 'GET', path)
  const act = async (action: string, body: object = {}, expected = 200) => request(m, 'POST', path + '/' + action, { version: (await read()).version, ...body }, expected)
  const update = async (body: object) => request(m, 'PUT', path, { version: (await read()).version, ...body })
  const move = (status: string, expected = 200, reason?: string) => act('status', { status, reason }, expected)
  assert.equal((await read()).organizationId, org.id)
  assert.equal((await db.customer.findUniqueOrThrow({ where: { id: customerId } })).status, 'NEW')
  await request(m, 'POST', 'students', { customerId, campusId, name: 'Direct' }, 409)
  await request(m, 'DELETE', 'crm/customers/' + customerId, undefined, 409)
  await request(cross, 'GET', path, undefined, 404)
  await request(other.token, 'GET', path, undefined, 404)
  await request(cross, 'GET', `intake/export?termId=${termId}&kind=list`, undefined, 404)
  await request(sales.token, 'POST', path + '/status', { version: 0, status: 'DOCS' }, 403)
  await update({ sponsorName: 'Secret', income: 87654321, deposit: 12345678, note: 'Internal', nativeName: '=1+2', hours: 80 })
  const mine = await request(sales.token, 'GET', path)
  assert.ok(!('sponsorName' in mine) && !('note' in mine) && !('files' in mine.docs[0]))
  assert.equal((await request(other.token, 'GET', list + '?termId=' + termId + '&ownerId=' + sales.id)).total, 0)
  await act('enroll', {}, 409)
  await move('ACCEPTED', 400)
  await move('DOCS')
  await move('APPLIED', 400)
  await act('status', { version: 0, status: 'SCREENING' }, 409)
  await move('APPLIED', 200, 'fix')
  await move('DOCS')
  assert.equal((await read()).linkSiteReady, false)
  assert.ok(!('linkSiteReady' in mine))
  assert.match((await act('link', {}, 400)).message, /邮件（SMTP）设置/)
  const smtp = await getSmtp()
  smtp.siteUrl = 'https://example.test/?bad'
  assert.equal((await read()).linkSiteReady, false)
  smtp.siteUrl = 'https://example.test'
  assert.equal((await read()).linkSiteReady, true)
  const issue = async () => { const { url } = await act('link'); assert.match(url, /^https:\/\/example.test\/intake\/upload#t=/); return url.split('#t=')[1]; }
  const expired = await issue(), docs = (await read()).docs, doc = docs[0].id, financial = docs.find((d: any) => d.category === 'FINANCIAL').id
  assert.equal(docs.length, 9)
  await db.intakeLink.updateMany({ data: { expiresAt: new Date(0) } })
  const disk = () => readdirSync(join(dir, 'uploads'), { recursive: true }).filter(p => String(p).endsWith('.pdf'))
  await upload(expired, doc, 404)
  await upload('bad', doc, 404)
  const revoked = await issue(), previous = await issue()
  const mailer = (await import('nodemailer')).default, originalTransport = mailer.createTransport
  let fail = true, delivered = '', activeDuringSend = 0
  mailer.createTransport = () => ({ sendMail: async ({ text }: { text: string }) => {
    activeDuringSend = await db.intakeLink.count({ where: { applicantId: id, revokedAt: null } })
    delivered = text.split('#t=')[1]
    if (fail) throw new Error('simulated SMTP failure')
  } })
  Object.assign(smtp, { enabled: true, host: 'smtp.invalid', fromAddress: 'no-reply@example.test' })
  try {
    const failed = await act('link', { email: true }, 400)
    assert.equal(failed.message, '邮件发送失败')
    assert.equal(activeDuringSend, 2)
    await session(previous)
    await session(delivered, 404)
    fail = false
    const sent = await act('link', { email: true })
    assert.ok(!('url' in sent))
    assert.equal(activeDuringSend, 2)
    await session(previous, 404)
    await session(delivered)
  } finally {
    smtp.enabled = false
    mailer.createTransport = originalTransport
  }
  const key = await issue()
  await session(delivered, 404)
  await upload(revoked, doc, 404)
  await upload(key, doc, 404, 'html')
  await upload(key, doc, 404, '%PDF-' + 'a'.repeat(1048576))
  assert.equal(disk().length, 0)
  await upload(key, doc)
  await upload(key, doc, 404)
  await act('docs', { action: 'DELETE_FILE', docId: doc, url: (await read()).docs[0].files[0].url })
  assert.equal((await read()).docs[0].status, 'MISSING')
  await db.applicantDoc.update({ where: { id: doc }, data: { status: 'SUBMITTED' } })
  assert.equal((await session(key)).docs.find((d: any) => d.id === doc).status, 'MISSING')
  const progressFor = async () => (await request(m, 'GET', list + '?termId=' + termId + '&todo=true')).items.find((r: any) => r.id === id)
  assert.equal((await read()).docs[0].status, 'MISSING')
  assert.equal((await progressFor()).pendingReview, 0)
  await upload(key, doc)
  const uploaded = await progressFor()
  assert.equal(uploaded.pendingReview, 1)
  assert.equal(uploaded.notSubmitted, uploaded.missingRequired - 1)
  const f = (await read()).docs[0].files[0]
  assert.ok(f.ip && f.source === 'link')
  await act('docs', { action: 'NEEDS_FIX', docId: doc, feedback: 'see https://example.test/private' })
  assert.equal((await progressFor()).needsFix, 1)
  assert.equal((await progressFor()).pendingReview, 0)
  const publicInfo = await session(key)
  assert.ok(publicInfo.name.includes('*'))
  assert.doesNotMatch(JSON.stringify(publicInfo), /https:|private|uploads|Secret|Internal|ZHANG|87654321|12345678|filename|files|email/i)
  await download('', `/api/intake-public/docs/${doc}/files`)
  RULES.intakeDailyUploads = 1
  await upload(key, financial, 404)
  RULES.intakeDailyUploads = 30
  for (let i = 1; i < 5; i++) {
    await upload(key, doc)
    await act('docs', { action: 'NEEDS_FIX', docId: doc, feedback: 'fix' }, i === 4 ? 400 : 200)
  }
  await upload(key, doc, 404)
  await act('docs', { action: 'CONFIRMED', docId: doc })
  await upload(key, doc, 404)
  const { ticket } = await upload(m, financial, 200, '%PDF-1.4', path)
  await act('docs', { action: 'UPLOAD', ticket, docId: financial })
  await act('docs', { action: 'UPLOAD', ticket, docId: financial }, 400)
  const fin = (await read()).docs.find((d: any) => d.id === financial).files[0]
  await download(m, fin.url, 200)
  await download(view, fin.url)
  await download(view, f.url, 200)
  await download(cross, f.url)
  await download(sales.token, f.url)
  const limited = await request(view, 'GET', path)
  assert.ok(!('income' in limited) && !('ip' in limited.docs[0].files[0]) && !limited.docs.find((d: any) => d.id === financial).files)
  const pupil = await db.student.create({ data: { campusId, studentNo: 'P', name: 'P', portalEnabled: true } })
  await download(signToken(app, 'student', pupil.id, null), f.url)
  await download(key, f.url)
  await download('', f.url)
  RULES.intakeEnabled = false
  await download(m, f.url)
  await session(key, 404)
  RULES.intakeEnabled = true
  const warning = await move('SCREENING', 400)
  assert.equal(warning.details.confirmMissing, true)
  assert.equal(warning.details.missingRequired, 8)
  await act('status', { status: 'SCREENING', confirmMissing: true })
  await move('ACCEPTED')
  const accepted = await read()
  const submission = { version: accepted.version, status: 'COE_SUBMITTED', submittedAt: '2026-12-01', receipt: 'A-1' }
  const rejected = await request(m, 'PUT', path + '/status', submission, 400)
  assert.equal(rejected.message, '还有 8 份必交材料未确认，请先确认或填写原因')
  assert.equal((await read()).submittedAt, null)
  for (const token of [reader, sales.token, view])
    await request(token, 'PUT', path + '/status', { ...submission, reason: '补交' }, 403)
  await request(cross, 'PUT', path + '/status', submission, 404)
  const advances = await Promise.all([1, 2].map(() => app.inject({
    method: 'PUT', url: '/api/' + path + '/status', headers: { authorization: 'Bearer ' + m },
    payload: { ...submission, reason: '原件后补' },
  })))
  assert.deepEqual(advances.map(r => r.statusCode).sort(), [200, 409])
  checks += 2
  const submitted = await read()
  assert.equal(submitted.version, accepted.version + 1)
  assert.equal(submitted.receipt, 'A-1')
  assert.equal(submitted.events[0].reason, '原件后补')
  assert.ok(submitted.events[0].fields.includes('submittedAt'))
  assert.equal(submitted.status, 'COE_SUBMITTED')
  await session(key, 404)
  await move('COE_ISSUED', 400)
  await move('COE_DENIED', 400)
  await move('COE_DENIED', 200, 'reason')
  const copy = await act('reapply', { termId: next }), copyPath = list + '/' + copy.id
  await move('COE_SUBMITTED', 409, 'active reapplication')
  await act('reapply', { termId: next }, 409)
  const reapplied = await request(m, 'GET', copyPath)
  assert.equal(reapplied.status, 'APPLIED')
  assert.equal(reapplied.reappliedFromId, id)
  assert.equal(reapplied.sponsorName, 'Secret')
  assert.equal(reapplied.docs[0].files[0].url, f.url)
  assert.equal(reapplied.docs.find((d: any) => d.category === 'FINANCIAL').count, 0)
  const copyKey = (await request(m, 'POST', copyPath + '/link', { version: 0 })).url.split('#t=')[1]
  await request(m, 'POST', copyPath + '/status', { version: 1, status: 'WITHDRAWN', reason: 'cancel' })
  await session(copyKey, 404)
  await db.applicant.update({ where: { id: copy.id }, data: { closedAt: new Date('2025-12-01') } })
  await db.customer.update({ where: { id: customerId }, data: { studentId: pupil.id } })
  await move('COE_SUBMITTED', 409, 'already signed')
  await act('reapply', { termId: next }, 409)
  await db.customer.update({ where: { id: customerId }, data: { studentId: null } })
  const unrelated = await request(m, 'POST', list, { customerId, termId: next })
  await move('COE_SUBMITTED', 409, 'other application')
  await act('reapply', { termId: next }, 409)
  await request(m, 'DELETE', list + '/' + unrelated.id + '?version=0')
  await move('COE_SUBMITTED', 400)
  await move('COE_SUBMITTED', 200, 'review')
  await update({ issuedAt: '2026-12-15', expectedAt: '2027-01-05', pickup: true })
  await act('status', { status: 'COE_ISSUED', expiresAt: null })
  assert.equal((await read()).expiresAt.slice(0, 10), '2027-03-15')
  await update({ expiresAt: '2027-02-01' })
  const seed = { campusId, termId, ownerId: manager.id, nationality: 'JP' }
  for (const [status, coeResult] of [['COE_SUBMITTED', null], ['WITHDRAWN', 'WITHDRAWN'], ['COE_DENIED', 'DENIED']])
    await db.applicant.create({ data: { ...seed, name: status!, status: status!, coeResult, closedFrom: coeResult ? 'COE_SUBMITTED' : null, closedAt: coeResult ? new Date() : null } })
  await request(m, 'POST', list, { termId, name: 'Next', nationality: 'JP' })
  const now = new Date('2027-01-01T15:01:00Z')
  RULES.intakeEnabled = false
  await runIntake(now)
  assert.equal(await db.intakeReminder.count(), 0)
  RULES.intakeEnabled = true
  await runIntake(now)
  await runIntake(now)
  assert.deepEqual((await db.intakeReminder.findMany()).map(r => r.kind).sort(), ['DOCS', 'EXPIRY', 'PICKUP', 'RETENTION', 'TUITION'])
  assert.equal(await db.notification.count({ where: { userId: manager.id } }), 5)
  await request(m, 'POST', copyPath + '/docs', { version: 2, action: 'PURGE' })
  await download(m, f.url, 200)
  const pendingKey = 'intake.unlink.' + f.url
  await db.$transaction(tx => queueRemoval(tx, f.url))
  const before = await db.setting.findUniqueOrThrow({ where: { key: pendingKey } })
  // 在清理读到旧队列项之后、删除之前，模拟另一个事务重新入队。
  const remove = db.setting.deleteMany
  db.setting.deleteMany = (async (args: any) => {
    if (args.where.key === pendingKey) await db.$transaction(tx => queueRemoval(tx, f.url))
    return remove(args)
  }) as typeof remove
  try { await cleanup() } finally { db.setting.deleteMany = remove }
  const after = await db.setting.findUniqueOrThrow({ where: { key: pendingKey } })
  assert.notEqual(after.value, before.value)
  assert.ok(after.value.startsWith(f.url + '|'))
  await cleanup()
  assert.equal(await db.setting.findUnique({ where: { key: pendingKey } }), null)
  assert.ok(existsSync(uploadPath(f.url)))
  await act('docs', { action: 'DELETE_FILE', docId: doc, url: f.url })
  assert.ok(!existsSync(uploadPath(f.url)))
  assert.equal((await read()).sponsorName, 'Secret')
  assert.ok((await read()).events.some((e: any) => e.action === 'DELETE_FILE'))
  await move('VISA_APPLIED', 400)
  await update({ visaAppliedAt: '2026-12-16' })
  await move('VISA_APPLIED')
  await move('VISA_ISSUED', 400)
  await update({ visaIssuedAt: '2026-12-17' })
  await move('VISA_ISSUED')
  await move('ARRIVED', 400)
  await update({ arrivedAt: '2027-01-05', birthday: '2007-01-02', graduatedAt: '2026-06-01' })
  await move('ARRIVED')
  await move('WITHDRAWN', 200, 'after arrival')
  const withdrawn = (await request(m, 'GET', 'intake/stats?termId=' + termId))[0]
  assert.deepEqual([withdrawn.arrived, withdrawn.enrolled, withdrawn.fillRate, withdrawn.withdrawn, withdrawn.issued, withdrawn.denied], [0, 0, 0, 2, 1, 1])
  await move('ARRIVED', 200, 'resume')
  assert.equal((await request(m, 'GET', 'intake/stats?termId=' + termId))[0].arrived, 1)
  RULES.residenceEnabled = true
  EDU.profileFields.address = { required: true }
  await act('enroll', {}, 400)
  const payload = { version: (await read()).version, student: { address: 'Tokyo' }, cardLast4: '1234', expiresAt: '2028-01-01' }
  const time = await import('../server/src/lib/time.ts')
  const previousZone = time.DEFAULT_TZ
  time.setBusinessTimezone('America/New_York')
  const results = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url: '/api/' + path + '/enroll', headers: { authorization: 'Bearer ' + m }, payload })))
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 409])
  checks += 2
  const studentId = (await read()).studentId
  const enrolled = await db.student.findUniqueOrThrow({ where: { id: studentId } })
  assert.equal(time.fmtZoned(enrolled.arrivedAt!, 'YYYY-MM-DD'), '2027-01-05')
  assert.equal(time.fmtZoned(enrolled.birthday!, 'YYYY-MM-DD'), '2007-01-02')
  assert.equal(time.fmtZoned(enrolled.graduatedAt!, 'YYYY-MM-DD'), '2026-06-01')
  time.setBusinessTimezone(previousZone)
  assert.equal(await db.student.count(), 2)
  assert.equal(await db.residenceLog.count({ where: { studentId } }), 1)
  assert.equal((await db.residenceInfo.findUniqueOrThrow({ where: { studentId } })).status, '留学')
  const signed = await db.customer.findUniqueOrThrow({ where: { id: customerId } })
  assert.equal(signed.status, 'SIGNED')
  assert.equal(signed.studentId, studentId)
  const stats = 'intake/stats?termId=' + termId, summary = (await request(m, 'GET', stats))[0]
  assert.equal(summary.pending, 1)
  assert.equal(summary.takenBack, 1)
  assert.equal(summary.denialRate, 50)
  assert.equal(summary.fillRate, 25)
  assert.equal(summary.enrolled, 1)
  for (const group of ['nationality', 'organization'])
    assert.equal((await request(m, 'GET', stats + '&group=' + group)).length, 2)
  for (const kind of ['list', 'stats']) {
    const r = await app.inject({ url: `/api/intake/export?kind=${kind}&termId=${termId}`, headers: { authorization: 'Bearer ' + m } })
    assert.equal(r.statusCode, 200)
    checks++
    const wb = new (require('exceljs').Workbook)()
    await wb.xlsx.load(r.rawPayload)
    const sheet = wb.worksheets[0], text = JSON.stringify(sheet.getSheetValues())
    assert.doesNotMatch(text, /87654321|12345678|Secret|存款|年收入/)
    if (kind === 'list') {
      assert.match(text, /氏名/)
      assert.ok(text.includes("'=1+2"))
      assert.ok(sheet.getColumn(10).values.includes(80))
    }
    else
      assert.match(text, /不交付率 =/)
  }
  assert.equal(await db.operationLog.count({ where: { action: 'export', entity: 'Applicant' } }), 2)
  const invalid = await request(m, 'POST', list, { termId, name: 'Test', education: 'invalid' }, 400)
  assert.equal(invalid.message, '最终学历：请从列表中选择')
  const { fmtZoned } = await import('../server/src/lib/time.ts')
  const today = Date.parse(fmtZoned(new Date(), 'YYYY-MM-DD', 'Asia/Tokyo'))
  const day = (n: number) => new Date(today + n * 86400000)
  const batch = await db.intakeTerm.create({ data: {
    ...term, name: 'Test dates', docsDue: day(12), submissionDue: day(20), startsAt: day(90),
  } })
  const fixtures = [
    { status: 'VISA_APPLIED', expiresAt: day(-3) },
    { status: 'VISA_ISSUED', expectedAt: day(5), expiresAt: day(1) },
    { status: 'COE_ISSUED', tuitionAt: day(7), expiresAt: day(14) },
    { status: 'VISA_ISSUED', expiresAt: day(8) },
    { status: 'SCREENING' }, { status: 'ACCEPTED' },
    { status: 'COE_SUBMITTED', submittedAt: day(-10) },
    { status: 'ENROLLED' }, { status: 'REJECTED' },
  ]
  for (const row of fixtures) {
    await db.applicant.create({ data: {
      ...seed, termId: batch.id, ...row, name: row.status,
      ...(row.status === 'SCREENING' && { docs: { create: [
        { name: 'A', category: 'OTHER', required: true, translation: false },
        { name: 'B', category: 'OTHER', required: true, translation: false, status: 'NOT_NEEDED' },
      ] } }),
    } })
  }
  const endpoint = list + '?termId=' + batch.id
  const pages = await Promise.all([1, 2, 3, 4].map(page => request(m, 'GET', endpoint + '&pageSize=2&page=' + page)))
  const ordered = pages.flatMap(p => p.items)
  assert.deepEqual(ordered.map(r => r.overdueDays), [3, -5, -7, -8, -12, -20, null])
  assert.deepEqual(ordered.map(r => r.dueKind), ['expiresAt', 'expectedAt', 'tuitionAt', 'expiresAt', 'docsDue', 'submissionDue', null])
  assert.equal(ordered[6].waitingDays, 10)
  assert.equal(ordered[4].missingRequired, 1)
  assert.equal(ordered[5].nextStatus, 'COE_SUBMITTED')
  assert.deepEqual(pages[0].phaseCounts, { prepare: 1, coe: 3, arrival: 3, finished: 2, active: 7, all: 9 })
  assert.deepEqual((await request(m, 'GET', endpoint + '&todo=true')).items.map((r: any) => r.overdueDays), [3, -5, -7, -12])
  assert.equal((await request(m, 'GET', endpoint + '&phase=finished')).total, 2)
  assert.equal((await request(m, 'GET', endpoint + '&status=REJECTED')).total, 1)
  assert.equal((await request(sales.token, 'GET', endpoint + '&phase=all')).phaseCounts.all, 0)
  await db.applicant.update({ where: { id: ordered[1].id }, data: { expectedAt: day(14) } })
  const urgent = (await request(m, 'GET', endpoint + '&todo=true')).items.find((r: any) => r.id === ordered[1].id)
  assert.equal(urgent.overdueDays, -14)
  assert.equal(urgent.coeDue, day(1).toISOString())
  const filteredExport = await app.inject({ url: '/api/intake/export?kind=list&filtered=1&todo=true&pageSize=1&termId=' + batch.id, headers: { authorization: 'Bearer ' + m } })
  assert.equal(filteredExport.statusCode, 200)
  const filteredBook = new (require('exceljs').Workbook)()
  await filteredBook.xlsx.load(filteredExport.rawPayload)
  assert.equal(filteredBook.worksheets[0].rowCount, 5)
  const check = await request(m, 'POST', list, { termId, name: 'Checklist' })
  const testPath = `${list}/${check.id}`
  const original = await request(m, 'GET', testPath)
  const docIds = original.docs.slice(0, 2).map((d: any) => d.id)
  const batchConfirm = { version: 0, action: 'BATCH_CONFIRM', docIds }
  await request(view, 'POST', testPath + '/docs', batchConfirm, 403)
  await request(m, 'POST', testPath + '/docs', { ...batchConfirm, docIds: [...docIds, financial] }, 404)
  assert.equal((await request(m, 'GET', testPath)).docs[0].status, 'MISSING')
  await request(m, 'POST', testPath + '/docs', batchConfirm)
  const template = await request(m, 'POST', 'intake/templates', {
    name: 'Checklist', countries: ['XX'], items: [
      { name: original.docs[0].name, category: 'OTHER', required: false, translation: true },
      { name: 'Additional', category: 'OTHER', required: false, translation: false },
    ],
  })
  await request(m, 'POST', testPath + '/docs', { version: 1, action: 'APPLY_TEMPLATE', templateId: template.id })
  const savedTemplate = (await request(m, 'GET', 'intake/templates')).find((t: any) => t.id === template.id)
  await request(m, 'POST', 'intake/templates', { ...savedTemplate, name: 'Updated' })
  await request(m, 'POST', 'intake/templates', savedTemplate, 409)
  const concurrent = await Promise.all(['One', 'Two'].map(name => app.inject({ method: 'POST', url: '/api/intake/templates',
    headers: { authorization: 'Bearer ' + m }, payload: { name, countries: ['YY'], items: savedTemplate.items } })))
  assert.deepEqual(concurrent.map(r => r.statusCode).sort(), [200, 400])
  const applied = await request(m, 'GET', testPath)
  assert.equal(applied.docs.length, original.docs.length + 1)
  const progress = (await request(m, 'GET', list + '?termId=' + termId + '&q=Checklist')).items.find((r: any) => r.id === check.id)
  assert.equal(progress.requiredTotal, progress.docTotal - 1)
  assert.ok(applied.docs.slice(0, 2).every((d: any) => d.status === 'CONFIRMED'))
  const change = { version: 2, termId: next, reason: '延期' }
  await request(m, 'PUT', testPath + '/term', { ...change, termId: 999999 }, 404)
  await request(m, 'PUT', testPath + '/term', change)
  const moved = await request(m, 'GET', testPath)
  assert.equal(moved.termId, next)
  assert.equal(moved.version, 3)
  assert.equal(moved.events[0].reason, '延期')
  const standalone = await request(m, 'POST', list, { termId, name: 'No CRM' })
  const spare = (await request(m, 'POST', 'intake/terms', { ...term, name: 'Typo' })).id
  const oldTerm = (await request(m, 'GET', 'intake/terms')).find((t: any) => t.id === spare)
  const currentTerm = await request(m, 'POST', 'intake/terms', { ...term, id: spare, name: 'Typo', updatedAt: oldTerm.updatedAt, status: 'CLOSED' })
  await request(m, 'POST', 'intake/terms', { ...term, id: spare, name: 'Typo', updatedAt: oldTerm.updatedAt, capacity: 10 }, 409)
  await request(m, 'POST', 'intake/terms', { ...term, id: spare, name: 'Typo', updatedAt: currentTerm.updatedAt, status: 'CLOSED', capacity: 10 })
  await request(m, 'POST', list, { termId: spare, name: 'Closed' }, 404)
  await request(m, 'PUT', testPath + '/term', { version: moved.version, termId: spare, reason: 'Closed' }, 404)
  assert.equal((await request(m, 'GET', testPath)).version, moved.version)
  await request(reader, 'DELETE', 'intake/terms/' + spare, undefined, 403)
  await request(m, 'DELETE', 'intake/terms/' + termId, undefined, 409)
  await request(m, 'DELETE', 'intake/terms/' + spare)
  assert.ok(!(await request(m, 'GET', 'intake/terms')).some((t: any) => t.id === spare))
  const standalonePath = list + '/' + standalone.id
  await request(m, 'POST', standalonePath + '/status', { version: 0, status: 'WITHDRAWN', reason: 'cancel' })
  const child = await request(m, 'POST', standalonePath + '/reapply', { version: 1, termId: next })
  await request(m, 'POST', standalonePath + '/status', { version: 2, status: 'APPLIED', reason: 'retry' }, 409)
  const childStatus = list + '/' + child.id + '/status'
  await request(m, 'POST', childStatus, { version: 0, status: 'WITHDRAWN', reason: 'cancel' })
  await request(m, 'POST', standalonePath + '/status', { version: 2, status: 'APPLIED', reason: 'retry' })
  await request(m, 'POST', childStatus, { version: 1, status: 'APPLIED', reason: 'retry' }, 409)
  await db.applicant.update({ where: { id: child.id }, data: { status: 'ARRIVED', closedAt: null, arrivedAt: day(0) } })
  await request(m, 'POST', list + '/' + child.id + '/enroll', { version: 1, student: { address: 'Tokyo' } }, 409)
  const race = await db.customer.create({ data: { campusId, name: 'Race', ownerId: manager.id } })
  const competing = await Promise.all([
    { url: '/api/students', payload: { campusId, name: 'Direct', address: 'Tokyo', customerId: race.id } },
    { url: '/api/' + list, payload: { termId, customerId: race.id } },
  ].map(opts => app.inject({ ...opts, method: 'POST', headers: { authorization: 'Bearer ' + m } })))
  assert.deepEqual(competing.map(r => r.statusCode).sort(), [200, 409])
  const winner = await db.customer.findUniqueOrThrow({ where: { id: race.id } })
  assert.equal(await db.applicant.count({ where: { customerId: race.id } }), winner.studentId ? 0 : 1)
  checks += 2
  for (let i = 0; i < 30; i++)
    await session('bad', 404, '192.0.2.2')
  await session('bad', 429, '192.0.2.2')
  console.log(`PASS: ${checks} intake HTTP checks`)
}
finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  assert.equal(dirname(realpathSync(dir)), realpathSync(tmpdir()))
  assert.match(basename(dir), /^xh-intake-[a-zA-Z0-9]+$/)
  rmSync(dir, { recursive: true, force: true })
}
