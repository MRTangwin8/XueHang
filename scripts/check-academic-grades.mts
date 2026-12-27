/** 根目录运行 node --import tsx scripts/check-academic-grades.mts。仅在全新的临时 SQLite 数据库中运行。 */
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { calculateGpa, type Result } from '../server/src/modules/academic-grades/gpa.ts'

const rules = { includeFailed: true, retake: 'latest' } as const
const initial: Result = { id: 1, courseId: 1, termId: 1, status: 'CONFIRMED', kind: 'GRADE', course: { category: '必修' },
  credits: 2, passed: true, gp: 4, countsInGpa: true, term: { startDate: new Date('2026-01-01') } }
const retake = { ...initial, id: 2, termId: 2, gp: 2, term: { startDate: new Date('2026-09-01') } }
const fail = { ...initial, id: 3, courseId: 2, gp: 0, credits: 1, passed: false }
const passFail = { ...initial, id: 4, courseId: 3, gp: null, countsInGpa: false }
const transfer = { ...passFail, id: 5, courseId: 4, kind: 'TRANSFER', termId: null, term: null, credits: 4 }
const mixed = [retake, fail, passFail, transfer, initial, { ...initial, status: 'DRAFT', courseId: 5 }]
const summary = calculateGpa(mixed, rules, null, 2)
assert.equal(summary.gpa, 1.33)
assert.equal(summary.earned, 8)
assert.deepEqual(summary.termGpa, { 1: 2.67, 2: 2 })
assert.equal(calculateGpa(mixed, { ...rules, includeFailed: false }, null, 0).gpa, 2)
assert.equal(calculateGpa(mixed, { ...rules, retake: 'best' }, null, 0).gpa, 2.67)
assert.equal(calculateGpa([passFail, transfer], rules, null, 0).gpa, null)
assert.equal(calculateGpa([initial, { ...retake, passed: false, gp: 0 }], rules, null, 0).earned, 2)

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-grades-'))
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
async function send(token: string, method: 'GET' | 'POST' | 'PUT', path: string, payload?: object, expected = 200) {
  const r = await app.inject({ method, url: '/api/academic-grades/' + path, payload, headers: { authorization: 'Bearer ' + token } })
  assert.equal(r.statusCode, expected, method + ' ' + path + ': ' + r.body.slice(0, 350))
  checks++
  return r.json()
}
async function staff(name: string, campusId: number, code: string) {
  const role = await db.role.create({ data: { name, dataScope: code === '*' ? 'ALL' : 'CAMPUS', permissions: { create: { code } } } })
  const u = await db.user.create({ data: { name, staffNo: name, campusId, identity: 'TEACHER', passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
}
async function student(name: string, campusId: number) {
  const s = await db.student.create({ data: { name, studentNo: name, campusId } })
  return { id: s.id, token: signToken(app, 'student', s.id, null) }
}
async function get(token: string, url: string, status = 200) {
  const res = await app.inject({ method: 'GET', url: '/api/' + url, headers: { authorization: 'Bearer ' + token } })
  assert.equal(res.statusCode, status, url)
  checks++
  return res
}
async function upload(token: string, target: string, file: Buffer, confirm?: string, status = 200) {
  const b = randomUUID()
  const res = await app.inject({ method: 'POST', url: '/api/batch/excel?' + target + (confirm ? '&confirm=' + confirm : ''),
    headers: { authorization: 'Bearer ' + token, 'content-type': `multipart/form-data; boundary=${b}` },
    payload: Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="test.xlsx"\r\nContent-Type: application/octet-stream\r\n\r\n`), file, Buffer.from(`\r\n--${b}--\r\n`)]) })
  assert.equal(res.statusCode, status, res.body.slice(0, 140))
  checks++
  return res.json()
}
async function template(token: string, target: string) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load((await get(token, 'batch/template?' + target)).rawPayload)
  return wb
}
async function todo(token: string, key: string) {
  return (await get(token, 'service/dashboard')).json().todos.find((item: { key: string }) => item.key === key)?.count ?? 0
}
try {
  const { id: campusId } = await db.campus.create({ data: { code: 'E', name: 'East' } })
  const { id: west } = await db.campus.create({ data: { code: 'W', name: 'West' } })
  const { token: admin } = await staff('Admin', campusId, '*')
  const { token: registrar } = await staff('East', campusId, 'academic.grade')
  const { token: outside } = await staff('West', west, 'academic.grade')
  const { token: instructor, id: teacherId } = await staff('Teacher', campusId, 'gradebook.own')
  const { token: other } = await staff('Other', campusId, 'gradebook.own')
  const { id: studentId, token: own } = await student('A', campusId)
  const second = await student('B', campusId), away = await student('C', west)
  const { id: termId } = await db.academicTerm.create({ data: { campusId, name: 'Spring', status: 'ACTIVE',
    startDate: new Date(Date.now() - 7 * 86400000), endDate: new Date(Date.now() + 7 * 86400000) } })
  const course = { campusId, code: 'M', name: '数学', nameEn: 'Mathematics', credits: 2, category: '必修' }
  const { id: courseId, updatedAt: courseVersion } = await db.academicCourse.create({ data: course })
  const extra = await db.academicCourse.create({ data: { ...course, campusId: null, code: 'C', name: '中文', category: '选修' } })
  const { id: classGroupId } = await db.classGroup.create({ data: { campusId, name: 'Math', teacherId } })
  const { id: sectionId } = await db.academicSection.create({ data: { termId, courseId, classGroupId } })
  await db.courseRegistration.createMany({ data: [studentId, second.id].map(studentId => ({ studentId, termId, sectionId, status: 'CONFIRMED' })) })
  await db.classGroupStudent.createMany({ data: [studentId, second.id].map(studentId => ({ studentId, classGroupId })) })
  const { id: gradebookId } = await db.gradebook.create({ data: { classGroupId } })
  await db.gradebookItem.create({ data: { gradebookId, categoryId: 'general', source: 'MANUAL', name: 'Exam', visible: false,
    maxScore: 100, scores: { create: [{ studentId, score: 71 }, { studentId: second.id, score: 63 }] } } })
  await db.gradebookOverride.create({ data: { gradebookId, studentId, score: 95, reason: 'Reassessment', createdById: teacherId } })
  const portal = 'portal/grades', section = 'sections/' + sectionId
  RULES.academicEnabled = false
  await send(registrar, 'GET', 'options', undefined, 403)
  await send(own, 'GET', portal, undefined, 403)
  RULES.academicEnabled = true
  const settings = await send(admin, 'GET', 'settings')
  assert.equal((await send(registrar, 'GET', 'settings')).canEdit, false)
  await send(registrar, 'PUT', 'settings', settings, 403)
  await send(admin, 'PUT', 'settings', { ...settings, scale: [{ letter: 'A', min: 50 }] }, 400)
  await send(admin, 'PUT', 'settings', { ...settings, scale: settings.presets.sabcf })
  await send(admin, 'PUT', 'settings', { updatedAt: settings.updatedAt, scale: settings.presets.passFail }, 409)
  const merged = await send(admin, 'PUT', 'settings', { updatedAt: settings.updatedAt, retake: 'best' })
  assert.deepEqual(merged.scale, settings.presets.sabcf)
  await send(admin, 'PUT', 'settings', { updatedAt: merged.updatedAt, retake: 'latest' })
  const program = { campusId, name: '理学', nameEn: 'Science', requirements: { totalCredits: 6, byCategory: [{ category: '必修', minCredits: 3 }] } }
  const { id: programId } = await send(registrar, 'POST', 'programs', { ...program, promotionRules: [{ year: 1, minCredits: 2, requiredCourseIds: [courseId] }] })
  assert.deepEqual((await db.academicCourse.findUniqueOrThrow({ where: { id: courseId } })).updatedAt, courseVersion)
  await send(outside, 'PUT', 'programs/' + programId, { ...program, campusId: west }, 403)
  await send(registrar, 'POST', 'assign', { studentIds: [studentId, away.id], programId, academicYear: 2 }, 403)
  assert.equal((await send(registrar, 'GET', 'students?programId=' + programId)).total, 0)
  await send(registrar, 'POST', 'assign', { studentIds: [studentId, second.id], programId, academicYear: 2 })
  await send(registrar, 'POST', 'assign', { studentIds: [second.id], academicYear: null })
  const kept = await db.student.findUniqueOrThrow({ where: { id: second.id } })
  assert.equal(kept.programId, programId)
  assert.equal(kept.academicYear, null)
  await send(registrar, 'POST', 'assign', { studentIds: [second.id] }, 400)
  await send(registrar, 'POST', 'assign', { studentIds: [second.id], academicYear: 2 })
  assert.equal((await send(registrar, 'GET', 'students?programId=' + programId)).total, 2)
  assert.equal((await send(outside, 'GET', 'options')).programs.length, 0)
  await send(outside, 'GET', 'students/' + studentId, undefined, 403)
  assert.equal((await send(other, 'GET', 'sections')).length, 0)
  await send(other, 'GET', section, undefined, 403)
  await send(other, 'POST', section + '/generate', {}, 403)
  await send(other, 'POST', section + '/submit', {}, 403)
  await send(registrar, 'POST', section + '/generate', {}, 403)
  const sectionVersion = async () => (await db.academicSection.findUniqueOrThrow({ where: { id: sectionId } })).updatedAt
  const openedVersion = await sectionVersion()
  assert.equal((await send(instructor, 'POST', section + '/generate')).count, 2)
  assert.deepEqual(await sectionVersion(), openedVersion)
  const { rows } = await send(instructor, 'GET', section)
  assert.equal(rows[0].grade.score, 95)
  assert.equal(rows[0].grade.letter, 'S')
  assert.equal(rows[1].grade.score, 63)
  const gradeId = rows[0].grade.id, grade = 'grades/' + gradeId
  const target = `kind=grades&id=${sectionId}`
  await get(other, 'batch/template?' + target, 403)
  const wb = await template(instructor, target)
  const sheet = wb.worksheets[0]
  assert.equal(sheet.getCell('A2').text, 'A')
  sheet.getCell('C2').value = 0
  sheet.getCell('C3').value = 101
  const invalid = await upload(instructor, target, await wb.xlsx.writeBuffer())
  assert.equal(invalid.lines[1].error, 'invalid')
  assert(!invalid.token)
  sheet.getCell('C3').value = null
  sheet.getCell('A205').value = 'Skipped'
  const file = await wb.xlsx.writeBuffer()
  const preview = await upload(instructor, target, file)
  assert(preview.token)
  assert.equal((await send(instructor, 'GET', section)).rows[0].grade.score, 95)
  await send(instructor, 'PUT', grade, { score: 91 })
  await send(instructor, 'POST', section + '/generate', { versions: rows.map(r => r.grade) }, 409)
  assert.equal((await send(instructor, 'GET', section)).rows[0].grade.score, 91)
  await upload(instructor, target, file, preview.token, 409)
  const current = await upload(instructor, target, file)
  assert.equal((await upload(instructor, target, file, current.token)).count, 1)
  assert.deepEqual(await sectionVersion(), openedVersion)
  const imported = await send(instructor, 'GET', section)
  assert.deepEqual(imported.rows.map(r => r.grade.score), [0, 63])
  assert.equal((await send(own, 'GET', portal)).grades.length, 0)
  await send(instructor, 'PUT', grade, { score: 80, letter: 'B' }, 400)
  await send(instructor, 'PUT', grade, { letter: 'A' })
  await send(instructor, 'POST', section + '/submit')
  assert.equal(await todo(registrar, 'gradeReview'), 1)
  assert.equal(await todo(outside, 'gradeReview'), 0)
  assert.equal((await send(registrar, 'GET', 'sections?pending=1')).length, 1)
  await send(instructor, 'GET', 'sections?pending=1', undefined, 403)
  assert(!(await upload(instructor, target, file)).token)
  RULES.academicEnabled = false
  assert.equal(await todo(registrar, 'gradeReview'), 0)
  await get(instructor, 'batch/template?' + target, 403)
  RULES.academicEnabled = true
  assert.equal((await send(instructor, 'POST', section + '/generate')).count, 0)
  assert.equal((await send(own, 'GET', portal)).inProgress, 2)
  assert.equal((await send(own, 'GET', portal)).grades.length, 0)
  await send(instructor, 'PUT', grade, { score: 88 }, 409)
  await send(instructor, 'POST', section + '/confirm', {}, 403)
  await send(outside, 'POST', section + '/confirm', {}, 403)
  await send(registrar, 'POST', section + '/return', {}, 400)
  const reviewed = (await send(registrar, 'GET', section)).rows[0].grade
  await send(registrar, 'POST', section + '/return', { gradeIds: [gradeId], reason: 'Check' })
  const returned = (await send(instructor, 'GET', section)).rows[0].grade
  assert.equal(returned.status, 'DRAFT')
  assert.equal(returned.note, 'Check')
  assert.equal(returned.score, null)
  await send(instructor, 'POST', section + '/submit')
  await send(registrar, 'POST', section + '/confirm', { gradeIds: [gradeId], versions: [reviewed] }, 409)
  await send(registrar, 'POST', section + '/confirm', { gradeIds: [gradeId] })
  assert.deepEqual(await sectionVersion(), openedVersion)
  await send(registrar, 'POST', section + '/confirm', { gradeIds: [gradeId] }, 409)
  assert.equal((await send(second.token, 'GET', portal + '?studentId=' + studentId)).grades.length, 0)
  const published = await send(own, 'GET', portal)
  assert.equal(published.grades[0].letter, 'A')
  assert.equal(published.grades[0].note, undefined)
  assert.equal(published.inProgress, 0)
  assert.equal(published.gpa, 3)
  assert.equal(await db.notification.count({ where: { studentId, link: '/portal/academic/grades' } }), 1)
  await send(instructor, 'PUT', grade, { score: 90, reason: 'Test' }, 403)
  await send(registrar, 'PUT', grade, { score: 90 }, 400)
  await send(registrar, 'PUT', grade, { updatedAt: reviewed.updatedAt, score: 90, reason: 'Old form' }, 409)
  const recognition = { studentId, courseId: extra.id, credits: 3, note: 'private' }
  await send(outside, 'POST', 'transfers', recognition, 403)
  await send(registrar, 'POST', 'transfers', recognition)
  await send(registrar, 'POST', 'transfers', recognition, 409)
  const record = await send(registrar, 'GET', 'students/' + studentId)
  assert.equal(record.gpa, 3)
  assert.equal(record.earned, 5)
  assert.equal(record.graduation.remaining, 1)
  assert.equal(record.graduation.byCategory[0].remaining, 1)
  assert.doesNotMatch(JSON.stringify(record), /private/)

  const issue = { studentId, lang: 'en' }
  const original = await send(registrar, 'POST', 'issues', issue)
  assert.match(original.serial, /^T-\d{4}-000001$/)
  assert.equal(original.snapshot.student.program.nameEn, 'Science')
  assert.deepEqual(original.snapshot, record)
  await send(own, 'GET', 'issues', undefined, 403)
  await send(own, 'GET', 'issues/' + original.id, undefined, 403)
  await send(instructor, 'POST', 'issues', issue, 403)
  await send(outside, 'GET', 'issues/' + original.id, undefined, 403)
  await send(outside, 'POST', 'issues', issue, 403)
  await send(registrar, 'PUT', grade, { score: 90, reason: 'Recheck' })
  const audit = await db.courseGradeLog.findFirstOrThrow({ where: { gradeId, action: 'UPDATE', reason: 'Recheck' } })
  assert.equal(JSON.parse(audit.before!).letter, 'A')
  assert.equal(JSON.parse(audit.after!).letter, 'S')
  assert.equal((await send(own, 'GET', portal)).gpa, 4)
  assert.deepEqual((await send(registrar, 'GET', 'issues/' + original.id)).snapshot, record)
  const replacement = { ...issue, replacesId: original.id }
  await send(registrar, 'POST', 'issues', replacement, 400)
  const voidPath = 'issues/' + original.id + '/void'
  await send(registrar, 'POST', voidPath, { reason: ' ' }, 400)
  await send(registrar, 'POST', voidPath, { reason: 'Reissue' })
  await send(registrar, 'POST', voidPath, { reason: 'Again' }, 409)
  const next = await send(registrar, 'POST', 'issues', replacement)
  assert.equal(next.replacesId, original.id)
  assert.equal(next.snapshot.gpa, 4)
  assert.match(next.serial, /-000002$/)
  await send(registrar, 'POST', 'issues', replacement, 409)
  assert.equal((await send(registrar, 'GET', 'issues?serial=' + next.serial)).total, 1)
  const history = await send(registrar, 'GET', 'issues?q=A&pageSize=1')
  assert.equal(history.total, 2)
  assert.equal(history.items[0].previous.serial, original.serial)
  assert.equal((await send(registrar, 'GET', 'issues?q=' + original.serial)).items[0].replacement.serial, next.serial)
  assert.equal((await send(outside, 'GET', 'issues?q=A')).total, 0)
  const simultaneous = await Promise.all(['zh-CN', 'ja'].map(lang => send(registrar, 'POST', 'issues', { ...issue, lang })))
  assert.deepEqual(simultaneous.map(i => i.serial.slice(-6)).sort(), ['000003', '000004'])
  await send(admin, 'PUT', 'settings', { scale: settings.presets.passFail })
  await send(registrar, 'POST', section + '/confirm', {}, 409)
  await send(registrar, 'POST', section + '/return', { reason: 'Scale changed' })
  assert.equal((await send(instructor, 'POST', section + '/generate')).count, 1)
  await send(instructor, 'POST', section + '/submit')
  await send(registrar, 'POST', section + '/confirm')
  assert.equal((await send(second.token, 'GET', portal)).gpa, null)
  assert.equal((await send(second.token, 'GET', portal)).earned, 2)
  assert.equal((await send(own, 'GET', portal)).gpa, 4)
  assert.equal(await todo(registrar, 'gradeReview'), 0)
  await db.courseGradeAttempt.create({ data: { gradeId, type: 'RESIT', rawScore: 92, score: 60, byUserId: teacherId } })
  await db.courseGrade.update({ where: { id: gradeId }, data: { score: 60, status: 'DRAFT' } })
  const resit = (await send(instructor, 'GET', section)).rows[0]
  assert.equal(resit.attempt.rawScore, 92)
  await send(instructor, 'PUT', grade, { updatedAt: resit.grade.updatedAt, score: resit.attempt.rawScore })
  const corrected = (await send(instructor, 'GET', section)).rows[0]
  assert.equal(corrected.grade.score, 60)
  assert.equal(corrected.attempt.rawScore, 92)
  await send(instructor, 'PUT', grade, { updatedAt: corrected.grade.updatedAt, letter: '合格' }, 400)
  const sales = await staff('Sales', campusId, 'crm.customer.view')
  const grader = await staff('Grader', campusId, 'homework.own')
  const assignment = await db.assignment.create({ data: { campusId, teacherId: grader.id, title: 'HW', dueAt: new Date(), status: 'PUBLISHED',
    targets: { create: [{ studentId }, { studentId: second.id }] },
    submissions: { create: [{ studentId }, { studentId: second.id }] } } })
  assert.equal(await todo(grader.token, 'homeworkPending'), 1)
  assert.equal(await todo(sales.token, 'homeworkPending'), 0)
  assert.equal((await get(grader.token, 'homework/todo')).json().homework[0].id, assignment.id)
  await db.submission.updateMany({ where: { assignmentId: assignment.id }, data: { status: 'GRADED' } })
  assert.equal(await todo(grader.token, 'homeworkPending'), 0)
  const customers = `kind=customers&id=${campusId}`, students = `kind=students&id=${campusId}`
  await get(sales.token, `batch/template?kind=customers&id=${west}`, 403)
  await get(sales.token, 'batch/template?' + students, 403)
  await get(own, 'batch/template?' + customers, 403)
  const book = await template(sales.token, customers)
  book.worksheets[0].addRow(['Example', '00123'])
  book.worksheets[0].addRow(['Duplicate', '00123'])
  const duplicate = await upload(sales.token, customers, await book.xlsx.writeBuffer())
  assert(duplicate.lines.every(l => l.error === 'duplicate'))
  book.worksheets[0].getCell('B3').value = '00456'
  const contacts = await book.xlsx.writeBuffer()
  assert.equal((await upload(admin, students, contacts)).error, 'template')
  await upload(sales.token, customers, Buffer.from(contacts).subarray(0, -10), undefined, 400)
  const zip = await require('jszip').loadAsync(contacts)
  zip.file('padding.bin', Buffer.alloc(20 * 1024 * 1024))
  const forged: Buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })
  const directoryEntry = forged.lastIndexOf(Buffer.from('504b0102', 'hex'))
  assert.equal(forged.readUInt32LE(directoryEntry + 24), 20 * 1024 * 1024)
  forged.writeUInt32LE(0, directoryEntry + 24)
  assert.ok(forged.length < 2 * 1024 * 1024)
  assert.match((await upload(sales.token, customers, forged, undefined, 400)).message, /20MB/)
  const ready = await upload(sales.token, customers, contacts)
  assert(ready.token)
  assert.equal(await db.customer.count(), 0)
  assert.equal((await upload(sales.token, customers, contacts, ready.token)).count, 2)
  assert(!(await upload(sales.token, customers, contacts, ready.token)).count)
  assert.equal(await db.customer.count({ where: { ownerId: sales.id } }), 2)
  await db.customer.updateMany({where:{phone:'00123'},data:{wechat:'ChatID',email:'Alice@Example.org'}})
  const variants = await template(sales.token,customers)
  variants.worksheets[0].addRow(['A','','chatid'])
  variants.worksheets[0].addRow(['B','','','alice@example.org'])
  const mixedCase = await upload(sales.token,customers,await variants.xlsx.writeBuffer())
  assert.deepEqual(mixedCase.lines.map(l=>l.error),['duplicate','duplicate'])
  for (let i=0;i<199;i++) variants.worksheets[0].addRow(['A','1'])
  await upload(sales.token,customers,await variants.xlsx.writeBuffer(),undefined,400)
  const { retryImport } = await import('../server/src/modules/batch/routes.ts')
  let attempts = 0
  assert.equal(await retryImport(async()=>{ if (++attempts<3) throw {code:'P2034'}; return attempts }),3)
  await assert.rejects(retryImport(async()=>{ throw {code:'P2034'} }),{statusCode:409})
  const pupils = await template(admin, students)
  pupils.worksheets[0].addRow(['New student', '01001'])
  pupils.worksheets[0].addRow(['Next student', '01002'])
  const pupilFile = await pupils.xlsx.writeBuffer()
  const check = await upload(admin, students, pupilFile)
  assert(check.token && !check.lines[0].password, JSON.stringify(check))
  const created = await upload(admin, students, pupilFile, check.token)
  assert.equal(created.count, 2)
  assert.equal(Number(created.lines[1].studentNo.slice(-3)), Number(created.lines[0].studentNo.slice(-3))+1)
  const account = created.lines[0]
  assert(account.studentNo && account.password)
  assert.equal(await db.operationLog.count({ where: { detail: { contains: account.password } } }), 0)
  assert(!(await upload(admin, students, pupilFile)).token)
  for (let i=0;i<29;i++) pupils.worksheets[0].addRow(['Extra','000'])
  await upload(admin,students,await pupils.xlsx.writeBuffer(),undefined,400)
  await upload(admin,students,Buffer.from('invalid workbook'),undefined,400)
  const old = new Date(Date.now() - 60 * 86400000)
  await db.customer.updateMany({ data: { createdAt: old, lastFollowAt: old, nextFollowAt: old } })
  await db.customer.updateMany({ where: { phone: '00123' }, data: { assignedAt: old } })
  assert.equal(await todo(sales.token, 'followDue'), 2)
  assert.equal(await todo(registrar, 'followDue'), 0)
  const legacy = await db.customer.create({ data: { campusId, name: 'Legacy', ownerId: sales.id, createdAt: old,
    followUps: { create: { userId: sales.id, method: 'phone', content: 'Recent' } } } })
  RULES.customerRecycleEnabled = true; RULES.customerRecycleDays = 30
  const { recycleIdleCustomers } = await import('../server/src/modules/crm/jobs.ts')
  assert.equal(await recycleIdleCustomers(), 1)
  assert.equal(await recycleIdleCustomers(), 0)
  assert.equal((await db.customer.findUniqueOrThrow({ where: { id: legacy.id } })).ownerId, sales.id)
  assert.equal(await todo(sales.token, 'followDue'), 1)
  assert.equal(await db.customer.count({ where: { phone: '00456', ownerId: sales.id } }), 1)
  assert.equal(await db.notification.count({ where: { userId: sales.id, link: '/crm/pool', content: 'Example' } }), 1)
  console.log(`PASS: academic-grades — ${checks} HTTP checks, GPA, gradebook, approval, transfers, graduation and transcript snapshots`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
