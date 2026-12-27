import { joinClass } from '../src/lib/membership'
import { withLock } from '../src/lib/lock'
﻿import { randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import Fastify from 'fastify'
import jwt from '@fastify/jwt'
import type { CourseProduct, Order, Student, User } from '../src/generated/prisma/client'
import { prisma as db } from '../src/lib/prisma'
import { saveRules } from '../src/lib/rules'
import { dayjs } from '../src/lib/time'
import { uploadPath } from '../src/lib/upload'
import { invalidatePrincipal, signToken } from '../src/plugins/auth'
import { RULES } from '../src/dict'
import { getWageConfig, saveWageConfig, syncSessionWage } from '../src/modules/service/wage-rules'
import { computePrintReadyAt, printUnitPrice } from '../src/modules/service/util'
import { buildReportSnapshot } from '../src/modules/report/service'
import { addRecipients, checkAnswers } from '../src/modules/survey/service'
import { attendance } from '../src/modules/learning/residence'
import { refresh } from '../src/modules/parttime/alerts'
import { expiry, validateNodes } from '../src/modules/intake/service'
import { upgrade as intakeDefaults } from '../src/modules/intake/config'
import { upgrade as residenceDefaults } from '../src/modules/residence/upgrade'
import { computeAlerts } from '../src/modules/learning/alerts'
import ordersRoutes from '../src/modules/orders/routes'
import billing from '../src/modules/billing/routes'
import academic from '../src/modules/academic/routes'
import grades from '../src/modules/academic-grades/routes'
import registrar from '../src/modules/registrar/routes'
import application from '../src/modules/application/routes'

interface Demo {
  admin: User; clerk: User; jw01: User; jw02: User; sales01: User; sales02: User
  teachers: User[]; students: Student[]; orders: Order[]; singles: CourseProduct[]; now: dayjs.Dayjs
}

// 只注册需要走业务流程的路由，不监听端口、不启动定时任务；签发证明书等使用正式的快照和编号逻辑。
export async function seedFeatures(d: Demo) {
  await saveRules({ academicEnabled: true, residenceEnabled: true, workHoursEnabled: true, billingEnabled: true, guardianEnabled: true, intakeEnabled: true })
  await intakeDefaults()
  await residenceDefaults()
  const app = Fastify()
  try {
    await app.register(jwt, { secret: randomBytes(32).toString('hex') })
    for (const [prefix, routes] of Object.entries({ orders: ordersRoutes, billing, academic, 'academic-grades': grades, registrar, application }))
      await app.register(routes, { prefix: '/api/' + prefix })
    await app.ready()
    const post = async (path: string, payload: object, actor: User | Student = d.admin, method: 'POST' | 'PUT' = 'POST') => {
      const token = 'staffNo' in actor ? signToken(app, 'staff', actor.id, actor.passwordHash) : signToken(app, 'student', actor.id, actor.portalPasswordHash)
      const res = await app.inject({ method, url: '/api/' + path, headers: { authorization: 'Bearer ' + token }, payload })
      if (res.statusCode >= 300) throw new Error(`演示数据 ${path}：${res.body.slice(0, 300)}`)
      return res.json()
    }
    const today = d.now.tz('Asia/Tokyo')
    const day = (n: number) => today.add(n, 'day').format('YYYY-MM-DD')
    const at = (n: number, time = '00:00', tz = 'Asia/Tokyo') => dayjs.tz(`${d.now.tz(tz).add(n, 'day').format('YYYY-MM-DD')} ${time}`, tz).toDate()
    const c = { ...d, day, at, post }
    await finance(c)
    await services(c)
    await school(c)
    await study(c)
    await immigration(c)
  } finally {
    invalidatePrincipal()
    await app.close()
  }
}

type Context = Demo & {
  day: (offset: number) => string
  at: (offset: number, hm?: string, tz?: string) => Date
  post: (path: string, payload: object, actor?: User | Student, method?: 'POST' | 'PUT') => Promise<{ id: number; classGroupId: number }>
}

async function finance({ orders, singles, day, at, post, clerk, teachers, sales01, sales02 }: Context) {
  const leads = await db.customer.findMany({ where: { ownerId: { not: null } }, orderBy: { id: 'asc' } })
  for (const [i, c] of leads.filter((_, i) => i % 2 === 0).entries()) {
    const product = singles.find(p => p.campusId === c.campusId)!, amount = product.price
    const owner = i < 2 ? sales01 : sales02
    const quote = await post('orders/quotes', { customerId: c.id, title: product.name, currency: i === 3 ? 'CNY' : 'JPY', validUntil: at(14, '23:59'),
      items: [{ kind: 'GENERAL', productId: product.id, name: product.name, price: amount, quantity: 1, amount }],
      installments: [{ dueDate: day(15), amount: amount / 2 }, { dueDate: day(45), amount: amount / 2 }] }, owner)
    if (i % 2) await post(`orders/quotes/${quote.id}/status`, { status: 'ACCEPTED', version: 0 }, owner)
    const future = i % 2 === 0
    const session = await db.session.findFirstOrThrow({ where: { campusId: c.campusId, kind: 'CLASS', status: future ? 'SCHEDULED' : 'CONFIRMED',
      startAt: future ? { gt: at(1) } : { lt: at(0) } }, orderBy: { startAt: future ? 'asc' : 'desc' } })
    await db.trialBooking.create({ data: { customerId: c.id, sessionId: session.id, userId: owner.id, status: future ? 'BOOKED' : 'ATTENDED',
      createdAt: at(-3, '16:00'), note: future ? '请预留旁听席和讲义。' : '已参加试听，确认报名意向。' } })
    const nextFollowAt = at(-1, '16:00')
    await db.customer.update({ where: { id: c.id }, data: { nextFollowAt } })
    await db.followUp.updateMany({ where: { customerId: c.id, createdAt: c.lastFollowAt! }, data: { nextFollowAt } })
  }
  await post('billing/settings', { base: { issuerName: '示例日本语学院（虚构）', bank: '示例银行 新宿支店 普通 0000000', phone: '03-0000-0000' } }, undefined, 'PUT')
  const classOrder = orders.find(o => o.classMode === 'CLASS' && o.paidAmount === o.payableAmount)!
  await post(`orders/${classOrder.id}/refunds`, { amount: 3000, method: '银行转账', reason: '退回教材费（示例）' }, clerk)
  for (const [i, order] of [orders[0], orders[3], orders[6]].entries()) {
    const dueOn = day([-4, 3, 12][i])
    await db.orderInstallment.createMany({ data: [{ orderId: order.id, dueDate: day(-33), amount: order.paidAmount },
      { orderId: order.id, dueDate: dueOn, amount: order.payableAmount - order.paidAmount }] })
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } })
    await post('billing/receipts', { paymentId: payment.id }, clerk)
    await post('billing/invoices', { orderId: order.id, source: 'installment', dueOn }, clerk)
  }
  for (const i of [0, 1, 4, 6]) {
    const o = orders[i], pack = await db.vipPackage.findFirstOrThrow({ where: { orderId: o.id } })
    const due = i === 0 || i === 6
    await db.vipPackage.update({ where: { id: pack.id }, data: { createdAt: o.signedAt! } })
    await db.renewalContact.create({ data: { vipPackageId: pack.id, userId: o.salesId!, status: due ? 'CONTACTED' : 'RENEWED',
      nextDate: due ? day(-1) : null, createdAt: at(-2, '12:00'), note: due ? '家长希望再确认下期课程安排。' : i === 1 ? '同意续读，等待确定课时。' : '已确认下期经济学强化班。' } })
  }
  const p = singles[6]
  await post('orders/', { studentId: orders[4].studentId, salesId: sales02.id, items: [{ kind: 'GENERAL', productId: p.id, name: p.name, quantity: 1, price: p.price, amount: p.price }], expireAt: at(180) }, sales02)

  // 先按普通班倍率结算，补录五人班规则后重算，保留原批准金额和待审差额。
  const config = await getWageConfig()
  const year = Number(day(0).slice(0, 4))
  const holidays = [year, year + 1].flatMap(y => ['01-01', '02-11', '04-29', '05-03', '05-04', '05-05'].map(md => `${y}-${md}`))
  const rate = config.rules.find(r => r.id === 'big')!.rate
  const changeRate = (before: number, after: number) => ({ id: 'big', before: { rate: before }, changes: { rate: after } })
  await saveWageConfig({ changes: { holidays }, before: { holidays: config.holidays }, edits: [changeRate(rate, 1.1)] })
  const lesson = await db.session.findFirstOrThrow({ where: { teacherId: teachers[0].id, status: 'CONFIRMED', kind: 'CLASS', endAt: { lt: at(0) } }, orderBy: { startAt: 'desc' } })
  await syncSessionWage(lesson.id)
  await db.wageClaim.updateMany({ where: { sessionId: lesson.id }, data: { status: 'APPROVED', reviewerId: clerk.id, reviewedAt: new Date() } })
  await saveWageConfig({ changes: {}, before: {}, edits: [changeRate(1.1, rate)] })
  await syncSessionWage(lesson.id)
  const vip = await db.session.findFirstOrThrow({ where: { teacherId: teachers[2].id, kind: 'VIP', status: 'CONFIRMED' }, orderBy: { startAt: 'desc' } })
  await syncSessionWage(vip.id)
  for (const [i, status] of ['PENDING', 'REJECTED', 'APPROVED'].entries()) {
    const teacher = teachers[i], hourlyRate = teacher.hourlyWage!
    await db.wageClaim.create({ data: { userId: teacher.id, category: '办公', workDate: at(-2), hours: 1, hourlyRate, amount: hourlyRate,
      content: ['模拟试题校对', '升学说明会准备', '面试评分表整理'][i], status, createdAt: at(-1, '09:00'),
      ...(i && { reviewerId: clerk.id, reviewedAt: at(-1, '16:00'), reviewNote: i === 1 ? '请补充说明会日期与工作明细。' : '已核对' }) } })
  }
}

