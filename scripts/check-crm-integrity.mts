/** node --import tsx scripts/check-crm-integrity.mts；只使用新建的临时 SQLite。 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import ExcelJS from 'exceljs'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/)
const dir = mkdtempSync(join(tmpdir(), 'xh-crm-integrity-'))
const file = join(dir, 'test.db')
Object.assign(process.env, { DATA_DIR: dir, DATABASE_URL: 'file:' + file.replaceAll('\\', '/'), JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'no-web'), PRISMA_HIDE_UPDATE_MESSAGE: '1' })
const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema', '--script'], {
  cwd: server, encoding: 'utf8', windowsHide: true,
})
const sqlite = new (require('better-sqlite3'))(file)
try { sqlite.exec(sql) } finally { sqlite.close() }
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const { RULES } = await import('../server/src/dict.ts')
const { EDU, examTypeSchema } = await import('../server/src/lib/educonfig.ts')
const app = await buildApp({ jobs: false })
let checks = 0
async function send(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const res = await app.inject({ method, url: '/api/' + path, payload, headers: { authorization: 'Bearer ' + token } })
  assert.equal(res.statusCode, expected, `${method} ${path}: ${res.body.slice(0, 180)}`)
  checks++
  return res.json()
}

// 运行页面实际的打开、刷新和保存函数，网络层模拟旧版本冲突。
async function checkEditors() {
  const ts = require('typescript'), vue = require('vue')
  const noop = () => ({}), time = { today: () => '2027-01-01', fmtDate: String, toApi: String }
  let current: any = { id: 1, updatedAt: 'a', intentLevel: 'C', status: 'ENROLLED' }
  let sent: any, reject = true
  const api = { get: async () => ({ ...current }), post: async (path: string, body: any) => {
    sent = { path, ...body }
    if (reject) throw Object.assign(Error('409'), { response: { status: 409 } })
    current = { ...current, ...body, updatedAt: 'c' }
    return current
  } }
  function page(module: string, file: string, expose: string) {
    const mocks: Record<string, any> = {
      vue: { ...vue, watch: noop }, 'vue-router': { useRoute: () => ({ query: {}, params: { id: 1 } }), useRouter: noop },
      'vue-i18n': { useI18n: () => ({ t: String }) }, 'element-plus': { ElMessage: { success: noop } },
      '@/api/http': { api }, '@/utils/time': time, '@/stores/auth': { useAuth: noop }, '@/stores/dict': { useDict: noop },
      '@/utils/format': { useIsMobile: noop, useDialogWidth: noop }, '@/utils/edu': { useEdu: noop },
    }
    function run(name: string, extra = '') {
      const source = readFileSync(join(server, '../web/src/modules', module, name), 'utf8')
      const code = name.endsWith('.vue') ? require('@vue/compiler-sfc').parse(source).descriptor.scriptSetup.content : source
      const js = ts.transpileModule(code + extra, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
      const result: any = {}
      new Function('require', 'exports', 'defineProps', 'defineModel', 'defineEmits', js)(
        (key: string) => mocks[key] ?? {}, result, () => ({ customerId: 1 }), () => vue.ref(true), () => noop)
      return result
    }
    mocks['../api'] = run('api.ts')
    return run(file, `\nexport { ${expose} }`)
  }
  const drawer = page('crm', 'components/CustomerDrawer.vue', 'fu,load,submitFollow,c,followChanged')
  await drawer.load()
  drawer.fu.content = 'Draft'
  current.updatedAt = 'b'
  await drawer.load()
  assert.deepEqual([drawer.fu.updatedAt, drawer.fu.content], ['b', 'Draft'])
  assert.equal(drawer.followChanged.value, false)
  current = { ...current, updatedAt: 'b2', intentLevel: 'B', nextFollowAt: '2027-01-02T00:00:00Z' }
  await drawer.submitFollow()
  assert.deepEqual([sent.path, sent.updatedAt, drawer.fu.content], ['/crm/customers/1/follow-ups', 'b', 'Draft'])
  assert.deepEqual([drawer.fu.updatedAt, drawer.fu.intentLevel, drawer.c.value.intentLevel, drawer.c.value.nextFollowAt], ['b2', 'C', 'B', current.nextFollowAt])
  assert.equal(drawer.followChanged.value, true)
  reject = false
  await drawer.submitFollow()
  assert.equal(sent.updatedAt, 'b2')
  assert.equal(drawer.followChanged.value, false)
  assert.deepEqual([drawer.fu.updatedAt, drawer.fu.content], ['c', ''])
  const detail = page('students', 'views/StudentDetail.vue', 's,st,statusDlg,openStatus,saveStatus')
  detail.s.value = { ...current }
  detail.openStatus()
  detail.st.status = 'SUSPENDED'
  detail.s.value.updatedAt = 'd'
  reject = true
  await assert.rejects(detail.saveStatus(), /409/)
  assert.deepEqual([sent.path, sent.updatedAt, detail.st.status, detail.statusDlg.value], ['/students/1/status', 'c', 'SUSPENDED', true])
  detail.s.value = { ...current, id: 2 }
  sent = null
  await detail.saveStatus()
  assert.equal(sent, null)
}
try {
  await checkEditors()
  const { id: campusId } = await db.campus.create({ data: { code: 'A', name: 'A' } })
  const { id: west } = await db.campus.create({ data: { code: 'B', name: 'B' } })
  await db.campus.create({ data: { code: 'C', name: 'C' } })
  async function staff(name: string, codes: string[]) {
    const role = await db.role.create({ data: { name, dataScope: 'CAMPUS', permissions: { create: codes.map(code => ({ code })) } } })
    const u = await db.user.create({ data: { name, staffNo: name, campusId, identity: 'TEACHER', passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
    return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
  }
  const admin = await staff('Admin', ['*'])
  const sales = await staff('Sales', ['student.enroll', 'student.view', 'crm.customer.view', 'crm.pool', 'crm.report', 'daily.write'])
  await db.userCampus.create({ data: { userId: sales.id, campusId: west } })
  assert.deepEqual((await send(sales.token, 'GET', 'crm/stats/campuses')).map((c: { id: number }) => c.id), [campusId, west])
  EDU.profileFields = {}
  EDU.examTypes.push(examTypeSchema.parse({ code: 'B2', name: 'B2', subjects: [{ key: 'math', name: 'Math', max: 100 }] }))
  const profile = { name: 'Student', campusId }
  const lead = await send(sales.token, 'POST', 'crm/customers', { name: 'Lead', campusId })
  const customer = 'crm/customers/' + lead.id
  await send(sales.token, 'POST', 'students', { ...profile, customerId: lead.id, salesId: admin.id }, 403)
  assert.equal(await db.student.count(), 0)
  const created = await send(sales.token, 'POST', 'students', { ...profile, customerId: lead.id })
  assert(created.initialPassword && created.updatedAt)
  await send(sales.token, 'PUT', customer, { updatedAt: lead.updatedAt, status: 'NEW' }, 409)
  await send(sales.token, 'DELETE', customer, undefined, 409)
  const opened = await send(sales.token, 'GET', customer)
  const reminder = '2030-06-01T01:00:00.000Z'
  const follow = await send(sales.token, 'POST', customer + '/follow-ups', { method: 'phone', content: 'Call', updatedAt: opened.updatedAt, intentLevel: 'A', nextFollowAt: reminder })
  assert.ok(follow.updatedAt && follow.updatedAt !== opened.updatedAt)
  await send(admin.token, 'POST', customer + '/follow-ups', { method: 'phone', content: 'Stale', updatedAt: opened.updatedAt, intentLevel: 'C', nextFollowAt: null }, 409)
  const fresh = await send(sales.token, 'GET', customer)
  assert.deepEqual([fresh.updatedAt, fresh.intentLevel, fresh.nextFollowAt, fresh.followCount], [follow.updatedAt, 'A', reminder, 1])
  const later = await send(sales.token, 'POST', customer + '/follow-ups', { method: 'phone', content: 'Later', updatedAt: follow.updatedAt })
  await send(sales.token, 'DELETE', 'crm/follow-ups/' + follow.id)
  assert.equal((await send(sales.token, 'GET', customer)).lastFollowAt, later.createdAt)
  assert.equal((await send(sales.token, 'GET', customer)).status, 'SIGNED')
  assert.equal((await send(sales.token, 'POST', 'crm/customers/release', { ids: [lead.id] })).count, 0)
  await db.customer.update({ where: { id: lead.id }, data: { ownerId: null } })
  assert.equal((await send(sales.token, 'GET', 'crm/customers?scope=pool')).total, 0)
  await send(sales.token, 'POST', customer + '/claim', undefined, 403)
  await send(sales.token, 'GET', customer, undefined, 403)
  await send(sales.token, 'DELETE', 'crm/follow-ups/' + later.id, undefined, 403)
  const { recycleIdleCustomers } = await import('../server/src/modules/crm/jobs.ts')
  RULES.customerRecycleEnabled = true
  RULES.customerRecycleDays = 7
  const old = new Date(Date.now() - 10 * 86400000)
  await db.customer.create({ data: { campusId, name: 'Idle', ownerId: sales.id, createdAt: old, assignedAt: old } })
  assert.equal(await recycleIdleCustomers(), 1)
  assert.equal(await recycleIdleCustomers(), 0)
  RULES.customerRecycleEnabled = false

  const phone = '（０９０） １２３４－５６ 78'
  const applicantLead = await send(sales.token, 'POST', 'crm/customers', { campusId, name: 'Applicant', phone })
  const edit = 'crm/customers/' + applicantLead.id
  const dup = 'crm/customers/check-duplicate?phone=' + encodeURIComponent('+81 90-1234-5678')
  await db.customer.createMany({ data: Array.from({ length: 101 }, () => ({ campusId, name: 'Other', phone: '080-1111-5678' })) })
  const matches = await send(sales.token, 'GET', dup)
  assert.deepEqual(matches.map(c => [c.id, c.phone, c.matched]), [[applicantLead.id, phone, ['phone']]])
  assert.deepEqual(await send(sales.token, 'GET', dup + '&excludeId=' + applicantLead.id), [])
  await db.customer.update({ where: { id: applicantLead.id }, data: { email: 'lead@example.org', qq: 'qq-unique' } })
  for (const path of ['crm/customers', 'operations/pipeline']) {
    for (const q of ['09012345678', '+81 90-1234-5678', 'lead@example.org', 'qq-unique']) {
      assert.deepEqual((await send(sales.token, 'GET', path + '?q=' + encodeURIComponent(q))).items.map(c => c.id), [applicantLead.id])
    }
  }
  const intake = await db.intakeTerm.create({ data: { campusId, name: 'Spring', startsAt: new Date(), docsDue: new Date(), submissionDue: new Date(), capacity: 1 } })
  const applicant = await db.applicant.create({ data: { campusId, termId: intake.id, customerId: applicantLead.id, ownerId: sales.id, name: 'Applicant' } })
  const current = await send(sales.token, 'PUT', edit, { campusId, name: 'Edited' })
  await send(sales.token, 'PUT', edit, { campusId: west, updatedAt: current.updatedAt, name: 'Blocked' }, 409)
  assert.equal((await send(sales.token, 'GET', edit)).name, 'Edited')
  await db.applicant.update({ where: { id: applicant.id }, data: { deletedAt: new Date() } })
  assert.equal((await send(sales.token, 'PUT', edit, { campusId: west, updatedAt: current.updatedAt })).campusId, west)

  const studentId = created.id, path = 'students/' + studentId
  const exam = { examType: 'B2', examDate: '2026-01-01', score: 85 }
  const saved = await send(sales.token, 'PUT', path, { ...profile, updatedAt: created.updatedAt,
    exams: [{ ...exam, scores: { math: 85 } }], admissions: [{ university: 'University' }] })
  await send(sales.token, 'PUT', path, { ...profile, updatedAt: created.updatedAt, phone: '123' }, 409)
  assert.equal(await db.studentAdmission.count({ where: { studentId } }), 1)
  const score = async () => (await db.studentExam.findFirstOrThrow({ where: { studentId } })).score
  assert.equal(await score(), 85)
  const partial = await send(sales.token, 'PUT', path, { ...profile, updatedAt: saved.updatedAt, phone })
  assert.equal(await score(), 85)
  assert.equal(await db.studentAdmission.count({ where: { studentId } }), 1)
  await send(sales.token, 'PUT', path, { ...profile, updatedAt: partial.updatedAt, exams: [{ ...exam, scores: {} }], admissions: [] })
  assert.equal(await db.studentAdmission.count({ where: { studentId } }), 0)
  assert.equal(await score(), null)
  await send(sales.token, 'PUT', path, { ...profile, exams: [{ ...exam, scores: null }] })
  assert.equal(await score(), 85)

  const status = path + '/status', leftAt = '2026-10-01T00:00:00.000Z'
  const { updatedAt } = await send(admin.token, 'GET', path)
  const graduated = await send(admin.token, 'POST', status, { status: 'GRADUATED', leftAt, updatedAt })
  assert.ok(graduated.updatedAt && graduated.updatedAt !== updatedAt)
  await send(admin.token, 'POST', status, { status: 'SUSPENDED', updatedAt }, 409)
  const after = await send(admin.token, 'GET', path)
  assert.deepEqual([after.status, after.leftAt, after.updatedAt], ['GRADUATED', leftAt, graduated.updatedAt])
  await send(admin.token, 'POST', status, { status: 'SUSPENDED', updatedAt: graduated.updatedAt })
  await send(admin.token, 'POST', status, { status: 'ENROLLED' })

  const { todayStr } = await import('../server/src/modules/crm/util.ts')
  // 日报默认月份和本月对比都以请求当天为准，检查期间不能跨日。
  mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const day = todayStr()
  const daily = (works: string, updatedAt: string | null, expected = 200) => send(sales.token, 'PUT', 'crm/daily', { reportDate: day, works, updatedAt }, expected)
  const report = await daily('One', null)
  await daily('Duplicate', null, 409)
  const revised = await daily('Two', report.updatedAt)
  await daily('Stale', report.updatedAt, 409)
  const yesterday = new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10)
  const missingOn = (date: string) => 'crm/daily?missing=1&from=' + date + '&to=' + date
  assert.equal((await send(admin.token, 'GET', missingOn(day))).missing, 0)
  assert.deepEqual((await send(admin.token, 'GET', missingOn(yesterday))).people.map(u => u.id), [sales.id])
  assert.equal((await send(admin.token, 'GET', missingOn(yesterday) + '&campusId=' + west)).total, 0)
  const read = `crm/daily/${report.id}/read`
  await send(admin.token, 'POST', read, { updatedAt: report.updatedAt }, 409)
  assert.equal((await send(admin.token, 'GET', 'crm/daily?unread=1')).total, 1)
  await send(admin.token, 'POST', read, { updatedAt: revised.updatedAt })
  await send(admin.token, 'POST', read, { updatedAt: revised.updatedAt })
  assert.equal((await send(admin.token, 'GET', 'crm/daily')).items[0].updatedAt, revised.updatedAt)
  assert.equal((await send(admin.token, 'GET', 'crm/daily?unread=1')).total, 0)
  mock.timers.reset()

  RULES.academicEnabled = true
  const { id: termId } = await db.academicTerm.create({ data: { campusId, name: 'Term', status: 'ACTIVE', startDate: new Date(), endDate: new Date(Date.now() + 86400000) } })
  const { id: courseId } = await db.academicCourse.create({ data: { campusId, code: 'M', name: 'Math', credits: 2, category: '必修' } })
  const { id: classGroupId } = await db.classGroup.create({ data: { campusId, name: 'Math', teacherId: admin.id } })
  const { id: sectionId } = await db.academicSection.create({ data: { termId, courseId, classGroupId } })
  const key = { studentId, termId, sectionId }
  const registration = await db.courseRegistration.create({ data: { ...key, status: 'APPLIED' } })
  async function blocked() {
    await send(admin.token, 'DELETE', path, undefined, 409)
    await send(admin.token, 'PUT', path, { ...profile, campusId: west }, 409)
    assert.equal(await db.student.count({ where: { id: studentId, campusId, deletedAt: null } }), 1)
  }
  for (const status of ['APPLIED', 'WAITLIST', 'CONFIRMED']) {
    await db.courseRegistration.update({ where: { id: registration.id }, data: { status } })
    await blocked()
  }
  const grade = await db.courseGrade.create({ data: { ...key, courseId, credits: 2 } })
  const target = `?kind=grades&id=${sectionId}`
  const headers = { authorization: 'Bearer ' + admin.token }
  const book = new ExcelJS.Workbook()
  await book.xlsx.load((await app.inject({ method: 'GET', url: '/api/batch/template' + target, headers })).rawPayload)
  const sheet = book.worksheets[0]
  sheet.getCell('C2').value = 0
  for (let i = 0; i < 200; i++) sheet.addRow(['S' + i, 'Blank'])
  async function upload(expected: number, query = target, bytes = null as Buffer | null) {
    const b = randomUUID()
    const res = await app.inject({ method: 'POST', url: '/api/batch/excel' + query,
      headers: { ...headers, 'content-type': `multipart/form-data; boundary=${b}` },
      payload: Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="grades.xlsx"\r\nContent-Type: application/octet-stream\r\n\r\n`),
        bytes ?? Buffer.from(await book.xlsx.writeBuffer()), Buffer.from(`\r\n--${b}--\r\n`)]) })
    assert.equal(res.statusCode, expected, res.body.slice(0, 180))
    return res.json()
  }
  const contacts = new ExcelJS.Workbook()
  const people = contacts.addWorksheet('customers')
  people.addRow(['name', 'phone', 'wechat', 'email', 'note'])
  people.addRow(['A', '+81 90-1234-5678'])
  const importTo = '?kind=customers&id='
  assert.equal((await upload(200, importTo + west, Buffer.from(await contacts.xlsx.writeBuffer()))).lines[0].error, 'duplicate')
  people.addRow(['B', phone])
  assert.deepEqual((await upload(200, importTo + campusId, Buffer.from(await contacts.xlsx.writeBuffer()))).lines.map(l => l.error), ['duplicate', 'duplicate'])
  const bytes = Buffer.from(await book.xlsx.writeBuffer())
  const preview = await upload(200, target, bytes)
  assert(preview.token && preview.lines.length === 1 && preview.lines[0].score === 0)
  assert.equal((await upload(200, target + '&confirm=' + preview.token, bytes)).count, 1)
  assert.equal((await db.courseGrade.findUniqueOrThrow({ where: { id: grade.id } })).score, 0)
  for (let i = 3; i <= 202; i++) sheet.getCell('C' + i).value = 1
  await upload(400)
  await db.courseRegistration.update({ where: { id: registration.id }, data: { status: 'DROPPED' } })
  await blocked()
  await db.courseGrade.update({ where: { id: grade.id }, data: { status: 'SUBMITTED' } })
  await blocked()
  await db.courseGrade.update({ where: { id: grade.id }, data: { status: 'CONFIRMED' } })
  await db.courseRegistration.update({ where: { id: registration.id }, data: { status: 'CONFIRMED' } })
  await db.academicTerm.update({ where: { id: termId }, data: { status: 'CLOSED' } })
  await send(admin.token, 'PUT', path, { ...profile, campusId: west })
  const { id: vipPackageId } = await db.vipPackage.create({ data: { studentId, name: 'VIP', totalHours: 10 } })
  const { id: roomId } = await db.room.create({ data: { campusId: west, name: 'Room' } })
  const options = `schedule/vip/options?ids=${vipPackageId}`
  assert.equal((await send(admin.token, 'GET', options)).length, 1)
  RULES.academicEnabled = false
  const account = await db.student.findUniqueOrThrow({ where: { id: studentId } })
  const portal = signToken(app, 'student', studentId, account.portalPasswordHash)
  await send(portal, 'GET', 'auth/me')
  await send(admin.token, 'DELETE', path)
  await send(portal, 'GET', 'auth/me', undefined, 401)
  assert.equal((await send(admin.token, 'GET', options)).length, 0)
  await send(admin.token, 'POST', 'schedule/sessions', { kind: 'VIP', title: 'VIP', campusId: west, vipPackageId, roomId,
    teacherId: admin.id, date: '2099-01-01', startTime: '10:00', endTime: '11:00', hours: 1 }, 404)
  assert.equal((await db.vipPackage.findUniqueOrThrow({ where: { id: vipPackageId } })).pendingHours, 0)
  await send(admin.token, 'POST', path + '/restore')
  assert.equal((await send(admin.token, 'GET', options)).length, 1)
  const period = '?from=2020-03-01&to=2020-03-31'
  const march = new Date('2020-03-15T12:00:00Z'), feb = new Date('2020-02-15T12:00:00Z')
  const base = { campusId, ownerId: sales.id, createdAt: march, updatedAt: march }
  await db.customer.createMany({ data: [
    { ...base, name: 'New' },
    { ...base, name: 'Signed later', status: 'SIGNED', updatedAt: new Date('2020-04-10T12:00:00Z') },
    ...[sales.id, sales.id, admin.id].map(ownerId => ({ ...base, ownerId, name: 'Earlier', createdAt: feb, status: 'SIGNED' })),
  ] })
  mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const comparison = await send(sales.token, 'GET', 'crm/stats/overview')
  assert.equal(comparison.previous.from.slice(8), '01')
  assert(comparison.previous.to < comparison.from)
  assert.equal((await send(sales.token, 'GET', 'crm/stats/overview?from=' + yesterday + '&to=' + yesterday)).previous, null)
  const ranking = await send(sales.token, 'GET', 'crm/stats/ranking' + period)
  const overview = await send(sales.token, 'GET', 'crm/stats/overview' + period)
  const rep = ranking.items.find(r => r.userId === sales.id)
  assert.deepEqual([rep.newCustomers, rep.signed, rep.conversionRate], [2, 2, 50])
  assert.equal(ranking.items.find(r => r.userId === admin.id).conversionRate, null)
  assert.equal(ranking.total.signed, 3)
  assert.equal(ranking.total.conversionRate, 50)
  assert.equal(overview.summary.conversionRate, ranking.total.conversionRate)
  console.log(`PASS: CRM integrity — ${checks} HTTP checks and Excel limits`)
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
