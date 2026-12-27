/** 项目根目录：node --import tsx scripts/check-membership.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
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
const dir = mkdtempSync(join(tmpdir(), 'xh-membership-'))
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
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-16T12:00:00+09:00') })
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const { runUpgrades } = await import('../server/src/lib/upgrades.ts')
const { syncMembers } = await import('../server/src/lib/membership.ts')
const { attendance } = await import('../server/src/modules/learning/residence.ts')
const { findConflicts } = await import('../server/src/modules/schedule/service.ts')
const { id: campusId } = await db.campus.create({ data: { code: 'E', name: 'East', timezone: 'Asia/Tokyo' } })
const group = (name: string) => db.classGroup.create({ data: { campusId, name } })
const old = await group('A'), next = await group('B')
const joinedAt = new Date('2026-11-01T00:00:00+09:00')
await db.student.createMany({ data: Array.from({ length: 405 }, (_, i) => ({ campusId, name: `S${i}`, studentNo: `S${i}`, enrolledAt: joinedAt, portalPasswordHash: randomUUID() })) })
await db.classGroupStudent.createMany({ data: Array.from({ length: 405 }, (_, i) => ({ studentId: i + 1, classGroupId: old.id, joinedAt })) })
await db.$executeRawUnsafe(`CREATE TRIGGER fail_upgrade BEFORE INSERT ON ClassMembership WHEN NEW.studentId = 405 BEGIN SELECT RAISE(ABORT, 'batch 2'); END`)
const logged = mock.method(console, 'error', () => {})
try {
  await assert.rejects(runUpgrades())
  assert.match(String(logged.mock.calls[0].arguments[0]), /第 1 步/)
  assert.equal(await db.classMembership.count(), 0)
  assert.equal(await db.setting.count({ where: { key: 'upgrade.1' } }), 0)
} finally { logged.mock.restore() }
await db.$executeRawUnsafe('DROP TRIGGER fail_upgrade')
await Promise.all([runUpgrades(), runUpgrades()])
assert.equal(await db.classMembership.count({ where: { source: 'UPGRADE', startAt: joinedAt } }), 405)
await db.classMembership.deleteMany({ where: { studentId: { gt: 2 } } })
await db.classGroupStudent.deleteMany({ where: { studentId: { gt: 2 } } })
const app = await buildApp({ jobs: false })
app.addHook('onRequest', async () => { mock.timers.tick(1) })
let checks = 0
async function request(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const res = await app.inject({ method, url: '/api/' + path, payload, headers: token ? { authorization: 'Bearer ' + token } : {} })
  assert.equal(res.statusCode, expected, `${method} ${path}: ${res.statusCode} ${res.body.slice(0, 350)}`)
  checks++
  return res.json()
}
try {
  async function staff(name: string, admin: boolean) {
    const role = await db.role.create({ data: { name, dataScope: admin ? 'ALL' : 'SELF', permissions: {
      create: (admin ? ['attendance.manage','schedule.edit','schedule.view','class.manage','student.all','student.view','system.log','homework.manage','grade.manage'] : ['attendance.manage','document.review','schedule.own']).map(code => ({ code })),
    } } })
    const u = await db.user.create({ data: { campusId, name, identity: admin ? 'STAFF' : 'TEACHER', staffNo: name, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
    return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
  }
  const { token: admin } = await staff('admin', true), teacher = await staff('teacher', false)
  const [a, b] = await db.student.findMany({ orderBy: { id: 'asc' }, take: 2 })
  const roster = (id: number) => 'schedule/roster/' + id
  const change = { targetId: next.id, date: '2026-12-17', reason: 'Change', students: [a, b].map(({ id }) => ({ id })) }
  const move = () => request(admin, 'POST', roster(old.id) + '/transfer', change)
  const current = () => db.classGroupStudent.findMany({ orderBy: { studentId: 'asc' } })
  const list = async (id: number, date = '') => (await request(admin, 'GET', roster(id) + date)).rows
  const lesson = (classGroupId: number, day: string) => {
    const startAt = new Date(day + 'T09:00:00+09:00')
    return db.session.create({ data: { campusId, classGroupId, startAt, endAt: new Date(+startAt + 3600000), title: day, kind: 'CLASS' } })
  }
  const past = await lesson(old.id, '2026-11-21'), future = await lesson(old.id, '2026-12-17'), incoming = await lesson(next.id, '2026-12-17')
  const stats = async () => (await attendance([a], 'Asia/Tokyo', '2026-11', 1, new Date())).get(a.id)![0]
  const before = await stats()
  assert.equal(before.missing, 1)
  await request(teacher.token, 'POST', roster(old.id) + '/transfer', change, 403)
  await db.session.update({ where: { id: past.id }, data: { teacherId: teacher.id } })
  await request(teacher.token, 'GET', roster(old.id), undefined, 404)
  await request(teacher.token, 'GET', `schedule/classes/${old.id}`, undefined, 403)
  await request(teacher.token, 'GET', `service/attendance/classes/${old.id}/students`, undefined, 403)
  assert.equal((await request(teacher.token, 'GET', `service/attendance/stats?classGroupId=${old.id}`)).students.length, 2)
  await request(teacher.token, 'DELETE', `service/attendance/classes/${old.id}/students/${a.id}`, undefined, 403)
  const tooEarly = '2026-10-31'
  assert.match((await request(admin, 'POST', roster(old.id) + '/transfer', { ...change, date: tooEarly }, 400)).message, /S[01]/)
  assert.match((await request(admin, 'DELETE', `schedule/classes/${old.id}/students/${a.id}?date=${tooEarly}`, undefined, 400)).message, /S0/)
  assert.equal((await list(old.id))[0].start, '2026-11-01')
  const demo = await staff('demo', true)
  await db.role.updateMany({ where: { name: 'demo' }, data: { readOnly: true } })
  await request(demo.token, 'POST', roster(old.id) + '/transfer', change, 403)
  const section = await group('Section')
  const term = await db.academicTerm.create({ data: { campusId, name: 'term', startDate: joinedAt, endDate: new Date() } })
  const course = await db.academicCourse.create({ data: { campusId, name: 'course', code: 'C', credits: 1, category: 'C' } })
  await db.academicSection.create({ data: { termId: term.id, courseId: course.id, classGroupId: section.id } })
  await request(admin, 'POST', roster(old.id) + '/transfer', { ...change, targetId: section.id }, 400)
  await request(admin, 'POST', 'schedule/classes/' + next.id + '/students', { studentIds: [b.id], date: '2026-12-18' })
  assert.match((await request(admin, 'DELETE', `students/${b.id}`, undefined, 400)).message, /B.*2026-12-18/)
  assert.match((await request(admin, 'POST', roster(old.id) + '/transfer', { ...change, date: tooEarly, preview: true }, 400)).message, /S[01].*2026-11-01/)
  assert.match((await request(admin, 'POST', roster(old.id) + '/transfer', change, 400)).message, /S1.*2026-12-18/)
  assert.match((await request(admin, 'POST', `schedule/classes/${next.id}/students`, { studentIds: [b.id] }, 400)).message, /2026-12-18/)
  const previous = await lesson(next.id, '2026-12-12')
  assert.equal((await request(admin, 'GET', `service/attendance/sessions/${previous.id}?beforeJoin=1`)).students.length, 0)
  await request(admin, 'PUT', `service/attendance/sessions/${previous.id}`, { beforeJoin: true, records: [{ studentId: b.id, status: 'PRESENT' }] }, 400)
  assert.equal((await list(old.id)).filter(p => p.pending).length, 0)
  await request(admin, 'POST', roster(next.id) + '/cancel', (await list(next.id))[0])
  await move()
  const west = await db.campus.create({ data: { name: 'West', code: 'W', timezone: 'Asia/Tokyo' } })
  for (const [method, suffix, body] of [['DELETE', '', undefined], ['POST', '/finish', {}], ['PUT', '', { campusId: west.id }]] as const) {
    assert.match((await request(admin, method, `schedule/classes/${next.id}${suffix}`, body, 400)).message, /2.*2026-12-17/)
    assert.match((await request(admin, method, `schedule/classes/${old.id}${suffix}`, body, 400)).message, /2.*2026-12-17/)
  }
  assert.match((await request(admin, 'DELETE', `students/${a.id}`, undefined, 400)).message, /[AB].*2026-12-17/)
  const read = await request(demo.token, 'GET', roster(old.id))
  assert.deepEqual(read.rows.map(r => [r.counterpart, r.reason]), [['B', 'Change'], ['B', 'Change']])
  const { cleanup } = await import('../server/src/modules/system/jobs.ts')
  const { RULES } = await import('../server/src/dict.ts')
  RULES.logKeepMonths = 1
  await db.operationLog.updateMany({ where: { entity: 'ClassTransfer' }, data: { createdAt: joinedAt } })
  await db.operationLog.create({ data: { entity: 'Session', action: 'update', createdAt: joinedAt } })
  assert.equal((await cleanup()).logs, 1)
  assert.equal(await db.operationLog.count({ where: { entity: 'ClassTransfer' } }), 4)
  assert.equal((await request(admin, 'GET', 'system/logs?entity=ClassTransfer')).total, 0)
  assert.ok(!(await request(admin, 'GET', 'system/logs/facets')).entities.includes('ClassTransfer'))
  assert.equal((await request(admin, 'GET', 'system/logs?entity=ClassGroup&action=transfer')).total, 1)
  assert.deepEqual((await current()).map(s => s.classGroupId), [old.id, old.id])
  assert.equal((await list(next.id, '?date=2026-12-17')).filter(p => p.current).length, 2)
  const pending = await list(next.id)
  assert.equal(pending[0].pending, 'incoming')
  await request(admin, 'POST', roster(next.id) + '/period', { ...pending[0], studentId: pending[0].id, start: '2026-12-18' }, 400)
  await request(admin, 'POST', roster(next.id) + '/cancel', pending[0])
  const remaining = (await list(old.id)).find(p => p.pending)
  await request(admin, 'POST', roster(old.id) + '/cancel', remaining)
  assert.equal((await list(next.id)).length, 0)
  await request(admin, 'DELETE', `schedule/classes/${old.id}/students/${a.id}?date=2026-12-17`)
  assert.match((await request(admin, 'DELETE', `students/${a.id}`, undefined, 400)).message, /A.*2026-12-17/)
  await request(admin, 'POST', roster(old.id) + '/cancel', (await list(old.id)).find(p => p.pending))
  await move()
  mock.timers.tick(+new Date('2026-12-16T23:59:50+09:00') - Date.now())
  await list(old.id)
  mock.timers.tick(10_000)
  const publish = (classGroupId: number, expected = 200) => request(admin, 'POST', 'homework/assignments', { classGroupId, title: 'HW', dueAt: '2026-12-19T00:00:00Z', publish: true }, expected)
  await publish(old.id, 400)
  const hw = await publish(next.id)
  assert.equal(await db.assignmentTarget.count({ where: { assignmentId: hw.id } }), 2)
  const { isMember } = await import('../server/src/modules/course/service.ts')
  assert.equal(await isMember(a.id, old.id), false)
  assert.equal(await isMember(a.id, next.id), true)
  // 生效后，首页按课次期间统计。
  await db.session.updateMany({ where: { id: { in: [future.id, incoming.id] } }, data: { teacherId: teacher.id } })
  const dashboard = await request(teacher.token, 'GET', 'service/dashboard')
  assert.equal(dashboard.todaySessions.find(s => s.id === future.id).studentCount, 0)
  assert.equal(dashboard.todaySessions.find(s => s.id === incoming.id).studentCount, 2)
  assert.deepEqual((await current()).map(s => [s.classGroupId, s.joinedAt.toISOString()]), [a,b].map(() => [next.id, '2026-12-16T15:00:00.000Z']))
  assert.deepEqual(await stats(), before)
  const sheet = (id: number) => 'service/attendance/sessions/' + id
  assert.equal((await request(admin, 'GET', sheet(past.id))).students[0].leftClass, true)
  assert.equal((await request(admin, 'GET', sheet(future.id))).students.length, 0)
  assert.equal((await request(admin, 'GET', sheet(incoming.id))).students.length, 2)
  const mark = { records: [{ studentId: a.id, status: 'PRESENT' }] }
  await request(admin, 'PUT', sheet(past.id), mark)
  await request(admin, 'PUT', sheet(future.id), mark, 400)
  const endpoint = roster(old.id) + '/period'
  const data = { studentId: a.id, start: '2026-10-01', end: '2026-11-01' }
  const saved = await request(admin, 'POST', endpoint, data)
  await request(admin, 'POST', endpoint, data, 400)
  const edit = { ...data, start: '2026-09-30', periodId: saved.id, updatedAt: saved.updatedAt }
  const updated = await request(admin, 'POST', endpoint, edit)
  await request(admin, 'POST', endpoint, edit, 409)
  await request(admin, 'POST', endpoint, { ...edit, updatedAt: updated.updatedAt, start: '2026-09-29' })
  const add = () => request(admin, 'POST', 'schedule/classes/' + old.id + '/students', { studentIds: [a.id], date: '2026-12-19' })
  await add()
  await request(admin, 'POST', `schedule/classes/${old.id}/students`, { studentIds: [a.id], date: '2026-12-19' }, 400)
  assert.equal(await db.classMembership.count({ where: { classGroupId: old.id, studentId: a.id, endAt: null } }), 1)
  assert.equal((await request(admin, 'GET', sheet(future.id) + '?beforeJoin=1')).students.length, 0)
  await request(admin, 'PUT', sheet(future.id), { ...mark, beforeJoin: true }, 400)
  const query = { classGroupId: old.id, startAt: future.startAt, endAt: future.endAt, excludeId: future.id }
  assert.equal((await findConflicts(db, [query]))[0].length, 0)
  const clash = await lesson(next.id, '2026-12-20')
  assert.deepEqual((await findConflicts(db, [{ ...query, startAt: clash.startAt, endAt: clash.endAt }]))[0][0].reasons, ['STUDENT'])
  // 回退旧版后新增的班级关系补期间；已离班的旧名单不能复活。
  const legacy = await group('Legacy')
  await db.classGroupStudent.createMany({ data: [legacy.id, old.id].map(classGroupId => ({ classGroupId, studentId: b.id, joinedAt })) })
  await syncMembers()
  await syncMembers()
  assert.equal(await db.classMembership.count({ where: { classGroupId: legacy.id, studentId: b.id, startAt: joinedAt, source: 'UPGRADE' } }), 1)
  assert.deepEqual((await current()).filter(p => p.studentId === b.id).map(p => p.classGroupId).sort(), [next.id, legacy.id].sort())

  // 同一份旧名单对拍 v1.7.0：课中插班、插班前补点、整期没有应到课次、部分漏点、空班。
  const { checkinState } = await import('../server/src/modules/learning/checkin.ts')
  const { attendance: eligibility } = await import('../server/src/modules/registrar/exams.ts')
  const { load: hours } = await import('../server/src/modules/lessonhours/service.ts')
  const { buildReportSnapshot } = await import('../server/src/modules/report/service.ts')
  const { computeAlerts } = await import('../server/src/modules/learning/alerts.ts')
  const { previewSession } = await import('../server/src/modules/service/wage-rules.ts')
  Object.assign(RULES, { alertEnabled: true, alertLowRate: 90, alertLowRateMin: 1, alertWindowDays: 60, residenceUnitMinutes: 45 })
  const empty = await group('Empty'), blank = await lesson(empty.id, '2026-12-01')
  const slots = await Promise.all([1,2,3,4,5].map(n => lesson(section.id, `2026-12-0${n}`)))
  const mid = new Date(+slots[0].startAt + 1800000)
  await db.classGroupStudent.createMany({ data: [mid, slots[1].startAt, new Date('2026-12-10T00:00:00+09:00')].map((joinedAt, i) => ({ studentId: i + 3, classGroupId: section.id, joinedAt })) })
  await syncMembers()
  await db.attendance.createMany({ data: [...slots.map((s, i) => ({ sessionId: s.id, studentId: 3, status: i ? 'PRESENT' : 'ABSENT' })), { sessionId: slots[0].id, studentId: 4, status: 'PRESENT' }] })
  const filter = `?classGroupId=${section.id}&from=2026-11-30T15:00:00Z&to=2026-12-05T14:59:59Z`
  const stats17 = await request(admin, 'GET', 'service/attendance/stats' + filter)
  assert.deepEqual(stats17.summary, { classes: 1, students: 3, sessions: 5, slots: 10, attended: 5, rate: 50 })
  assert.deepEqual(stats17.students.map(r => [r.total, r.attended, r.unrecorded, r.rate]), [[5,4,0,80],[5,1,4,20],[0,0,0,null]])
  assert.equal((await request(admin, 'GET', `service/attendance/stats?classGroupId=${section.id}&to=2026-11-15`)).students.length, 3)
  const exported = await app.inject({ method: 'GET', url: '/api/service/attendance/export' + filter, headers: { authorization: 'Bearer ' + admin } })
  const book = new (require('exceljs').Workbook)()
  await book.xlsx.load(exported.rawPayload)
  assert.deepEqual(book.worksheets.map(s => s.rowCount), [6,7,2])
  assert.deepEqual(book.worksheets[2].getRow(2).values.slice(2), [3,5,10,5,1,0,'50%'])
  const exam = await eligibility(db, 3, 'Asia/Tokyo', '2026-12-05')
  assert.deepEqual([exam.total, exam.attended, exam.rate, exam.rate! >= 90], [4,4,100,true])
  const screen = await checkinState(slots[0])
  assert.deepEqual([screen.total, screen.recordedCount, screen.presentCount], [2,2,1])
  const h = await hours({ dataScope: 'ALL', perms: [], campusId } as any, { classIds: [section.id, empty.id], from: '2026-12-01', to: '2026-12-05' })
  assert.deepEqual(h.lessons.filter(s => s.missing).map(s => s.id), [blank.id])
  const learner = await db.student.findUniqueOrThrow({ where: { id: 3 } })
  const month = (await attendance([learner], 'Asia/Tokyo', '2026-12', 1, new Date())).get(3)![0]
  assert.deepEqual([month.expected, month.attended, month.absent, month.missing, month.rate], [5,4,1,0,80])
  const report = (await buildReportSnapshot(3, '2026-12-01', '2026-12-05', [])).snapshot.attendance
  assert.deepEqual([report.sessions, report.recorded, report.attended, report.rate], [5,5,4,80])
  await computeAlerts({ studentIds: [3] })
  const alert = await db.studentAlert.findFirstOrThrow({ where: { studentId: 3, kind: 'LOW_RATE' } })
  assert.deepEqual(JSON.parse(alert.detail), { rate: 80, recorded: 5, attended: 4, unrecorded: 0 })
  assert.equal((await previewSession(slots[0].id))!.students, 3)
  assert.equal((await request(admin, 'GET', `schedule/sessions/${slots[0].id}`)).classGroup._count.students, 3)

  const { studentClasses } = await import('../server/src/lib/membership.ts')
  const midnight = await db.session.create({ data: { campusId, kind: 'CLASS', classGroupId: next.id, title: 'midnight', startAt: new Date('2026-12-16T14:00:00Z'), endAt: new Date('2026-12-16T15:00:00Z') } })
  assert.equal((await request(admin, 'GET', sheet(midnight.id))).students.length, 0)
  assert.equal(await db.session.count({ where: { id: midnight.id, OR: await studentClasses(db, a.id) } }), 0)
  const paper = await db.paper.create({ data: { title: 'P', status: 'PUBLISHED', targets: { create: [old, next].map(g => ({ classGroupId: g.id })) } } })
  await db.quizAttempt.create({ data: { paperId: paper.id, studentId: b.id, submittedAt: past.endAt, status: 'SUBMITTED', score: 80, maxScore: 100 } })
  const { paperAnalysis } = await import('../server/src/modules/quiz/analysis.ts')
  assert.equal((await paperAnalysis(paper.id, { classGroupId: old.id })).n, 1)
  assert.equal((await paperAnalysis(paper.id, { classGroupId: next.id })).n, 0)
  const test = await request(admin, 'POST', 'grades/assessments', { name: 'Midterm', kind: '小测', examDate: past.startAt, campusId, classGroupId: old.id, conf: { subjects: [{ key: 'jp', name: 'JP', max: 100 }] } })
  assert.equal(await db.assessmentScore.count({ where: { assessmentId: test.id } }), 2)
  await db.assessmentScore.deleteMany({ where: { assessmentId: test.id } })
  await request(admin, 'POST', `grades/assessments/${test.id}/students`, { fromClass: true })
  assert.equal(await db.assessmentScore.count({ where: { assessmentId: test.id } }), 2)
  assert.equal((await request(admin, 'GET', `report/batch/count?classGroupId=${old.id}&fromDate=2026-11-01&toDate=2026-11-30`)).count, 2)
  const local = await staff('local', true)
  await db.role.updateMany({ where: { name: 'local' }, data: { dataScope: 'CAMPUS' } })
  const remote = await db.classGroup.create({ data: { name: 'Other campus', campusId: west.id, teacherId: teacher.id } })
  const addTo = (id: number, studentIds: number[], date?: string) => request(admin, 'POST', `schedule/classes/${id}/students`, { studentIds, date })
  await addTo(remote.id, [6], '2026-12-01')
  const remoteLesson = await db.session.create({ data: { campusId: west.id, teacherId: teacher.id, classGroupId: remote.id, title: 'remote', kind: 'CLASS', startAt: previous.startAt, endAt: previous.endAt } })
  // 本班老师跨校区任课，名单照样能看，和 v1.7 一致
  await request(teacher.token, 'GET', roster(remote.id))
  await request(teacher.token, 'GET', `service/attendance/classes/${remote.id}/students`)
  await request(teacher.token, 'PUT', sheet(remoteLesson.id), { records: [{ studentId: 6, status: 'PRESENT' }] })
  const detail = await request(local.token, 'GET', 'students/6')
  assert.deepEqual(detail.periods, [{ locked: true, start: '2026-12-01', end: null }])
  assert.deepEqual(detail.classGroups, [])
  await request(local.token, 'POST', roster(next.id) + '/transfer', { ...change, targetId: remote.id }, 404)
  await db.student.update({ where: { id: 7 }, data: { campusId: west.id } })
  await addTo(empty.id, [7])
  await request(local.token, 'DELETE', `schedule/classes/${empty.id}/students/7`)
  assert.equal(await db.classMembership.count({ where: { studentId: 7 } }), 0)
  const original = await db.classMembership.create({ data: { studentId: 8, classGroupId: empty.id, startAt: new Date('2026-12-01T15:00:00+09:00'), source: 'UPGRADE' } })
  assert.deepEqual(await request(admin, 'GET', `${roster(empty.id)}/impact?start=2026-12-01&end=2026-12-15&periodId=${original.id}`), [])
  const edited = await request(admin, 'POST', roster(empty.id) + '/period', { studentId: 8, periodId: original.id, start: '2026-12-01', end: '2026-12-15' })
  assert.equal(edited.startAt, original.startAt.toISOString())
  const cls = await group('Transfer'), dest = await group('Destination')
  await addTo(cls.id, [9,10])
  const onDay = await lesson(cls.id, '2026-12-17')
  await request(admin, 'PUT', sheet(onDay.id), { records: [{ studentId: 10, status: 'PRESENT' }] })
  await request(admin, 'DELETE', `schedule/classes/${cls.id}/students/10`, undefined, 400)
  const scheduled = await lesson(dest.id, '2026-12-20')
  const vip = await db.vipPackage.create({ data: { name: 'VIP', studentId: 9, totalHours: 5 } })
  await db.session.create({ data: { kind: 'VIP', title: 'VIP', campusId, startAt: scheduled.startAt, endAt: scheduled.endAt, vipPackageId: vip.id } })
  const { periodId, updatedAt } = (await list(cls.id)).find(r => r.id === 9)
  const destPath = roster(cls.id) + '/transfer', body = { targetId: dest.id, date: '2026-12-18', students: [{ id: 9, periodId, updatedAt }] }
  const preview = await request(admin, 'POST', destPath, { ...body, preview: true })
  assert.deepEqual(preview.hits, [{ id: 9, dates: ['2026-12-20 09:00'] }])
  await request(admin, 'POST', destPath, body, 409)
  await request(admin, 'POST', destPath, { ...body, force: preview.force })
  for (const [day, before] of [['2026-12-17', true], ['2026-12-18', false]] as const) {
    assert.equal((await list(cls.id, '?date=' + day)).some(r => r.id === 9 && r.current), before)
    assert.equal((await list(dest.id, '?date=' + day)).some(r => r.id === 9 && r.current), !before)
  }
  await request(admin, 'DELETE', `schedule/classes/${cls.id}/students/9?periodId=${periodId}&updatedAt=${updatedAt}`, undefined, 409)
  await addTo(cls.id, [11], '2026-12-18')
  const moved = await lesson(cls.id, '2026-12-19')
  await db.sessionNotice.create({ data: { sessionId: moved.id, status: 'SCHEDULED', startAt: onDay.startAt, endAt: onDay.endAt, updatedAt: new Date(Date.now() - 180000) } })
  const { sendChanges } = await import('../server/src/modules/schedule/notices.ts')
  RULES.scheduleNotice = true
  await sendChanges()
  const messages = await db.notification.findMany({ where: { studentId: { in: [9,10,11] } }, orderBy: { studentId: 'asc' } })
  assert.deepEqual(messages.map(m => m.title.split('：')[0]), ['课程取消','课程调整','新排课程'])
  const weekly = await group('Weekly')
  await addTo(weekly.id, [12], '2026-12-01')
  await lesson(weekly.id, '2026-12-04')
  const second = await lesson(weekly.id, '2026-12-11')
  await db.session.update({ where: { id: second.id }, data: { startAt: new Date(+second.startAt + 1800000), endAt: new Date(+second.endAt + 1800000) } })
  const { extendWeeklyClasses } = await import('../server/src/modules/schedule/extend.ts')
  RULES.sessionRoomRequired = false
  await extendWeeklyClasses(1)
  assert.equal(await db.session.count({ where: { classGroupId: weekly.id, startAt: { gt: new Date() } } }), 1)
  const large = await group('500'), largeTarget = await group('500 next')
  await db.student.createMany({ data: Array.from({ length: 500 }, (_, i) => ({ studentNo: `N${i}`, name: `Name${i}`, campusId, enrolledAt: joinedAt })) })
  const names = Array.from({ length: 500 }, (_, i) => `Name${i}`)
  const pasted = await request(admin, 'POST', `service/attendance/classes/${large.id}/students`, { importText: [...names,'n1'].join('\n'), date: '2026-12-01' })
  assert.deepEqual([pasted.added, pasted.unmatched[0].line], [500,'n1'])
  const people = await db.student.findMany({ where: { studentNo: { startsWith: 'N' } } })
  const late = people.at(-1)!
  const extra = await group('Overlap')
  await addTo(extra.id, [late.id], '2026-12-01')
  const other = await lesson(extra.id, '2026-12-02')
  assert.equal((await findConflicts(db, [{ classGroupId: large.id, startAt: other.startAt, endAt: other.endAt }]))[0].filter(c => c.sessionId === other.id).length, 1)
  RULES.residenceIncludeVip = true
  await lesson(large.id, '2026-12-03')
  const many = await attendance(people, 'Asia/Tokyo', '2026-12', 1, new Date())
  assert.deepEqual([many.size, many.get(late.id)![0].expected], [500,2])
  await request(admin, 'POST', roster(large.id) + '/transfer', { targetId: largeTarget.id, date: '2026-12-28', students: people.map(({ id }) => ({ id })) })
  assert.equal((await list(largeTarget.id)).filter(r => r.counterpart === '500').length, 500)
  await db.session.createMany({ data: Array.from({ length: 199 }, (_, i) => {
    const startAt = new Date(Date.parse('2026-12-04T00:00:00+09:00') + i * 3600000)
    return { campusId, classGroupId: large.id, startAt, endAt: new Date(+startAt + 3600000), title: `Bulk ${i}`, kind: 'CLASS' }
  }) })
  await db.$executeRaw`INSERT INTO Attendance (sessionId, studentId, status)
    SELECT s.id, m.studentId, 'PRESENT' FROM Session s JOIN ClassMembership m ON m.classGroupId = s.classGroupId WHERE s.classGroupId = ${large.id}`
  const bulk = await request(admin, 'GET', `service/attendance/stats?classGroupId=${large.id}`)
  assert.equal(bulk.students.length, 500)
  assert.ok(bulk.students.every(s => s.total === 200 && s.present === 200 && s.unrecorded === 0))
  // 模拟另一进程在本进程缓存有效时登记预约；先被分钟探测发现，边界前后分别校验权限和通知。
  const { ensureMembers } = await import('../server/src/lib/membership.ts')
  const { studentPaperWhere } = await import('../server/src/modules/quiz/service.ts')
  const { dispatchScheduledClassNotices } = await import('../server/src/modules/service/notices.ts')
  const due = await group('Due'), when = new Date('2026-12-18T00:00:00+09:00')
  await ensureMembers()
  await db.classMembership.create({ data: { classGroupId: due.id, studentId: 13, startAt: when } })
  const scheduledPaper = await db.paper.create({ data: { title: 'Due', status: 'PUBLISHED', targets: { create: { classGroupId: due.id } } } })
  const visible = async () => db.paper.count({ where: { id: scheduledPaper.id, AND: [await studentPaperWhere(13, campusId)] } })
  const notice = await db.notice.create({ data: { campusId, classGroupId: due.id, title: 'Due', content: 'Due', publishedAt: when, audience: 'STUDENT' } })
  mock.timers.tick(+when - Date.now() - 10_000)
  assert.equal(await visible(), 0)
  mock.timers.tick(10_000)
  assert.equal(await dispatchScheduledClassNotices(new Date(), notice.id), 1)
  assert.equal(await visible(), 1)
  const { withLock } = await import('../server/src/lib/lock.ts')
  const { leaveClass } = await import('../server/src/lib/membership.ts')
  const { codeAt, stepOf } = await import('../server/src/modules/learning/checkin.ts')
  RULES.studentCheckIn = true
  const live = await lesson(due.id, '2026-12-18')
  const secret = randomUUID()
  await db.sessionCheckin.create({ data: { sessionId: live.id, secret, expiresAt: new Date(Date.now() + 300000) } })
  const st = await db.student.findUniqueOrThrow({ where: { id: 13 } })
  const token = signToken(app, 'student', st.id, st.portalPasswordHash)
  const checkin = { sessionId: live.id, code: codeAt(secret, stepOf(Date.now())) }
  // 读完签到资格、尚未取得排课锁时，另一笔名单操作先提交。
  const find = db.session.findMany
  let raced = false
  const intercept = async (q: any) => {
    const rows = await find(q)
    if (!raced && q.select?.checkin) {
      raced = true
      await withLock('schedule', tx => leaveClass(tx, { classGroupId: due.id, studentIds: [13], at: when, source: 'MANUAL' }))
    }
    return rows
  }
  db.session.findMany = intercept as typeof find
  try { await request(token, 'POST', 'learning/portal/checkin', checkin, 400) } finally { db.session.findMany = find }
  assert.ok(raced)
  await request(admin, 'PUT', sheet(live.id), { records: [{ studentId: 13, status: 'PRESENT' }] }, 400)
  assert.equal(await db.attendance.count({ where: { sessionId: live.id } }), 0)
  const batch = await group('Batch'), remove = roster(batch.id) + '/remove'
  await request(admin, 'POST', `schedule/classes/${batch.id}/students`, { studentIds: [14], date: '2026-12-01' })
  await request(admin, 'POST', `schedule/classes/${batch.id}/students`, { studentIds: [15], date: '2026-12-12' })
  const students = await list(batch.id)
  await request(demo.token, 'POST', remove, { students }, 403)
  await request(teacher.token, 'POST', remove, { students }, 404)
  await request(admin, 'POST', roster(section.id) + '/remove', { students }, 400)
  assert.match((await request(admin, 'POST', remove, { students, date: '2026-12-09' }, 400)).message, /S14/)
  const staleRows = [students[0], { ...students[1], updatedAt: joinedAt.toISOString() }]
  assert.match((await request(admin, 'POST', remove, { students: staleRows }, 409)).message, /S14/)
  assert.equal((await list(batch.id)).length, 2)
  await request(admin, 'POST', remove, { students })
  assert.equal((await list(batch.id)).length, 0)
  assert.match((await request(admin, 'POST', remove, { students }, 409)).message, /S13/)

  // 本进程刚查过、另一进程才登记，登记和生效都在一分钟内。零点后立即发布作业。
  const lateGroup = await group('Last minute'), boundary = new Date('2026-12-19T00:00:00+09:00')
  await request(admin, 'POST', `schedule/classes/${batch.id}/students`, { studentIds: [14] })
  mock.timers.tick(+boundary - Date.now() - 15_000)
  await ensureMembers()
  mock.timers.tick(5_000)
  await db.$transaction([
    db.classMembership.updateMany({ where: { classGroupId: batch.id, studentId: 14, endAt: null }, data: { endAt: boundary } }),
    db.classMembership.create({ data: { classGroupId: lateGroup.id, studentId: 14, startAt: boundary } }),
  ])
  mock.timers.tick(10_000)
  await publish(batch.id, 400)
  const lateHw = await publish(lateGroup.id)
  assert.equal(await db.assignmentTarget.count({ where: { assignmentId: lateHw.id, studentId: 14 } }), 1)
  console.log('PASS: membership', checks, 'requests')
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