// 附件放在正常上传目录，使用随机文件名，重建演示库也不会覆盖已有文件。
async function attachment(name: string, content: string, month: string) {
  const fileUrl = `/uploads/${month}/${randomBytes(16).toString('hex')}.${name.split('.').pop()}`
  const path = uploadPath(fileUrl)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content, { flag: 'wx' })
  return { fileName: name, fileUrl }
}

// 单页打印样张，正文只用 PDF 标准字体可显示的 ASCII。
function worksheet(title: string) {
  const text = `BT /F1 18 Tf 55 760 Td (${title}) Tj /F1 12 Tf 0 -45 Td (Name: ____________________   Date: __________) Tj 0 -45 Td (1. Explain your research topic in three sentences.) Tj 0 -220 Td (2. How will you collect and compare evidence?) Tj ET`
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${text.length} >>\nstream\n${text}\nendstream`]
  let pdf = '%PDF-1.4\n', xref = 'xref\n0 6\n0000000000 65535 f \n'
  for (const [i, obj] of objects.entries()) {
    xref += `${String(pdf.length).padStart(10, '0')} 00000 n \n`
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`
  }
  return `${pdf}${xref}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`
}

async function services({ students, teachers, at, now, clerk, jw01, jw02, sales01, sales02, admin }: Context) {
  const month = now.tz('Asia/Tokyo').format('YYYYMM')
  const topics = ['志望理由书', '研究计划书', '小论文', '自我推荐书']
  const drafts = ['地域の歴史を学び、資料館での展示に生かしたいです。', '地域企業の海外展開について、経営者への聞き取り調査を行う予定です。', '公共交通の整備は、地域間の交流を促進すると考える。', '留学生の学習を支える交流会を企画しました。']
  for (const [i, k] of [0, 1, 2, 3, 5, 10, 11, 15].entries()) {
    const s = students[k], docType = topics[i % 4], status = i === 6 ? 'SUBMITTED' : i === 3 ? 'RETURNED' : 'ASSIGNED'
    const file = await attachment(`${s.name}-${docType}.txt`, drafts[i % 4], month)
    const submittedAt = at(-3, '14:00')
    const revised = status === 'RETURNED' ? await attachment('批改意见.txt', drafts[i % 4] + '\n活動の人数や成果を具体的に書きましょう。', month) : null
    await db.documentRequest.create({ data: { ...file, studentId: s.id, docType, title: `${s.targetMajor} · ${docType}`, submittedAt, createdAt: submittedAt,
      lockAt: at(-2, '14:00'), dueAt: at(4, '14:00'), status, ...(status !== 'SUBMITTED' && { assignedTeacherId: i === 2 ? teachers[1].id : s.mainTeacherId, assignedAt: at(-2, '15:00') }),
      ...(revised && { returnFileName: revised.fileName, returnFileUrl: revised.fileUrl, returnedAt: at(-1, '17:00'), returnNote: '请补充活动规模和实际成果。' }) } })
  }
  for (const [i, status] of ['PENDING', 'PRINTED', 'PICKED_UP', 'PENDING'].entries()) {
    const s = students[[0, 1, 3, 10][i]], colorMode = i === 1 ? 'COLOR' : 'BW', copies = i + 1
    const file = await attachment(`研究构想练习${i + 1}.pdf`, worksheet(`Research workshop - Sheet ${i + 1}`), month)
    const submittedAt = at(status === 'PENDING' ? -1 : -4, '15:00')
    await db.printRequest.create({ data: { ...file, studentId: s.id, pages: 1, copies, colorMode, fee: copies * printUnitPrice(colorMode), status,
      submittedAt, createdAt: submittedAt, readyAt: computePrintReadyAt(submittedAt), ...(status !== 'PENDING' && { handledAt: at(-2, '17:00'), handledById: clerk.id }) } })
  }
  for (const [title, content, audience] of [
    ['出愿资料核对表', '核对出愿期间、邮寄截止方式、成绩证明有效期及翻译件要求。寄出后保存追踪号码。', 'ALL'],
    ['模拟面试准备', '用日语准备一分钟自我介绍。说明选择专业的理由，举一个具体例子，最后说明入学后的学习计划。', 'STUDENT'],
    ['班主任面谈提纲', '核对近期出勤、作业完成情况和目标校期限。面谈后约定下一步行动及复查日期。', 'STAFF'],
  ]) await db.sharedFile.create({ data: { ...await attachment(title + '.txt', content, month), title, description: content, audience, fileSize: Buffer.byteLength(content), uploadedById: jw01.id } })

  for (const [i, n] of [-5, 1, 2, 3].entries()) {
    const s = students[i], hostId = s.mainTeacherId!, kind = i === 1 ? 'EXAM' : 'CONSULT'
    const slot = await db.interviewSlot.create({ data: { campusId: s.campusId, kind, hostId, title: i === 1 ? '升学模拟面试' : '志望校个别咨询',
      startAt: at(n, '17:45'), endAt: at(n, '18:00'), createdAt: at(-8), status: !i ? 'DONE' : i < 3 ? 'BOOKED' : 'OPEN',
      ...(i < 3 && { studentId: s.id, bookedAt: at(-7) }), online: i === 1, location: i === 1 ? 'https://example.com/meeting/demo' : '新宿校 面谈室' } })
    if (!i) await db.interviewRecord.create({ data: { slotId: slot.id, kind, teacherId: hostId, studentId: s.id, heldAt: slot.startAt, durationMin: 15,
      content: '核对志望校募集要项及出愿时间。', guidance: '先向毕业学校申请成绩证明。', nextAction: '带齐原件复核', nextActionDue: at(3) } })
  }
  for (const k of [5, 9, 11, 16]) {
    const s = students[k], startAt = at(0, k === 16 ? '18:45' : '17:45'), endAt = at(0, k === 16 ? '19:00' : '18:00')
    const done = endAt <= now.toDate()
    const slot = await db.interviewSlot.create({ data: { campusId: s.campusId, kind: 'CONSULT', title: '个人学习计划复核', hostId: s.mainTeacherId!,
      startAt, endAt, studentId: s.id, createdAt: at(-4), bookedAt: at(-2), status: done ? 'DONE' : 'BOOKED', location: '校区咨询室' } })
    if (done) await db.interviewRecord.create({ data: { slotId: slot.id, studentId: s.id, teacherId: slot.hostId, kind: slot.kind, heldAt: startAt,
      durationMin: 15, content: `核对${s.targetMajor}方向学习计划。`, nextAction: '整理目标校最新募集要项', nextActionDue: at(7) } })
  }
  for (const [i, u] of [jw01, jw02, sales01, sales02, clerk, teachers[0]].entries()) {
    await db.dailyReport.create({ data: { userId: u.id, reportDate: at(-1, '00:00', u === sales02 ? 'Asia/Shanghai' : 'Asia/Tokyo'),
      works: ['复核候补名单与教室容量', '汇总札幌校面谈需求', '核对新宿校试听意向', '回访升学说明会参加者', '整理分期应收明细', '批阅日语读后感'][i],
      unfinished: ['确认下一期教室', '协调面谈时间', '电话确认试听', '跟进课程报价', '核对银行到账', '整理长音易错词'][i],
      createdAt: at(-1, '19:00'), ...(i % 2 === 0 && { readById: admin.id, readAt: at(-1, '21:00') }) } })
  }
}

