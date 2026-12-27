/** 项目根目录：node --import tsx scripts/check-report-notice.mts。仅使用临时 SQLite 库，不连接 dev.db。 */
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
const dir = mkdtempSync(join(tmpdir(), 'xh-report-notice-'))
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
const { zonedDateTime } = await import('../server/src/lib/time.ts')
const { dispatchScheduledClassNotices, upgradeClassNotices } = await import('../server/src/modules/service/notices.ts')

const app = await buildApp({ jobs: true })
let checks = 0

async function request(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const res = await app.inject({ method, url: '/api/' + path, payload, headers: token ? { authorization: 'Bearer ' + token } : {} })
  assert.equal(res.statusCode, expected, `${method} ${path}: got ${res.statusCode} body=${res.body.slice(0, 400)}`)
  checks++
  return res.json()
}

async function mkStaff(name: string, campusId: number, perms: string[], dataScope: 'SELF' | 'CAMPUS' | 'ALL' = 'CAMPUS') {
  const role = await db.role.create({ data: { name, dataScope, permissions: { create: perms.map((code) => ({ code })) } } })
  const u = await db.user.create({ data: { name, staffNo: name, campusId, identity: 'TEACHER', passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
}

async function mkStudent(name: string, campusId: number, opts: { salesId?: number; mainTeacherId?: number; contractTeacherId?: number } = {}) {
  const s = await db.student.create({
    data: { name, studentNo: name, campusId, portalEnabled: true, ...opts },
  })
  return { id: s.id, token: signToken(app, 'student', s.id, null) }
}

try {
  const tz = 'Asia/Tokyo'
  const east = await db.campus.create({ data: { name: 'East', code: 'E', timezone: tz } })
  const west = await db.campus.create({ data: { name: 'West', code: 'W', timezone: tz } })

  const sales = await mkStaff('Sales', east.id, ['student.view'], 'SELF')
  const t1 = await mkStaff('Teacher1', east.id, ['teacher.students'], 'SELF')
  const t2 = await mkStaff('Teacher2', east.id, ['teacher.students'], 'SELF')
  const eduEast = await mkStaff('EduEast', east.id, ['student.all', 'notice.manage', 'file.manage'], 'CAMPUS')
  const eduWest = await mkStaff('EduWest', west.id, ['student.all', 'notice.manage', 'file.manage'], 'CAMPUS')

  const s1 = await mkStudent('S1', east.id, { salesId: sales.id, mainTeacherId: t1.id })
  const s2 = await mkStudent('S2', east.id, { mainTeacherId: t2.id })
  const s3 = await mkStudent('S3', west.id)

  const classEast = await db.classGroup.create({
    data: {
      name: 'EastClass', campusId: east.id, teacherId: t1.id,
      memberships: { create: [s1,s2,s3].map(s => ({ studentId: s.id, startAt: zonedDateTime('2026-01-01', '00:00', tz) })) },
      students: {
        create: [
          { studentId: s1.id, joinedAt: zonedDateTime('2026-01-01', '00:00', tz) },
          { studentId: s2.id, joinedAt: zonedDateTime('2026-01-01', '00:00', tz) },
          { studentId: s3.id, joinedAt: zonedDateTime('2026-01-01', '00:00', tz) },
        ],
      },
    },
  })
  const classWest = await db.classGroup.create({
    data: { name: 'WestClass', campusId: west.id, teacherId: t2.id, students: { create: [{ studentId: s3.id }] } },
  })

  // =========================================================================
  // D. 双语学习报告
  // =========================================================================

  // 种子：期间为 2026-10-01 ~ 2026-10-31（东京时间）
  const dBefore = zonedDateTime('2026-09-30', '23:30', tz)
  const dStart = zonedDateTime('2026-10-01', '00:10', tz)
  const dMid = zonedDateTime('2026-10-15', '12:00', tz)
  const dEnd = zonedDateTime('2026-10-31', '23:30', tz)
  const dAfter = zonedDateTime('2026-11-01', '00:10', tz)

  // 1) 出勤（边界测试）
  const mkSess = async (startAt: Date, status?: string) => {
    const endAt = new Date(startAt.getTime() + 3600_000)
    const ses = await db.session.create({ data: { campusId: east.id, kind: 'CLASS', title: 'L', classGroupId: classEast.id, startAt, endAt, status: 'CONFIRMED' } })
    if (status) await db.attendance.create({ data: { sessionId: ses.id, studentId: s1.id, status } })
  }
  await mkSess(dBefore, 'ABSENT')      // 排除
  await mkSess(dStart, 'PRESENT')      // 计入（首日边界）
  await mkSess(dMid, 'LATE')           // 计入（算出勤）
  await mkSess(dEnd, 'ABSENT')         // 计入（尾日边界）
  await mkSess(dAfter, 'PRESENT')      // 排除
  await mkSess(zonedDateTime('2026-10-20', '10:00', tz), undefined) // 未点名

  // 2) 作业（按时、逾期、未交、免交排除）
  const mkHw = async (title: string, dueAt: Date, sub?: { submittedAt: Date; late: boolean; status: string; score?: number }, exempt = false) => {
    const a = await db.assignment.create({ data: { campusId: east.id, title, dueAt, status: 'PUBLISHED', maxScore: 100 } })
    await db.assignmentTarget.create({ data: { assignmentId: a.id, studentId: s1.id, exempt } })
    if (sub) await db.submission.create({ data: { assignmentId: a.id, studentId: s1.id, ...sub } })
  }
  await mkHw('HW-Before', dBefore, { submittedAt: dBefore, late: false, status: 'GRADED', score: 10 }) // 排除
  await mkHw('HW-OnTime', dStart, { submittedAt: dStart, late: false, status: 'GRADED', score: 80 })
  await mkHw('HW-Late', dMid, { submittedAt: new Date(dMid.getTime() + 3600_000), late: true, status: 'GRADED', score: 60 })
  await mkHw('HW-Missing', dEnd)
  await mkHw('HW-Exempt', dMid, undefined, true) // 免交排除
  await mkHw('HW-After', dAfter) // 排除

  // 3) 测验（排除 practiceMode 和自由练习 PRACTICE/REVIEW）
  const paperNormal = await db.paper.create({ data: { title: 'Formal Quiz', status: 'PUBLISHED', practiceMode: false } })
  const deletedPaper = await db.paper.create({ data: { title: 'Deleted', status: 'CLOSED', deletedAt: new Date() } })
  await db.quizAttempt.create({ data: { kind: 'PAPER', paperId: deletedPaper.id, studentId: s1.id, status: 'SUBMITTED', submittedAt: dMid, score: 0, maxScore: 100 } })
  const paperPractice = await db.paper.create({ data: { title: 'Practice Quiz', status: 'PUBLISHED', practiceMode: true } })
  await db.quizAttempt.create({ data: { kind: 'PAPER', paperId: paperNormal.id, studentId: s1.id, status: 'SUBMITTED', submittedAt: dStart, score: 90, maxScore: 100 } })
  await db.quizAttempt.create({ data: { kind: 'PAPER', paperId: paperNormal.id, studentId: s1.id, status: 'SUBMITTED', submittedAt: dBefore, score: 10, maxScore: 100 } }) // 排除
  await db.quizAttempt.create({ data: { kind: 'PAPER', paperId: paperPractice.id, studentId: s1.id, status: 'SUBMITTED', submittedAt: dMid, score: 100, maxScore: 100 } }) // 排除
  await db.quizAttempt.create({ data: { kind: 'PRACTICE', studentId: s1.id, title: 'Free Practice', status: 'SUBMITTED', submittedAt: dMid, score: 100, maxScore: 100 } }) // 排除

  // 4) 成绩管理考试（仅已发布且在期间内）
  const subjects = JSON.stringify({ subjects: [{ key: 'jp', name: '日语', max: 400 }, { key: 'math', name: '数学', max: 200 }], totalMode: 'sum', scoreStep: 1 })
  const exPub = await db.assessment.create({ data: { campusId: east.id, name: 'EJU Oct', kind: 'EJU 模考', examDate: dEnd, subjects, published: true, createdById: eduEast.id } })
  const exDraft = await db.assessment.create({ data: { campusId: east.id, name: 'Secret Exam', kind: '小测', examDate: dMid, subjects, published: false, createdById: eduEast.id } })
  const exOut = await db.assessment.create({ data: { campusId: east.id, name: 'Nov Exam', kind: '小测', examDate: dAfter, subjects, published: true, createdById: eduEast.id } })
  const scPub = await db.assessmentScore.create({ data: { assessmentId: exPub.id, studentId: s1.id, scores: JSON.stringify({ jp: 320, math: 150 }), total: 470 } })
  await db.assessmentScore.create({ data: { assessmentId: exDraft.id, studentId: s1.id, scores: JSON.stringify({ jp: 100 }), total: 100 } })
  await db.assessmentScore.create({ data: { assessmentId: exOut.id, studentId: s1.id, scores: JSON.stringify({ jp: 200 }), total: 200 } })

  // 5) VIP
  const pkg = await db.vipPackage.create({ data: { studentId: s1.id, name: 'VIP-Pack', totalHours: 20, usedHours: 5, pendingHours: 2, status: 'ACTIVE' } })
  await db.session.create({ data: { campusId: east.id, kind: 'VIP', title: 'V1', vipPackageId: pkg.id, startAt: dMid, endAt: new Date(dMid.getTime() + 7200_000), hours: 2, status: 'CONFIRMED' } })
  await db.session.create({ data: { campusId: east.id, kind: 'VIP', title: 'V-Before', vipPackageId: pkg.id, startAt: dBefore, endAt: new Date(dBefore.getTime() + 3600_000), hours: 1, status: 'CONFIRMED' } })
  await db.session.create({ data: { campusId: east.id, kind: 'VIP', title: 'V-Sched', vipPackageId: pkg.id, startAt: dMid, endAt: new Date(dMid.getTime() + 3600_000), hours: 3, status: 'SCHEDULED' } })

  // 6) 面谈（勾选 / 未勾选 / 内部备注）
  const ivPicked = await db.interviewRecord.create({
    data: { studentId: s1.id, teacherId: t1.id, kind: 'CONSULT', heldAt: dMid, nextAction: '提交研究计划书初稿', content: 'INTERNAL_SECRET_NOTE_1' },
  })
  await db.interviewRecord.create({
    data: { studentId: s1.id, teacherId: t1.id, kind: 'CONSULT', heldAt: dEnd, nextAction: 'UNCHECKED_ACTION', content: 'INTERNAL_SECRET_NOTE_2' },
  })

  // D1: 权限控制
  await request(sales.token, 'POST', 'report', { studentId: s1.id, fromDate: '2026-10-01', toDate: '2026-10-31', langs: ['zh-CN', 'ja'] }, 403)
  await request(sales.token, 'GET', 'report', undefined, 403)
  await request(t2.token, 'POST', 'report', { studentId: s1.id, fromDate: '2026-10-01', toDate: '2026-10-31', langs: ['zh-CN', 'ja'] }, 403)
  await request(eduWest.token, 'POST', 'report', { studentId: s1.id, fromDate: '2026-10-01', toDate: '2026-10-31', langs: ['zh-CN', 'ja'] }, 403)

  // 日期 / 语言校验
  await request(t1.token, 'POST', 'report', { studentId: s1.id, fromDate: '2025-01-01', toDate: '2026-01-02', langs: ['zh-CN'] }, 400)
  await request(t1.token, 'POST', 'report', { studentId: s1.id, fromDate: '2026-10-31', toDate: '2026-10-01', langs: ['zh-CN'] }, 400)
  await request(t1.token, 'POST', 'report', { studentId: s1.id, fromDate: '2026-10-01', toDate: '2026-10-31', langs: ['zh-CN', 'xx'] }, 400)

  // D1b: 批量生成跳过无权限学员
  const batch = await request(t1.token, 'POST', 'report/batch', { classGroupId: classEast.id, fromDate: '2026-10-01', toDate: '2026-10-31', langs: ['zh-CN', 'en'] })
  assert.equal(batch.createdCount, 1)
  assert.equal(batch.created[0].studentId, s1.id)
  assert.equal(batch.skippedCount, 2)
  const batchEdu = await request(eduEast.token, 'POST', 'report/batch', { classGroupId: classEast.id, fromDate: '2026-10-01', toDate: '2026-10-31', langs: ['zh-CN'] })
  assert.equal(batchEdu.createdCount, 2) // s1 + s2; s3 is in West
  assert.equal(batchEdu.skippedCount, 1)
  assert.equal(batchEdu.skipped[0].studentId, s3.id)
  // 无权访问其他校区班级
  await request(eduEast.token, 'POST', 'report/batch', { classGroupId: classWest.id, fromDate: '2026-10-01', toDate: '2026-10-31', langs: ['zh-CN'] }, 404)

  // D2: 创建报告并检查统计边界与隐私
  const created = await request(t1.token, 'POST', 'report', {
    studentId: s1.id,
    title: '十月报告',
    fromDate: '2026-10-01',
    toDate: '2026-10-31',
    langs: ['zh-CN', 'ja'],
    comments: { summary: { 'zh-CN': '进步明显', ja: '大きく進歩しました' }, nextGoal: { 'zh-CN': '冲击N1' } },
    include: { interviewIds: [ivPicked.id] },
  })
  const rid = created.id
  const rawCreated = JSON.stringify(created)
  assert.ok(!rawCreated.includes('INTERNAL_SECRET_NOTE_1'), '不能泄露内部备注1')
  assert.ok(!rawCreated.includes('INTERNAL_SECRET_NOTE_2'), '不能泄露内部备注2')
  assert.equal(created.data.attendance.sessions, 4) // dStart, dMid, dEnd, unrecorded
  assert.equal(created.data.attendance.recorded, 3)
  assert.equal(created.data.attendance.unrecorded, 1)
  assert.equal(created.data.attendance.counts.PRESENT, 1)
  assert.equal(created.data.attendance.counts.LATE, 1)
  assert.equal(created.data.attendance.counts.ABSENT, 1)
  assert.equal(created.data.attendance.rate, 50) // 2 / 4
  assert.equal(created.data.attendance.recordedRate, 66.7) // 2 / 3

  assert.equal(created.data.homework.due, 3)
  assert.equal(created.data.homework.submitted, 2)
  assert.equal(created.data.homework.onTime, 1)
  assert.equal(created.data.homework.late, 1)
  assert.equal(created.data.homework.missing, 1)
  assert.equal(created.data.homework.avgRate, 70) // (80 + 60) / 2

  assert.equal(created.data.quiz.count, 1)
  assert.equal(created.data.quiz.items[0].title, 'Formal Quiz')
  assert.equal(created.data.quiz.avgRate, 90)

  assert.equal(created.data.exams.length, 1)
  assert.equal(created.data.exams[0].name, 'EJU Oct')
  assert.equal(created.data.exams[0].total, 470)
  assert.equal(created.data.exams[0].kind, 'EJU 模考')

  assert.equal(created.data.vip.periodUsedHours, 2)
  assert.equal(created.data.vip.remainingHours, 13) // 20 - 5 - 2

  assert.equal(created.data.interviews.length, 1)
  assert.equal(created.data.interviews[0].nextAction, '提交研究计划书初稿')
  assert.ok(!JSON.stringify(created.data).includes('UNCHECKED_ACTION'), '未勾选行动不能写入快照')

  // 非担当老师/销售不能看详情
  await request(t2.token, 'GET', `report/${rid}`, undefined, 404)
  await request(eduWest.token, 'GET', `report/${rid}`, undefined, 404)
  await request(sales.token, 'GET', `report/${rid}`, undefined, 403)

  // 草稿对学生不可见（404）
  assert.deepEqual(await request(s1.token, 'GET', 'report/portal/list'), [])
  await request(s1.token, 'GET', `report/portal/${rid}`, undefined, 404)

  // D3: 发布 -> 冻结 -> 通知 -> 学生可见
  const notifsBefore = await db.notification.count({ where: { studentId: s1.id } })
  await db.assessmentScore.update({ where: { id: scPub.id }, data: { total: 300 } })
  const saved = await request(t1.token, 'PUT', 'report/' + rid, { updatedAt: created.updatedAt, fromDate: '2026-10-01', toDate: '2026-10-31' })
  assert.equal(saved.data.exams[0].total, 470)
  assert.equal(saved.data.generatedAt, created.data.generatedAt)
  await request(t1.token, 'PUT', 'report/' + rid, { updatedAt: created.updatedAt, title: 'Old' }, 409)
  await request(t1.token, 'POST', 'report/' + rid + '/publish', { updatedAt: created.updatedAt }, 409)
  await request(t1.token, 'POST', 'report/' + rid + '/refresh', { updatedAt: created.updatedAt }, 409)
  await request(t1.token, 'DELETE', `report/${rid}?updatedAt=${encodeURIComponent(created.updatedAt)}`, undefined, 409)
  await request(t1.token, 'POST', `report/${rid}/publish`)
  assert.equal(await db.notification.count({ where: { studentId: s1.id } }), notifsBefore + 1)

  // 发布后所有修改接口 400
  await request(t1.token, 'PUT', `report/${rid}`, { title: 'Hacked' }, 400)
  await request(t1.token, 'POST', `report/${rid}/refresh`, undefined, 400)
  await request(t1.token, 'DELETE', `report/${rid}`, undefined, 400)
  await request(t1.token, 'POST', `report/${rid}/publish`, undefined, 400)

  // 学生只能看本人已发布报告
  const portalList = await request(s1.token, 'GET', 'report/portal/list')
  assert.equal(portalList.length, 1)
  assert.equal(portalList[0].id, rid)
  const portalDetail = await request(s1.token, 'GET', `report/portal/${rid}`)
  assert.ok(!JSON.stringify(portalDetail).includes('UNCHECKED_ACTION'))
  assert.ok(!JSON.stringify(portalDetail).includes('INTERNAL_SECRET_NOTE'))
  await request(s2.token, 'GET', `report/portal/${rid}`, undefined, 404)

  // 开关关闭时返回 403
  const savedModules = RULES.portalModules
  RULES.portalModules = savedModules.filter((m) => m !== 'reports')
  await request(s1.token, 'GET', 'report/portal/list', undefined, 403)
  RULES.portalModules = savedModules

  // D4: 发布后修改原始成绩 / 面谈，报告快照不变
  await db.assessmentScore.update({ where: { id: scPub.id }, data: { total: 100, scores: JSON.stringify({ jp: 50, math: 50 }) } })
  await db.interviewRecord.update({ where: { id: ivPicked.id }, data: { nextAction: 'CHANGED_AFTER_PUBLISH' } })
  const frozen = await request(s1.token, 'GET', `report/portal/${rid}`)
  assert.equal(frozen.data.exams[0].total, 470)
  assert.equal(frozen.data.exams[0].subjects[0].score, 320)
  assert.equal(frozen.data.interviews[0].nextAction, '提交研究计划书初稿')

  // 撤回 -> 学生不可见 -> 老师可改 / 重新统计
  await request(t1.token, 'POST', `report/${rid}/unpublish`)
  await request(s1.token, 'GET', `report/portal/${rid}`, undefined, 404)
  const refreshed = await request(t1.token, 'POST', `report/${rid}/refresh`)
  assert.equal(refreshed.data.exams[0].total, 100)
  assert.equal(refreshed.data.interviews[0].nextAction, 'CHANGED_AFTER_PUBLISH')
  await request(t1.token, 'PUT', `report/${rid}`, { title: '修订版报告' })
  await request(t1.token, 'DELETE', `report/${rid}`)
  await db.campus.update({ where: { id: east.id }, data: { timezone: 'Asia/Shanghai' } })
  await db.assessment.update({ where: { id: exPub.id }, data: { examDate: zonedDateTime('2026-10-01', '00:00', 'Asia/Tokyo') } })
  const boundary = await request(t1.token, 'POST', 'report', { studentId: s1.id, fromDate: '2026-10-01', toDate: '2026-10-01' })
  assert.equal(boundary.data.exams[0].examDate, '2026-10-01')
  assert.equal((await request(t1.token, 'GET', 'report?studentId=' + s1.id)).items[0].from, '2026-10-01')
  await db.campus.update({ where: { id: east.id }, data: { timezone: tz } })
  assert.equal((await request(t1.token, 'GET', 'report/classes?q=EastClass'))[0].id, classEast.id)
  assert.deepEqual(await request(t1.token, 'GET', 'report/classes?q=NoMatch'), [])
  console.log('PASS: report permissions, period boundaries, exclusions, freeze/unpublish and snapshot immutability')

  // =========================================================================
  // I. 课程公告
  // =========================================================================

  // I3: 主讲老师 t1 可以给自己的班课发公告，不能给别的班发，不能发全校公告
  await request(t1.token, 'POST', 'service/notices', { title: 'Bad School', content: 'x', audience: 'STUDENT' }, 403)
  await request(t1.token, 'POST', 'service/notices', { title: 'Bad Other Class', content: 'x', classGroupId: classWest.id }, 403)
  await request(eduWest.token, 'POST', 'service/notices', { title: 'Cross Campus', content: 'x', classGroupId: classEast.id }, 403)
  await request(eduWest.token, 'GET', `service/notices?manage=1&classGroupId=${classEast.id}`, undefined, 403)

  const cn1 = await request(t1.token, 'POST', 'service/notices', {
    title: 'Class Notice 1', content: 'Bring textbook', classGroupId: classEast.id,
  })
  assert.equal(cn1.classGroupId, classEast.id)
  assert.equal(cn1.audience, 'STUDENT')

  // 教务发布的同班公告，主讲老师不能编辑或删除
  const cnEdu = await request(eduEast.token, 'POST', 'service/notices', {
    title: 'Edu Class Notice', content: 'Exam reminder', classGroupId: classEast.id,
  })
  await request(t1.token, 'PUT', `service/notices/${cnEdu.id}`, { title: 'Hijack', content: 'x' }, 403)
  await request(t1.token, 'DELETE', `service/notices/${cnEdu.id}`, undefined, 403)
  // 主讲老师可以编辑自己的公告
  await request(t1.token, 'PUT', `service/notices/${cn1.id}`, { title: 'Class Notice 1 Updated', content: 'Bring pen', pinned: true, audience: 'STUDENT' })

  // 全校公告
  const snEast = await request(eduEast.token, 'POST', 'service/notices', {
    title: 'School Notice East', content: 'Holiday', audience: 'STUDENT', campusId: east.id,
  })

  const global = await mkStaff('Global', east.id, ['notice.manage','file.manage'], 'ALL')
  for (const resource of ['notices','files']) {
    const path = 'service/' + resource
    const data = { title: 'Scoped', content: 'x', fileUrl: '/uploads/test.pdf', fileName: 'test.pdf', audience: 'STUDENT' }
    const own = await request(eduEast.token,'POST',path,{...data,campusId:east.id})
    await request(eduEast.token,'GET',path+'/'+own.id+'?manage=1')
    const publicRow = await request(global.token,'POST',path,{...data,campusId:null,audience:'ALL'})
    await request(eduEast.token,'GET',path+'/'+publicRow.id)
    await request(eduEast.token,'GET',path+'/'+publicRow.id+'?manage=1',undefined,404)
    await request(global.token,'DELETE',path+'/'+publicRow.id)
    for (const campusId of [null, west.id]) {
      const body = {...data,campusId}
      await request(eduEast.token,'POST',path,body,403)
      await request(eduEast.token,'PUT',path+'/'+own.id,body,403)
      const row = await request(global.token,'POST',path,body)
      await request(eduEast.token,'GET',path+'/'+row.id+'?manage=1',undefined,404)
      if (resource === 'notices') await request(eduEast.token,'GET',path+'/'+row.id,undefined,404)
      await request(eduEast.token,'PUT',path+'/'+row.id,{...data,campusId:east.id},404)
      await request(eduEast.token,'DELETE',path+'/'+row.id,undefined,404)
      assert.ok((await request(eduEast.token,'GET',path+'?manage=1&scope=all')).items.every(r=>r.campusId===east.id))
      await request(global.token,'DELETE',path+'/'+row.id)
    }
    await request(eduEast.token,'DELETE',path+'/'+own.id)
  }
  // I2: 全校公告列表默认不混入课程公告
  const schoolManage = await request(eduEast.token, 'GET', 'service/notices?manage=1')
  assert.ok(schoolManage.items.every((n: { classGroupId: number | null }) => n.classGroupId == null))
  assert.ok(schoolManage.items.some((n: { id: number }) => n.id === snEast.id))
  const classManage = await request(eduEast.token, 'GET', 'service/notices?manage=1&scope=class')
  assert.ok(classManage.items.every((n: { classGroupId: number | null }) => n.classGroupId != null))
  const westClassManage = await request(eduWest.token, 'GET', 'service/notices?manage=1&scope=class')
  assert.equal(westClassManage.items.length, 0)
  await request(eduWest.token, 'GET', `service/notices/${cn1.id}`, undefined, 404)

  // I1: 三处公告口径一致（首页、列表、详情）
  const sOut = await mkStudent('Outsider', east.id)
  const s1List = await request(s1.token, 'GET', 'service/portal/notices')
  const s1Home = await request(s1.token, 'GET', 'service/portal/home')
  assert.ok(s1List.items.some((n: { id: number }) => n.id === cn1.id))
  assert.ok(s1Home.notices.some((n: { id: number }) => n.id === cn1.id))
  await request(s1.token, 'GET', `service/portal/notices/${cn1.id}`)

  const outList = await request(sOut.token, 'GET', 'service/portal/notices')
  const outHome = await request(sOut.token, 'GET', 'service/portal/home')
  assert.ok(!outList.items.some((n: { id: number }) => n.id === cn1.id))
  assert.ok(!outHome.notices.some((n: { id: number }) => n.id === cn1.id))
  await request(sOut.token, 'GET', `service/portal/notices/${cn1.id}`, undefined, 404)
  assert.equal((await request(sOut.token, 'GET', `service/portal/notices?classGroupId=${classEast.id}`)).items.length, 0)

  // 退班后看不到
  await db.classGroupStudent.delete({ where: { classGroupId_studentId: { classGroupId: classEast.id, studentId: s2.id } } })
  const s2List = await request(s2.token, 'GET', 'service/portal/notices')
  const s2Home = await request(s2.token, 'GET', 'service/portal/home')
  assert.ok(!s2List.items.some((n: { id: number }) => n.id === cn1.id))
  assert.ok(!s2Home.notices.some((n: { id: number }) => n.id === cn1.id))
  await request(s2.token, 'GET', `service/portal/notices/${cn1.id}`, undefined, 404)

  // I4: 定时发布课程公告：发布前学生看不到、不发提醒；到点后学生可见且 dispatchScheduledClassNotices 仅发一次提醒
  const notifCountBefore = await db.notification.count({ where: { studentId: s1.id } })
  const futureAt = new Date(Date.now() + 60_000)
  const futureSchool = await request(eduEast.token, 'POST', 'service/notices', {
    title: 'Future school notice', campusId: east.id, content: 'Wait', audience: 'ALL', publishedAt: futureAt.toISOString(),
  })
  for (const path of ['service/notices', 'service/dashboard']) {
    const result = await request(t1.token, 'GET', path)
    assert.ok(!(result.items ?? result.notices).some((n: { id: number }) => n.id === futureSchool.id))
  }
  await request(t1.token, 'GET', `service/notices/${futureSchool.id}`, undefined, 404)
  // 一页已处理的公告不能挡住下一页待处理的公告。
  const oldPublish = new Date(Date.now() - 1000)
  await db.notice.createMany({ data: Array.from({ length: 200 }, (_, i) => ({
    classGroupId: classEast.id, title: `Processed ${i}`, content: 'x', audience: 'STUDENT', createdAt: new Date(), publishedAt: oldPublish,
  })) })
  await db.setting.delete({where:{key:'notice.dispatchedAt.v1'}})
  const pending = await db.notice.create({ data: { classGroupId: classEast.id, title: 'Legacy scheduled', content: 'x',
    audience: 'STUDENT', publishedAt: futureAt } })
  await Promise.all([upgradeClassNotices(), upgradeClassNotices()])
  assert.equal((await db.notice.findUniqueOrThrow({where:{id:pending.id}})).dispatchedAt, null)
  const processed = await db.notice.findMany({ where: { title: { startsWith: 'Processed ' } } })
  assert.ok(processed.every(n => n.dispatchedAt))
  await db.operationLog.createMany({ data: processed.map(n => ({ action: 'dispatch', entity: 'Notice', entityId: String(n.id), detail: oldPublish.toISOString() })) })
  const scheduled = await request(t1.token, 'POST', 'service/notices', {
    title: 'Future Class Notice', content: 'Wait for it', classGroupId: classEast.id, publishedAt: futureAt.toISOString(),
  })
  assert.equal(await db.notification.count({ where: { studentId: s1.id } }), notifCountBefore, '定时发布前不应发提醒')
  assert.ok(!(await request(s1.token, 'GET', 'service/portal/notices')).items.some((n: { id: number }) => n.id === scheduled.id))
  assert.ok(!(await request(s1.token, 'GET', 'service/portal/home')).notices.some((n: { id: number }) => n.id === scheduled.id))
  await request(s1.token, 'GET', `service/portal/notices/${scheduled.id}`, undefined, 404)

  // 模拟时间到达发布时间
  const afterPublish = new Date(futureAt.getTime() + 5000)
  const [a, b] = await Promise.all([dispatchScheduledClassNotices(afterPublish), dispatchScheduledClassNotices(afterPublish)])
  assert.ok(a + b >= 1, '到点后应发送提醒')
  assert.equal(await db.notification.count({ where: { studentId: s2.id, title: scheduled.title } }), 0)
  assert.equal(await db.operationLog.count({ where: { action: 'dispatch', entity: 'Notice', entityId: String(scheduled.id) } }), 1)
  assert.equal(await db.notification.count({ where: { studentId: s1.id } }), notifCountBefore + 2)
  assert.equal(await db.notification.count({ where: { studentId: s1.id, title: pending.title } }), 1)
  const early = await request(t1.token,'POST','service/notices',{title:'Early',content:'x',classGroupId:classEast.id,publishedAt:futureAt.toISOString()})
  await upgradeClassNotices()
  for (let i=0;i<2;i++) await request(t1.token,'PUT','service/notices/'+early.id,{title:'Early',content:'x',publishedAt:new Date(Date.now()-86400000).toISOString()})
  assert.equal(await db.notification.count({where:{studentId:s1.id,title:'Early'}}),1)
  const sent2 = await dispatchScheduledClassNotices(afterPublish)
  assert.equal(sent2, 0, '重复调度不应重复发送提醒')

  // 把 publishedAt 改到过去以验证接口按实时时间放行
  await db.notice.update({ where: { id: scheduled.id }, data: { publishedAt: new Date(Date.now() - 1000) } })
  assert.ok((await request(s1.token, 'GET', 'service/portal/notices')).items.some((n: { id: number }) => n.id === scheduled.id))
  assert.ok((await request(s1.token, 'GET', 'service/portal/home')).notices.some((n: { id: number }) => n.id === scheduled.id))
  await request(s1.token, 'GET', `service/portal/notices/${scheduled.id}`)

  // 主讲老师删除自己的公告
  await request(t1.token, 'DELETE', `service/notices/${cn1.id}`)
  await request(s1.token, 'GET', `service/portal/notices/${cn1.id}`, undefined, 404)

  console.log('PASS: class notice scope, isolation, teacher ownership, dropout filtering and scheduled dispatch')
  console.log(`${checks} HTTP checks passed`)
} finally {
  await app.close()
  await db.$disconnect()
  rmSync(dir, { recursive: true, force: true })
}
