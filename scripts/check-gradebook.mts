/** 根目录运行 node --import tsx scripts/check-gradebook.mts。仅在全新临时 SQLite 中建表，从项目 schema 生成完整 SQL。 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { summarize, quizCell, type Settings } from '../server/src/modules/gradebook/calc.ts'
import { letterFor, SCALE_PRESETS, scaleSchema } from '../server/src/lib/gradescale.ts'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-gradebook-'))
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
  const r = await app.inject({ method, url: '/api/gradebook/' + path, payload, headers: { authorization: 'Bearer ' + token } })
  assert.equal(r.statusCode, expected, method + ' ' + path + ': ' + r.body.slice(0, 350))
  checks++
  return path.endsWith('/export') ? r.rawPayload : r.json()
}
async function staff(name: string, campusId: number, code: string) {
  const role = await db.role.create({ data: { name, dataScope: 'CAMPUS', permissions: { create: { code } } } })
  const u = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
}
try {
  const settings: Settings = { categories: [{ id: 'x', name: 'X', weight: 30, dropLowest: 2 }, { id: 'y', name: 'Y', weight: 20, dropLowest: 0 }],
    missingPolicy: 'zero', quizBasis: 'best', scale: null }
  const cols = [1, 2, 3, 4].map(id => ({ id, categoryId: id === 4 ? 'y' : 'x' }))
  const marks = { 1: { status: 'scored', score: 4, max: 5 }, 2: { status: 'missing' }, 3: { status: 'scored', score: 60, max: 100 },
    4: { status: 'scored', score: 10, max: 20 } } as const
  assert.equal(summarize(settings, [], {}).total, null)
  assert.equal(summarize(settings, cols.slice(0, 2), marks).total, 40)
  assert.equal(summarize({ ...settings, missingPolicy: 'skip' }, cols.slice(0, 2), marks).total, 80)
  const dropped = summarize(settings, cols.slice(0, 3), marks)
  assert.deepEqual(dropped.categories[0].dropped, [2, 3])
  assert.equal(dropped.categories[1].skipped, true)
  assert.equal(dropped.total, 80)
  assert.equal(summarize(settings, cols, marks).total, 68)
  assert.equal(letterFor(90), 'A')
  assert.equal(letterFor(65, SCALE_PRESETS.japanese), '可')
  assert.ok(!scaleSchema.safeParse([{ letter: 'X', min: 0 }, { letter: 'Y', min: 0 }]).success)
  const now = new Date(), past = new Date(+now - 3600000), future = new Date(+now + 3600000), early = new Date(+now - 7200000)
  const tries = [7, 9, 9].map((score, id) => ({ id, score, maxScore: 10, needsGrading: id === 2, submittedAt: new Date(+early + id) })).reverse()
  const quiz = (basis: Settings['quizBasis']) => quizCell(tries, basis, true, past, false, now)
  assert.deepEqual(quiz('first'), { status: 'scored', score: 7, max: 10 })
  assert.deepEqual(quiz('best'), { status: 'scored', score: 9, max: 10 })
  assert.equal(quiz('last').status, 'ungraded')
  tries.push({ id: 3, score: 80, maxScore: 100, needsGrading: false, submittedAt: now })
  tries.push({ id: 4, score: 100, maxScore: 100, needsGrading: true, submittedAt: now })
  assert.deepEqual(quiz('best'), { status: 'scored', score: 9, max: 10 })
  assert.equal(quizCell(tries.filter(t => t.needsGrading), 'best', true, past, false, now).status, 'ungraded')
  const { id: campusId } = await db.campus.create({ data: { name: 'East', code: 'E' } })
  const west = await db.campus.create({ data: { name: 'West', code: 'W' } })
  const teacher = await staff('Teacher', campusId, 'homework.own'), token = teacher.token
  const sub = await staff('Sub', campusId, 'gradebook.own'), other = await staff('Other', campusId, 'course.own')
  const admin = await staff('Manager', campusId, 'grade.manage'), foreign = await staff('West', west.id, 'gradebook.manage')
  const students = []
  for (const name of ['Alice', 'Bruno', 'Carla', 'Dora', 'Elsewhere']) {
    const s = await db.student.create({ data: { campusId, name, studentNo: name } })
    students.push({ id: s.id, token: signToken(app, 'student', s.id, null) })
  }
  const [a, b, c, d, outsider] = students
  const { id: classGroupId } = await db.classGroup.create({ data: { campusId, name: 'Class', teacherId: teacher.id,
    students: { create: [a, b, c, d].map(s => ({ studentId: s.id, joinedAt: s === c || s === d ? now : early })) } } })
  await db.classMembership.createMany({ data: [a, b, c, d].map(s => ({ classGroupId, studentId: s.id, startAt: s === c || s === d ? now : early })) })
  // 两人都重新入班，测验截止时只有 Dora 在班。
  await db.classMembership.createMany({ data: [c, d].map(s => ({ classGroupId, studentId: s.id, startAt: early, endAt: new Date(+past + (s === c ? -1 : 1)) })) })
  const group2 = await db.classGroup.create({ data: { name: 'Other', campusId, teacherId: other.id } })
  for (const status of ['LATE', 'LEAVE', 'ABSENT']) await db.session.create({ data: { title: status, campusId, classGroupId, kind: 'CLASS',
    teacherId: sub.id, startAt: past, endAt: now, status: status === 'ABSENT' ? 'CANCELLED' : 'CONFIRMED',
    attendances: { create: { studentId: a.id, status } } } })
  const path = 'class/' + classGroupId, portal = 'portal/' + path
  const get = () => send(token, 'GET', path)
  const update = (body: object, expected = 200) => send(token, 'PUT', path + '/settings', body, expected)
  assert.equal((await get()).created, false)
  assert.equal(await db.gradebook.count(), 0)
  assert.equal((await send(token, 'GET', 'classes')).length, 1)
  assert.equal((await send(admin.token, 'GET', 'classes')).length, 2)
  for (const person of [other, sub, foreign]) await send(person.token, 'GET', path, undefined, 403)
  await update({ ...settings, scale: [{ letter: 'A', min: 60 }] }, 400)
  await update(settings)
  const add = (source: string, name: string, fields: object = {}, code = 200) =>
    send(token, 'POST', path + '/items', { categoryId: 'x', name, source, ...fields }, code)
  const manual = await add('MANUAL', 'Manual', { maxScore: 20 })
  const hidden = await add('MANUAL', 'Hidden', { maxScore: 10, visible: false, categoryId: 'y' })
  const score = (id: number, fields: object, code = 200) => send(token, 'PUT', 'items/' + id + '/scores', [{ studentId: a.id, ...fields }], code)
  await score(manual.id, { score: 21 }, 400)
  await score(manual.id, { studentId: outsider.id, score: 10 }, 400)
  const initialMark = await score(manual.id, { updatedAt: null, score: 15, note: 'internal' })
  await score(manual.id, { updatedAt: null, score: 10 }, 409)
  await score(manual.id, { updatedAt: initialMark.versions[0].updatedAt, score: 16 })
  await score(manual.id, { updatedAt: initialMark.versions[0].updatedAt, score: 10 }, 409)
  await score(hidden.id, { score: 1 })
  await update({ ...settings, categories: settings.categories.slice(0, 1) }, 400)
  await send(token, 'PATCH', 'items/' + manual.id, { maxScore: 10 }, 400)
  await send(sub.token, 'DELETE', 'items/' + manual.id, undefined, 403)
  await send(token, 'POST', path + '/items/sort', { ids: [hidden.id, manual.id] })
  const sorted = await get()
  assert.deepEqual(sorted.items.map((i: any) => i.id), [hidden.id, manual.id])
  const first = sorted.rows[0]
  assert.deepEqual([first.total, first.visibleTotal], [52, 80])
  assert.deepEqual(await send(a.token, 'GET', 'portal/list'), [])
  await send(a.token, 'GET', portal, undefined, 404)
  await send(token, 'POST', path + '/publish', { published: true })
  assert.equal((await send(a.token, 'GET', 'portal/list')).length, 1)
  await send(outsider.token, 'GET', portal, undefined, 404)
  const mine = await send(a.token, 'GET', portal)
  assert.deepEqual(mine.rows.map((r: any) => [r.studentId, r.total, r.letter]), [[a.id, 80, 'B']])
  assert.equal(mine.items.length, 1)
  assert.doesNotMatch(JSON.stringify(mine), /Bruno|Hidden|internal|overrides/)
  const adjust = (body: object, code = 200) => send(token, 'POST', path + '/overrides', { studentId: a.id, ...body }, code)
  await adjust({ score: 90, reason: ' ' }, 400)
  const original = await adjust({ updatedAt: first.updatedAt, score: 90, reason: 'confidential' })
  await adjust({ updatedAt: first.updatedAt, score: 55, reason: 'stale' }, 409)
  assert.equal(original.computed, 52)
  const changed = await adjust({ letter: 'S', reason: 'private' })
  const studentView = await send(a.token, 'GET', portal)
  assert.deepEqual([studentView.rows[0].total, studentView.rows[0].letter], [80, 'S'])
  assert.doesNotMatch(JSON.stringify(studentView), /private|confidential|reason|computed/)
  const page = (await get()).rows[0]
  assert.equal(page.overrides[1].revokedById, teacher.id)
  const wb = new (require('exceljs').Workbook)()
  await wb.xlsx.load(await send(token, 'GET', path + '/export'))
  const sheet = wb.worksheets[0], header = sheet.getRow(1).values
  for (const [title, value] of [['总分 (%)', page.total], ['学生可见 (%)', page.visibleTotal], ['等级', page.letter], ['Manual', 16]]) {
    assert.equal(sheet.getCell(2, header.indexOf(title)).value, value)
  }
  await send(foreign.token, 'DELETE', 'overrides/' + changed.id, undefined, 403)
  await send(token, 'DELETE', 'overrides/' + changed.id)
  assert.ok((await get()).rows[0].overrides.every((o: any) => o.revokedAt && o.revokedById === teacher.id))
  await score(manual.id, { excused: true })
  assert.equal((await get()).rows[0].visibleTotal, null)
  await score(manual.id, { excused: false })
  assert.equal((await get()).rows[0].visibleTotal, 80)

  const examData = { name: 'Exam', kind: 'TEST', examDate: past, createdById: teacher.id,
    subjects: JSON.stringify({ subjects: [{ key: 'math', name: 'Math', max: 30 }, { key: 'art', name: 'Art', max: 20 }] }) }
  const exam = await db.assessment.create({ data: { ...examData, campusId, classGroupId, scores: { create: [
    { studentId: a.id, total: 38, scores: '{"math":20,"art":18}' }, { studentId: b.id, absent: true }] } } })
  const westExam = await db.assessment.create({ data: { ...examData, campusId: west.id } })
  const makePaper = (id: number, practiceMode = false) => db.paper.create({ data: { title: 'Quiz', practiceMode, status: 'PUBLISHED',
    closeAt: past, assessmentIds: String(exam.id), targets: { create: { classGroupId: id } } } })
  const p = await makePaper(classGroupId), practice = await makePaper(classGroupId, true), outside = await makePaper(group2.id)
  await db.quizOverride.create({ data: { studentId: a.id, paperId: p.id, closeAt: future } })
  await db.quizAttempt.create({ data: { studentId: b.id, paperId: p.id, status: 'SUBMITTED', submittedAt: early, score: 7, maxScore: 10, needsGrading: true } })
  const hwData = { campusId, title: 'HW', dueAt: past, maxScore: 15, status: 'CLOSED', assessmentId: exam.id }
  const hw = await db.assignment.create({ data: { ...hwData, classGroupId,
    targets: { create: [{ studentId: a.id, dueAt: future }, { studentId: b.id, exempt: true }, { studentId: d.id }] },
    submissions: { create: [{ studentId: d.id, version: 1, status: 'GRADED', score: 14 }, { studentId: d.id, version: 2, status: 'RETURNED' }] } } })
  const otherHw = await db.assignment.create({ data: { ...hwData, classGroupId: group2.id } })
  for (const [source, sourceId] of [['QUIZ', practice.id], ['QUIZ', outside.id], ['HOMEWORK', otherHw.id], ['ASSESSMENT', westExam.id]]) {
    await add(String(source), 'Invalid', { sourceId }, 400)
  }
  const q = await add('QUIZ', 'Q', { sourceId: p.id }), h = await add('HOMEWORK', 'H', { sourceId: hw.id })
  await db.paper.update({ where: { id: p.id }, data: { status: 'DRAFT' } })
  assert.ok(!(await send(token, 'GET', path + '/sources')).some((s: any) => s.source === 'QUIZ'))
  const unpublished = await get()
  assert.deepEqual(unpublished.warnings.unpublished, ['Q'])
  assert.ok(unpublished.rows.every((r: any) => r.cells[q.id].status === 'notAssigned'))
  await db.paper.update({ where: { id: p.id }, data: { status: 'PUBLISHED' } })
  const options = await send(token, 'GET', path + '/sources')
  assert.deepEqual(options.filter((s: any) => s.source === 'QUIZ').map((s: any) => s.sourceId), [p.id])
  assert.ok(options.some((s: any) => s.source === 'ASSESSMENT' && s.subjectKey === 'math' && s.duplicate))
  const math = await add('ASSESSMENT', 'Math', { sourceId: exam.id, subjectKey: 'math' })
  const att = await add('ATTENDANCE', 'Rate')
  const result = await get()
  assert.equal(result.warnings.duplicates.length, 2)
  const status = (id: number) => result.rows.map((r: any) => r.cells[id].status)
  assert.deepEqual(status(q.id), ['notDue', 'ungraded', 'notAssigned', 'missing'])
  assert.deepEqual(status(h.id), ['notDue', 'excused', 'notAssigned', 'ungraded'])
  assert.deepEqual(status(math.id), ['scored', 'missing', 'ungraded', 'ungraded'])
  assert.deepEqual(result.rows[0].cells[math.id], { status: 'scored', score: 20, max: 30 })
  assert.deepEqual(result.rows[0].cells[att.id], { status: 'scored', score: 1, max: 2 })
  assert.equal(result.rows[1].cells[att.id].status, 'notDue')
  await send(token, 'PATCH', 'items/' + att.id, { fromDate: now.toISOString(), visible: false })
  assert.equal((await get()).rows[0].cells[att.id].status, 'notDue')
  await send(token, 'PATCH', 'items/' + att.id, { fromDate: future.toISOString(), toDate: past.toISOString() }, 400)
  const total = await add('ASSESSMENT', 'Exam total', { sourceId: exam.id })
  const renamed = settings.categories.map(c => ({ ...c, name: 'New ' + c.name, weight: 40 }))
  await update({ ...settings, categories: renamed, scale: [{ letter: 'OK', min: 40 }, { letter: 'NG', min: 0 }] })
  const updated = await get()
  assert.deepEqual(updated.rows[0].cells[total.id], { status: 'scored', score: 38, max: 50 })
  assert.equal(updated.rows[0].letter, 'OK')
  assert.equal(updated.items.find((i: any) => i.id === manual.id).categoryId, 'x')
  assert.equal(updated.rows[0].visibleTotal, (await send(a.token, 'GET', portal)).rows[0].total)
  const unequal = { ...JSON.parse(examData.subjects), totalMode: 'avg', scoreStep: 1 }
  await db.assessment.update({ where: { id: exam.id }, data: { subjects: JSON.stringify(unequal) } })
  assert.equal((await get()).rows[0].cells[total.id].max, 25)
  const boss = await staff('Exam admin', campusId, '*')
  const assessment = async (method: 'POST' | 'PUT' | 'GET' | 'DELETE', suffix: string, payload?: object, expected = 200) => {
    const res = await app.inject({ method, url: '/api/grades/assessments' + suffix, payload, headers: { authorization: 'Bearer ' + boss.token } })
    assert.equal(res.statusCode, expected, res.body.slice(0, 250))
    return res.json()
  }
  const base = { campusId, name: 'Test', kind: '小测', examDate: past.toISOString(), conf: unequal }
  await assessment('POST', '', base, 400)
  const manualExam = { ...base, conf: { ...unequal, totalMode: 'manual' }, studentIds: [a.id] }
  const url = '/' + (await assessment('POST', '', manualExam)).id
  const opened = await assessment('GET', url)
  await assessment('PUT', url + '/scores', { rows: [{ studentId: a.id, total: 51 }] }, 400)
  await assessment('PUT', url + '/scores', { rows: [{ studentId: a.id, total: 50 }] })
  await assessment('PUT', url, { ...manualExam, updatedAt: opened.updatedAt }, 409)
  await assessment('POST', url + '/publish', { published: true, updatedAt: opened.updatedAt }, 409)
  await assessment('DELETE', `${url}/students/${a.id}?updatedAt=${encodeURIComponent(opened.rows[0].updatedAt)}`, undefined, 409)
  await assessment('DELETE', `${url}?updatedAt=${encodeURIComponent(opened.updatedAt)}`, undefined, 409)
  await assessment('PUT', url, { ...manualExam, campusId: west.id }, 400)
  await assessment('PUT', url, { ...manualExam, conf: { ...manualExam.conf, subjects: [unequal.subjects[0]] } }, 400)
  const blank = '/' + (await assessment('POST', '', { ...manualExam, classGroupId, studentIds: [] })).id
  await assessment('PUT', blank, { ...manualExam, campusId: west.id, classGroupId })
  const moved = await assessment('GET', blank)
  assert.equal(moved.classGroupId, null)
  assert.deepEqual(moved.rows, [])
  await db.assessmentScore.updateMany({ where: { assessmentId: opened.id }, data: { total: 60 } })
  await assessment('PUT', url, { ...manualExam, note: 'legacy' })
  await assessment('PUT', url + '/scores', { rows: [{ studentId: a.id, total: 60, comment: 'legacy' }] })
  assert.equal((await assessment('GET', url)).rows[0].total, 60)
  await assessment('PUT', url, { ...manualExam, conf: { ...unequal, totalMode: 'sum' } })
  await assessment('PUT', url + '/scores', { configVersion: opened.configVersion, rows: [{ studentId: a.id, total: 40 }] }, 409)
  await score(q.id, { score: 3 }, 400)
  await score(q.id, { excused: true })
  assert.equal((await get()).rows[0].cells[q.id].status, 'excused')
  await send(token, 'DELETE', 'items/' + q.id)
  assert.equal(await db.gradebookScore.count({ where: { itemId: q.id } }), 0)
  await db.classGroupStudent.delete({ where: { classGroupId_studentId: { classGroupId, studentId: a.id } } })
  await send(a.token, 'GET', portal, undefined, 404)
  RULES.portalModules = RULES.portalModules.filter(k => k !== 'grades')
  await send(b.token, 'GET', 'portal/list', undefined, 403)
  console.log('PASS: gradebook calculations, access, sources, portal, adjustments and Excel; ' + checks + ' HTTP checks')
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