async function school({ students, teachers, at, day, post }: Context) {
  const campusId = students[0].campusId
  const room = await db.room.findFirstOrThrow({ where: { campusId, name: '302教室' } })
  await post(`academic/periods/${campusId}`, [{ no: 1, start: '09:00', end: '10:30' }, { no: 2, start: '10:45', end: '12:15' },
    { no: 3, start: '13:30', end: '14:30' }, { no: 4, start: '15:10', end: '16:40' }], undefined, 'PUT')
  const terms = []
  for (const [i, status] of ['CLOSED', 'CLOSED', 'ACTIVE'].entries()) {
    const start = [-115, -65, 1][i]
    terms.push(await post('academic/terms', { campusId, name: `${day(start).slice(0, 7)} 升学短期课程`, status,
      startDate: day(start), endDate: day(start + 42), regStart: at(start - 12), regEnd: at(start + 2), changeEnd: at(start + 6), creditCap: 6 }))
  }
  const programs = []
  for (const [i, name] of ['日本语升学科', '大学院预备科', '综合日语科'].entries()) {
    const program = await post('academic-grades/programs', { campusId, code: `JP0${i + 1}`, name, durationYears: 2, maxYears: 3, minAttendance: 80,
      promotionRules: [{ year: 1, minCredits: 2 }], requirements: { totalCredits: 12, byCategory: [{ category: '必修', minCredits: 6 }] } })
    programs.push(program)
    await post('academic-grades/assign', { studentIds: [[0, 2, 4], [1], [3]][i].map(k => students[k].id), programId: program.id, academicYear: 1 })
  }
  for (const [i, name] of ['学术日语读解', '日本近现代史', '研究计划发表', '学术写作', '日本文化研讨', '日语演讲实践'].entries()) {
    const teacher = teachers[i % 3], term = terms[Math.min(i, 2)]
    const course = await post('academic/courses', { campusId, name, code: `J10${i + 1}`, credits: 2, category: i ? '选修' : '必修' })
    const section = await post('academic/sections', { termId: term.id, courseId: course.id, teacherId: teacher.id, capacity: i === 2 || i === 5 ? 2 : 8,
      selectionMode: i === 5 ? 'LOTTERY' : 'FCFS',
      slots: [{ weekday: i + 1, period: 3, roomId: room.id }], syllabus: { objectives: `通过小组研讨和独立发表掌握${name}的基本方法。`, evaluation: '平时练习 40%，期末发表 60%。' } })
    const roster = [[0, 2, 4], [0, 2], [1, 3, 4], [0, 2], [1, 4], [0, 2, 3]][i].map(k => students[k])
    if (i >= 2) {
      for (const s of roster) await post(`academic/portal/registration/${section.id}`, {}, s)
      await post(`academic/sections/${section.id}/generate`, {})
      continue
    }
    // 历史班级在开课前已选课，入班日期决定点名和在留统计的分母。
    const joinedAt = at(i ? -66 : -116, '10:00')
    await db.academicSection.update({ where: { id: section.id }, data: { seatsTaken: roster.length,
      registrations: { create: roster.map(s => ({ termId: term.id, studentId: s.id, createdAt: joinedAt, decidedAt: joinedAt, status: 'CONFIRMED' })) } } })
    await withLock('schedule', tx => joinClass(tx, { classGroupId: section.classGroupId, studentIds: roster.map(s => s.id), at: joinedAt, source: 'REGISTRATION' }))
    await post(`academic/sections/${section.id}/generate`, {})
    const lessons = await db.session.findMany({ where: { classGroupId: section.classGroupId }, orderBy: { startAt: 'asc' } })
    for (const [j, l] of lessons.entries()) {
      await db.session.update({ where: { id: l.id }, data: { status: 'CONFIRMED', confirmedAt: l.endAt, confirmedBy: 'STAFF',
        attendances: { create: roster.map((s, k) => ({ studentId: s.id, recordedById: teacher.id, recordedAt: l.endAt,
          status: k === 1 && j % 3 !== 0 ? 'ABSENT' : 'PRESENT' })) } } })
    }
    await db.classGroup.update({ where: { id: section.classGroupId }, data: { status: 'FINISHED' } })
    await gradebook(section.classGroupId, teacher.id, roster.map(s => s.id), i === 0)
    const path = `academic-grades/sections/${section.id}`
    await post(path + '/generate', {}, teacher)
    await post(path + '/submit', {}, teacher)
    if (!i) await post(path + '/confirm', {})
  }
  for (const program of programs) await post('registrar/reviews', { type: 'PROMOTION', programId: program.id, termId: terms[1].id, year: 1 })
  const type = await db.applicationType.findFirstOrThrow({ where: { preset: 'CERTIFICATE' } })
  await db.applicationType.updateMany({ where: { preset: { in: ['CERTIFICATE', 'ABSENCE', 'ADDRESS', 'GRADE_CERT'] } }, data: { active: true } })
  for (const [i, action] of ['APPROVE', 'RETURN', 'APPROVE', 'SUBMIT'].entries()) {
    const s = students[[0, 1, 2, 10][i]], lang = i % 2 ? 'en' : 'ja'
    const r = await post('application/portal/requests', { typeId: type.id, data: { purpose: i % 2 ? '奖学金申请' : '在留期间更新', copies: 1, kind: 'ENROLLMENT', lang } }, s)
    if (action !== 'SUBMIT') await post(`application/requests/${r.id}/review`, { version: 1, step: 2, action,
      note: action === 'RETURN' ? '请写明奖学金项目名称。' : '已核对学籍' })
    if (!i) await post('registrar/certificates', { applicationId: r.id, studentId: s.id, type: 'ENROLLMENT', lang })
  }
  await post('registrar/certificates', { studentId: students[11].id, type: 'ENROLLMENT', lang: 'en' })
  await post('registrar/certificates', { studentId: students[4].id, type: 'ENROLLMENT', lang: 'zh-CN' })
  for (const k of [0, 2, 4]) await post('academic-grades/issues', { studentId: students[k].id, lang: 'ja' })
}

