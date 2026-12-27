/** 项目根目录：node --import tsx scripts/check-homework-course.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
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
const dir = mkdtempSync(join(tmpdir(), 'xh-homework-'))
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
  await app.ready()
  const { RULES } = await import('../server/src/dict.ts')
  const teacher = await staff('Teacher', campusId, ['*'])
  const learner = (name: string) => db.student.create({ data: { name, studentNo: name, campusId } })
  const a = await learner('Alice'), b = await learner('Bob')
  const token = signToken(app, 'student', a.id, null)
  const group = await db.classGroup.create({ data: { name: 'Class', campusId, teacherId: teacher.id } })
  const { remindDueSoon } = await import('../server/src/modules/homework/jobs.ts')
  const { notifyPublished } = await import('../server/src/modules/course/jobs.ts')
  const { startOfZonedDay, dayjs, DEFAULT_TZ, fmtZoned } = await import('../server/src/lib/time.ts')
  const { DICTS } = await import('../server/src/dict.ts')
  const colleague = await staff('Colleague', campusId, ['*'])
  const path = 'homework/assignments'
  const dueAt = new Date(Date.now() + 3_600_000).toISOString()
  const body = { title: 'Essay', maxScore: 100, dueAt, classGroupId: group.id, publish: true }
  const post = (url: string, payload: object, status = 200) => request(teacher.token, 'POST', url, payload, status)
  await post(path, body, 400)
  assert.equal(await db.assignment.count(), 0)
  const { withLock } = await import('../server/src/lib/lock.ts')
  const { joinClass: joinMember, leaveClass } = await import('../server/src/lib/membership.ts')
  const member = (studentId: number) => ({ classGroupId: group.id, studentIds: [studentId], source: 'MANUAL' as const })
  const joinClass = (studentId: number) => withLock('schedule', tx => joinMember(tx, { ...member(studentId), at: new Date(Date.now() - 2 * 86_400_000) }))
  await joinClass(a.id)
  const url = '/uploads/hw/202612/' + 'a'.repeat(32) + '.pdf'
  await db.homeworkFile.create({ data: { userId: teacher.id, url, name: 'a.pdf', size: 10 } })
  const { id } = await post(path, { ...body, attachments: [url] })
  const hw = path + '/' + id
  const beforeReminder = await request(teacher.token, 'GET', hw)
  assert.equal((await Promise.all([remindDueSoon(), remindDueSoon()])).reduce((x,y) => x+y), 1)
  const notice = await db.notification.findFirstOrThrow({ where: { studentId: a.id, title: { startsWith: '作业即将截止' } } })
  assert.ok(notice.content?.includes(fmtZoned(new Date(dueAt), 'MM-DD HH:mm')))
  const edit = { ...body, title: 'Edited', attachments: [url], updatedAt: beforeReminder.updatedAt, editDigest: beforeReminder.editDigest }
  const saved = await request(colleague.token, 'PUT', hw, edit)
  await request(teacher.token, 'PUT', hw, { ...edit, title: 'Old' }, 409)
  await request(colleague.token, 'PUT', hw, { ...edit, ...saved, title: 'Edited twice' })
  assert.equal(await remindDueSoon(), 0)
  await post(hw + '/remind', {})
  await post(hw + '/remind', {}, 400)
  const submit = (text: string, status = 200) => request(token, 'POST', 'homework/portal/' + id + '/submit', { text }, status)
  const initial = await request(token, 'GET', 'homework/portal/' + id)
  assert.ok(initial.updatedAt)
  const first = await request(token, 'POST', 'homework/portal/' + id + '/submit', { text: 'V1', updatedAt: initial.updatedAt })
  await request(teacher.token, 'DELETE', hw, undefined, 400)
  await db.submission.update({ where: { id: first.id }, data: { submittedAt: new Date(Date.now() - 20000) } })
  await request(token, 'POST', 'homework/portal/' + id + '/submit', { text: 'Old tab', updatedAt: initial.updatedAt }, 409)
  const second = await submit('V2')
  const grade = (sid: number) => 'homework/submissions/' + sid + '/grade'
  const mark = { action: 'grade', score: 90 }
  await post(grade(first.id), mark, 400)
  const exempt = (value: boolean) => request(teacher.token, 'PUT', hw + '/targets/' + a.id, { exempt: value })
  await exempt(true)
  assert.equal((await request(teacher.token, 'GET', 'homework/todo')).homework.length, 0)
  assert.equal((await request(teacher.token, 'GET', path + '?todo=true')).total, 0)
  await exempt(false)
  const version = (await request(token, 'GET', 'homework/portal/' + id)).submissions[0].updatedAt
  await post(grade(second.id), { ...mark, updatedAt: version })
  await post(grade(second.id), { ...mark, updatedAt: version, score: 80 }, 409)
  await submit('V3', 400)
  for (const maxScore of [50, null]) await request(teacher.token, 'PUT', hw, { ...body, maxScore }, 400)
  await post(hw + '/status', { status: 'CLOSED' })
  await post(grade(second.id), { action: 'return', feedback: 'Again' }, 400)
  await post(grade(second.id), mark)
  const transfer = { mode: 'new', kind: DICTS.assessmentKinds[0], examDate: dueAt }
  const transferUrl = hw + '/to-grades'
  const hwOnly = await staff('HwOnly', campusId, ['homework.manage'])
  await request(hwOnly.token, 'GET', hw + '/grade-targets', undefined, 403)
  const west = await db.campus.create({ data: { name: 'West', code: 'W' } })
  const outside = await staff('Outside', west.id, ['homework.own', 'grade.manage'])
  await db.assignment.update({ where: { id }, data: { teacherId: outside.id } })
  await request(outside.token, 'POST', transferUrl, transfer, 403)
  const race = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url: '/api/' + transferUrl, payload: transfer, headers: { authorization: 'Bearer ' + teacher.token } })))
  assert.ok(race.some(r => r.statusCode === 200) && race.every(r => [200, 409].includes(r.statusCode)), race.map(r => r.body).join())
  assert.equal(await db.assessment.count(), 1)
  const exam = await db.assessment.findFirstOrThrow()
  await post(transferUrl, { ...transfer, publish: true, expectedTargetId: null }, 409)
  assert.equal((await db.assessment.findUniqueOrThrow({ where: { id: exam.id } })).published, false)
  await db.assignment.update({ where: { id }, data: { remindedAt: new Date() } })
  await post(transferUrl, { ...transfer, expectedTargetId: exam.id })
  const conf = JSON.parse(exam.subjects)
  conf.subjects.push({ key: 'math', name: 'Math', max: 100 })
  await db.assessment.update({ where: { id: exam.id }, data: { subjects: JSON.stringify(conf) } })
  await db.assessmentScore.updateMany({ where: { assessmentId: exam.id }, data: { scores: JSON.stringify({ math: 85 }), comment: 'keep' } })
  await post(transferUrl, transfer)
  const row = await db.assessmentScore.findFirstOrThrow()
  assert.deepEqual(JSON.parse(row.scores!), { math: 85, ['hw' + id]: 90 })
  assert.equal(row.total, 175)
  assert.equal(row.comment, 'keep')
  await request(outside.token, 'GET', hw + '/grade-targets', undefined, 404)
  const small = await post(path, { ...body, maxScore: 10 })
  const smallSub = await request(token, 'POST', 'homework/portal/' + small.id + '/submit', { text: 'Small' })
  await post(grade(smallSub.id), { action: 'grade', score: 9 })
  const append = { ...transfer, mode: 'append', assessmentId: exam.id }
  const smallUrl = path + '/' + small.id + '/to-grades'
  const setConf = (config: object) => db.assessment.update({ where: { id: exam.id }, data: { subjects: JSON.stringify(config) } })
  await setConf({ ...conf, totalMode: 'avg' })
  await post(smallUrl, append, 400)
  await setConf({ ...conf, subjects: [...conf.subjects, { key: 'hw' + small.id, name: 'Manual', max: 100 }] })
  await post(smallUrl, append, 400)
  await setConf({ ...conf, subjects: Array.from({ length: 30 }, (_, i) => ({ key: 'm' + i, name: 'M', max: 100 })) })
  await post(smallUrl, append, 400)
  assert.equal((await db.assessmentScore.findUniqueOrThrow({ where: { id: row.id } })).total, 175)
  await setConf(conf)
  const manager = await staff('Manager', campusId, ['homework.manage', 'grade.manage'])
  await request(manager.token, 'POST', smallUrl, append)
  assert.equal((await db.assessmentScore.findUniqueOrThrow({ where: { id: row.id } })).total, 184)
  await post(grade(smallSub.id), { action: 'grade', score: 4 })
  await request(teacher.token, 'PUT', path + '/' + small.id, { ...body, maxScore: 5 })
  const otherRow = await db.assessmentScore.create({ data: { assessmentId: exam.id, studentId: b.id, scores: JSON.stringify({ ['hw' + small.id]: 8 }), total: 8 } })
  await post(smallUrl, append, 400)
  assert.equal((await db.assessmentScore.findUniqueOrThrow({ where: { id: otherRow.id } })).total, 8)
  await db.assessmentScore.update({ where: { id: row.id }, data: { absent: true, scores: null, total: null } })
  await post(transferUrl, transfer, 409)
  assert.equal((await db.assessmentScore.findUniqueOrThrow({ where: { id: row.id } })).absent, true)
  const other = await post(path, body)
  await request(teacher.token, 'DELETE', path + '/' + other.id)
  await request(token, 'POST', 'homework/portal/' + other.id + '/submit', { text: 'late' }, 404)
  const concurrent = await post(path, body)
  const send = (method: 'DELETE' | 'POST', url: string, auth: string, payload?: object) =>
    app.inject({ method, url: '/api/' + url, payload, headers: { authorization: 'Bearer ' + auth } })
  const submitPath = 'homework/portal/' + concurrent.id + '/submit'
  const [del, submitted] = await Promise.all([
    send('DELETE', path + '/' + concurrent.id, teacher.token), send('POST', submitPath, token, { text: 'V1' }),
  ])
  assert.ok((del.statusCode === 200 && submitted.statusCode === 404) || (del.statusCode === 400 && submitted.statusCode === 200), del.body + submitted.body)
  const editable = await post(path, body)
  const original = await db.submission.create({ data: { assignmentId: editable.id, studentId: a.id, text: 'V1', submittedAt: new Date(Date.now() - 20000) } })
  const [graded, replaced] = await Promise.all([
    send('POST', grade(original.id), teacher.token, mark), send('POST', 'homework/portal/' + editable.id + '/submit', token, { text: 'V2' }),
  ])
  assert.deepEqual([graded.statusCode, replaced.statusCode].sort(), [200, 400], graded.body + replaced.body)
  const history = await db.submission.findMany({ where: { assignmentId: editable.id }, orderBy: { version: 'asc' } })
  assert.deepEqual(history.map(s => s.status), graded.statusCode === 200 ? ['GRADED'] : ['REPLACED', 'SUBMITTED'])

  await joinClass(b.id)
  const latecomer = signToken(app, 'student', b.id, null)
  const course = 'course/classes/' + group.id
  const unit = await post(course + '/units', { title: 'Only homework', hidden: false })
  await post('course/units/' + unit.id + '/items', { kind: 'HOMEWORK', assignmentId: id })
  assert.equal((await request(latecomer, 'GET', 'course/portal/classes')).length, 0)
  assert.equal((await request(token, 'GET', 'course/portal/classes'))[0].unitCount, 1)
  assert.equal((await Promise.all([notifyPublished(), notifyPublished()])).reduce((x,y) => x+y), 1)
  assert.equal(await db.notification.count({ where: { studentId: b.id } }), 0)
  const paper = await db.paper.create({ data: { title: 'Quiz', status: 'PUBLISHED', campusId } })
  await post('course/units/' + unit.id + '/items', { kind: 'QUIZ', paperId: paper.id })
  await db.quizAttempt.createMany({ data: [{ score: 9, maxScore: 10, needsGrading: true }, { score: 80, maxScore: 100, needsGrading: false }]
    .map(attempt => ({ ...attempt, paperId: paper.id, studentId: a.id, status: 'SUBMITTED' })) })
  const quiz = (await request(token, 'GET', 'course/portal/classes/' + group.id)).units[0].items.find((i: any) => i.kind === 'QUIZ').quiz
  assert.deepEqual([quiz.attempts, quiz.best, quiz.maxScore], [2, 80, 100])
  const openedUnit = (await request(teacher.token, 'GET', course)).units[0]
  assert.ok(openedUnit.updatedAt)
  const updateUnit = (body: object, status = 200) => request(teacher.token, 'PUT', 'course/units/' + unit.id, body, status)
  const hidden = await updateUnit({ updatedAt: openedUnit.updatedAt, summary: 'Private', hidden: true })
  await updateUnit({ title: 'Legacy', summary: '', hidden: false, publishAt: null, sessionId: null, notify: true }, 409)
  await updateUnit({ updatedAt: openedUnit.updatedAt, title: 'Old tab', summary: '', hidden: false }, 409)
  const renamed = await updateUnit({ updatedAt: hidden.updatedAt, title: 'New title' })
  const afterEdit = (await request(teacher.token, 'GET', course)).units[0]
  assert.deepEqual([afterEdit.summary, afterEdit.hidden, afterEdit.updatedAt], ['Private', true, renamed.updatedAt])
  await updateUnit({ updatedAt: renamed.updatedAt, hidden: false })
  const session = (classGroupId: number, startAt: Date, status = 'SCHEDULED') => db.session.create({ data: {
    campusId, classGroupId, title: 'Class', kind: 'CLASS', status, startAt, endAt: new Date(+startAt + 3600000),
  } })
  const today = startOfZonedDay(new Date())
  const tomorrow = dayjs().tz(DEFAULT_TZ).add(1, 'day').startOf('day').toDate()
  const lesson = await session(group.id, today)
  await session(group.id, new Date(+today - 1))
  await session(group.id, tomorrow)
  const cancelled = await session(group.id, today, 'CANCELLED')
  await post(course + '/units', { title: 'Invalid', sessionId: cancelled.id }, 400)
  const generate = () => post(course + '/generate', { items: [{ sessionId: lesson.id, title: 'Lesson' }] })
  const generated = await Promise.all([generate(), generate()])
  assert.equal(generated[0].created + generated[1].created, 1)
  const source = await db.courseUnit.findFirstOrThrow({ where: { sessionId: lesson.id } })
  assert.equal(+(await db.session.findUniqueOrThrow({ where: { id: lesson.id } })).updatedAt, +lesson.updatedAt)
  await post(course + '/units/batch', { action: 'schedule', unitIds: [source.id], daysBefore: 0, time: '18:00' })
  assert.equal(fmtZoned((await db.courseUnit.findUniqueOrThrow({ where: { id: source.id } })).publishAt!), fmtZoned(today, 'YYYY-MM-DD') + ' 18:00')
  const oldUnit = await db.courseUnit.create({ data: { classGroupId: group.id, sessionId: cancelled.id, title: 'Old' } })
  const oldVersion = (await request(teacher.token, 'GET', course)).units.find((u: any) => u.id === oldUnit.id).updatedAt
  await request(teacher.token, 'PUT', 'course/units/' + oldUnit.id, { title: 'Renamed', sessionId: cancelled.id, updatedAt: oldVersion })
  await request(teacher.token, 'PUT', 'course/units/' + oldUnit.id, { sessionId: null })
  await request(teacher.token, 'PUT', 'course/units/' + oldUnit.id, { sessionId: cancelled.id }, 400)
  const dst = await db.classGroup.create({ data: { name: 'Target', campusId, teacherId: teacher.id } })
  const target = await session(dst.id, tomorrow)
  const copy = { targetId: dst.id, unitIds: [source.id], startSessionId: target.id }
  const preview = await post(course + '/copy/preview', copy)
  await db.session.update({ where: { id: target.id }, data: { startAt: new Date(+tomorrow + 1000) } })
  await post(course + '/copy', { ...copy, mapping: preview.mapping }, 409)
  const fresh = await post(course + '/copy/preview', copy)
  await post(course + '/copy', { ...copy, mapping: fresh.mapping })
  await post(course + '/copy', { ...copy, mapping: fresh.mapping }, 409)
  RULES.studentCheckIn = true
  assert.deepEqual((await request(token, 'GET', 'learning/portal/checkin')).sessions.map((s: any) => s.id), [lesson.id])
  const midnight = await session(group.id, new Date(+tomorrow + 15 * 60000))
  const open = { secret: randomUUID(), expiresAt: new Date(Date.now() + 300000) }
  await db.sessionCheckin.createMany({ data: [midnight, cancelled, target, lesson].map(s => ({ sessionId: s.id, ...open })) })
  const listed = async () => (await request(token, 'GET', 'learning/portal/checkin')).sessions.map((s: any) => [s.id, s.open])
  assert.deepEqual(await listed(), [[lesson.id, true], [midnight.id, true]])
  await db.sessionCheckin.update({ where: { sessionId: midnight.id }, data: { closedAt: new Date() } })
  assert.deepEqual(await listed(), [[lesson.id, true]])
  await db.attendance.createMany({ data: [a,b].map(student => ({ sessionId: lesson.id, studentId: student.id, status: 'PRESENT', source: 'SELF' })) })
  await withLock('schedule', tx => leaveClass(tx, { ...member(b.id), at: today }))
  const state = await request(teacher.token, 'GET', 'learning/checkin/sessions/' + lesson.id)
  // 离班前已经签到的人仍算在这节课里，和出勤管理一致
  assert.equal(state.total, 2)
  assert.equal(state.selfCount, 2)
  assert.equal(await db.attendance.count({ where: { sessionId: lesson.id } }), 2)
  await db.studentAlert.createMany({ data: Array.from({ length: 501 }, () => ({ studentId: a.id, kind: 'ABSENCE', updatedAt: today })) })
  const alerts = await request(teacher.token, 'GET', 'learning/alerts?kind=ABSENCE&page=2&pageSize=500')
  assert.equal(alerts.counts.open, 501)
  assert.equal(alerts.rows.length, 1)
  console.log('PASS: homework, course, check-in and alerts;', checks, 'HTTP checks')
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
