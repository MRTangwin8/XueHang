/** 根目录运行 node --import tsx scripts/check-academic.mts。仅在全新临时 SQLite 中建表，从项目 schema 生成完整 SQL。 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-academic-'))
const file = join(dir, 'test.db')
Object.assign(process.env, {
  DATA_DIR: dir, DATABASE_URL: 'file:' + file.replaceAll('\\', '/'), JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'no-web'), PRISMA_HIDE_UPDATE_MESSAGE: '1',
})
const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema', '--script'], {
  cwd: server, encoding: 'utf8', windowsHide: true,
})
const sqlite = new (require('better-sqlite3'))(file)
try { sqlite.exec(sql) } finally { sqlite.close() }
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const { RULES } = await import('../server/src/dict.ts')
const app = await buildApp({ jobs: false })
let checks = 0
async function send(token: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const r = await app.inject({ method, url: '/api/' + (/^(service|schedule)\//.test(path) ? path : 'academic/' + path), payload, headers: { authorization: 'Bearer ' + token } })
  assert.equal(r.statusCode, expected, method + ' ' + path + ': ' + r.body.slice(0, 350))
  checks++
  return r.json()
}
async function staff(name: string, campusId: number, code: string, ...otherCodes: string[]) {
  const role = await db.role.create({ data: { name, dataScope: code === '*' ? 'ALL' : 'CAMPUS', permissions: { create: [code, ...otherCodes].map(code => ({ code })) } } })
  const u = await db.user.create({ data: { name, staffNo: name, campusId, identity: 'TEACHER', passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
}
const { notifyLectures } = await import('../server/src/modules/academic/jobs.ts')
try {
  const { id: campusId } = await db.campus.create({ data: { code: 'E', name: 'East', timezone: 'Asia/Shanghai' } })
  const { id: west } = await db.campus.create({ data: { code: 'W', name: 'West' } })
  const { token: admin } = await staff('Admin', campusId, '*')
  const { token: manager, id: teacherId } = await staff('East', campusId, 'academic.manage')
  const other = await staff('West', west, 'academic.manage')
  const reader = await staff('Reader', campusId, 'schedule.view')
  const own = await staff('Own', campusId, 'schedule.own')
  async function pupil(name: string, campusId: number) {
    const s = await db.student.create({ data: { campusId, studentNo: name, name } })
    return { id: s.id, token: signToken(app, 'student', s.id, null) }
  }
  const member = await pupil('A', campusId)
  const outsider = await pupil('B', campusId)
  const away = await pupil('C', west)
  RULES.academicEnabled = false
  await send(manager, 'GET', 'terms', undefined, 403)
  await send(member.token, 'GET', 'portal/terms', undefined, 403)
  RULES.academicEnabled = true
  const dates = { campusId, name: 'Spring', startDate: '2099-03-02', endDate: '2099-05-04', status: 'ACTIVE', note: 'private' }
  const term = await send(manager, 'POST', 'terms', dates)
  const termId = term.id
  const foreign = await send(other.token, 'POST', 'terms', { ...dates, campusId: west })
  await send(other.token, 'GET', 'terms/' + termId, undefined, 403)
  await send(manager, 'PUT', 'terms/' + foreign.id, dates, 403)
  await send(manager, 'POST', 'terms', { ...dates, regEnd: '2099-02-01' }, 400)
  assert.equal((await send(member.token, 'GET', 'portal/terms'))[0].note, undefined)
  const table = [{ no: 1, start: '09:00', end: '10:00' }, { no: 2, start: '10:00', end: '11:30' }]
  await send(manager, 'PUT', 'periods/' + campusId, [table[1]], 400)
  await send(manager, 'PUT', 'periods/' + campusId, [table[0], { ...table[1], start: '09:45' }], 400)
  await send(manager, 'PUT', 'periods/' + campusId, table)
  await send(other.token, 'PUT', 'periods/' + west, table)
  assert.deepEqual(await send(manager, 'GET', 'periods/' + campusId), table)
  await send(other.token, 'GET', 'periods/' + campusId, undefined, 403)
  await send(admin, 'PUT', 'categories', ['必修', '选修', '自由', '语言'])
  await db.program.create({ data: { name: 'Language', campusId, requirements: JSON.stringify({ totalCredits: 6, byCategory: [{ category: '语言', minCredits: 2 }] }) } })
  await send(admin, 'PUT', 'categories', ['必修', '选修', '自由'], 400)
  const def = { campusId, code: 'M01', name: 'Math', credits: 1.5, category: '必修' }
  const course = await send(manager, 'POST', 'courses', def)
  await send(manager, 'POST', 'courses', def, 400)
  await send(admin, 'POST', 'courses', { ...def, campusId: null }, 400)
  const shared = await send(admin, 'POST', 'courses', { ...def, campusId: null, code: 'GEN' })
  await send(manager, 'POST', 'courses', { ...def, code: 'GEN' }, 400)
  await send(manager, 'DELETE', 'courses/' + shared.id, undefined, 403)
  const second = await send(manager, 'POST', 'courses', { ...def, code: 'M02', prerequisiteIds: [course.id] })
  await send(manager, 'PUT', 'courses/' + course.id, { ...def, prerequisiteIds: [second.id] }, 400)
  await send(manager, 'PUT', 'courses/' + course.id, { ...def, prerequisiteIds: [course.id] }, 400)
  const room = async (campusId: number, name: string) => (await db.room.create({ data: { campusId, name } })).id
  const a = await room(campusId, '101'), b = await room(campusId, '102'), w = await room(west, '201')
  const weekday = new Date('2099-03-02T00:00:00Z').getUTCDay() || 7
  const slot = { weekday, period: 1, roomId: a }
  const body = { termId, courseId: course.id, teacherId, capacity: 10, slots: [slot], syllabus: { plan: [{ week: 1, topic: 'Calculus' }] } }
  await send(manager, 'POST', 'sections', { ...body, slots: [{ ...slot, roomId: w }] }, 403)
  await send(manager, 'POST', 'sections', { ...body, teacherId: other.id }, 403)
  assert.equal(await db.classGroup.count(), 0)
  const section = await send(manager, 'POST', 'sections', body)
  const { classGroupId } = section
  const westRoster = await staff('WestRoster', west, 'class.manage', 'attendance.manage')
  const classPath = `schedule/classes/${classGroupId}`
  const rosterPath = `service/attendance/classes/${classGroupId}/students`
  const detail = await send(admin, 'GET', classPath)
  assert.equal(detail.rosterLocked, true)
  assert.equal(detail.section, undefined)
  assert.equal((await send(admin, 'GET', rosterPath)).classGroup.rosterLocked, true)
  await send(westRoster.token, 'GET', classPath, undefined, 403)
  await send(westRoster.token, 'GET', rosterPath, undefined, 403)
  await send(admin, 'PUT', classPath, { campusId: west }, 400)
  await send(admin, 'DELETE', classPath, undefined, 400)
  const path = 'sections/' + section.id
  const group = await db.classGroup.findUniqueOrThrow({ where: { id: classGroupId } })
  assert.equal(group.name, 'Math（Spring）')
  assert.equal(group.startDate!.toISOString(), '2099-03-01T16:00:00.000Z')
  await send(manager, 'DELETE', 'terms/' + termId, undefined, 400)
  await send(manager, 'DELETE', 'courses/' + course.id, undefined, 400)
  await send(other.token, 'POST', path + '/generate', {}, 403)
  await send(reader.token, 'POST', path + '/generate', {}, 403)
  await send(manager, 'POST', 'sections', { ...body, courseId: second.id, slots: [{ ...slot, period: 2, roomId: b }] })
  await send(other.token, 'POST', 'sections', { ...body, termId: foreign.id, courseId: shared.id, teacherId: other.id, slots: [{ ...slot, roomId: w }] })
  const { withLock } = await import('../server/src/lib/lock.ts')
  const { joinClass, leaveClass } = await import('../server/src/lib/membership.ts')
  const registration = { classGroupId, studentIds: [member.id], source: 'REGISTRATION' as const }
  await withLock('schedule', tx => joinClass(tx, registration))
  const query = '?termId=' + termId
  assert.equal((await send(member.token, 'GET', 'portal/syllabus' + query + '&q=calc&period=1&weekday=' + weekday)).sections.length, 1)
  assert.equal((await send(member.token, 'GET', 'portal/syllabus' + query + '&category=必修')).sections.length, 2)
  await send(away.token, 'GET', 'portal/syllabus' + query, undefined, 403)
  assert.equal((await send(outsider.token, 'GET', 'portal/timetable' + query)).sections.length, 0)
  assert.equal((await send(reader.token, 'GET', 'timetable' + query + '&roomId=' + a)).sections.length, 1)
  assert.equal((await send(own.token, 'GET', 'timetable' + query)).sections.length, 0)
  await db.setting.create({ data: { key: 'wage', value: JSON.stringify({ holidays: ['2099-03-09'] }) } })
  for (const [date, roomId, teacher] of [['16', a, reader.id], ['23', b, teacherId]] as const) {
    await db.session.create({ data: { campusId, title: 'Busy', kind: 'OTHER', roomId, teacherId: teacher,
      startAt: new Date('2099-03-' + date + 'T01:30Z'), endAt: new Date('2099-03-' + date + 'T02:30Z') } })
  }
  const generate = (preview = false) => send(manager, 'POST', path + '/generate', { preview })
  const parallel = await db.classGroup.create({ data: { campusId, name: 'Parallel' } })
  await withLock('schedule', tx => joinClass(tx, { ...registration, classGroupId: parallel.id, source: 'MANUAL' }))
  const clash = await db.session.create({ data: { campusId, classGroupId: parallel.id, kind: 'CLASS', title: 'Parallel',
    startAt: new Date('2099-03-02T01:00Z'), endAt: new Date('2099-03-02T02:00Z') } })
  assert.deepEqual((await generate(true)).conflicts[0].reasons, ['STUDENT'])
  await db.session.update({ where: { id: clash.id }, data: { status: 'CANCELLED' } })
  const preview = await generate(true)
  assert.equal(preview.generate.length, 7)
  assert.equal(preview.skipped[0].reason, 'HOLIDAY')
  assert.deepEqual(preview.conflicts.map((c: any) => c.reasons), [['ROOM'], ['TEACHER']])
  assert.equal(await db.session.count({ where: { classGroupId } }), 0)
  assert.deepEqual(await generate(), preview)
  await send(manager, 'DELETE', path, undefined, 400)
  const sessions = await db.session.findMany({ where: { classGroupId }, orderBy: { startAt: 'asc' } })
  assert.equal(sessions.length, 7)
  assert.equal(sessions[0].hours, 1)
  assert.equal(sessions[0].startAt.toISOString(), '2099-03-02T01:00:00.000Z')
  assert.equal(sessions.at(-1)!.startAt.toISOString(), '2099-05-04T01:00:00.000Z')
  const stale = new Date(Date.now() - 11 * 60_000)
  await db.session.updateMany({ where: { classGroupId }, data: { updatedAt: stale } })
  assert.equal(await notifyLectures(), 0)
  const first = sessions[0]
  const update = (id: number, data: object) => db.session.update({ where: { id }, data })
  await update(first.id, { roomId: b })
  await update(first.id, { startAt: new Date(+first.startAt + 900000) })
  assert.equal(await notifyLectures(), 0)
  await update(first.id, { updatedAt: stale })
  await db.session.create({ data: { classGroupId, campusId, teacherId, kind: 'CLASS', title: 'Extra', roomId: a,
    startAt: new Date(+first.startAt + 3600000), endAt: new Date(+first.endAt + 3600000), updatedAt: stale } })
  RULES.academicEnabled = false
  assert.equal(await notifyLectures(), 0)
  assert.equal(await db.notice.count(), 0)
  RULES.academicEnabled = true
  const sent = await Promise.all([notifyLectures(), notifyLectures()])
  assert.equal(sent[0] + sent[1], 1)
  assert.equal(await db.notice.count(), 1)
  assert.equal(await notifyLectures(), 0)
  const notice = await db.notice.findFirstOrThrow()
  assert.match(notice.content, /补讲/)
  assert.match(notice.content, /变更/)
  assert.deepEqual((await db.notification.findMany()).map(n => n.studentId), [member.id])
  const timetable = `/portal/academic/timetable?termId=${termId}`
  const link = `${timetable}&noticeId=${notice.id}`
  assert.equal((await db.notification.findFirstOrThrow()).link, link)
  const notices = 'service/portal/notices'
  assert.equal((await send(member.token, 'GET', notices)).total, 1)
  assert.equal((await send(outsider.token, 'GET', notices)).total, 0)
  await send(outsider.token, 'GET', notices + '/' + notice.id, undefined, 404)
  await send(member.token, 'GET', notices + '/' + notice.id)
  await update(first.id, { roomId: a })
  await update(first.id, { roomId: b, updatedAt: stale })
  assert.equal(await notifyLectures(), 0)
  await update(sessions[1].id, { status: 'CANCELLED', updatedAt: stale })
  assert.equal((await generate()).generate.length, 0)
  assert.equal(await db.session.count({ where: { classGroupId } }), 8)
  assert.equal(await notifyLectures(), 1)
  for (const [token, url] of [[manager, 'timetable'], [member.token, 'portal/timetable']]) {
    const result = await send(token, 'GET', url + query)
    assert.deepEqual(result.changes.map((r: any) => r.marks), [['TIME', 'ROOM'], ['MAKEUP'], ['CANCELLED']])
    if (token === member.token) assert.deepEqual(result.sections.map((s: any) => s.id), [section.id])
  }
  await send(manager, 'PUT', 'periods/' + campusId, [{ no: 1, start: '08:00', end: '09:00' }, table[1]])
  const shifted = (await send(member.token, 'GET', 'portal/timetable' + query)).changes.find(r => r.id === sessions[2].id)
  assert.deepEqual(shifted?.marks, ['TIME'])
  assert.equal(shifted.startAt, sessions[2].startAt.toISOString())
  assert.equal(shifted.endAt, sessions[2].endAt.toISOString())
  assert.equal((await generate(true)).skipped.filter((x: any) => x.reason === 'EXISTS').length, 7)
  await send(manager, 'PUT', 'periods/' + campusId, table)
  const lecture = sessions[2]
  await update(lecture.id, { noticeState: lecture.startAt.toISOString() + ':' + lecture.roomId, updatedAt: stale })
  assert.equal(await notifyLectures(), 0)
  await update(lecture.id, { noticeState: lecture.startAt.toISOString() + ':' + lecture.roomId })
  await send(admin, 'PUT', 'schedule/sessions/' + lecture.id, { endTime: '09:59' })
  await update(lecture.id, { updatedAt: stale })
  const previous = await db.notice.count()
  assert.equal(await notifyLectures(), 1)
  assert.equal(await notifyLectures(), 0)
  assert.equal(await db.notice.count(), previous + 1)
  await update(lecture.id, { endAt: lecture.endAt })
  const edit = await send(manager, 'PUT', path, { ...body, slots: [...section.slots, { ...slot, period: 2 }] })
  assert.equal(edit.slots[0].id, section.slots[0].id)
  const added = await generate()
  // 十周减去节假日、同日补讲和两节延续到 10:30 的占用。
  assert.equal(added.generate.length, 6)
  assert.equal(added.conflicts.filter((s: any) => s.termSlot === edit.slots[1].id).length, 3)
  assert.ok(added.generate.every((s: any) => s.termSlot === edit.slots[1].id))
  await send(manager, 'PUT', path, { ...body, slots: [edit.slots[1]] })
  const obsolete = (await generate(true)).obsolete
  assert.equal(obsolete.length, 6)
  assert.equal((await generate()).obsolete.length, 6)
  await update(obsolete[1].id, { note: 'changed after preview', updatedAt: new Date(+new Date(obsolete[1].updatedAt) + 1000) })
  await send(manager, 'POST', path + '/cancel-obsolete', { sessions: obsolete.slice(0, 2) }, 403)
  assert.equal((await generate(true)).obsolete.length, 6)
  await send(manager, 'POST', path + '/cancel-obsolete', { sessions: [obsolete[0]] })
  assert.equal((await generate(true)).obsolete.length, 5)
  await withLock('schedule', tx => leaveClass(tx, registration))
  await send(member.token, 'GET', notices + '/' + notice.id, undefined, 404)
  await db.notification.create({ data: { studentId: member.id, title: notice.title, link: timetable } })
  const otherLinks = await db.notification.count({ where: { link: { not: link } } })
  await send(admin, 'DELETE', 'service/notices/' + notice.id)
  assert.equal(await db.notification.count({ where: { link } }), 0)
  assert.equal(await db.notification.count(), otherLinks)
  const empty = await send(manager, 'POST', 'sections', { ...body, slots: [] })
  const confirmed = await db.session.create({ data: { classGroupId: empty.classGroupId, campusId, teacherId, kind: 'CLASS', title: 'Confirmed',
    startAt: first.startAt, endAt: first.endAt, status: 'CONFIRMED' } })
  await send(manager, 'DELETE', 'sections/' + empty.id, undefined, 400)
  await update(confirmed.id, { status: 'CANCELLED' })
  await send(manager, 'DELETE', 'sections/' + empty.id)
  assert.ok((await db.classGroup.findUniqueOrThrow({ where: { id: empty.classGroupId } })).deletedAt)
  assert.equal((await send(manager, 'GET', 'sections' + query)).sections.length, 2)
  const archived = 'sections/archived' + query
  const restore = `sections/${empty.id}/restore`
  assert.deepEqual((await send(manager, 'GET', archived)).map((s: { id: number }) => s.id), [empty.id])
  await send(other.token, 'GET', archived, undefined, 403)
  await send(other.token, 'POST', restore, undefined, 403)
  await send(admin, 'POST', `schedule/classes/${empty.classGroupId}/restore`, undefined, 400)
  await send(manager, 'POST', restore)
  assert.deepEqual(await send(manager, 'GET', archived), [])
  assert.equal((await send(manager, 'GET', 'sections' + query)).sections.length, 3)
  const required = await send(manager, 'POST', 'courses', { ...def, code: 'CORE' })
  const program = await db.program.create({ data: { name: 'Core', campusId, promotionRules: JSON.stringify([{ year: 1, requiredCourseIds: [required.id] }]) } })
  await send(manager, 'DELETE', 'courses/' + required.id, undefined, 400)
  const reviewed = await send(manager, 'POST', 'terms', { ...dates, name: 'Reviewed' })
  await db.promotionReview.create({ data: { type: 'PROMOTION', termId: reviewed.id, programId: program.id, campusId, year: 1, createdById: teacherId } })
  await send(manager, 'DELETE', 'terms/' + reviewed.id, undefined, 400)
  await send(admin, 'PUT', 'terms/' + reviewed.id, { ...dates, campusId: west }, 400)
  console.log('PASS: academic — ' + checks + ' HTTP checks, generation, notices, timetable, permissions and syllabus')
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