async function gradebook(classGroupId: number, updatedById: number, ids: number[], published: boolean) {
  const categories = [{ id: 'daily', name: '平时练习', weight: 40 }, { id: 'speech', name: '综合发表', weight: 60 }]
  await db.gradebook.create({ data: { classGroupId, updatedById, categories: JSON.stringify(categories), published, publishedAt: published ? new Date() : null,
    items: { create: categories.map(({ id, name }, sort) => ({ categoryId: id, name, source: 'MANUAL', sort, maxScore: sort ? 100 : 20,
      scores: { create: ids.map((studentId, i) => ({ studentId, updatedById, ...(i === 2 && !sort ? { excused: true, note: '校外交流活动，免计' } :
        { score: (sort ? [92, 52, 81, 74, 89] : [18, 11, 16, 15, 17])[i] }) })) } })) } } })
}

async function study({ students, teachers, at, day, jw01, post }: Context) {
  const groups = await db.classGroup.findMany({ where: { section: null }, include: { students: { orderBy: { studentId: 'asc' } } }, orderBy: { id: 'asc' } })
  const japanese = groups[1]
  await gradebook(japanese.id, teachers[0].id, japanese.students.map(s => s.studentId), true)
  // 给没有既有作业的任课老师留下真实待批改提交。
  for (const [i, group] of groups.entries()) {
    if ([1, 2, 4, 7, 8].includes(i)) continue
    const teacherId = group.teacherId!, studentId = group.students[0].studentId
    await db.assignment.create({ data: { campusId: group.campusId, classGroupId: group.id, teacherId, createdById: teacherId,
      title: `${group.subject} · 课堂要点整理`, body: '用日语写出本节课的收获和一个尚未解决的问题。', status: 'PUBLISHED', dueAt: at(3, '20:00'),
      publishedAt: at(-2, '12:00'), createdAt: at(-2, '11:00'), targets: { create: group.students.map(m => ({ studentId: m.studentId })) },
      submissions: { create: { studentId, submittedAt: at(-1, '19:00'), text: '具体例を比較すると違いが分かりました。次回は別の資料でも同じ結論になるか確かめたいです。' } } } })
  }
  const absence = await db.applicationType.findFirstOrThrow({ where: { preset: 'ABSENCE' } })
  for (const k of [1, 7, 11, 15]) await post('application/portal/requests', { typeId: absence.id,
    data: { start: day(6), end: day(6), reason: `${students[k].targetUniversity}校外升学咨询会` } }, students[k])
  const missed = await db.session.findMany({ where: { kind: 'CLASS', status: 'CONFIRMED', startAt: { gte: at(-14) },
    attendances: { some: { status: 'ABSENT' } } }, orderBy: { startAt: 'desc' }, take: 6 })
  for (const l of missed) await db.makeupPack.create({ data: { sessionId: l.id, updatedById: l.teacherId,
    note: `${l.title}：请先复习讲义例题，完成课后练习第 1～3 题，在下次课前提交错题整理。` } })
  await computeAlerts()
  for (const [i, s] of students.slice(0, 3).entries()) {
    const ids = await db.interviewRecord.findMany({ where: { studentId: s.id }, select: { id: true } })
    const { snapshot, fromDate, toDate, include } = await buildReportSnapshot(s.id, day(-14), day(0), ids.map(r => r.id))
    const summary = [{ 'zh-CN': '读解练习稳定，下一步加强论据组织。', ja: '読解は安定しています。次は根拠の示し方を練習しましょう。' },
      { 'zh-CN': '词汇掌握扎实，请继续练习口头发表。', ja: '語彙がしっかり身に付いています。発表の練習を続けましょう。' },
      { 'zh-CN': '请先完成缺席课程的补课练习。', ja: 'まず欠席した授業の補習課題を終えましょう。' }][i]
    await db.learningReport.create({ data: { studentId: s.id, campusId: s.campusId, title: '近两周学习反馈', fromDate, toDate, langs: 'zh-CN,ja',
      data: JSON.stringify(snapshot), include: JSON.stringify(include), comments: JSON.stringify({ summary }), createdById: jw01.id,
      ...(i !== 2 && { status: 'PUBLISHED', publishedAt: new Date(), publishedById: jw01.id }) } })
  }
  for (const [i, title] of ['日语读解授课评价', '自习室使用反馈', '升学说明会意向'].entries()) {
    const survey = await db.survey.create({ data: { title, campusId: japanese.campusId, createdById: jw01.id, kind: !i ? 'EVAL' : 'GENERAL', anonymous: !i,
      createdAt: at(-7), publishedAt: i === 2 ? null : at(-6), status: ['CLOSED', 'OPEN', 'DRAFT'][i], closeAt: at(i === 0 ? -1 : 7),
      targets: { create: { classGroupId: japanese.id } }, questions: { create: [
        { title: ['老师讲解是否清晰？', '自习室环境是否舒适？', '你有多希望参加说明会？'][i], type: 'RATING', sort: 1 },
        { title: '还有什么建议？', type: 'TEXT', required: false, sort: 2 },
      ] } }, include: { targets: true, questions: { orderBy: { sort: 'asc' } } } })
    if (i === 2) continue
    await addRecipients(db, survey)
    const recipients = await db.surveyRecipient.findMany({ where: { surveyId: survey.id }, orderBy: { studentId: 'desc' }, take: 3 })
    for (const [j, r] of recipients.entries()) {
      const submittedAt = at(-5 + j, survey.anonymous ? '00:00' : '19:00')
      const answers = checkAnswers(survey.questions, { [survey.questions[0].id]: 5 - j, [survey.questions[1].id]: i ? ['很安静','希望延长开放时间','增加插座'][j] : ['例句很有帮助','希望增加图表题','长文可以再讲慢一点'][j] })
      await db.surveyRecipient.update({ where: { id: r.id }, data: { respondedAt: submittedAt } })
      await db.surveyResponse.create({ data: { surveyId: survey.id, submittedAt, answers, classGroupId: r.classGroupId || null, teacherId: r.teacherId,
        ...(!survey.anonymous && { studentId: r.studentId, recipientId: r.id }) } })
    }
  }
  const materials = ['成绩证明', '志望理由书', '语言成绩单']
  for (const [i, k] of [0, 2, 5, 10, 1, 6, 11, 16].entries()) {
    const s = students[k], passed = i >= 4, deadline = passed ? -65 : 6 + i * 8
    const guide = await db.admissionGuide.create({ data: { university: s.targetUniversity!, faculty: s.targetDegree === '学部' ? '示例学部（虚构）' : '示例研究科（虚构）',
      department: s.targetMajor!, year: Number(day(deadline + 100).slice(0, 4)), round: passed ? '提前选拔' : '留学生选拔', conditions: '提交日语能力证明，参加校内考和面试。',
      materials: JSON.stringify(materials), opens: day(deadline - 30), deadline: day(deadline), exam: day(deadline + 14), interview: day(deadline + 21), result: day(deadline + 35) } })
    await db.admissionTarget.create({ data: { studentId: s.id, guideId: guide.id, tier: ['MATCH', 'REACH', 'SAFE'][i % 3],
      status: passed ? 'PASSED' : i === 1 ? 'SUBMITTED' : 'PREPARING', completed: JSON.stringify(passed || i === 1 ? materials : materials.slice(0, 1)),
      feedback: passed ? '已合格，请核对入学手续。' : i === 1 ? '请保管受理回执。' : '请在截止前一周完成材料核对。' } })
  }
}

