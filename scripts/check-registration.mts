/** 项目根目录：node --import tsx scripts/check-registration.mts。使用进程内请求和空白临时 SQLite。 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/)
const dir = mkdtempSync(join(tmpdir(), 'xh-registration-'))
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
const { drawOrder, phase } = await import('../server/src/modules/academic/registration.ts')
const app = await buildApp({ jobs: false })
let checks = 0
async function send(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const url = '/api/' + (path.startsWith('schedule/') || path.startsWith('service/') ? '' : 'academic/') + path
  const res = await app.inject({ method, url, payload, headers: { authorization: 'Bearer ' + token } })
  assert.equal(res.statusCode, expected, `${method} ${url}: ${res.statusCode} ${res.body.slice(0, 350)}`)
  checks++
  return res.json()
}
try {
  const { id: campusId } = await db.campus.create({ data: { name: 'East', code: 'E' } })
  const west = await db.campus.create({ data: { name: 'West', code: 'W' } })
  const program = await db.program.create({ data: { name: 'Science', campusId } })
  async function pupil(name: string, year = 1, site = campusId, programId: number | null = null) {
    const s = await db.student.create({ data: { campusId: site, name, studentNo: name, academicYear: year, programId } })
    return { id: s.id, token: signToken(app, 'student', s.id, null) }
  }
  async function staff(name: string, campusId: number, codes: string[]) {
    const role = await db.role.create({ data: { name, dataScope: 'CAMPUS', permissions: { create: codes.map(code => ({ code })) } } })
    const u = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
    return signToken(app, 'staff', u.id, u.passwordHash)
  }
  const registrar = await staff('Registrar', campusId, ['academic.register'])
  const unrelated = await staff('Read', campusId, ['schedule.view'])
  const manager = await staff('Manager', campusId, ['class.manage', 'attendance.manage', 'academic.manage'])
  const other = await staff('Other', west.id, ['academic.register'])
  const a = await pupil('A'), b = await pupil('B'), c = await pupil('C', 3, campusId, program.id), d = await pupil('D', 2)
  const away = await pupil('West', 1, west.id)
  const plus = (hours: number) => new Date(Date.now() + hours * 3600000)
  const term = await db.academicTerm.create({ data: { campusId, name: 'Spring', status: 'ACTIVE', startDate: plus(-48), endDate: plus(48),
    regStart: plus(-24), regEnd: plus(2), changeEnd: plus(4) } })
  const query = '?termId=' + term.id, root = 'registration/', portal = 'portal/registration/'
  assert.equal(phase(term, term.regStart!), 'OPEN')
  assert.equal(phase(term, term.regEnd!), 'CHANGE')
  assert.equal(phase(term, term.changeEnd!), 'CLOSED')
  const set = (data: object) => db.academicTerm.update({ where: { id: term.id }, data })
  async function section(name: string, period: number, mode = 'FCFS', capacity: number | null = null, id?: number) {
    const courseId = id ?? (await db.academicCourse.create({ data: { name, category: 'Core', code: name, credits: 2, campusId } })).id
    const group = await db.classGroup.create({ data: { name, campusId } })
    return db.academicSection.create({ data: { termId: term.id, courseId, classGroupId: group.id, selectionMode: mode, capacity,
      slots: JSON.stringify([{ id: randomUUID(), weekday: 1, period }]) } })
  }
  async function checkMembers() {
    for (const s of await db.academicSection.findMany()) {
      const rows = await db.courseRegistration.findMany({ where: { sectionId: s.id, status: 'CONFIRMED' }, orderBy: { studentId: 'asc' } })
      const group = await db.classGroupStudent.findMany({ where: { classGroupId: s.classGroupId }, orderBy: { studentId: 'asc' } })
      assert.equal(s.seatsTaken, rows.length)
      assert.ok(s.capacity == null || s.seatsTaken <= s.capacity)
      assert.deepEqual(rows.map(r => r.studentId), group.map(r => r.studentId))
    }
  }
  const one = await section('Math', 1, 'FCFS', 1)
  RULES.academicEnabled = false
  await send(a.token, 'GET', 'portal/registration' + query, undefined, 403)
  await send(registrar, 'GET', 'registration' + query, undefined, 403)
  await send(a.token, 'POST', portal + one.id, {}, 403)
  RULES.academicEnabled = true
  await send(registrar, 'GET', 'terms')
  await send(unrelated, 'GET', root + one.id, undefined, 403)
  await send(other, 'GET', root + one.id, undefined, 403)
  await send(away.token, 'POST', portal + one.id, {}, 403)
  await send(a.token, 'GET', root + one.id, undefined, 403)
  await send(registrar, 'POST', root + one.id + '/batch', { studentIds: [away.id] }, 403)
  const pair = await Promise.all([a, b].map(st => send(st.token, 'POST', portal + one.id, { studentId: c.id })))
  assert.deepEqual(pair.map(r => r.status).sort(), ['CONFIRMED', 'WAITLIST'])
  const [winner, wait] = pair[0].status === 'CONFIRMED' ? [a, b] : [b, a]
  await send(c.token, 'DELETE', portal + one.id, undefined, 400)
  await send(winner.token, 'POST', portal + one.id, {}, 400)
  await checkMembers()
  const mine = (token: string) => send(token, 'GET', 'portal/registration' + query)
  await send(wait.token, 'DELETE', portal + one.id)
  assert.equal((await send(wait.token, 'POST', portal + one.id, {})).status, 'WAITLIST')
  const waiting = (await mine(wait.token)).rows[0]
  assert.equal(waiting.position, 1)
  const staffWaiting = (await send(registrar, 'GET', root + one.id)).rows.find(r => r.studentId === wait.id)
  assert.equal((await mine(winner.token)).confirmed, 2)
  assert.equal((await send(registrar, 'GET', 'registration' + query)).sections[0].waiting, 1)
  assert.equal((await send(registrar, 'GET', root + 'student/' + wait.id + query)).rows[0].status, 'WAITLIST')
  await send(manager, 'DELETE', 'sections/' + one.id, undefined, 400)
  for (const base of ['schedule/classes/', 'service/attendance/classes/']) {
    const url = base + one.classGroupId + '/students'
    await send(manager, 'POST', url, { studentIds: [c.id] }, 400)
    await send(manager, 'DELETE', url + '/' + winner.id, undefined, 400)
  }
  const batch = (id: number, studentIds: number[], force = false) => send(registrar, 'POST', root + id + '/batch', { studentIds, force, reason: 'Override' })
  assert.equal((await batch(one.id, [c.id], true)).count, 0)
  const conflict = await section('Biology', 1)
  await send(winner.token, 'POST', portal + conflict.id, {}, 400)
  await send(wait.token, 'POST', portal + conflict.id, {}, 400)
  assert.equal((await batch(conflict.id, [winner.id], true)).count, 0)
  const repeat = await section('Math2', 2, 'FCFS', null, one.courseId)
  await send(winner.token, 'POST', portal + repeat.id, {}, 400)
  const draw = await section('Literature', 3, 'LOTTERY', 1)
  const drawUrl = root + draw.id + '/lottery'
  assert.equal((await send(c.token, 'POST', portal + draw.id, {})).status, 'APPLIED')
  await send(c.token, 'DELETE', portal + draw.id)
  for (const st of [a, b, c]) assert.equal((await send(st.token, 'POST', portal + draw.id, {})).status, 'APPLIED')
  await send(registrar, 'POST', drawUrl, {}, 400)
  await set({ regEnd: plus(-1) })
  await send(d.token, 'POST', portal + draw.id, {}, 400)
  const noApplicants = await section('No applicants', 9, 'LOTTERY', 1)
  assert.equal((await send(registrar, 'POST', root + noApplicants.id + '/lottery', {})).count, 0)
  assert.deepEqual((await send(registrar, 'GET', root + noApplicants.id)).lottery.ranking, [])
  await send(registrar, 'POST', drawUrl, { kind: 'YEAR' })
  await send(registrar, 'POST', drawUrl, {}, 400)
  const { lottery, rows } = await send(registrar, 'GET', root + draw.id)
  assert.equal(lottery.ranking[0].studentId, c.id)
  assert.deepEqual(lottery.ranking.map((r: any) => r.status), ['CONFIRMED', 'WAITLIST', 'WAITLIST'])
  assert.deepEqual(drawOrder(lottery.seed, lottery.priority, [...lottery.ranking].reverse()).map(r => r.studentId), lottery.ranking.map((r: any) => r.studentId))
  assert.equal(rows.filter((r: any) => r.position === 1).length, 1)
  assert.equal(await db.notification.count(), 3)
  const confirmed = '?expectedStatus=CONFIRMED'
  await send(winner.token, 'DELETE', portal + one.id + confirmed)
  await send(wait.token, 'DELETE', portal + one.id, undefined, 409)
  await send(registrar, 'DELETE', root + one.id + '/students/' + wait.id, undefined, 409)
  await send(wait.token, 'DELETE', portal + one.id + '?expectedStatus=WAITLIST', undefined, 409)
  assert.ok(waiting.updatedAt && waiting.updatedAt === staffWaiting.updatedAt)
  await send(registrar, 'DELETE', root + one.id + '/students/' + wait.id + '?updatedAt=' + staffWaiting.updatedAt, undefined, 409)
  assert.equal((await db.courseRegistration.findFirstOrThrow({ where: { sectionId: one.id, studentId: wait.id } })).status, 'CONFIRMED')
  assert.equal(await db.notification.count({ where: { studentId: wait.id } }), 2)
  await checkMembers()
  const required = await section('Required', 4, 'FIXED')
  await send(c.token, 'POST', portal + required.id, {}, 400)
  assert.equal((await send(registrar, 'GET', root + required.id + '/candidates?programId=' + program.id + '&academicYear=3')).length, 1)
  assert.equal((await send(registrar, 'POST', root + required.id + '/batch', { programId: program.id, academicYear: 3 })).count, 1)
  const next = await section('Advanced', 5)
  await db.academicCourse.update({ where: { id: next.courseId }, data: { prerequisiteIds: JSON.stringify([required.courseId]) } })
  await send(c.token, 'POST', portal + next.id, {}, 400)
  await db.courseGrade.create({ data: { courseId: required.courseId, studentId: c.id, kind: 'TRANSFER', status: 'CONFIRMED', credits: 2 } })
  RULES.academicCreditCap = 5
  await send(c.token, 'POST', portal + next.id, {}, 400)
  await set({ creditCap: 0 })
  await send(c.token, 'POST', portal + next.id, {})
  await db.courseGrade.create({ data: { courseId: next.courseId, studentId: winner.id, status: 'CONFIRMED', passed: true, credits: 2 } })
  await send(winner.token, 'POST', portal + next.id, {}, 400)
  await send(registrar, 'POST', root + next.id + '/batch', { studentIds: [d.id], force: true }, 400)
  await set({ creditCap: 1, changeEnd: plus(-0.5) })
  await send(wait.token, 'DELETE', portal + one.id + confirmed, undefined, 400)
  await send(d.token, 'POST', portal + next.id, {}, 400)
  const mixed = await batch(next.id, [d.id, winner.id], true)
  assert.equal(mixed.count, 1)
  assert.equal(mixed.items.find((v: any) => v.ok).id, d.id)
  assert.match((await db.registrationLog.findFirstOrThrow({ where: { sectionId: next.id, studentId: d.id } })).detail!, /Override/)
  await send(registrar, 'DELETE', root + draw.id + '/students/' + c.id + confirmed)
  await set({ creditCap: 0 })
  const skippedId = lottery.ranking[1].studentId
  await db.student.update({ where: { id: skippedId }, data: { status: 'LEFT' } })
  const promotion = await send(registrar, 'POST', root + draw.id + '/promote')
  assert.equal(promotion.studentId, lottery.ranking[2].studentId)
  assert.equal(promotion.skipped[0].studentId, skippedId)
  assert.ok(promotion.skipped[0].reason)
  await db.student.update({ where: { id: skippedId }, data: { status: 'ENROLLED' } })
  await send(registrar, 'POST', root + draw.id + '/promote', {}, 400)
  await checkMembers()

  // 不同科目并发申请也不能绕过学分上限。每次只记录本人已确认的名额。
  await set({ creditCap: 3, regEnd: plus(2), changeEnd: plus(4) })
  const e = await pupil('E'), f = await pupil('F'), g = await pupil('G'), h = await pupil('H')
  const first = await section('Language', 6, 'FCFS', 1), second = await section('History', 7)
  const concurrent = await Promise.all([first, second].map(s => app.inject({ method: 'POST', url: '/api/academic/' + portal + s.id,
    headers: { authorization: 'Bearer ' + h.token } })))
  assert.deepEqual(concurrent.map(r => r.statusCode).sort(), [200, 400])
  checks += concurrent.length
  await send(h.token, 'DELETE', portal + (concurrent[0].statusCode === 200 ? first.id : second.id) + confirmed)
  await checkMembers()
  // 第一位候补暂时超学分：本次顺延给第二位；恢复资格后仍排在最前。
  for (const st of [e, f, g]) await send(st.token, 'POST', portal + first.id, {})
  await send(f.token, 'POST', portal + second.id, {})
  // 先选课再改时间割，也不能把同一个学员已确认和候补的科目改到同一节。
  const teacher = await db.user.create({ data: { identity: 'TEACHER', staffNo: 'Teacher', name: 'Teacher', campusId, passwordHash: randomUUID() } })
  const room = await db.room.create({ data: { name: 'Room', campusId } })
  await send(manager, 'PUT', 'periods/' + campusId, Array.from({ length: 8 }, (_, i) => ({ no: i + 1, start: `${10+i}:00`, end: `${11+i}:00` })))
  const reschedule = (period: number, expected = 200) => send(manager, 'PUT', 'sections/' + second.id, {
    termId: term.id, courseId: second.courseId, teacherId: teacher.id, slots: [{ weekday: 1, period, roomId: room.id }],
  }, expected)
  assert.equal((await reschedule(6, 400)).message, '与已选或已申请的科目时间冲突')
  assert.equal((await reschedule(8)).slots[0].period, 8)
  await send(e.token, 'DELETE', portal + first.id + confirmed)
  assert.equal((await mine(g.token)).confirmed, 2)
  assert.equal((await mine(f.token)).rows.find((r: any) => r.sectionId === first.id).position, 1)
  await send(f.token, 'DELETE', portal + second.id + confirmed)
  await send(g.token, 'DELETE', portal + first.id + confirmed)
  assert.equal((await mine(f.token)).confirmed, 2)
  await checkMembers()
  const queue = await section('Queue', 9, 'FCFS', 1)
  const pupils = await Promise.all(['Q1','Q2','Q3','Q4','Q5','Q6'].map(n=>pupil(n)))
  const [q1,q2,q3,q4,q5,q6] = pupils
  for (const person of pupils.slice(0,4)) await send(person.token,'POST',portal+queue.id,{})
  const transfer = (studentId:number) => db.student.update({where:{id:studentId},data:{campusId:west.id}})
  await transfer(q2.id)
  await send(manager,'PUT','sections/'+queue.id,{termId:term.id,courseId:queue.courseId,teacherId:teacher.id,slots:[],capacity:3})
  assert.equal((await mine(q3.token)).confirmed,2)
  assert.equal((await mine(q4.token)).confirmed,2)
  for (const row of [(await mine(q3.token)).rows[0], (await send(registrar,'GET',root+queue.id)).rows.find(r=>r.studentId===q3.id)]) {
    assert.equal(row.status, 'CONFIRMED')
    assert.equal(row.position, undefined)
  }
  await transfer(q1.id)
  assert.ok((await send(registrar,'GET',root+queue.id)).rows.some(r=>r.studentId===q1.id))
  const remove = root+queue.id+'/students/'+q1.id
  await send(other,'DELETE',remove,undefined,403)
  await send(registrar,'DELETE',remove+confirmed)
  assert.equal((await send(q5.token,'POST',portal+queue.id,{})).status,'CONFIRMED')
  await transfer(q5.id)
  await send(q5.token,'DELETE',portal+queue.id+confirmed)
  assert.equal((await batch(queue.id,[q6.id])).count,1)
  const gated = await section('Windows', 10, 'FCFS', 1)
  for (const name of ['Seat','Waiting']) await send((await pupil(name)).token,'POST',portal+gated.id,{})
  async function expand(capacity: number, seats = 1) {
    await send(manager,'PUT','sections/'+gated.id,{termId:term.id,courseId:gated.courseId,teacherId:teacher.id,slots:[],capacity})
    assert.equal((await db.academicSection.findUniqueOrThrow({where:{id:gated.id}})).seatsTaken,seats)
  }
  await set({status:'CLOSED'})
  await expand(2)
  await set({status:'ACTIVE',regEnd:plus(-2),changeEnd:plus(-1)})
  await expand(3)
  await set({changeEnd:plus(2)})
  await db.classGroup.update({where:{id:gated.classGroupId},data:{status:'ENDED'}})
  await expand(4)
  await db.classGroup.update({where:{id:gated.classGroupId},data:{status:'ACTIVE'}})
  await expand(5,2)
  await checkMembers()
  console.log(`PASS: registration — ${checks} HTTP checks; seats, roster, queue, lottery replay, eligibility, terms and scope`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
