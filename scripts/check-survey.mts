/** 项目根目录：node --import tsx scripts/check-survey.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { mock } from 'node:test'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-survey-'))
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
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-16T12:00:00+09:00') })
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const { RULES } = await import('../server/src/dict.ts')
const { startOfZonedDay } = await import('../server/src/lib/time.ts')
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
  const { token: manager } = await staff('Manager', campusId, ['survey.manage', 'quiz.manage'])
  const { token: other } = await staff('West', west.id, ['survey.manage', 'quiz.manage'])
  const { token: reader } = await staff('Readonly', campusId, ['survey.manage'], true)
  const teacher = await staff('Teacher', campusId, ['survey.own'])
  const second = await staff('Second', campusId, ['survey.own'])
  const students = []
  for (const name of ['A', 'B', 'C', 'D', 'E']) {
    const s = await db.student.create({ data: { campusId: name === 'E' ? west.id : campusId, studentNo: name, name } })
    students.push({ id: s.id, token: signToken(app, 'student', s.id, null) })
  }
  const [a, b, c, d, e] = students
  const { id: group } = await db.classGroup.create({ data: { name: 'Class', teacherId: teacher.id, campusId,
    students: { create: [a, b, c, e].map(s => ({ studentId: s.id })) } } })
  const qs = [{ type: 'SINGLE', title: 'One', options: ['a', 'b'] }, { type: 'MULTI', title: 'Many', options: ['x', 'y'] },
    { type: 'RATING', title: 'Rating' }, { type: 'TEXT', title: 'Comments', required: false }]
  const definition = { kind: 'EVAL', anonymous: true, title: 'Evaluation', campusId, classGroupIds: [group], questions: qs }
  const surveys = 'survey/surveys'
  await request(other, 'POST', surveys, definition, 403)
  await request(reader, 'POST', surveys, definition, 403)
  const { id } = await request(manager, 'POST', surveys, definition)
  const path = `${surveys}/${id}`
  const original = await request(manager, 'GET', path)
  const revised = await request(manager, 'PUT', path, { ...definition, title: 'Revised', updatedAt: original.updatedAt })
  await request(manager, 'PUT', path, { ...definition, updatedAt: original.updatedAt }, 409)
  assert.equal((await request(manager, 'GET', path)).title, 'Revised')
  await request(manager, 'PUT', path, { ...definition, title: 'Final', updatedAt: revised.updatedAt })
  await request(other, 'GET', path, undefined, 404)
  await request(teacher.token, 'GET', path + '/report', undefined, 403)
  assert.equal((await request(manager, 'POST', path + '/publish')).notified, 3)
  await request(manager, 'PUT', path, definition, 404)
  assert.equal((await request(manager, 'GET', path)).groups[0].total, 3)
  await request(manager, 'GET', path + '/recipients', undefined, 404)
  const list = 'survey/portal/list'
  const [item] = await request(a.token, 'GET', list)
  assert.equal(item.title, 'Final')
  assert.deepEqual(await request(e.token, 'GET', list), [])
  const link = 'survey/portal/' + item.id
  await request(b.token, 'GET', link, undefined, 404)
  const f = await request(a.token, 'GET', link)
  const [one, many, rating, comment] = f.questions.map((q: { id: number }) => q.id)
  const answers = { [one]: 0, [many]: [1, 0], [rating]: 4 }
  for (const invalid of [{}, { ...answers, [many]: [0, 0] }, { ...answers, [rating]: 6 }, { ...answers, [one]: 2 }]) {
    await request(a.token, 'POST', link, { answers: invalid }, 400)
  }
  await request(a.token, 'POST', link, { answers: { ...answers, [comment]: 'Helpful' } })
  await request(a.token, 'POST', link, { answers }, 409)
  const row = await db.surveyResponse.findFirstOrThrow({ where: { surveyId: id } })
  assert.deepEqual([row.recipientId, row.studentId, row.ip, row.guestEmail], [null, null, null, null])
  assert.equal(+row.submittedAt, +startOfZonedDay(new Date(), 'Asia/Shanghai'))
  assert.equal((await request(manager, 'POST', path + '/remind')).notified, 2)
  await request(manager, 'POST', path + '/remind', undefined, 409)
  await db.classGroup.update({ where: { id: group }, data: { teacherId: second.id, students: { create: { studentId: d.id } } } })
  assert.equal((await request(manager, 'POST', path + '/sync')).notified, 1)
  assert.equal((await request(manager, 'POST', path + '/sync')).notified, 0)
  for (const s of [b, d]) {
    const [r] = await request(s.token, 'GET', list)
    await request(s.token, 'POST', 'survey/portal/' + r.id, { answers })
  }
  const mine = `survey/mine/${id}/${group}`
  await request(teacher.token, 'GET', mine, undefined, 404)
  await request(manager, 'POST', path + '/close')
  await request(manager, 'POST', path + '/sync', undefined, 400)
  await request(manager, 'POST', path + '/remind', undefined, 400)
  const summary = await request(teacher.token, 'GET', mine)
  assert.equal(summary.count, 3)
  assert.equal(summary.questions[2].average, 4)
  assert.equal(summary.questions[3].hidden, true)
  assert.ok(!JSON.stringify(summary).includes('Helpful'))
  assert.equal((await request(teacher.token, 'GET', 'survey/mine')).length, 1)
  await request(second.token, 'GET', mine, undefined, 404)
  assert.equal((await request(manager, 'GET', path + '/report')).questions[3].texts[0], 'Helpful')
  const [pending] = await request(c.token, 'GET', list)
  await request(c.token, 'POST', 'survey/portal/' + pending.id, { answers }, 400)
  const settings = RULES.portalModules
  RULES.portalModules = settings.filter(m => m !== 'survey')
  await request(a.token, 'GET', list, undefined, 403)
  RULES.portalModules = settings
  const future = await request(manager, 'POST', surveys, { ...definition, openAt: new Date(Date.now() + 3600_000).toISOString() })
  const futurePath = surveys + '/' + future.id
  await request(manager, 'POST', futurePath + '/publish')
  const [waiting] = await request(a.token, 'GET', list)
  assert.equal(waiting.status, 'WAITING')
  await request(a.token, 'GET', 'survey/portal/' + waiting.id, undefined, 400)
  await request(manager, 'POST', futurePath + '/remind', undefined, 400)
  await request(manager, 'POST', futurePath + '/close')
  // 本班答卷数不足或发布人未授权分享时，教师列表和详情都不能披露结果。
  for (const shareWithTeacher of [true, false]) {
    const test = await request(manager, 'POST', surveys, { ...definition, shareWithTeacher, questions: [qs[2]] })
    const testPath = surveys + '/' + test.id
    await request(manager, 'POST', testPath + '/publish')
    const [q] = (await request(manager, 'GET', testPath)).questions
    for (const st of shareWithTeacher ? [a, b] : [a, b, c]) {
      const [entry] = await request(st.token, 'GET', list)
      await request(st.token, 'POST', 'survey/portal/' + entry.id, { answers: { [q.id]: 4 } })
    }
    await request(manager, 'POST', testPath + '/close')
    assert.deepEqual(await request(second.token, 'GET', 'survey/mine'), [])
    await request(second.token, 'GET', `survey/mine/${test.id}/${group}`, undefined, 404)
  }
  console.log('PASS: survey scope, anonymous submission, validation, reminders, snapshot, teacher threshold and portal switch')

  const general = await request(manager, 'POST', surveys, { ...definition, kind: 'GENERAL', anonymous: false, studentIds: [a.id], questions: [qs[2]] })
  const gp = surveys + '/' + general.id
  assert.equal((await request(manager, 'POST', gp + '/publish')).notified, 4)
  const [task] = await request(a.token, 'GET', list)
  const form = await request(a.token, 'GET', 'survey/portal/' + task.id)
  await request(a.token, 'POST', 'survey/portal/' + task.id, { answers: { [form.questions[0].id]: 5 } })
  const roster = await request(manager, 'GET', gp + '/recipients')
  assert.equal(roster.total, 4)
  assert.equal(roster.items.find((r: { name: string }) => r.name === 'A').answers[form.questions[0].id], 5)
  const [otherTask] = await request(b.token, 'GET', list)
  const [closing, submitting] = await Promise.all([
    request(manager, 'POST', gp + '/close').then(() => db.surveyResponse.count({ where: { surveyId: general.id } })),
    app.inject({ method: 'POST', url: '/api/survey/portal/' + otherTask.id, headers: { authorization: 'Bearer ' + b.token }, payload: { answers: { [form.questions[0].id]: 4 } } }),
  ])
  assert.ok([200, 400].includes(submitting.statusCode))
  assert.equal(closing, submitting.statusCode === 200 ? 2 : 1)
  assert.equal(await db.surveyResponse.count({ where: { surveyId: general.id } }), closing)
  const publicBody = { ...definition, kind: 'PUBLIC', publicToLead: true, questions: [qs[2]] }
  await request(manager, 'POST', surveys, publicBody, 400)
  const pub = await request(manager, 'POST', surveys, { ...publicBody, anonymous: false })
  const pp = surveys + '/' + pub.id
  await request(manager, 'POST', pp + '/publish')
  const url = 'survey/public/' + (await request(manager, 'GET', pp)).publicToken
  const { newChallenge } = await import('../server/src/modules/quiz/service.ts')
  const now = Date.now
  let expired
  try {
    Date.now = () => now() - 31 * 60_000
    expired = newChallenge()
  } finally { Date.now = now }
  const rejection = await request('', 'POST', url, { answers: {}, challengeToken: expired.token, challengeAnswer: '0' }, 400)
  assert.equal(rejection.code, 'CHALLENGE_EXPIRED')
  const guest = await request('', 'GET', url)
  const payload = { answers: { [guest.questions[0].id]: 5 }, challengeToken: guest.challenge.token,
    challengeAnswer: guest.challenge.question.match(/\d+/g).map(Number).reduce((x: number, y: number) => x + y), phone: '03-1234-5678' }
  await request('', 'POST', url, payload, 400)
  await request('', 'POST', url, { ...payload, consent: true, website: 'test' }, 400)
  await request('', 'POST', url, { ...payload, consent: true })
  assert.equal((await db.customer.findFirstOrThrow()).phone, payload.phone)
  await request('', 'POST', url, { ...payload, consent: true, phone: '0312345678' })
  await request('', 'POST', url, { ...payload, consent: true, phone: '＋８１（３）１２３４－５６７８' })
  assert.equal(await db.customer.count(), 1)
  assert.equal(await db.followUp.count(), 3)
  assert.equal((await request(manager, 'GET', pp + '/report')).count, 3)
  await request(manager, 'POST', pp + '/close')
  await request('', 'POST', url, { ...payload, consent: true }, 400)
  console.log('PASS: named survey, deduplication, public consent, CRM and closing')

  const p = await db.paper.create({ data: {
    title: 'Final quiz', status: 'PUBLISHED', campusId, timeLimitMin: 10, maxAttempts: 1, closeAt: new Date(Date.now() - 60000), showAnswers: 'close',
    targets: { create: { classGroupId: group } }, items: { create: { question: { create: { type: 'judge', stem: 'T?', answer: '["T"]' } } } },
  } })
  await db.courseUnit.create({ data: { title: 'Unit', classGroupId: group, hidden: false, publishedAt: new Date(),
    items: { create: { kind: 'QUIZ', title: 'Quiz', paperId: p.id } } } })
  const qp = 'quiz/papers/' + p.id + '/overrides/'
  const quiz = 'quiz/portal/papers'
  const start = quiz + '/' + p.id + '/start'
  const special = { extraAttempts: 1, extraMinutes: 5, closeAt: new Date(Date.now() + 3600_000).toISOString(), note: 'Private' }
  await request(manager, 'PUT', qp + e.id, special, 403)
  const unassigned = await db.student.create({ data: { name: 'Unassigned', studentNo: 'F', campusId } })
  await request(manager, 'PUT', qp + unassigned.id, special, 400)
  await request(manager, 'PUT', qp + a.id, { closeAt: p.closeAt!.toISOString() }, 400)
  await request(manager, 'PUT', qp + a.id, special)
  const [paper] = await request(a.token, 'GET', quiz)
  assert.equal(paper.timeLimitMin, 15)
  assert.equal(paper.attemptsLeft, 2)
  assert.ok(!JSON.stringify(paper).includes('Private'))
  assert.equal((await request(a.token, 'GET', 'course/portal/classes/' + group)).units[0].items[0].quiz.canStart, true)
  await request(b.token, 'POST', start, undefined, 400)
  for (let n = 0; n < 2; n++) {
    const { attemptId } = await request(a.token, 'POST', start)
    assert.equal((await request(a.token, 'POST', start)).attemptId, attemptId)
    const attempt = 'quiz/portal/attempts/' + attemptId
    const view = await request(a.token, 'GET', attempt)
    assert.ok(Math.abs(Date.parse(view.deadlineAt) - Date.parse(view.startedAt) - 900000) < 3000)
    if (n === 0) {
      await request(manager, 'PUT', qp + a.id, { ...special, extraMinutes: 10 })
      assert.equal((await request(a.token, 'GET', attempt)).deadlineAt, view.deadlineAt)
      await request(manager, 'PUT', qp + a.id, special)
    }
    const end = await request(a.token, 'POST', attempt + '/submit', { answers: [{ itemId: view.items[0].id, answer: ['F'] }] })
    assert.equal(end.reveal, false)
    assert.ok(!('correctAnswer' in end.items[0]))
  }
  await request(a.token, 'POST', start, undefined, 400)
  assert.deepEqual(await request(a.token, 'GET', 'quiz/portal/wrong'), [])
  // 没有延期的同学在原截止前交了卷：要等延期学员的个人截止过了才公布答案，防止答案外传
  const firstItem = await db.paperItem.findFirstOrThrow({ where: { paperId: p.id } })
  const early = await db.quizAttempt.create({ data: {
    kind: 'PAPER', paperId: p.id, studentId: b.id, status: 'SUBMITTED', submittedAt: new Date(Date.now() - 120000), total: 1, maxScore: 1,
    items: { create: { questionId: firstItem.questionId, sort: 0, points: 1, answer: '["F"]', correct: false,
      snapshot: JSON.stringify({ type: 'judge', stem: 'T?', options: [{ id: 'T', text: 'T' }, { id: 'F', text: 'F' }], answer: ['T'], explanation: null }) } },
  } })
  assert.deepEqual(await request(b.token, 'GET', 'quiz/portal/wrong'), [])
  assert.equal((await request(b.token, 'GET', 'quiz/portal/attempts/' + early.id)).reveal, false)
  await request(manager, 'DELETE', qp + a.id)
  assert.equal((await request(a.token, 'GET', 'quiz/portal/wrong')).length, 1)
  assert.equal((await request(b.token, 'GET', 'quiz/portal/wrong')).length, 1)
  assert.equal((await request(b.token, 'GET', 'quiz/portal/attempts/' + early.id)).reveal, true)
  console.log('PASS: personal quiz limits, course entry, deadline, repeat attempts and delayed answers')
  console.log(`${checks} HTTP checks passed`)
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