async function immigration({ day, now, students, jw01, teachers }: Context) {
  const campusId = students[0].campusId, date = (n: number) => new Date(day(n))
  const docs = [
    { name: '护照复印件', category: 'IDENTITY' }, { name: '毕业证明', category: 'EDUCATION' },
    { name: '日语学时证明', category: 'LANGUAGE' }, { name: '存款证明', category: 'FINANCIAL' },
  ].map((d, sort) => ({ ...d, required: true, translation: sort === 1, sort }))
  await db.intakeChecklist.create({ data: { name: '升学预备课程材料', countries: JSON.stringify(['中国']), items: JSON.stringify(docs) } })
  const terms = []
  for (const [i, n] of [5, 95, -85].entries()) terms.push(await db.intakeTerm.create({ data: { campusId, name: day(n).slice(0, 7) + ' 入学期',
    startsAt: date(n), docsDue: date(n - 92), submissionDue: date(n - 80), capacity: 20, status: ['CLOSED', 'OPEN', 'FINISHED'][i] } }))
  const names = await db.customer.findMany({ orderBy: { id: 'asc' }, take: 8 })
  for (const [i, status] of ['DOCS', 'SCREENING', 'ACCEPTED', 'COE_SUBMITTED', 'COE_ISSUED', 'VISA_APPLIED', 'VISA_ISSUED', 'COE_DENIED'].entries()) {
    const late = i >= 3, issued = i >= 4 && i < 7, issuedAt = date(i === 4 ? -82 : -25)
    const a = await db.applicant.create({ data: { campusId, termId: terms[late ? 0 : 1].id, ownerId: jw01.id, status, name: names[i].name,
      nationality: '中国', email: `applicant${i + 1}@example.com`, education: '普通高中', graduatedSchool: '示例中学（虚构）', course: '日本语升学预备课程', hours: 220,
      createdAt: date(late ? -145 : -25), ...(late && { submittedAt: date(-110), receipt: `DEMO-${i}` }),
      ...(issued && { issuedAt, coeResult: 'ISSUED', delivery: 'ELECTRONIC', expiresAt: expiry(issuedAt), tuitionAt: date(i === 4 ? -75 : -21), tuition: 360000 }),
      ...((i === 5 || i === 6) && { visaAppliedAt: date(-15) }), ...(i === 6 && { visaIssuedAt: date(-5), visaResult: 'ISSUED', expectedAt: date(2) }),
      ...(i === 7 && { closedFrom: 'COE_SUBMITTED', closedAt: date(-20), reason: '经费支弁资料不足', denial: '经费支弁资料不足', coeResult: 'DENIED' }),
      docs: { create: docs.map(d => !i && d.sort > 1 ? { ...d, status: d.sort === 2 ? 'NEEDS_FIX' : 'MISSING', feedback: d.sort === 2 ? '请补充总学时。' : null } :
        { ...d, status: 'CONFIRMED', confirmedById: jw01.id, confirmedAt: date(late ? -130 : -14) }) },
      ...(i >= 2 && { screenings: { create: { date: date(late ? -120 : -9), method: 'ONLINE', examiner: teachers[0].name, score: 76 + i, result: 'PASS' } } }) } })
    validateNodes(a)
  }
  for (const [i, s] of students.slice(0, 5).entries()) {
    await db.residenceInfo.create({ data: { studentId: s.id, status: '留学', expiresAt: date(55 + i * 70), cardLast4: `D00${i}`, passportExpiresAt: date(780 + i),
      workPermit: i < 3, workPermitAt: i < 3 ? date(-90) : null, updatedById: jw01.id } })
    await db.guardianContact.create({ data: { studentId: s.id, slot: 1, name: `${s.name[0]}${i % 2 ? '先生' : '女士'}`, relation: i % 2 ? 'FATHER' : 'MOTHER',
      email: `family${i + 1}@example.com`, language: 'zh-CN', low: i === 2, expiry: i === 0, createdById: jw01.id } })
  }
  const s = students[2]
  const months = (await attendance([s], 'Asia/Tokyo', day(0).slice(0, 7), 5, now.toDate())).get(s.id)!
  const low = months.slice(1).find(m => m.rate != null && m.rate < RULES.residenceThreshold && m.expected >= 4)!
  await db.residenceCase.create({ data: { studentId: s.id, month: low.month, rate: low.rate!, record: '已约谈，按周核对出席和补课情况。' } })
  for (const [i, employer] of ['示例书店', '示例咖啡店', '示例便利店'].entries()) {
    const studentId = students[i].id
    const job = await db.partTimeJob.create({ data: { studentId, employer, startedOn: day(-45), content: ['图书整理', '接待', '补货'][i] } })
    const days = i === 2 ? [-6, -5, -4, -3, -2] : [-3]
    await db.partTimeShift.createMany({ data: days.map(n => ({ studentId, jobId: job.id, date: day(n), startMin: 12 * 60, endMin: (i === 2 ? 18 : 16) * 60, staffId: jw01.id })) })
  }
  await refresh(students.slice(0, 3).map(r => r.id), campusId, now.toDate())
}
