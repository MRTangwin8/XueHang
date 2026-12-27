/** 项目根目录：node --import tsx scripts/check-residence.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { createRequire } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-residence-'))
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
mock.timers.enable({ apis: ['Date'], now: new Date('2026-03-01T12:00:00+09:00') })
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const { RULES } = await import('../server/src/dict.ts')
const app = await buildApp({ jobs: false })
app.addHook('onRequest', async () => { mock.timers.tick(1) })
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
  const { id: campusId } = await db.campus.create({ data: { name: 'East', code: 'E', timezone: 'Asia/Shanghai' } })
  const west = await db.campus.create({ data: { name: 'West', code: 'W' } })

  const manager = await staff('Manager', campusId, ['student.all', 'student.edit', 'residence.manage', 'residence.view', 'attendance.manage', 'schedule.edit'])
  const other = await staff('West', west.id, ['student.all', 'student.edit', 'residence.manage'])
  const teacher = await staff('Teacher', campusId, ['teacher.students'])
  const contract = await staff('Contract', campusId, ['teacher.students'])
  const sales = await staff('Sales', campusId, ['student.view'])
  const a = await db.student.create({ data: { name: 'Alice', studentNo: 'E1', campusId, visaStatus: '留学', salesId: sales.id, mainTeacherId: teacher.id, contractTeacherId: contract.id, enrolledAt: new Date('2025-01-01') } })
  const b = await db.student.create({ data: { name: 'SECRET', studentNo: 'W2', campusId: west.id } })
  const portal = signToken(app, 'student', a.id, null)
  const path = 'residence/students/' + a.id
  const { upgrade } = await import('../server/src/modules/residence/upgrade.ts')
  const edu = await staff('Edu', campusId, ['student.all', 'student.edit', 'attendance.manage'])
  await Promise.all([upgrade(), upgrade()])
  assert.equal(await db.rolePermission.count({ where: { role: { name: 'Edu' }, code: { startsWith: 'residence.' } } }), 2)
  await db.student.update({ where: { id: b.id }, data: { visaStatus: '留学', residence: { create: { status: '定住者' } } } })
  await request(manager.token, 'GET', path, undefined, 403)
  const { saveRules } = await import('../server/src/lib/rules.ts')
  await Promise.all([saveRules({ residenceEnabled: true }), saveRules({ residenceEnabled: true })])
  assert.equal(await db.residenceInfo.count(), 2)
  assert.equal((await db.residenceInfo.findUniqueOrThrow({ where: { studentId: b.id } })).status, '定住者')
  const { studentSchema } = await import('../server/src/modules/students/service.ts')
  for (const n of [100, 101]) assert.equal(studentSchema.shape.nationality.safeParse('国'.repeat(n)).success, n === 100)
  const get = () => request(manager.token, 'GET', path)
  assert.equal((await get()).info.status, '留学')
  assert.ok(await db.setting.findUnique({ where: { key: 'migrated.residence.v1' } }))
  const now = new Date('2026-03-01T04:00:00Z')
  const info = { status: '永住者', cardLast4: 'Ab12', note: 'private', expiresAt: '2026-04-30', passportExpiresAt: '2026-04-30', workPermit: true }
  for (const cardLast4 of ['123', 'XX1234567890', '123!']) await request(manager.token, 'PUT', path, { ...info, cardLast4 }, 400)
  await request(manager.token, 'PUT', path, { ...info, note: 'AB12345678CD' }, 400)
  const prior = (await get()).info.updatedAt
  const profile = () => db.student.findUniqueOrThrow({ where: { id: a.id }, select: { updatedAt: true } })
  const original = await profile()
  const saved = await request(manager.token, 'PUT', path, { ...info, updatedAt: prior })
  assert.deepEqual(await profile(), original)
  await request(manager.token, 'PUT', path, { ...info, workPermit: false, updatedAt: prior }, 409)
  await request(manager.token, 'PUT', path, { ...info, updatedAt: null }, 409)
  assert.equal(saved.updatedAt, (await get()).info.updatedAt)
  assert.equal(JSON.parse((await get()).logs[0].before).status, '留学')
  assert.equal((await request(manager.token, 'GET', 'students/' + a.id)).visaStatus, '永住者')
  assert.ok(!('visaStatus' in await request(sales.token, 'GET', 'students/' + a.id)))
  for (const u of [other, sales, contract]) await request(u.token, 'GET', path, undefined, 404)
  assert.deepEqual(Object.keys((await request(teacher.token, 'GET', path)).info).sort(), ['expiresAt', 'workPermit'])
  await request(teacher.token, 'GET', 'residence/export/month', undefined, 403)
  assert.deepEqual(Object.keys(await request(portal, 'GET', 'residence/portal/me')).sort(), ['expiresAt', 'status', 'workPermit'])
  RULES.residencePortal = false
  await request(portal, 'GET', 'residence/portal/me', undefined, 403)
  RULES.residencePortal = true
  const group = await db.classGroup.create({ data: { name: 'Class', campusId, memberships: { create: { studentId: a.id, startAt: a.enrolledAt } }, students: { create: { studentId: a.id, joinedAt: a.enrolledAt } } } })
  const vip = await db.vipPackage.create({ data: { studentId: a.id, name: 'VIP', totalHours: 10 } })
  async function session(day: string, mark: string | null, minutes = 45, isVip = false, cancel = false) {
    const startAt = new Date(day + 'T01:00:00Z')
    await db.session.create({
      data: {
        campusId, title: day, startAt, endAt: new Date(+startAt + minutes * 60000), kind: isVip ? 'VIP' : 'CLASS', status: cancel ? 'CANCELLED' : 'SCHEDULED',
        ...(isVip ? { vipPackageId: vip.id } : { classGroupId: group.id }), ...(mark ? { attendances: { create: { studentId: a.id, status: mark } } } : {})
      }
    })
  }
  await session('2026-01-02', 'ABSENT')
  await session('2026-02-01', 'PRESENT', 100)
  await session('2026-02-02', 'LEAVE', 20)
  await session('2026-02-03', 'LATE')
  await session('2026-02-04', 'EARLY_LEAVE')
  await session('2026-02-05', null)
  await session('2026-02-06', null, 90, true)
  await session('2026-02-07', 'PRESENT', 90, false, true)
  const list = async () => (await request(manager.token, 'GET', 'residence/students?month=2026-02')).items[0].stats
  for (const q of ['lic', 'E1', 'SECRET', 'W2']) {
    const found = await request(manager.token, 'GET', 'residence/students?month=2026-02&q=' + q)
    assert.deepEqual(found.items.map((s: any) => s.id), ['lic', 'E1'].includes(q) ? [a.id] : [])
  }
  const m = await list()
  assert.deepEqual([m.expected, m.attended, m.leave, m.missing], [6, 4, 1, 1])
  RULES.residenceLeaveCounts = true
  assert.equal((await list()).attended, 5)
  const vipPath = 'service/attendance/sessions/' + (await db.session.findFirstOrThrow({ where: { vipPackageId: vip.id } })).id
  await request(manager.token, 'GET', vipPath, undefined, 404)
  RULES.residenceIncludeVip = true
  assert.equal((await request(manager.token, 'GET', vipPath)).students[0].id, a.id)
  await request(manager.token, 'PUT', vipPath, { records: [{ studentId: b.id, status: 'PRESENT' }] }, 400)
  await request(manager.token, 'PUT', vipPath, { records: [{ studentId: a.id, status: 'PRESENT' }] })
  const withVip = await list()
  assert.deepEqual([withVip.expected, withVip.attended, withVip.missing], [8, 7, 1])
  Object.assign(RULES, { residenceLateRule: 2, residenceIncludeVip: false, residenceLeaveCounts: false })
  assert.equal((await list()).rate, 50)
  const { runResidence } = await import('../server/src/modules/residence/jobs.ts')
  const observer = await staff('Observer', campusId, ['residence.manage'], true)
  await runResidence(now); await runResidence(now)
  assert.equal(await db.residenceReminder.count(), 2)
  assert.equal(await db.notification.count({ where: { studentId: a.id } }), 1)
  assert.equal(await db.notification.count({ where: { userId: teacher.id } }), 1)
  assert.equal(await db.notification.count({ where: { userId: manager.id } }), 2)
  assert.equal(await db.notification.count({ where: { userId: observer.id } }), 0)
  assert.equal(await db.notification.count({ where: { userId: edu.id } }), 2)
  assert.equal(await db.notification.count({ where: { userId: other.id } }), 0)
  assert.equal((await request(portal, 'GET', 'common/notifications')).unread, 1)
  RULES.residencePortal = false
  assert.equal((await request(portal, 'GET', 'common/notifications')).unread, 0)
  RULES.residencePortal = true
  const pending = async () => (await request(manager.token, 'GET', 'service/dashboard')).todos.find((t: {key:string}) => t.key === 'residence')?.count
  assert.equal(await pending(), 1)
  const guidance = (await request(manager.token, 'GET', 'residence/cases')).items[0]
  assert.equal(guidance.currentRate, 50)
  assert.equal(guidance.missing, 1)
  const remote = await db.classGroup.create({data:{campusId:west.id,name:'Private',memberships:{create:{studentId:a.id,startAt:a.enrolledAt}}}})
  const lesson = await db.session.create({data:{campusId:west.id,classGroupId:remote.id,kind:'CLASS',title:'Private lesson',
    startAt:new Date('2026-02-15T01:00Z'),endAt:new Date('2026-02-15T01:45Z')}})
  const missing = await request(manager.token,'GET',`rollcall/students/${a.id}?month=2026-02`)
  assert.equal(missing.length,(await request(manager.token,'GET','residence/cases')).items[0].missing)
  assert.deepEqual(missing.at(-1),{time:'2026-02-15',other:true})
  await db.session.update({where:{id:lesson.id},data:{status:'CANCELLED'}})
  assert.equal((await request(manager.token, 'GET', 'residence/students?month=2026-03&period=previous')).items[0].missing, 1)
  const [todo] = await db.residenceCase.findMany()
  assert.equal(await db.residenceCase.count(), 1)
  assert.equal(todo.rate, 50)
  async function lowSheet(query: string) {
    const res = await app.inject({ url: '/api/residence/export/low?' + query, headers: { authorization: 'Bearer ' + manager.token } })
    assert.equal(res.statusCode, 200)
    const book = new (require('exceljs').Workbook)(); await book.xlsx.load(res.rawPayload)
    return book.worksheets[0]
  }
  const { saveSmtp } = await import('../server/src/lib/mail.ts')
  await saveSmtp({ enabled: true, host: 'smtp.invalid', fromAddress: 'school@example.org', fromName: 'School', port: 465,
    user: '', secure: true, notifyByEmail: false, siteUrl: 'https://school.example.org/' })
  await db.guardianContact.create({ data: { studentId: a.id, name: 'Parent', slot: 1, relation: 'MOTHER', language: 'ja',
    email: 'parent@example.org', low: true, expiry: true, createdById: manager.id } })
  RULES.guardianEnabled = true
  let attempts = 0
  const mail = async () => ++attempts > 2
  await runResidence(now, mail)
  await runResidence(now, mail)
  await runResidence(now, mail)
  assert.ok(todo.heldAt && !todo.releasedAt)
  assert.equal(attempts, 3)
  assert.deepEqual((await db.guardianLink.findMany({ where: { month: { not: null } } })).map(l => l.month), ['expiry:2026-04-30'])
  // 放行接口会立即尝试发送；先关闭发送，再验证定时任务补发且不重复。
  RULES.guardianEnabled = false
  await request(manager.token, 'POST', `rollcall/cases/${todo.id}/release`, { reason: 'verified' })
  RULES.guardianEnabled = true
  await runResidence(now, mail)
  await runResidence(now, mail)
  assert.equal(attempts, 4)
  assert.equal(await db.guardianLink.count({ where: { month: 'low:2026-02', revokedAt: null } }), 1)
  assert.equal(await db.guardianLink.count({ where: { month: { not: null } } }), 2)
  RULES.guardianEnabled = false
  const noSessions = await lowSheet('month=2026-03')
  assert.equal(noSessions.getCell('I2').value, null); assert.match(noSessions.getCell('L2').value, /OPEN/)
  await request(other.token, 'POST', `residence/cases/${todo.id}/close`, { record: 'no' }, 404)
  await request(manager.token, 'POST', `residence/cases/${todo.id}/close`, { record: 'guidance' })
  assert.equal(await pending(), 0)
  assert.equal((await lowSheet('month=2026-03')).rowCount, 1)
  assert.deepEqual((await lowSheet('month=2026-03&period=previous')).getRow(2).values.slice(6, 12), [6, 3, 1, 0.5, 1, '2026-02'])
  assert.deepEqual((await lowSheet('month=2026-03&period=recent')).getRow(2).values.slice(6, 12), [7, 3, 1, 3 / 7, 1, '2026-01 – 2026-03'])
  await request(manager.token, 'PUT', path, { ...info, expiresAt: '2026-05-30' })
  await runResidence(now)
  assert.equal(await db.residenceReminder.count(), 3)
  await saveRules({ residenceEnabled: false }); await saveRules({ residenceEnabled: true, residenceLateRule: 2 })
  assert.equal((await get()).info.status, '永住者')
  assert.equal((await request(manager.token, 'GET', `residence/students?month=2026-02&classId=${group.id}&low=50`)).total, 0)
  assert.equal((await request(manager.token, 'GET', `residence/students?month=2026-02&classId=${group.id}&low=51`)).total, 1)
  for (const kind of ['month', 'expiry', 'low']) {
    const res = await app.inject({ url: `/api/residence/export/${kind}?month=2026-02`, headers: { authorization: 'Bearer ' + manager.token } })
    assert.equal(res.statusCode, 200)
    const book = new (require('exceljs').Workbook)(); await book.xlsx.load(res.rawPayload)
    const sheet = book.worksheets[0]
    assert.equal(sheet.rowCount, 2); assert.match(sheet.getCell('A1').value, /学籍番号.*学号/)
    assert.equal(sheet.getCell('A2').value, 'E1')
    if (kind === 'expiry') assert.equal(sheet.getCell('E2').value, '2026-05-30')
    else assert.deepEqual(sheet.getRow(2).values.slice(6, 11), [6, 3, 1, 0.5, 1])
    if (kind === 'low') assert.match(sheet.getCell('L2').value, /guidance/)
  }
  await db.student.update({ where: { id: a.id }, data: { enrolledAt: new Date('2026-02-01T12:00Z') } })
  await session('2026-01-31', 'PRESENT')
  await session('2026-02-01', null)
  assert.equal((await list()).missing, 2)
  await db.classMembership.deleteMany({ where: { studentId: a.id } }) // 模拟升级前名单已删除，只能保留点名
  await db.classGroupStudent.deleteMany({ where: { studentId: a.id } })
  await session('2026-02-08', null)
  assert.equal((await list()).expected, 5)
  const history = await get()
  assert.equal(history.months.at(-1).month, '2026-01')
  assert.equal(history.months.at(-1).attended, 1)
  assert.equal(history.cumulative, 400 / 7)
  const recent = await request(manager.token, 'GET', 'residence/students?month=2026-03')
  assert.equal(recent.items[0].recent, history.cumulative)
  // 模拟 v1.6.0：一个联系人有签发凭据，另一个没有；两者都不能收到历史补发。
  const { migrateGuardianEvents } = await import('../server/src/modules/residence/upgrade.ts')
  await db.setting.delete({ where: { key: 'migrated.guardianEvents.v1' } })
  const legacy = await db.student.create({ data: { campusId, studentNo: 'LEGACY', name: 'Legacy', enrolledAt: now } })
  const studentId = legacy.id, issued = new Date('2027-03-02T03:00Z'), expiresAt = new Date('2027-04-16')
  await db.residenceInfo.create({ data: { studentId, status: '留学', expiresAt } })
  await db.residenceReminder.create({ data: { studentId, kind: 'RESIDENCE', threshold: 60, expiresAt, createdAt: issued } })
  await db.residenceCase.create({ data: { studentId, month: '2027-02', rate: 40, createdAt: issued } })
  const parent = { studentId, name: 'Legacy', relation: 'MOTHER', language: 'ja', low: true, expiry: true, createdById: manager.id }
  const { id: contactId } = await db.guardianContact.create({ data: { ...parent, slot: 1, email: 'legacy@example.org' } })
  await db.guardianContact.create({ data: { ...parent, slot: 2, email: 'unknown@example.org' } })
  const noLog = await db.student.create({ data: { campusId, studentNo: 'NOLOG', name: 'NoLog', enrolledAt: now,
    residence: { create: { status: '留学', expiresAt } } } })
  await db.guardianContact.create({ data: { ...parent, studentId: noLog.id, slot: 1, email: 'nolog@example.org' } })
  for (const kind of ['expiry', 'low', 'manual']) {
    const link = await db.guardianLink.create({ data: { contactId, createdAt: issued, expiresAt, tokenHash: randomUUID(),
      ...(kind === 'expiry' && { revokedAt: issued, viewCount: 1 }) } })
    await db.operationLog.create({ data: { action: 'issue', entity: 'GuardianLink', entityId: String(link.id), detail: JSON.stringify({ contactId, kind }) } })
  }
  await Promise.all([migrateGuardianEvents(issued), migrateGuardianEvents(issued)])
  RULES.guardianEnabled = true
  const deliveries: string[] = []
  const capture = async (to: string) => { deliveries.push(to); return true }
  await runResidence(issued, capture)
  assert.deepEqual(deliveries, [])
  const oldLinks = await db.guardianLink.findMany({ where: { contactId }, orderBy: { id: 'asc' } })
  assert.deepEqual(oldLinks.map(l => l.month), ['expiry:2027-04-16', 'low:2027-02', null])
  assert.equal(oldLinks[1].revokedAt, null)
  await db.residenceInfo.update({ where: { studentId }, data: { expiresAt: new Date('2028-04-16') } })
  await runResidence(new Date('2028-03-02T03:00Z'), capture)
  assert.deepEqual(deliveries.sort(), ['legacy@example.org', 'unknown@example.org'])
  console.log('PASS residence', checks, 'HTTP checks + three workbooks')
} finally {
  mock.timers.reset()
  await app.close(); await db.$disconnect(); unlinkSync(file); rmdirSync(join(dir, 'uploads')); rmdirSync(dir)
}
