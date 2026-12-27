/** 项目根目录：node --import tsx scripts/check-practice-makeup.mts。仅使用全新临时 SQLite 库，不连接 dev.db。 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-practice-makeup-'))
const file = join(dir, 'test.db')
Object.assign(process.env, {
  DATA_DIR: dir,
  DATABASE_URL: 'file:' + file.replaceAll('\\', '/'),
  JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'no-web'),
  PRISMA_HIDE_UPDATE_MESSAGE: '1',
})
const sql = execFileSync(
  process.execPath,
  [require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema', '--script'],
  { cwd: server, encoding: 'utf8', windowsHide: true },
)
const sqlite = new (require('better-sqlite3'))(file)
try {
  sqlite.exec(sql)
} finally {
  sqlite.close()
}

const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const { RULES } = await import('../server/src/dict.ts')
const { scanMakeupNotifications } = await import('../server/src/modules/makeup/jobs.ts')

const app = await buildApp({ jobs: false })
let checks = 0

async function request(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const res = await app.inject({
    method,
    url: '/api/' + path,
    payload,
    headers: token ? { authorization: 'Bearer ' + token } : {},
  })
  assert.equal(res.statusCode, expected, `${method} ${path}: ${res.statusCode} ${res.body.slice(0, 350)}`)
  checks++
  return res.json()
}

async function staff(name: string, campusId: number, perms: string[], readOnly = false) {
  const role = await db.role.create({
    data: { name, dataScope: 'CAMPUS', readOnly, permissions: { create: perms.map((code) => ({ code })) } },
  })
  const u = await db.user.create({
    data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } },
  })
  return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
}

async function studentUser(name: string, campusId: number) {
  const s = await db.student.create({ data: { campusId, studentNo: name, name } })
  return { id: s.id, token: signToken(app, 'student', s.id, null) }
}

try {
  const east = await db.campus.create({ data: { name: 'East', code: 'E' } })
  const west = await db.campus.create({ data: { name: 'West', code: 'W' } })

  const quizMgr = await staff('QuizMgr', east.id, ['quiz.manage', 'quiz.view', 'grade.manage'])
  const mainTeacher = await staff('MainTeacher', east.id, ['schedule.own'])
  const subTeacher = await staff('SubTeacher', east.id, ['schedule.own'])
  const otherTeacher = await staff('OtherTeacher', east.id, ['schedule.own'])
  const eastAcademic = await staff('EastAcademic', east.id, ['course.manage'])
  const westAcademic = await staff('WestAcademic', west.id, ['course.manage', 'homework.manage'])
  const readonlyStaff = await staff('Readonly', east.id, ['course.manage'], true)

  const stuA = await studentUser('StuA', east.id)
  const stuB = await studentUser('StuB', east.id)
  const stuC = await studentUser('StuC', east.id)

  const group1 = await db.classGroup.create({
    data: {
      name: 'Class 1',
      campusId: east.id,
      teacherId: mainTeacher.id,
      memberships: { create: [stuA, stuB].map(s => ({ studentId: s.id, startAt: new Date(0) })) },
      students: { create: [{ studentId: stuA.id }, { studentId: stuB.id }] },
    },
  })
  await db.classGroup.create({
    data: {
      name: 'Class 2',
      campusId: east.id,
      teacherId: otherTeacher.id,
      students: { create: [{ studentId: stuC.id }] },
    },
  })

  // ====================================================================
  // A. 即时反馈练习
  // ====================================================================
  const qObj1 = await db.question.create({
    data: { type: 'judge', stem: '1+1=2?', options: JSON.stringify([{ id: 'T', text: '' }, { id: 'F', text: '' }]), answer: '["T"]', explanation: 'Basic math', practiceOpen: true },
  })
  const qObj2 = await db.question.create({
    data: {
      type: 'single',
      stem: 'Capital of Japan?',
      options: JSON.stringify([{ id: 'a', text: 'Tokyo' }, { id: 'b', text: 'Osaka' }]),
      answer: '["a"]',
      explanation: 'Tokyo is the capital',
      practiceOpen: true,
    },
  })
  const qEssay = await db.question.create({
    data: { type: 'essay', stem: 'Describe your study plan.', answer: '["Plan"]', explanation: 'Sample plan' },
  })

  // 1) 普通测验：调 /check -> 400
  const normalPaper = await request(quizMgr.token, 'POST', 'quiz/papers', {
    title: 'Normal Quiz',
    campusId: east.id,
    showAnswers: 'never',
    maxAttempts: 5,
    practiceMode: false,
  })
  await request(quizMgr.token, 'PUT', `quiz/papers/${normalPaper.id}/items`, {
    items: [{ questionId: qObj1.id, points: 5 }],
  })
  await request(quizMgr.token, 'PUT', `quiz/papers/${normalPaper.id}/targets`, {
    assignAll: false,
    classGroupIds: [group1.id],
    studentIds: [],
  })
  await request(quizMgr.token, 'POST', `quiz/papers/${normalPaper.id}/status`, { status: 'PUBLISHED' })

  const { attemptId: normalAttemptId } = await request(stuA.token, 'POST', `quiz/portal/papers/${normalPaper.id}/start`)
  const normalView = await request(stuA.token, 'GET', `quiz/portal/attempts/${normalAttemptId}`)
  assert.equal(normalView.instantFeedback, false)
  await request(stuA.token, 'POST', `quiz/portal/attempts/${normalAttemptId}/check`, {
    itemId: normalView.items[0].id,
    answer: ['T'],
  }, 400)
  // 已有作答后不能切换练习模式 -> 400
  await request(quizMgr.token, 'PUT', `quiz/papers/${normalPaper.id}`, {
    title: 'Normal Quiz',
    campusId: east.id,
    practiceMode: true,
  }, 400)

  // 2) 练习模式测验：强制 showAnswers='submit'、publicEnabled=false；开公开链接 / 转入成绩 -> 400
  const practicePaper = await request(quizMgr.token, 'POST', 'quiz/papers', {
    title: 'Practice Quiz',
    campusId: east.id,
    showAnswers: 'never', // 服务端应强制覆盖为 submit
    maxAttempts: 3,
    practiceMode: true,
  })
  assert.equal(practicePaper.practiceMode, true)
  assert.equal(practicePaper.showAnswers, 'submit')
  assert.equal(practicePaper.publicEnabled, false)

  await request(quizMgr.token, 'PUT', `quiz/papers/${practicePaper.id}/items`, {
    items: [
      { questionId: qObj1.id, points: 4 },
      { questionId: qObj2.id, points: 6 },
      { questionId: qEssay.id, points: 10 },
    ],
  })
  await request(quizMgr.token, 'PUT', `quiz/papers/${practicePaper.id}/targets`, {
    assignAll: false,
    classGroupIds: [group1.id],
    studentIds: [],
  })
  await request(quizMgr.token, 'POST', `quiz/papers/${practicePaper.id}/status`, { status: 'PUBLISHED' })

  // 练习模式开公开链接 -> 400
  await request(quizMgr.token, 'POST', `quiz/papers/${practicePaper.id}/public`, { enabled: true }, 400)

  // 开始作答
  const { attemptId: pracAttemptId } = await request(stuA.token, 'POST', `quiz/portal/papers/${practicePaper.id}/start`)
  const pView0 = await request(stuA.token, 'GET', `quiz/portal/attempts/${pracAttemptId}`)
  assert.equal(pView0.instantFeedback, true)
  assert.equal(pView0.items.length, 3)

  const item1 = pView0.items.find((x: { type: string }) => x.type === 'judge')
  const item2 = pView0.items.find((x: { type: string }) => x.type === 'single')
  const itemEssay = pView0.items.find((x: { type: string }) => x.type === 'essay')

  // 进行中未核对的题和主观题不返回答案 / 解析 / 对错
  for (const it of [item1, item2, itemEssay]) {
    assert.ok(!('correctAnswer' in it))
    assert.ok(!('explanation' in it))
    assert.ok(!('correct' in it))
  }

  // 他人不能核对 -> 404
  await request(stuB.token, 'POST', `quiz/portal/attempts/${pracAttemptId}/check`, { itemId: item1.id, answer: ['T'] }, 404)
  // 主观题不能核对 -> 400
  await request(stuA.token, 'POST', `quiz/portal/attempts/${pracAttemptId}/check`, { itemId: itemEssay.id, answer: ['My plan'] }, 400)

  // 同一题并发核对只成功一次（一个 200，一个 409）
  const [c1, c2] = await Promise.all([
    app.inject({
      method: 'POST',
      url: `/api/quiz/portal/attempts/${pracAttemptId}/check`,
      payload: { itemId: item1.id, answer: ['F'] },
      headers: { authorization: 'Bearer ' + stuA.token },
    }),
    app.inject({
      method: 'POST',
      url: `/api/quiz/portal/attempts/${pracAttemptId}/check`,
      payload: { itemId: item1.id, answer: ['F'] },
      headers: { authorization: 'Bearer ' + stuA.token },
    }),
  ])
  checks += 2
  assert.deepEqual([c1.statusCode, c2.statusCode].sort(), [200, 409])
  const okCheck = (c1.statusCode === 200 ? c1 : c2).json()
  assert.equal(okCheck.correct, false)
  assert.equal(okCheck.score, 0)
  assert.deepEqual(okCheck.answer, ['T'])
  assert.equal(okCheck.explanation, 'Basic math')

  // 进行中再次查看：已核对的 item1 返回答案 / 解析 / 对错；未核对的 item2 和主观题仍不返回
  const pView1 = await request(stuA.token, 'GET', `quiz/portal/attempts/${pracAttemptId}`)
  const v1Item1 = pView1.items.find((x: { id: number }) => x.id === item1.id)
  const v1Item2 = pView1.items.find((x: { id: number }) => x.id === item2.id)
  const v1Essay = pView1.items.find((x: { id: number }) => x.id === itemEssay.id)
  assert.equal(v1Item1.correct, false)
  assert.deepEqual(v1Item1.correctAnswer, ['T'])
  assert.equal(v1Item1.explanation, 'Basic math')
  assert.ok(v1Item1.checkedAt)
  assert.ok(!('correctAnswer' in v1Item2))
  assert.ok(!('explanation' in v1Item2))
  assert.ok(!('correctAnswer' in v1Essay))
  assert.ok(!('explanation' in v1Essay))

  // 核对后保存答案不能修改已核对题，但未核对题正常保存
  await request(stuA.token, 'PUT', `quiz/portal/attempts/${pracAttemptId}/answers`, {
    answers: [
      { itemId: item1.id, answer: ['T'] }, // 试图改成正确答案，应被忽略
      { itemId: item2.id, answer: ['a'] },
    ],
  })
  const pView2 = await request(stuA.token, 'GET', `quiz/portal/attempts/${pracAttemptId}`)
  assert.deepEqual(pView2.items.find((x: { id: number }) => x.id === item1.id).answer, ['F'])
  assert.deepEqual(pView2.items.find((x: { id: number }) => x.id === item2.id).answer, ['a'])

  // 交卷时重传全部答案（含试图修改已核对题的答案）：必须保持已核对题原结果，且总分正确（item1=0, item2=6）
  const submitted = await request(stuA.token, 'POST', `quiz/portal/attempts/${pracAttemptId}/submit`, {
    answers: [
      { itemId: item1.id, answer: ['T'] },
      { itemId: item2.id, answer: ['a'] },
      { itemId: itemEssay.id, answer: null },
    ],
  })
  assert.equal(submitted.reveal, true)
  assert.equal(submitted.result.score, 6)
  assert.equal(submitted.result.correctCount, 1)
  const subItem1 = submitted.items.find((x: { id: number }) => x.id === item1.id)
  assert.deepEqual(subItem1.answer, ['F'])
  assert.equal(subItem1.correct, false)
  assert.equal(subItem1.score, 0)

  // 已有作答后，练习模式不能切回普通模式 -> 400
  const toggleErr = await request(quizMgr.token, 'PUT', `quiz/papers/${practicePaper.id}`, {
    title: 'Practice Quiz',
    campusId: east.id,
    practiceMode: false,
  }, 400)
  assert.match(toggleErr.message, /已有作答/)

  // 练习模式转入成绩 -> 400
  const toGradesErr = await request(quizMgr.token, 'POST', `quiz/papers/${practicePaper.id}/to-grades`, {
    kind: '小测',
    examDate: new Date().toISOString().slice(0, 10),
    pick: 'best',
    publish: false,
  }, 400)
  assert.match(toGradesErr.message, /练习模式/)

  // 超时后调 /check -> 400 且自动交卷（用 stuB，避免覆盖 stuA 的错题本最新提交）
  const { attemptId: expAttemptId } = await request(stuB.token, 'POST', `quiz/portal/papers/${practicePaper.id}/start`)
  await db.quizAttempt.update({ where: { id: expAttemptId }, data: { deadlineAt: new Date(Date.now() - 120_000) } })
  const expItem = await db.quizAttemptItem.findFirstOrThrow({ where: { attemptId: expAttemptId, questionId: qObj1.id } })
  await request(stuB.token, 'POST', `quiz/portal/attempts/${expAttemptId}/check`, { itemId: expItem.id, answer: ['T'] }, 400)
  assert.equal((await db.quizAttempt.findUniqueOrThrow({ where: { id: expAttemptId } })).status, 'SUBMITTED')

  // 3) 自由练习和错题重练：选「逐题核对」instantFeedback=true，不选为 false
  const { attemptId: fpOn } = await request(stuA.token, 'POST', 'quiz/portal/practice', { count: 2, instant: true })
  const fpOnView = await request(stuA.token, 'GET', `quiz/portal/attempts/${fpOn}`)
  assert.equal(fpOnView.instantFeedback, true)
  const fpCheck = await request(stuA.token, 'POST', `quiz/portal/attempts/${fpOn}/check`, {
    itemId: fpOnView.items[0].id,
    answer: fpOnView.items[0].type === 'judge' ? ['T'] : ['a'],
  })
  assert.equal(fpCheck.correct, true)

  const { attemptId: fpOff } = await request(stuA.token, 'POST', 'quiz/portal/practice', { count: 2, instant: false })
  const fpOffView = await request(stuA.token, 'GET', `quiz/portal/attempts/${fpOff}`)
  assert.equal(fpOffView.instantFeedback, false)
  await request(stuA.token, 'POST', `quiz/portal/attempts/${fpOff}/check`, {
    itemId: fpOffView.items[0].id,
    answer: ['T'],
  }, 400)

  // 错题重练（stuA 刚答错了 qObj1）
  const { attemptId: revOn } = await request(stuA.token, 'POST', 'quiz/portal/review', { instant: true })
  assert.equal((await request(stuA.token, 'GET', `quiz/portal/attempts/${revOn}`)).instantFeedback, true)
  const { attemptId: revOff } = await request(stuA.token, 'POST', 'quiz/portal/review', { instant: false })
  assert.equal((await request(stuA.token, 'GET', `quiz/portal/attempts/${revOff}`)).instantFeedback, false)

  console.log('PASS: A. instant feedback practice mode, atomic check, lock on save/submit, free practice & review')

  // ====================================================================
  // C. 缺席补课包
  // ====================================================================
  const now = Date.now()
  const sessionMain = await db.session.create({
    data: {
      campusId: east.id,
      kind: 'CLASS',
      title: 'Lesson 1',
      teacherId: subTeacher.id, // 代课老师
      classGroupId: group1.id,
      startAt: new Date(now - 3 * 3600_000),
      endAt: new Date(now - 2 * 3600_000),
      status: 'CONFIRMED',
    },
  })

  // 权限检查：非任课老师、跨校区教务、只读账号不能编辑；代课老师、班课主讲、同校区教务可以
  await request(otherTeacher.token, 'GET', `makeup/sessions/${sessionMain.id}`, undefined, 403)
  await request(otherTeacher.token, 'PUT', `makeup/sessions/${sessionMain.id}`, { note: 'no', links: [] }, 403)
  await request(westAcademic.token, 'GET', `makeup/sessions/${sessionMain.id}`, undefined, 403)
  await request(westAcademic.token, 'PUT', `makeup/sessions/${sessionMain.id}`, { note: 'no', links: [] }, 403)
  await request(readonlyStaff.token, 'PUT', `makeup/sessions/${sessionMain.id}`, { note: 'no', links: [] }, 403)

  await request(mainTeacher.token, 'GET', `makeup/sessions/${sessionMain.id}`)
  await request(eastAcademic.token, 'GET', `makeup/sessions/${sessionMain.id}`)

  // 链接校验：非 http(s) -> 400；超过 5 个 -> 400
  for (const badUrl of ['javascript:alert(1)', 'ftp://example.com/a', 'data:text/html,hi', '/relative/path']) {
    await request(subTeacher.token, 'PUT', `makeup/sessions/${sessionMain.id}`, {
      note: 'test',
      links: [{ title: 'Bad', url: badUrl }],
    }, 400)
  }
  await request(subTeacher.token, 'PUT', `makeup/sessions/${sessionMain.id}`, {
    note: 'too many',
    links: Array.from({ length: 6 }, (_, i) => ({ title: `L${i}`, url: `https://example.com/${i}` })),
  }, 400)

  // 点名：stuA 缺席，stuB 出勤
  await db.attendance.createMany({
    data: [
      { sessionId: sessionMain.id, studentId: stuA.id, status: 'ABSENT' },
      { sessionId: sessionMain.id, studentId: stuB.id, status: 'PRESENT' },
    ],
  })

  // 没有任何内容的课次：不列出、不通知、详情 404
  assert.deepEqual(await request(stuA.token, 'GET', 'makeup/portal/list'), [])
  assert.equal(await scanMakeupNotifications(), 0)
  await request(stuA.token, 'GET', `makeup/portal/${sessionMain.id}`, undefined, 404)

  // 添加补课说明 + 录像链接 + 已公开单元 + 草稿单元（不应出现）+ 学生可见课堂记录 + 本人作业
  await request(subTeacher.token, 'PUT', `makeup/sessions/${sessionMain.id}`, {
    note: 'Please watch the recording and finish homework.',
    links: [{ title: 'Class Video', url: 'https://video.example.com/lesson1' }],
  })
  const packPath = `makeup/sessions/${sessionMain.id}`
  const originalPack = (await request(subTeacher.token, 'GET', packPath)).pack
  await request(mainTeacher.token, 'PUT', packPath, { updatedAt: null, note: 'stale' }, 409)
  const savedPack = await request(mainTeacher.token, 'PUT', packPath, originalPack)
  await request(subTeacher.token, 'PUT', packPath, { ...originalPack, links: [] }, 409)
  assert.equal((await request(subTeacher.token, 'GET', packPath)).pack.updatedAt, savedPack.updatedAt)
  const pubUnit = await db.courseUnit.create({
    data: { classGroupId: group1.id, sessionId: sessionMain.id, title: 'Unit 1 Published', hidden: false, publishedAt: new Date(now - 3600_000) },
  })
  await db.courseUnit.create({
    data: { classGroupId: group1.id, sessionId: sessionMain.id, title: 'Unit 1 Draft', hidden: true },
  })
  await db.lessonRecord.create({
    data: { sessionId: sessionMain.id, teacherId: subTeacher.id, content: 'Covered grammar A', homework: 'Page 12', studentVisible: true },
  })
  const asg = await db.assignment.create({
    data: {
      campusId: east.id,
      sessionId: sessionMain.id,
      classGroupId: group1.id,
      title: 'HW 1',
      dueAt: new Date(now + 2 * 86_400_000),
      status: 'PUBLISHED',
      targets: { create: [{ studentId: stuA.id }] },
    },
  })

  // 先点名后写说明：扫描两次（及并发两次）只通知一次
  const [n1, n2] = await Promise.all([scanMakeupNotifications(), scanMakeupNotifications()])
  assert.equal(n1 + n2, 1)
  assert.equal(await scanMakeupNotifications(), 0)
  const notifs1 = await db.notification.findMany({ where: { studentId: stuA.id, link: `/portal/makeup/${sessionMain.id}` } })
  assert.equal(notifs1.length, 1)

  // 列表只返回基本信息，不含录像链接
  const listA = await request(stuA.token, 'GET', 'makeup/portal/list')
  assert.equal(listA.length, 1)
  assert.equal(listA[0].sessionId, sessionMain.id)
  assert.equal(listA[0].done, false)
  assert.ok(!('links' in listA[0]))

  // 缺席学员能看完整内容和录像链接；草稿单元不在其中
  const modules = RULES.portalModules
  RULES.portalModules = modules.filter(m => m !== 'homework')
  assert.deepEqual((await request(stuA.token, 'GET', `makeup/portal/${sessionMain.id}`)).assignments, [])
  RULES.portalModules = modules
  const detailA = await request(stuA.token, 'GET', `makeup/portal/${sessionMain.id}`)
  assert.equal(detailA.note, 'Please watch the recording and finish homework.')
  assert.equal(detailA.links.length, 1)
  assert.equal(detailA.links[0].url, 'https://video.example.com/lesson1')
  assert.equal(detailA.units.length, 1)
  assert.equal(detailA.units[0].id, pubUnit.id)
  assert.equal(detailA.units[0].link, `/portal/course/${group1.id}?unit=${pubUnit.id}`)
  assert.equal(detailA.record.content, 'Covered grammar A')
  assert.equal(detailA.record.homework, 'Page 12')
  assert.equal(detailA.assignments.length, 1)
  assert.equal(detailA.assignments[0].id, asg.id)
  assert.equal(detailA.assignments[0].link, `/portal/homework/${asg.id}`)
  assert.ok(detailA.viewedAt)

  // 出勤学员、别的班学员 -> 404
  assert.deepEqual(await request(stuB.token, 'GET', 'makeup/portal/list'), [])
  await request(stuB.token, 'GET', `makeup/portal/${sessionMain.id}`, undefined, 404)
  await request(stuC.token, 'GET', `makeup/portal/${sessionMain.id}`, undefined, 404)

  // 教职工端能看到 stuA 的 notifiedAt / viewedAt
  const staffView1 = await request(subTeacher.token, 'GET', `makeup/sessions/${sessionMain.id}`)
  assert.equal(staffView1.students.length, 1)
  assert.equal(staffView1.students[0].studentId, stuA.id)
  assert.ok(staffView1.students[0].notifiedAt)
  assert.ok(staffView1.students[0].viewedAt)
  assert.equal(staffView1.students[0].doneAt, null)

  // 改回出勤后立即 404
  await db.attendance.update({
    where: { sessionId_studentId: { sessionId: sessionMain.id, studentId: stuA.id } },
    data: { status: 'PRESENT' },
  })
  assert.deepEqual(await request(stuA.token, 'GET', 'makeup/portal/list'), [])
  await request(stuA.token, 'GET', `makeup/portal/${sessionMain.id}`, undefined, 404)
  await request(stuA.token, 'POST', `makeup/portal/${sessionMain.id}/done`, undefined, 404)

  // 改回缺席，完成补课：点名状态不变，待办不再显示，?all=1 仍可查
  await db.attendance.update({
    where: { sessionId_studentId: { sessionId: sessionMain.id, studentId: stuA.id } },
    data: { status: 'ABSENT' },
  })
  const doneRes = await request(stuA.token, 'POST', `makeup/portal/${sessionMain.id}/done`)
  assert.equal(doneRes.done, true)
  const attAfterDone = await db.attendance.findUniqueOrThrow({
    where: { sessionId_studentId: { sessionId: sessionMain.id, studentId: stuA.id } },
  })
  assert.equal(attAfterDone.status, 'ABSENT')
  assert.deepEqual(await request(stuA.token, 'GET', 'makeup/portal/list'), [])
  const histA = await request(stuA.token, 'GET', 'makeup/portal/list?all=1')
  assert.equal(histA.length, 1)
  assert.equal(histA[0].done, true)

  // 先写说明后点名：只通知一次
  const sessionSecond = await db.session.create({
    data: {
      campusId: east.id,
      kind: 'CLASS',
      title: 'Lesson 2',
      teacherId: mainTeacher.id,
      classGroupId: group1.id,
      startAt: new Date(now - 2 * 3600_000),
      endAt: new Date(now - 1 * 3600_000),
      status: 'CONFIRMED',
    },
  })
  await request(mainTeacher.token, 'PUT', `makeup/sessions/${sessionSecond.id}`, {
    note: 'Prepared before roll call',
    links: [],
  })
  assert.equal(await scanMakeupNotifications(), 0) // 还没点名缺席，不通知
  await db.attendance.create({ data: { sessionId: sessionSecond.id, studentId: stuC.id, status: 'ABSENT' } })
  assert.deepEqual((await request(mainTeacher.token, 'GET', `makeup/sessions/${sessionSecond.id}`)).students, [])
  await db.attendance.create({ data: { sessionId: sessionSecond.id, studentId: stuB.id, status: 'ABSENT' } })
  await db.$executeRawUnsafe("CREATE TRIGGER fail_makeup BEFORE INSERT ON Notification BEGIN SELECT RAISE(ABORT, 'test'); END")
  try { await assert.rejects(scanMakeupNotifications()) } finally { await db.$executeRawUnsafe('DROP TRIGGER fail_makeup') }
  assert.equal(await db.makeupProgress.count({ where: { sessionId: sessionSecond.id, notifiedAt: { not: null } } }), 0)
  assert.equal(await scanMakeupNotifications(), 1)
  assert.equal(await scanMakeupNotifications(), 0)
  assert.equal(await db.notification.count({ where: { studentId: stuB.id, link: `/portal/makeup/${sessionSecond.id}` } }), 1)

  // 取消的课次不产生补课（不列出、404、不通知）
  const sessionCancelled = await db.session.create({
    data: {
      campusId: east.id,
      kind: 'CLASS',
      title: 'Cancelled Lesson',
      teacherId: mainTeacher.id,
      classGroupId: group1.id,
      startAt: new Date(now - 2 * 3600_000),
      endAt: new Date(now - 1 * 3600_000),
      status: 'CANCELLED',
      makeupPack: { create: { note: 'Should not appear' } },
      attendances: { create: { studentId: stuA.id, status: 'ABSENT' } },
    },
  })
  assert.equal(await scanMakeupNotifications(), 0)
  await request(stuA.token, 'GET', `makeup/portal/${sessionCancelled.id}`, undefined, 404)
  assert.ok(!(await request(stuA.token, 'GET', 'makeup/portal/list?all=1')).some((x: { sessionId: number }) => x.sessionId === sessionCancelled.id))

  // 超过 makeupDays 天不在待办里，?all=1 仍可查
  const oldTime = now - (RULES.makeupDays + 2) * 86_400_000
  const sessionOld = await db.session.create({
    data: {
      campusId: east.id,
      kind: 'CLASS',
      title: 'Old Lesson',
      teacherId: mainTeacher.id,
      classGroupId: group1.id,
      startAt: new Date(oldTime - 3600_000),
      endAt: new Date(oldTime),
      status: 'CONFIRMED',
      makeupPack: { create: { note: 'Old recording' } },
      attendances: { create: { studentId: stuA.id, status: 'ABSENT' } },
    },
  })
  assert.equal(await scanMakeupNotifications(), 0)
  assert.deepEqual(await request(stuA.token, 'GET', 'makeup/portal/list'), [])
  await db.session.createMany({ data: Array.from({ length: 301 }, (_, i) => ({ campusId: east.id, kind: 'CLASS', classGroupId: group1.id,
    title: 'Empty ' + i, startAt: new Date(now - 3600000), endAt: new Date(now - 1000) })) })
  const empty = await db.session.findMany({ where: { title: { startsWith: 'Empty ' } } })
  await db.attendance.createMany({ data: empty.map(s => ({ studentId: stuA.id, sessionId: s.id, status: 'ABSENT' })) })
  await db.makeupPack.create({ data: { sessionId: empty.at(-1)!.id, note: 'Last page' } })
  assert.equal(await scanMakeupNotifications(), 1)
  const histWithOld = await request(stuA.token, 'GET', 'makeup/portal/list?all=1')
  assert.ok(histWithOld.some((x: { sessionId: number }) => x.sessionId === sessionOld.id))

  // 关闭「课程」学生端模块开关 -> 403
  const savedModules = RULES.portalModules
  RULES.portalModules = savedModules.filter((m) => m !== 'course')
  await request(stuA.token, 'GET', 'makeup/portal/list', undefined, 403)
  RULES.portalModules = savedModules

  console.log('PASS: C. makeup eligibility, content, links, notifications, done, expiry, permissions & module switch')
  console.log(`${checks} HTTP checks passed`)
} finally {
  await app.close()
  await db.$disconnect()
  rmSync(dir, { recursive: true, force: true })
}
