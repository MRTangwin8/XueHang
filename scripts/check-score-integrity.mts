/** 项目根目录：node --import tsx scripts/check-score-integrity.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-scores-'))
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
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const app = await buildApp({ jobs: false })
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
  const { loadSources } = await import('../server/src/modules/gradebook/sources.ts')
  const { saveAnswers, sha256, submitAttempt } = await import('../server/src/modules/quiz/service.ts')
  const teacher = await staff('Teacher', campusId, ['*'])
  const learner = (name: string) => db.student.create({ data: { name, studentNo: name, campusId } })
  const a = await learner('Alice'), b = await learner('Bob')
  const token = signToken(app, 'student', a.id, null)
  const group = await db.classGroup.create({ data: { name: 'Class', campusId, teacherId: teacher.id } })
  const subjects = [{ key: 'm', name: 'Math', max: 100 }, { key: 's', name: 'Science', max: 100 }]
  const exam = await db.assessment.create({ data: {
    name: 'Exam', campusId, createdById: teacher.id, kind: 'Test', examDate: new Date('2026-01-01T15:00:00Z'),
    subjects: JSON.stringify({ subjects, totalMode: 'avg' }), classGroupId: group.id,
    scores: { create: [a, b].map(student => ({ studentId: student.id })) },
  } })
  const path = 'grades/assessments/' + exam.id
  const put = (rows: object[], status = 200) => request(teacher.token, 'PUT', path + '/scores', { rows }, status)
  const detail = () => request(teacher.token, 'GET', path)
  const was = { scores: {}, total: null, comment: null, absent: false }
  const row = { studentId: a.id, was }
  await Promise.all([
    put([{ ...row, scores: { m: 90 }, comment: 'A' }]),
    put([{ ...row, scores: { s: 90 } }]),
  ])
  const result = await detail()
  assert.equal(result.stats.summary.fullMark, 100)
  assert.deepEqual(result.rows[0].scores, { m: 90, s: 90 })
  assert.equal(result.rows[0].comment, 'A')
  const link = { source: 'ASSESSMENT', sourceId: exam.id, subjectKey: null }
  const sources = () => loadSources(db, group, [link], { ids: [a.id], basis: 'best', now: new Date() })
  const book = await sources()
  assert.equal(book.options().find(x => !x.subjectKey && x.sourceId === exam.id)?.maxScore, 100)
  assert.deepEqual(book.cell(link as any, a.id, new Date()), { status: 'scored', score: 90, max: 100 })
  assert.deepEqual(book.cell({ ...link, subjectKey: 'm' } as any, a.id, new Date()), { status: 'scored', score: 90, max: 100 })
  const conflict = await put([{ studentId: b.id, scores: { s: 20 } }, { ...row, scores: { m: 60 }, comment: 'B' }], 409)
  assert.match(conflict.message, /Alice.*评语.*Math/)
  assert.deepEqual((await detail()).rows, result.rows)
  await put([{ ...row, scores: { m: 90 }, comment: 'A' }])
  await put([{ ...row, absent: true }], 409)
  // 满分调低后，页面上的旧分数超过新上限：算冲突，不算输入错误
  await db.assessment.update({ where: { id: exam.id }, data: { subjects: JSON.stringify({ subjects: [{ ...subjects[0], max: 50 }, subjects[1]], totalMode: 'avg' }) } })
  await put([{ studentId: a.id, was: { ...was, scores: { m: 80, s: 90 } }, scores: { m: 40, s: 90 } }], 409)
  await put([{ studentId: a.id, scores: { s: 90 } }, { studentId: b.id, scores: { m: 0 } }])
  assert.deepEqual((await sources()).cell(link as any, a.id, new Date()), { status: 'scored', score: 90, max: 100, incomplete: true })
  const incomplete = (await detail()).stats.summary
  const { entryAction } = await import('../web/src/modules/grades/progress.ts')
  assert.equal(entryAction(incomplete, true), 'grades.resume')
  assert.equal(entryAction(incomplete, false), 'grades.viewScores')
  assert.deepEqual([incomplete.entered, incomplete.completed], [2, 0])
  await put([{ studentId: a.id, scores: { m: 0, s: 90 } }, { studentId: b.id, absent: true }])
  const complete = (await detail()).stats.summary
  assert.equal(entryAction(complete, true), 'grades.viewScores')
  assert.deepEqual([complete.entered, complete.completed], [1, 2])
  await db.assessment.update({ where: { id: exam.id }, data: { subjects: JSON.stringify({ totalMode: 'avg',
    subjects: [{ ...subjects[0], max: 51 }, subjects[1], { key: 'art', name: 'Art', max: 20 }] }) } })
  await put([{ studentId: a.id, scores: { m: 51, s: 100 } }])
  assert.equal((await detail()).rows[0].total, 76)
  assert.deepEqual((await sources()).cell(link as any, a.id, new Date()), { status: 'scored', score: 75.5, max: 75.5, incomplete: true })
  await put([{ studentId: b.id, scores: {} }])
  await db.assessment.update({ where: { id: exam.id }, data: { subjects: JSON.stringify({ subjects, totalMode: 'manual' }) } })
  assert.equal((await sources()).options().find(x => x.sourceId === exam.id && !x.subjectKey)?.maxScore, 200)
  await put([{ studentId: b.id, total: 127 }])
  await put([{ studentId: b.id, was, comment: 'ok' }])
  assert.equal((await detail()).rows[1].total, 127)
  assert.equal((await detail()).stats.summary.completed, 2)
  await put([{ studentId: b.id, was, total: 120 }], 409)
  await put([{ studentId: b.id, absent: true }])
  await put([{ studentId: b.id, was, comment: 'absent' }])
  assert.equal((await detail()).rows[1].absent, true)
  const { assessmentFullMark } = await import('../server/src/modules/grades/service.ts')
  const mixed = [subjects[0], { ...subjects[1], max: 60 }]
  for (const totalMode of ['avg', 'sum', 'manual'] as const) {
    assert.equal(assessmentFullMark({ subjects: mixed, totalMode, scoreStep: 1 }), totalMode === 'avg' ? 80 : 160)
  }

  const web = (file: string) => readFileSync(join(server, '../web/src/modules', file + '.vue'), 'utf8')
  const { MarkEdit } = await import('../web/src/modules/gradebook/markEdit.ts')
  const editCell = new MarkEdit()
  editCell.refresh({ status: 'scored', score: 70, updatedAt: 'first' })
  editCell.value = 90
  editCell.conflict({ score: 90 })
  assert.equal(editCell.retry(), undefined)
  editCell.refresh({ status: 'scored', score: 80, updatedAt: 'second' })
  assert.deepEqual([editCell.value, editCell.updatedAt, editCell.latest?.score], [90, 'first', 80])
  editCell.value = 88
  assert.deepEqual(editCell.retry(), { score: 88, updatedAt: 'second', excused: false })
  editCell.conflict({ score: 88 })
  editCell.refresh({ status: 'scored', score: 81, updatedAt: 'third' })
  editCell.accept(editCell.latest!)
  assert.deepEqual([editCell.value, editCell.updatedAt, editCell.pending], [81, 'third', undefined])
  editCell.refresh({ status: 'scored', score: 82, updatedAt: 'fourth' })
  assert.equal(editCell.value, 82)
  const entry = web('grades/views/AssessmentDetail')
  assert.match(entry, /was: r.was/)
  assert.match(entry, /status === 409[\s\S]*grades.detail.reload/)
  for (const name of ['openDialog', 'addStudents', 'removeStudent', 'togglePublish']) {
    const body = entry.split('async function ' + name + '(')[1]?.split('\n}')[0]
    assert.match(body, /!await beforeAction\(\)/)
  }
  assert.match(entry, /async function beforeAction[\s\S]*?await ElMessageBox.confirm[\s\S]*?return save\(\)/)
  assert.match(web('grades/components/AssessmentDialog'), /fmtDate\(e.examDate\)/)
  assert.match(web('quiz/views/PaperDetail'), /examDate: today\(\)[\s\S]*examDate: toApi\(toGrades.examDate\)/)
  const list = web('grades/views/Assessments')
  assert.match(list, /from: .*toApi\(filters.range\[0\]\)/)
  assert.match(list, /to: .*toApi\(filters.range\[1\]\).*endOf\('day'\)/)
  const { fmtDate, toApi, tz } = await import('../web/src/utils/time.ts')
  const date = fmtDate(exam.examDate)
  assert.equal(toApi(date), exam.examDate.toISOString())
  const end = tz(toApi(date)).endOf('day').toISOString()
  for (const ms of [-1, 0, 86399999, 86400000]) {
    await db.assessment.update({ where: { id: exam.id }, data: { examDate: new Date(+exam.examDate + ms) } })
    const query = new URLSearchParams({ from: toApi(date), to: end })
    assert.equal((await request(teacher.token, 'GET', 'grades/assessments?' + query)).total, Number(ms >= 0 && ms < 86400000))
  }

  const player = web('quiz/components/QuizPlayer')
  assert.match(player, /catch \(err: any\) \{\s*writeLocal\(\)[\s\S]*nextRetry[\s\S]*finally \{\s*submitting.value = false/)
  assert.match(player, /autoAttempts < 4.*doSubmit\(true\)/)
  const snapshot = JSON.stringify({ type: 'fill', stem: '?', options: [], answer: ['yes'] })
  const { restoreAnswer } = await import('../web/src/modules/quiz/pending.ts')
  const offline = { pending: { 1: ['no'] }, bases: { 1: null } }
  assert.equal(restoreAnswer(offline, 1, null)?.conflict, false)
  assert.equal(restoreAnswer(offline, 1, ['yes'])?.conflict, true)
  assert.equal(restoreAnswer(offline, 1, ['no']), undefined)
  assert.equal(restoreAnswer({ pending: { 1: null }, bases: { 1: ['old'] } }, 1, ['yes'])?.conflict, true)
  assert.equal(restoreAnswer({ 1: ['old'] }, 1, ['yes'])?.conflict, true)
  for (const guest of [false, true]) {
    const secret = randomUUID()
    const attempt = await db.quizAttempt.create({ data: {
      ...(guest ? { accessHash: sha256(secret) } : { studentId: a.id }), total: 1, maxScore: 10,
      items: { create: { sort: 1, points: 10, questionId: 1, snapshot } },
    }, include: { items: true } })
    const itemId = attempt.items[0].id
    const url = '/api/quiz/' + (guest ? 'public' : 'portal') + '/attempts/' + attempt.id + '/submit'
    const headers = guest ? { 'x-quiz-token': secret } : { authorization: 'Bearer ' + token }
    const sync = (answer: string[] | null, base: string[] | null) => app.inject({ method: 'PUT', url: url.replace('/submit', '/answers'), headers,
      payload: { answers: [{ itemId, answer, base }] } })
    assert.equal((await sync(['yes'], null)).json().saved, 1)
    assert.equal((await sync(['no'], null)).json().saved, 0)
    assert.equal((await app.inject({ method: 'POST', url, headers, payload: { answers: [{ itemId, answer: ['no'], base: null }] } })).statusCode, 409)
    assert.equal((await db.quizAttemptItem.findUniqueOrThrow({ where: { id: itemId } })).answer, '["yes"]')
    assert.equal((await sync(null, ['yes'])).json().accepted[itemId], null)
    assert.equal((await sync(['no'], ['yes'])).json().saved, 0)
    assert.equal((await sync(['yes'], null)).json().saved, 1)
    const submit = (answer: unknown) => app.inject({ method: 'POST', url, payload: { answers: [{ itemId, answer }] },
      headers: guest ? { 'x-quiz-token': secret } : { authorization: 'Bearer ' + token } })
    assert.equal((await submit('invalid')).statusCode, 400)
    await db.$executeRawUnsafe("CREATE TRIGGER fail_save BEFORE UPDATE OF answer ON QuizAttemptItem BEGIN SELECT RAISE(ABORT, 'write failure'); END")
    const failed = await submit(['yes'])
    assert.ok(failed.statusCode >= 400)
    assert.equal((await db.quizAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).status, 'IN_PROGRESS')
    await db.$executeRawUnsafe('DROP TRIGGER fail_save')
    assert.equal((await submit(guest ? ['  '] : null)).json().result.score, 10)
    assert.equal((await db.quizAttemptItem.findUniqueOrThrow({ where: { id: itemId } })).answer, '["yes"]')
    await assert.rejects(saveAnswers(attempt.id, [{ itemId, answer: ['no'] }]), /已交卷/)
    assert.equal((await submit(['no'])).json().result.score, 10)
  }
  const attemptWithAnswer = (deadlineAt: Date | null) => db.quizAttempt.create({ data: {
    studentId: a.id, total: 1, maxScore: 10, deadlineAt,
    items: { create: { sort: 1, points: 10, questionId: 1, snapshot, answer: '["yes"]' } },
  }, include: { items: true } })
  const expired = await attemptWithAnswer(new Date(Date.now() - 60000))
  const legacy = await attemptWithAnswer(null)
  const changedAnswer = await request(token, 'POST', `quiz/portal/attempts/${legacy.id}/submit`, { answers: [{ itemId: legacy.items[0].id, answer: ['no'] }] })
  assert.equal(changedAnswer.result.score, 0)
  const instant = await attemptWithAnswer(null)
  await db.quizAttempt.update({ where: { id: instant.id }, data: { instantFeedback: true } })
  const checkPath = `quiz/portal/attempts/${instant.id}/check`
  const checking = { itemId: instant.items[0].id, answer: ['no'] }
  await request(token, 'POST', checkPath, { ...checking, base: null }, 409)
  assert.equal((await request(token, 'GET', `quiz/portal/attempts/${instant.id}`)).items[0].checkedAt, null)
  assert.equal((await request(token, 'POST', checkPath, { ...checking, base: ['yes'] })).correct, false)
  const late = [{ itemId: expired.items[0].id, answer: ['no'] }]
  await assert.rejects(saveAnswers(expired.id, late), /已超过作答时间/)
  const lateResult = await submitAttempt(expired.id, late)
  assert.equal(lateResult.score, 10)
  assert.equal(lateResult.answersAccepted, false)
  const race = await attemptWithAnswer(null)
  const itemId = race.items[0].id
  const [submitted, saved] = await Promise.allSettled([
    submitAttempt(race.id), saveAnswers(race.id, [{ itemId, answer: ['no'] }]),
  ])
  assert.equal(submitted.status, 'fulfilled')
  if (saved.status === 'rejected') assert.match(saved.reason.message, /已交卷/)
  const final = await db.quizAttemptItem.findUniqueOrThrow({ where: { id: itemId } })
  assert.equal(final.score, final.answer === '["yes"]' ? 10 : 0)

  const manageQuiz = (path: string, body?: object, status = 200) => request(teacher.token, body ? 'POST' : 'GET', 'quiz/' + path, body, status)
  const imported = await manageQuiz('import', { dryRun: true, data: ['', 'typo', '错误', 'T'].map((answer, i) => ({ type: 'judge', stem: '?', answer, source: `Excel 第 ${i + 2} 行` })) })
  assert.equal(imported.questions, 2)
  assert.equal(imported.errorCount, 2)
  assert.match(imported.errors[0], /Excel 第 2 行/)
  const essay = await manageQuiz('questions', { type: 'essay', stem: 'Essay', practiceOpen: true })
  assert.equal(essay.practiceOpen, false)
  const edit = (path: string, data: object, status = 200) => request(teacher.token, 'PUT', 'quiz/' + path, data, status)
  const qpath = 'questions/' + essay.id
  const corrected = await edit(qpath, { ...essay, answer: ['reference'] })
  await edit(qpath, essay, 409)
  assert.deepEqual((await edit(qpath, { ...corrected, stem: 'Revised' })).answer, ['reference'])
  const material = await manageQuiz('groups', { title: 'Material' })
  const changed = await edit('groups/' + material.id, { ...material, content: 'Text' })
  await edit('groups/' + material.id, material, 409)
  await edit('groups/' + material.id, { ...material, updatedAt: changed.updatedAt, content: 'Revised' })
  await db.question.update({ where: { id: essay.id }, data: { practiceOpen: true } })
  await request(token, 'POST', 'quiz/portal/practice', { type: 'essay', count: 1 }, 400)
  await db.quizAttempt.create({ data: { studentId: a.id, status: 'SUBMITTED', submittedAt: new Date(Date.now() + 5000),
    items: { create: { questionId: essay.id, sort: 1, points: 1, snapshot, answer: '["no"]', correct: false } } } })
  assert.equal((await request(token, 'GET', 'quiz/portal/wrong')).find((w: any) => w.questionId === essay.id).canRetry, false)
  await request(token, 'POST', 'quiz/portal/review', { questionIds: [essay.id] }, 400)
  const paper = await db.paper.create({ data: { title: 'Quiz', campusId, createdById: teacher.id, publicToLead: true, assignAll: true,
    drawRules: JSON.stringify([{ tag: 'missing', count: 1, points: 10 }]), passScore: 60 } })
  const qp = 'papers/' + paper.id
  await manageQuiz(qp + '/status', { status: 'PUBLISHED' }, 400)
  const draft = await manageQuiz(qp)
  const version = draft.versions
  const firstSave = await edit(qp + '/items', { updatedAt: version.items, items: [{ questionId: essay.id, points: 10 }], drawRules: [] })
  await edit(qp + '/items', { updatedAt: version.items, items: [] }, 409)
  await edit(qp + '/items', { updatedAt: firstSave.updatedAt, items: [{ questionId: essay.id, points: 100 }] })
  const settings = await edit(qp, { ...draft, title: 'Changed', updatedAt: version.settings })
  await edit(qp, { ...draft, updatedAt: version.settings }, 409)
  await edit(qp, { ...draft, updatedAt: settings.updatedAt })
  const targets = await edit(qp + '/targets', { studentIds: [a.id], updatedAt: version.targets })
  await edit(qp + '/targets', { assignAll: true, updatedAt: version.targets }, 409)
  await edit(qp + '/targets', { assignAll: true, updatedAt: targets.updatedAt })
  await manageQuiz(qp + '/status', { status: 'PUBLISHED' })
  await edit(qp + '/items', { items: [], drawRules: [] }, 400)
  await edit(qp + '/items', { items: [], drawRules: [{ tag: 'missing', count: 1, points: 10 }] }, 400)
  assert.equal((await manageQuiz(qp)).items[0].points, 100)
  const active = await db.quizAttempt.create({ data: { paperId: paper.id, studentId: a.id, total: 1, maxScore: 10,
    items: { create: { questionId: essay.id, sort: 1, snapshot, points: 10, answer: '["yes"]' } } }, include: { items: true } })
  await db.paper.update({ where: { id: paper.id }, data: { audioPlays: 1 } })
  await edit(qp + '/items', { items: [{ questionId: essay.id, points: 0 }] }, 400)
  const play = () => app.inject({ method: 'POST', url: `/api/quiz/portal/attempts/${active.id}/play`,
    headers: { authorization: 'Bearer ' + token }, payload: { itemId: active.items[0].id, kind: 'audio' } })
  assert.deepEqual((await Promise.all([play(), play()])).map(r => r.statusCode).sort(), [200, 400])
  const { attemptMediaUrl } = await import('../server/src/modules/quiz/service.ts')
  const mediaItem = active.items[0].id
  const media = { ...JSON.parse(snapshot), imageUrl: '/uploads/hw/202612/private.jpg', audioUrl: '/uploads/202612/listening.mp3' }
  await db.quizAttemptItem.update({ where: { id: mediaItem }, data: { snapshot: JSON.stringify(media) } })
  assert.equal(await attemptMediaUrl(active.id, mediaItem, 'image'), null)
  assert.equal(await attemptMediaUrl(active.id, mediaItem, 'audio'), media.audioUrl)
  const west = await db.campus.create({ data: { name: 'West', code: 'W' } })
  const elsewhere = await db.customer.create({ data: { campusId: west.id, name: 'Other', email: 'quiz@example.com' } })
  const guest = await db.quizAttempt.create({ data: { paperId: paper.id, guestContact: 'quiz@example.com', startedAt: new Date(Date.now() - 120000), deadlineAt: new Date(Date.now() - 60000) } })
  const { finalizeIfExpired } = await import('../server/src/modules/quiz/service.ts')
  await finalizeIfExpired(guest.id)
  await submitAttempt(guest.id)
  const customerId = (await db.quizAttempt.findUniqueOrThrow({ where: { id: guest.id } })).customerId
  assert.ok(customerId)
  assert.notEqual(customerId, elsewhere.id)
  assert.equal(await db.followUp.count({ where: { customerId } }), 1)
  await db.quizAttempt.delete({ where: { id: guest.id } })
  await manageQuiz(qp + '/status', { status: 'CLOSED' })
  const closed = await request(token, 'POST', `quiz/portal/attempts/${active.id}/submit`, { answers: [{ itemId: active.items[0].id, answer: ['no'] }] })
  assert.equal(closed.answersAccepted, false)
  assert.equal(closed.result.score, 10)
  assert.equal(closed.result.passed, true)
  await assert.rejects(saveAnswers(active.id, []), /已交卷/)
  const pendingQuiz = await db.quizAttempt.create({ data: { paperId: paper.id, studentId: b.id, total: 2, maxScore: 100,
    items: { create: [1, 2].map(sort => ({ sort, questionId: sort, points: 50, answer: '["text"]', snapshot: JSON.stringify({ type: 'essay', options: [], stem: 'Text', answer: [] }) })) } } })
  await submitAttempt(pendingQuiz.id)
  const stats = await manageQuiz(qp + '/stats')
  assert.deepEqual([stats.summary.count, stats.summary.graded, stats.summary.pending, stats.summary.avg, stats.summary.passRate], [2, 1, 1, 100, 100])
  assert.equal(stats.questions[0].total, 1)
  assert.equal((await manageQuiz(qp + '/analysis')).n, 1)
  const grading = await manageQuiz(qp + '/attempts?kind=grading&pageSize=1')
  assert.equal(grading.total, 1)
  assert.equal(grading.items[0].id, pendingQuiz.id)
  assert.equal((await manageQuiz(qp + '/attempts?pageSize=1&page=2')).items.length, 1)
  const exported = await app.inject({ method: 'GET', url: `/api/quiz/${qp}/export?kind=grading`, headers: { authorization: 'Bearer ' + teacher.token } })
  assert.equal(exported.statusCode, 200)
  const workbook = new (require('exceljs').Workbook)()
  await workbook.xlsx.load(exported.rawPayload)
  assert.equal(workbook.worksheets[0].rowCount, 2)
  assert.equal(workbook.worksheets[0].getCell('A2').value, b.name)
  assert.equal(workbook.worksheets[0].getCell('F2').text, '')
  assert.equal(workbook.worksheets[1].rowCount, 1)
  const ap = 'attempts/' + pendingQuiz.id
  const [firstEssay, second] = (await manageQuiz(ap)).items
  const mark = (it: any, score: number, status = 200) => manageQuiz(ap + '/grade', { grades: [{ itemId: it.id, score, updatedAt: it.updatedAt }] }, status)
  const partial = await mark(firstEssay, 40)
  assert.equal(partial.needsGrading, true)
  assert.notEqual(partial.versions[firstEssay.id], firstEssay.updatedAt)
  await mark(firstEssay, 0, 409)
  assert.equal((await mark(second, 45)).score, 85)
  assert.equal((await mark({ ...firstEssay, updatedAt: partial.versions[firstEssay.id] }, 0)).score, 45)
  await db.quizAttempt.create({ data: { paperId: paper.id, studentId: a.id, status: 'SUBMITTED', submittedAt: new Date(Date.now() + 1000), score: 80, maxScore: 100 } })
  const transfer = (pick = 'best') => manageQuiz(qp + '/to-grades', { pick, kind: '小测', examDate: new Date().toISOString() })
  await db.paperItem.updateMany({ where: { paperId: paper.id }, data: { points: 0 } })
  assert.equal((await request(token, 'GET', `quiz/portal/attempts/${active.id}`)).result.passed, true)
  assert.equal((await manageQuiz(qp + '/stats')).summary.passRate, 66.7)
  assert.equal((await manageQuiz(qp + '/to-grades')).needsNew, true)
  const [one, two] = await Promise.all([transfer(), transfer()])
  assert.deepEqual(one.assessmentIds, two.assessmentIds)
  const aid = one.assessmentIds[0]
  const reuse = await manageQuiz(qp + '/to-grades')
  assert.equal(reuse.needsNew, false)
  assert.equal(reuse.existing[0].kind, '小测')
  assert.deepEqual((await manageQuiz(qp + '/to-grades', { pick: 'best' })).assessmentIds, [aid])
  assert.equal((await db.assessment.findUniqueOrThrow({ where: { id: aid } })).examDate.toISOString(), reuse.existing[0].examDate)
  await db.paperItem.updateMany({ where: { paperId: paper.id }, data: { points: 100 } })
  const scoreWhere = { assessmentId_studentId: { assessmentId: aid, studentId: a.id } }
  assert.equal((await db.assessmentScore.findUniqueOrThrow({ where: scoreWhere })).total, 100)
  await db.assessment.update({ where: { id: aid }, data: { subjects: JSON.stringify([{ key: 'quiz', name: 'Quiz', max: 100 }, { key: 'hw', name: 'HW', max: 20 }]) } })
  await db.assessmentScore.update({ where: scoreWhere, data: { scores: '{"quiz":100,"hw":15}' } })
  await transfer('latest')
  const merged = await db.assessmentScore.findUniqueOrThrow({ where: scoreWhere })
  assert.equal(merged.total, 95)
  assert.deepEqual(JSON.parse(merged.scores!), { quiz: 80, hw: 15 })
  const transferBody = { kind: '小测', examDate: new Date().toISOString(), publish: true }
  await db.assessmentScore.update({ where: scoreWhere, data: { absent: true } })
  await manageQuiz(qp + '/to-grades', transferBody, 409)
  assert.equal((await db.assessmentScore.findUniqueOrThrow({ where: scoreWhere })).absent, true)
  assert.equal((await db.assessment.findUniqueOrThrow({ where: { id: aid } })).published, false)
  await db.assessmentScore.update({ where: scoreWhere, data: { absent: false } })
  const setSubjects = (subjects: object[], totalMode = 'sum') => db.assessment.update({ where: { id: aid }, data: { subjects: JSON.stringify({ subjects, totalMode }) } })
  const large = [{ key: 'quiz', name: 'Quiz', max: 150 }]
  await setSubjects(large)
  const former = await learner('Former')
  const history = await db.assessmentScore.create({ data: { assessmentId: aid, studentId: former.id, scores: '{"quiz":120}', total: 120 } })
  await manageQuiz(qp + '/to-grades', transferBody, 400)
  assert.equal(JSON.parse((await db.assessment.findUniqueOrThrow({ where: { id: aid } })).subjects).subjects[0].max, 150)
  await db.assessmentScore.update({ where: { id: history.id }, data: { scores: '{}', total: null, absent: true } })
  await setSubjects(large, 'manual')
  await db.assessmentScore.update({ where: scoreWhere, data: { total: 110 } })
  await manageQuiz(qp + '/to-grades', transferBody, 400)
  await db.assessmentScore.update({ where: scoreWhere, data: { total: 90 } })
  await transfer()
  assert.equal((await db.assessmentScore.findUniqueOrThrow({ where: scoreWhere })).total, 90)
  await setSubjects([{ key: 'Quiz', name: 'Other', max: 100 }])
  await manageQuiz(qp + '/to-grades', transferBody, 400)
  await setSubjects(Array.from({ length: 30 }, (_, i) => ({ key: `s${i}`, name: `S${i}`, max: 100 })))
  await manageQuiz(qp + '/to-grades', transferBody, 400)
  await db.assessment.update({ where: { id: aid }, data: { subjects: JSON.stringify({ totalMode: 'avg', subjects: [{ key: 'quiz', max: 20 }, { key: 'hw', max: 20 }] }) } })
  await manageQuiz(qp + '/to-grades', transferBody, 400)
  const limited = await staff('Limited', campusId, ['quiz.view', 'grade.manage'])
  const outsider = await db.student.create({ data: { campusId: west.id, name: 'West', studentNo: 'West' } })
  await db.quizAttempt.create({ data: { paperId: paper.id, studentId: outsider.id, status: 'SUBMITTED', score: 10, maxScore: 10 } })
  const mixedPlan = await manageQuiz(qp + '/to-grades')
  assert.equal(mixedPlan.needsNew, true)
  assert.deepEqual(mixedPlan.existing, reuse.existing)
  await request(limited.token, 'POST', 'quiz/' + qp + '/to-grades', transferBody, 403)
  assert.equal(await db.assessment.count({ where: { campusId: west.id } }), 0)
  await db.paper.createMany({ data: Array.from({ length: 201 }, () => ({ title: 'Old', status: 'CLOSED', assignAll: true, campusId })) })
  await manageQuiz(qp + '/status', { status: 'PUBLISHED' })
  const assigned = await request(token, 'GET', 'quiz/portal/papers?page=1')
  assert.equal(assigned.items[0].id, paper.id)
  assert.equal(assigned.total, 202)
  assert.equal((await request(token, 'GET', 'quiz/portal/papers?page=11')).items.length, 2)

  RULES.academicEnabled = true
  const term = await db.academicTerm.create({ data: { name: 'Spring', campusId, status: 'ACTIVE',
    startDate: new Date('2025-01-01'), endDate: new Date('2030-01-01') } })
  const course = await db.academicCourse.create({ data: { name: 'Math', code: 'M', credits: 2, category: '必修', campusId } })
  const section = await db.academicSection.create({ data: { termId: term.id, courseId: course.id, classGroupId: group.id } })
  const sectionId = section.id
  const lock = (action: string) => request(teacher.token, 'POST', 'registrar/exams/' + sectionId, { action, asOf: '2025-02-01' })
  const register = (studentId: number) => request(teacher.token, 'POST', 'academic/registration/' + sectionId + '/batch', {
    studentIds: [studentId], force: true, reason: 'approved',
  })
  const eligibility = (studentId: number) => db.examEligibility.findUniqueOrThrow({ where: { sectionId_studentId: { sectionId, studentId } } })
  RULES.examEligibilityRate = 80
  await lock('lock')
  RULES.examEligibilityRate = 0
  assert.equal((await register(a.id)).count, 1)
  const first = await eligibility(a.id)
  assert.equal(first.eligible, false)
  const frozen = JSON.parse(first.snapshot!)
  assert.deepEqual([frozen.threshold, frozen.until, frozen.rate], [80, '2025-02-01', null])
  await lock('unlock')
  await lock('lock')
  await register(b.id)
  assert.equal((await eligibility(b.id)).eligible, true)
  const generate = () => request(teacher.token, 'POST', 'academic-grades/sections/' + sectionId + '/generate', {})
  const settingsPath = 'registrar/exams/' + sectionId
  const openedSettings = await request(teacher.token, 'GET', settingsPath)
  const override = await db.gradebook.create({ data: { classGroupId: group.id, overrides: { create: {
    studentId: b.id, score: 120, reason: 'legacy', createdById: teacher.id,
  } } } })
  const generated = await generate()
  assert.deepEqual([generated.count, generated.skipped, generated.skippedRows[0].name], [1, 1, b.name])
  assert.match(generated.skippedRows[0].reason, /100/)
  await request(teacher.token, 'POST', settingsPath, { action: 'save', allowResit: true, updatedAt: openedSettings.updatedAt })
  await db.gradebookOverride.updateMany({ where: { gradebookId: override.id }, data: { score: 80 } })
  assert.equal((await generate()).count, 2)
  await db.examEligibility.deleteMany({ where: { sectionId, studentId: b.id } })
  const pending = await generate()
  assert.deepEqual([pending.count, pending.skipped, pending.skippedRows[0].name], [1, 1, b.name])
  assert.match(pending.skippedRows[0].reason, /未核定/)
  const grade = await db.courseGrade.findFirstOrThrow({ where: { sectionId, studentId: b.id } })
  const rejected = await request(teacher.token, 'PUT', 'academic-grades/grades/' + grade.id, { score: 90 }, 400)
  assert.equal(rejected.message, '该学生尚未核定考试资格，请先解锁并重新锁定')
  const drawGroup = await db.classGroup.create({ data: { name: 'Lottery', campusId, teacherId: teacher.id } })
  const drawCourse = await db.academicCourse.create({ data: { name: 'Art', code: 'ART', credits: 2, category: '必修', campusId } })
  const draw = await db.academicSection.create({ data: {
    termId: term.id, courseId: drawCourse.id, classGroupId: drawGroup.id, capacity: 1, selectionMode: 'LOTTERY', examRate: 70,
  } })
  await db.academicTerm.update({ where: { id: term.id }, data: { regEnd: new Date(Date.now() - 60000) } })
  await request(teacher.token, 'POST', 'registrar/exams/' + draw.id, { action: 'lock' })
  await db.courseRegistration.createMany({ data: [a, b].map(student => ({
    sectionId: draw.id, termId: term.id, studentId: student.id, status: 'APPLIED',
  })) })
  const registration = 'academic/registration/' + draw.id
  await request(teacher.token, 'POST', registration + '/lottery', {})
  const drawRows = () => db.examEligibility.findMany({ where: { sectionId: draw.id } })
  assert.deepEqual((await drawRows()).map(r => r.eligible), [false])
  await db.academicSection.update({ where: { id: draw.id }, data: { capacity: 2 } })
  await request(teacher.token, 'POST', registration + '/promote', {})
  assert.deepEqual((await drawRows()).map(r => r.eligible), [false, false])
  console.log('PASS: score integrity, submission and eligibility;', checks, 'HTTP checks')
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir,'uploads'))
  rmdirSync(dir)
}
