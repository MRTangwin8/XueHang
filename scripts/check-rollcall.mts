/** 项目根目录：node --import tsx scripts/check-rollcall.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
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
const dir = mkdtempSync(join(tmpdir(), 'xh-rollcall-'))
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
  await app.ready()
  const { RULES } = await import('../server/src/dict.ts')
  const { joinClass, leaveClass } = await import('../server/src/lib/membership.ts')
  const { withLock } = await import('../server/src/lib/lock.ts')
  const { runResidence } = await import('../server/src/modules/residence/jobs.ts')
  const { notifyGuardians } = await import('../server/src/modules/guardian/service.ts')
  const { saveSmtp } = await import('../server/src/lib/mail.ts')
  Object.assign(RULES, { residenceEnabled: true, residenceLowMonths: 2, residenceThreshold: 80, guardianEnabled: false })
  const { id: campusId } = await db.campus.create({ data: { code: 'E', name: 'East', timezone: 'Asia/Tokyo' } })
  const west = await db.campus.create({ data: { code: 'W', name: 'West' } })
  const perms = ['schedule.edit', 'schedule.view', 'attendance.manage', 'residence.manage']
  const manager = await staff('manager', campusId, perms), outsider = await staff('other', west.id, perms)
  const teacher = await staff('teacher', campusId, ['attendance.manage']), observer = await staff('observer', campusId, perms, true)
  const enrolledAt = new Date('2025-12-01T00:00Z')
  const ids: number[] = []
  for (let i = 0; i < 30; i++) ids.push((await db.student.create({ data: { name: 'S' + i, studentNo: 'E' + i, enrolledAt, campusId } })).id)
  const group = await db.classGroup.create({ data: { name: 'A', campusId } })
  const roster = { classGroupId: group.id, studentIds: ids, source: 'MANUAL' as const }
  await withLock('schedule', tx => joinClass(tx, { ...roster, at: enrolledAt }))
  const lesson = (at: string, teacherId = teacher.id, status = 'CONFIRMED') => {
    const startAt = new Date(at)
    return db.session.create({ data: { campusId, teacherId, classGroupId: group.id, title: 'A', kind: 'CLASS', status, startAt, endAt: new Date(+startAt + 2700000) } })
  }
  const jan = await lesson('2026-01-05T03:00Z')
  const first = await lesson('2026-01-31T15:00Z'), second = await lesson('2026-02-05T02:00Z', teacher.id, 'SCHEDULED')
  await lesson('2026-02-06T02:00Z', teacher.id, 'CANCELLED')
  await lesson('2026-03-01T02:50Z')
  await lesson('2026-03-02T02:00Z')
  await withLock('schedule', tx => leaveClass(tx, { ...roster, at: new Date('2026-02-20') }))
  const mark = (sessionId: number, students: number[], status: string) => db.attendance.createMany({ data: students.map(studentId => ({ studentId, sessionId, status })) })
  await mark(first.id, ids.slice(1), 'PRESENT')
  const review = 'rollcall/review?month=2026-02'
  const [g] = await request(manager.token, 'GET', review)
  assert.deepEqual([g.expected, g.recorded, g.missing, g.sessions.length], [60, 29, 31, 2])
  assert.deepEqual(g.sessions.map(r => [r.missing, r.confirmed]), [[1, true], [30, false]])
  assert.deepEqual(g.sessions[0].missingNames, ['S0'])
  assert.equal(g.sessions[0].teacher.staffNo, 'teacher')
  assert.deepEqual(await request(outsider.token, 'GET', review), [])
  assert.deepEqual(await request(teacher.token, 'GET', review + '&teacherId=' + manager.id), [])
  assert.equal((await request(teacher.token, 'GET', 'service/dashboard')).todos.find(t => t.key === 'rollcall').count, 2)
  assert.equal((await request(manager.token, 'GET', `rollcall/students/${ids[0]}?month=2026-02`)).length, 2)
  const viewer = await staff('viewer', campusId, ['residence.view'])
  const verifier = await staff('verifier', campusId, ['residence.manage', 'attendance.manage'])
  const detail = `rollcall/students/${ids[0]}?month=2026-02`
  assert.deepEqual((await request(verifier.token, 'GET', detail)).map(r => r.canRollCall), [false, false])
  assert.ok((await request(manager.token, 'GET', detail)).every(r => r.canRollCall))
  assert.ok((await request(observer.token, 'GET', detail)).every(r => !r.canRollCall))
  assert.equal((await request(viewer.token, 'GET', `rollcall/students/${ids[0]}?month=2026-02`)).length, 2)
  await request(viewer.token, 'GET', review, undefined, 403)
  await request(outsider.token, 'GET', `rollcall/students/${ids[0]}?month=2026-02`, undefined, 404)
  const body = { teacherId: teacher.id, month: '2026-02' }
  const remind = () => request(manager.token, 'POST', 'rollcall/remind', body)
  await request(observer.token, 'POST', 'rollcall/remind', body, 403)
  await request(teacher.token, 'POST', 'rollcall/remind', body, 403)
  assert.deepEqual((await Promise.all([remind(), remind()])).map(x => x.count).sort(), [0, 2])
  assert.equal(await db.notification.count({ where: { userId: teacher.id } }), 1)
  mock.timers.tick(600000)
  assert.equal((await request(manager.token, 'POST', 'rollcall/remind', { ...body, sessionId: first.id })).count, 1)
  assert.equal((await db.rollCallReminder.findUniqueOrThrow({ where: { sessionId: first.id } })).count, 2)
  await db.session.update({ where: { id: first.id }, data: { teacherId: verifier.id } })
  const changed = (await request(manager.token, 'GET', review))[0].sessions[0]
  assert.deepEqual([changed.count, changed.cooling, changed.last], [0, false, null])
  assert.equal((await request(manager.token, 'POST', 'rollcall/remind', { ...body, teacherId: verifier.id })).count, 1)
  assert.equal((await request(manager.token, 'GET', review))[0].sessions[0].count, 1)
  await mark(jan.id, ids.slice(6), 'PRESENT')
  await mark(jan.id, [ids[0], ids[1], ids[2]], 'ABSENT')
  await mark(second.id, ids.slice(1), 'ABSENT')
  const now = new Date(), day = (n: number) => new Date(+now + (n - 1) * 86400000)
  async function intercept(work: () => Promise<unknown>, before: () => Promise<unknown>) {
    const original = db.$transaction
    const hook = mock.fn(async (...args: any[]) => {
      if (hook.mock.callCount() === 0) await before()
      return Reflect.apply(original, db, args)
    })
    db.$transaction = hook as typeof original
    try { await work() } finally { db.$transaction = original }
    return hook.mock.callCount()
  }
  await runResidence(now)
  const cases = await db.residenceCase.findMany({ orderBy: { studentId: 'asc' } })
  assert.equal(cases.length, 6)
  assert.deepEqual(cases.map(c => !!c.heldAt), [true, false, false, true, true, true])
  const checksFor = async id => (await request(manager.token, 'GET', 'rollcall/cases?ids=' + id))[0]
  assert.deepEqual((await checksFor(cases[3].id)).months.map(m => m.missing), [0, 1])
  assert.equal(await checksFor(cases[3].id).then(c => c.currentRate), 50)
  assert.deepEqual(await request(outsider.token, 'GET', 'rollcall/cases?ids=' + cases[3].id), [])
  const snap = await db.attendanceMonth.create({ data: { campusId, month: '2026-02', version: 1, rules: '{}', summary: '{}',
    rows: { create: { studentId: ids[0], expected: 2, attended: 0, unmarked: 1, detail: JSON.stringify({ missing: 1 }) } } } })
  const compare = await request(manager.token, 'GET', detail + '&compare=1')
  assert.deepEqual([compare.confirmedMissing, compare.currentMissing], [1, 2])
  await db.attendanceMonthRow.deleteMany({ where: { monthId: snap.id } })
  await db.attendanceMonth.delete({ where: { id: snap.id } })
  const { migrateGuardianEvents } = await import('../server/src/modules/residence/upgrade.ts')
  await db.setting.delete({ where: { key: 'migrated.guardianEvents.v1' } })
  await migrateGuardianEvents(now)
  assert.equal(await db.setting.count({ where: { key: `guardian.legacy.${ids[0]}.low:2026-02` } }), 0)
  assert.equal(await db.setting.count({ where: { key: `guardian.legacy.${ids[1]}.low:2026-02` } }), 1)
  await db.residenceCase.update({ where: { id: cases[5].id }, data: { record: 'existing guidance', handledById: manager.id } })
  const release = `rollcall/cases/${cases[3].id}/release`
  await request(observer.token, 'POST', release, { reason: 'verified' }, 403)
  await request(manager.token, 'POST', release, { reason: '   ' }, 400)
  await request(manager.token, 'POST', release, { reason: 'verified' })
  await request(manager.token, 'POST', release, { reason: 'again' }, 409)
  const attempts: string[] = []
  const transport = (await import('nodemailer')).default
  mock.method(transport, 'createTransport', () => ({ sendMail: async ({ to }) => attempts.push(to) }))
  await saveSmtp({ enabled: true, host: 'smtp.invalid', fromAddress: 'school@example.org', fromName: 'School', port: 465,
    user: '', secure: true, notifyByEmail: false, siteUrl: 'https://school.example.org/' })
  RULES.guardianEnabled = true
  for (const studentId of [ids[0], ids[3], ids[4]]) await db.guardianContact.create({ data: { studentId, name: 'Parent', slot: 1, relation: 'MOTHER', language: 'zh-CN',
    email: studentId + '@example.org', low: true, createdById: manager.id } })
  const sent: string[] = []
  const mail = async (to: string, subject: string, text: string) => { sent.push(to + subject + text); return true }
  await runResidence(now, mail)
  await runResidence(now, mail)
  assert.equal(sent.length, 1)
  assert.ok(sent[0].startsWith(ids[3] + '@'))
  await notifyGuardians('monthly', now, ids[0], mail)
  await mark(jan.id, [ids[4]], 'ABSENT')
  await mark(jan.id, [ids[5]], 'PRESENT')
  RULES.residenceLowMonths = 3
  await intercept(() => runResidence(day(2), mail), () => db.attendance.updateMany({ where: { sessionId: jan.id, studentId: ids[4] }, data: { status: 'PRESENT' } }))
  assert.equal(sent.length, 1)
  assert.equal((await checksFor(cases[4].id)).releasedAt, null)
  await db.attendance.updateMany({ where: { sessionId: jan.id, studentId: ids[4] }, data: { status: 'ABSENT' } })
  await runResidence(day(2), mail)
  RULES.residenceLowMonths = 2
  await runResidence(day(2), mail)
  assert.equal(sent.length, 2)
  assert.ok(sent[1].startsWith(ids[4] + '@'))
  assert.ok((await db.residenceCase.findUniqueOrThrow({ where: { id: cases[4].id } })).releasedAt)
  assert.equal((await db.residenceCase.findUniqueOrThrow({ where: { id: cases[5].id } })).record, 'existing guidance')
  await notifyGuardians('monthly', day(6), ids[0], mail)
  assert.equal(sent.length, 2)
  await notifyGuardians('monthly', day(7), ids[0], mail)
  await notifyGuardians('monthly', day(7), ids[0], mail)
  assert.equal(sent.length, 3)
  assert.match(sent[2], /点名核对中/)
  RULES.guardianEnabled = false
  const move = (campusId: number) => db.student.update({ where: { id: ids[0] }, data: { campusId } })
  await intercept(() => runResidence(day(8), mail), () => move(west.id))
  assert.equal(await db.notification.count({ where: { userId: manager.id, title: '低出席案件待核实' } }), 0)
  await runResidence(day(8), mail)
  assert.equal(await db.notification.count({ where: { userId: outsider.id, title: '低出席案件待核实' } }), 1)
  assert.equal(await intercept(() => runResidence(day(8), mail), async () => {}), 0)
  await move(campusId)
  await db.setting.delete({ where: { key: 'residence.escalated.' + cases[0].id } })
  await runResidence(day(8), mail)
  RULES.guardianEnabled = true
  assert.equal(await db.notification.count({ where: { userId: manager.id, title: '低出席案件待核实' } }), 1)
  await mark(first.id, [ids[0]], 'PRESENT')
  await mark(second.id, [ids[0]], 'PRESENT')
  const complete = (await request(manager.token, 'GET', review))[0].sessions[0]
  assert.deepEqual([complete.id, complete.missing, complete.canView], [second.id, 0, true])
  assert.equal((await request(manager.token, 'GET', 'schedule/sessions/' + complete.id)).id, second.id)
  await request(manager.token, 'POST', `rollcall/cases/${cases[0].id}/release`, { reason: 'stale' }, 409)
  assert.equal((await db.residenceCase.findUniqueOrThrow({ where: { id: cases[0].id } })).releasedAt, null)
  await runResidence(day(9), mail)
  const closed = await db.residenceCase.findUniqueOrThrow({ where: { id: cases[0].id } })
  assert.equal(closed.status, 'CLOSED'); assert.ok(closed.record); assert.equal(sent.length, 3)
  assert.ok(!(await request(manager.token, 'GET', 'service/dashboard')).todos.some(t => t.key === 'rollcall'))
  const next = await lesson('2026-03-05T01:00Z')
  await withLock('schedule', tx => joinClass(tx, { ...roster, studentIds: [ids[0]], at: new Date('2026-03-04') }))
  await notifyGuardians('monthly', new Date('2026-04-02T01:00Z'), ids[0], mail)
  assert.equal(sent.length, 3)
  await mark(next.id, [ids[0]], 'PRESENT')
  await notifyGuardians('monthly', new Date('2026-04-03T01:00Z'), ids[0], mail)
  assert.equal(sent.length, 4)
  assert.match(sent[3], /100\.00%/)
  const changeMark = (sessionId, studentId, status) => db.attendance.updateMany({ where: { sessionId, studentId }, data: { status } })
  await changeMark(first.id, ids[0], 'ABSENT')
  await runResidence(day(10), mail)
  const reopened = await db.residenceCase.findUniqueOrThrow({ where: { id: closed.id } })
  assert.equal(reopened.status, 'OPEN'); assert.equal(reopened.record, closed.record); assert.ok(reopened.releasedAt)
  const exportLow = await app.inject({url:'/api/residence/export/low?month=2026-02&sort=studentNo',headers:{authorization:'Bearer '+manager.token}})
  const workbook = new (require('exceljs').Workbook)(); await workbook.xlsx.load(exportLow.rawPayload)
  assert.match(workbook.worksheets[0].getCell('L2').value,/待处理.*自动关闭/)
  assert.equal((await checksFor(closed.id)).reopened,true)
  assert.equal(sent.length, 5)
  await request(manager.token, 'POST', `residence/cases/${closed.id}/close`, { record: 'done' })
  await runResidence(day(11), mail)
  assert.equal((await db.residenceCase.findUniqueOrThrow({ where: { id: closed.id } })).record, 'done')
  // 整月没有数据不能关案。跨月放行，失败超过一天仍重试，成功联系人不重发。
  const held = await db.residenceCase.create({ data: { studentId: ids[4], month: '2025-12', rate: 0, heldAt: day(1) } })
  await runResidence(day(12), mail)
  assert.equal((await checksFor(held.id)).status, 'OPEN')
  // 第一封邮件进入发送时，另一校区的案件复核也应已经完成。
  const slow = await db.student.create({data:{campusId,studentNo:'SLOW',name:'Slow',enrolledAt}})
  const later = await db.student.create({data:{campusId:west.id,studentNo:'LATER',name:'Later',enrolledAt}})
  for (const session of [jan, first]) await mark(session.id,[slow.id,later.id],'ABSENT')
  await db.guardianContact.create({data:{studentId:slow.id,slot:1,name:'P',relation:'MOTHER',language:'ja',email:'slow@example.org',low:true,createdById:manager.id}})
  let reviewed = false
  await runResidence(day(12), async to => {
    if (to === 'slow@example.org') reviewed = !!await db.residenceCase.count({where:{studentId:later.id}})
    return true
  })
  assert.ok(reviewed,'SMTP must not block the next campus review')
  const retryId = cases[4].id
  await db.residenceCase.update({ where: { id: retryId }, data: { releasedAt: null } })
  for (const slot of [2, 3]) await db.guardianContact.create({ data: { studentId: ids[4], name: 'P', slot, relation: 'MOTHER', language: 'zh-CN',
    email: `slot${slot}@example.org`, low: true, createdById: manager.id } })
  const fail = async (to: string) => { attempts.push(to); return false }
  await runResidence(day(41), fail)
  async function loginAt(date: Date) {
    mock.timers.setTime(+date)
    for (const actor of [manager,observer,outsider]) {
      const u = await db.user.findUniqueOrThrow({where:{id:actor.id}})
      actor.token = signToken(app,'staff',u.id,u.passwordHash)
    }
  }
  await loginAt(day(42))
  await request(manager.token, 'POST', `residence/cases/${retryId}/close`, { record: 'guided' })
  assert.equal((await checksFor(retryId)).undelivered, true)
  assert.equal((await checksFor(retryId)).canResend, true)
  await runResidence(day(43), async to => { attempts.push(to); return to.startsWith('slot2') })
  await runResidence(day(47), fail)
  assert.equal(attempts.length, 5)
  await runResidence(day(48), fail)
  assert.equal(attempts.length, 5)
  const resend = `rollcall/cases/${retryId}/resend`
  await loginAt(day(48))
  assert.equal((await checksFor(retryId)).canResend,false)
  await request(manager.token, 'POST', resend, {}, 409)
  await loginAt(day(47))
  await request(observer.token, 'POST', resend, {}, 403)
  await request(outsider.token, 'POST', resend, {}, 404)
  await request(manager.token, 'POST', resend, {})
  await request(manager.token, 'POST', resend, {}, 409)
  assert.deepEqual(attempts.slice(5), ['slot3@example.org'])
  assert.equal((await checksFor(retryId)).undelivered, false)
  // 放行和真正签发链接之间又补成达标，不给新增联系人发出错误预警。
  await db.guardianContact.create({ data: { studentId: ids[3], name: 'P', slot: 2, relation: 'MOTHER', language: 'zh-CN',
    email: 'new@example.org', low: true, createdById: manager.id } })
  await mark(jan.id, [ids[3]], 'PRESENT')
  await notifyGuardians('low', day(3), ids[3], mail, undefined, '2026-02')
  assert.equal(sent.length, 5)
  let monthlyAttempts = 0
  for (let d = 2; d <= 8; d++) await notifyGuardians('monthly', new Date(`2026-05-0${d}T01:00Z`), ids[0], async () => { monthlyAttempts++; return false })
  assert.equal(monthlyAttempts, 3)
  console.log('PASS rollcall', checks, 'HTTP checks')
} finally {
  mock.restoreAll()
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
