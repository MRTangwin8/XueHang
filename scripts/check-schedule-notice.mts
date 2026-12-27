/** 项目根目录：node --import tsx scripts/check-schedule-notice.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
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
const dir = mkdtempSync(join(tmpdir(), 'xh-notice-'))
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
const { sendChanges, sendReminders } = await import('../server/src/modules/schedule/notices.ts')
const { toIcs, fold } = await import('../server/src/modules/schedule/calendar.ts')
const { RULES } = await import('../server/src/dict.ts')
let checks = 0
async function send(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200, headers = {}) {
  const r = await app.inject({ method, url: '/api' + path, payload, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers } })
  assert.equal(r.statusCode, expected, method + ' ' + path + ': ' + r.body.slice(0, 350))
  checks++
  return r.headers['content-type']?.includes('json') ? r.json() : r.body
}
const later = () => new Date(Date.now() + 5 * 60_000)
/** 发送后取出并清空提醒：[收件人, 标题, 正文] */
async function flush(at = later()) {
  await sendChanges(at)
  const rows = await db.notification.findMany({ orderBy: { id: 'asc' } })
  await db.notification.deleteMany()
  assert.equal(await db.sessionNotice.count(), 0)
  return Object.fromEntries(rows.map(n => [n.userId ? 'u' + n.userId : 's' + n.studentId, n]))
}
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
try {
  const { id: campusId } = await db.campus.create({ data: { code: 'E', name: 'East, Tokyo', timezone: 'Asia/Tokyo' } })
  const role = await db.role.create({ data: { name: 'all', dataScope: 'ALL', permissions: { create: [{ code: '*' }] } } })
  const staff = async (name: string) => {
    const u = await db.user.create({ data: { name, staffNo: name, campusId, identity: 'TEACHER', passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
    return { key: 'u' + u.id, id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
  }
  const student = async (name: string, data = {}) => {
    const s = await db.student.create({ data: { name, studentNo: name, campusId, portalEnabled: true, status: 'ENROLLED', ...data } })
    return { key: 's' + s.id, id: s.id, token: signToken(app, 'student', s.id, null) }
  }
  const boss = await staff('Boss'), t1 = await staff('T1'), t2 = await staff('T2')
  const a = await student('A'), b = await student('B'), left = await student('Left', { status: 'LEFT' }), other = await student('Other')
  const room = await db.room.create({ data: { campusId, name: 'R1' } }), room2 = await db.room.create({ data: { campusId, name: 'R2' } })
  const cls = await db.classGroup.create({ data: { campusId, name: 'Class; X', memberships: { create: [a, b, left].map(s => ({ studentId: s.id, startAt: new Date(0) })) }, teacherId: t1.id, students: { create: [a, b, left].map(s => ({ studentId: s.id })) } } })
  const base = { kind: 'CLASS', campusId, classGroupId: cls.id, roomId: room.id, teacherId: t1.id, startTime: '10:00', endTime: '11:00' }

  // 新排课：静默期内不发；学生、老师各一条，退学的学员和操作人不收
  const one = await send(boss.token, 'POST', '/schedule/sessions', { ...base, date: day(5) })
  assert.equal(await sendChanges(), 0)
  let got = await flush()
  assert.deepEqual(Object.keys(got).sort(), [a.key, b.key, t1.key].sort())
  assert.match(got[a.key].title, /^新排课程：Class; X /)
  assert.match(got[a.key].content!, /10:00–11:00 · R1 · T1$/)
  assert.equal(got[a.key].link, '/portal/timetable')
  const id = one.id ?? one.created?.id ?? (await db.session.findFirstOrThrow()).id

  // 连续改两次只发最后结果；改回原样不发；只改备注不发
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '13:00', endTime: '14:00' })
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '15:00', endTime: '16:00', roomId: room2.id })
  got = await flush()
  assert.match(got[a.key].content!, /10:00–11:00 · R1 → .*15:00–16:00 · R2$/)
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '10:00', endTime: '11:00' })
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '15:00', endTime: '16:00', note: 'x' })
  assert.deepEqual(await flush(), {})
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { note: 'y' })
  assert.deepEqual(await flush(), {})

  // 同一人还在改别的课：等停手后一起发，最多等十分钟
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '16:00', endTime: '17:00' })
  const extra = await db.session.create({ data: { kind: 'CLASS', campusId, title: 'Extra', classGroupId: cls.id, teacherId: t1.id, startAt: new Date(`${day(8)}T01:00:00Z`), endAt: new Date(`${day(8)}T02:00:00Z`) } })
  await db.sessionNotice.create({ data: { sessionId: extra.id, actorId: boss.id } })
  await db.sessionNotice.update({ where: { sessionId: id }, data: { updatedAt: new Date(Date.now() - 5 * 60_000) } })
  assert.equal(await sendChanges(), 0)
  await db.sessionNotice.update({ where: { sessionId: id }, data: { updatedAt: new Date(Date.now() - 11 * 60_000) } })
  assert.equal(await sendChanges(), 3)
  await db.notification.deleteMany()
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '15:00', endTime: '16:00' })
  assert.equal((await flush())[a.key].title, '课程变动：共 2 节')

  // 换老师：原老师、新老师、学生各看到自己的说法；操作人自己改时不收
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { teacherId: t2.id })
  got = await flush()
  assert.match(got[t1.key].title, /^课程不再由你授课：/)
  assert.match(got[t2.key].title, /^新排课程：/)
  assert.match(got[a.key].content!, /T1 → .*T2$/)
  await send(t2.token, 'PUT', `/schedule/sessions/${id}`, { roomId: room.id })
  assert.deepEqual(Object.keys(await flush()).sort(), [a.key, b.key].sort())
  // 两个人先后改过：都通知
  await send(t2.token, 'PUT', `/schedule/sessions/${id}`, { roomId: room2.id })
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '16:00', endTime: '17:00' })
  assert.ok((await flush())[t2.key])

  // 勾掉「通知」与关闭规则：都不记录
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '10:00', endTime: '11:00', notify: false })
  assert.deepEqual(await flush(), {})
  RULES.scheduleNotice = false
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '11:00', endTime: '12:00' })
  RULES.scheduleNotice = true
  assert.deepEqual(await flush(), {})

  // 学期制开讲科目：学员由讲义通知负责，这里只通知老师
  RULES.academicEnabled = true
  const section = await db.academicSection.create({ data: { classGroupId: cls.id, termId: 1, courseId: 1, capacity: 10 } as never })
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { roomId: room.id })
  assert.deepEqual(Object.keys(await flush()), [t2.key])
  // 只换老师：讲义通知不管，由这里告诉学员；选了不通知，讲义通知也不再发
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { teacherId: t1.id })
  assert.deepEqual(Object.keys(await flush()).sort(), [a.key, b.key, t1.key, t2.key].sort())
  const state = async () => (await db.session.findUniqueOrThrow({ where: { id } })).noticeState
  await db.session.update({ where: { id }, data: { noticeState: (await import('../server/src/modules/academic/state.ts')).noticeState(await db.session.findUniqueOrThrow({ where: { id } })) } })
  const old = await state()
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { teacherId: t2.id, roomId: room2.id, notify: false })
  assert.equal(await state(), old!.replace(/\d+$/, String(room2.id)))
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { roomId: room.id, notify: false })
  await db.academicSection.delete({ where: { id: section.id } })
  RULES.academicEnabled = false

  // 批量排课、批量取消：每人一条，超过十节只列前十节
  const from = day(20), expected = Array.from({ length: 12 }, (_, i) => day(20 + i))
  await send(boss.token, 'POST', '/schedule/sessions', { ...base, date: from, expected, scope: 'one',
    repeat: { interval: 1, weekdays: [1, 2, 3, 4, 5, 6, 7], end: { mode: 'COUNT', count: 12 }, skipHolidays: false } })
  got = await flush()
  assert.equal(got[a.key].title, '新排课程：共 12 节')
  assert.equal(got[a.key].content!.split('\n').length, 11)
  const series = await db.session.findMany({ where: { seriesId: { not: null } }, orderBy: { startAt: 'asc' } })
  assert.equal(series.length, 12)
  await send(boss.token, 'POST', `/schedule/sessions/${series[2].id}/cancel`, { scope: 'following', reason: 'x' })
  got = await flush()
  assert.equal(got[t1.key].title, '课程取消：共 10 节')
  // 刚排又取消：没人知道过，不发
  const gone = await send(boss.token, 'POST', '/schedule/sessions', { ...base, date: day(6) })
  await send(boss.token, 'POST', `/schedule/sessions/${gone.id ?? gone.created?.id ?? (await db.session.findFirstOrThrow({ orderBy: { id: 'desc' } })).id}/cancel`, { scope: 'one' })
  assert.deepEqual(await flush(), {})
  // 补录已经结束的课不打扰
  await send(boss.token, 'POST', '/schedule/sessions', { ...base, date: day(-3) })
  assert.deepEqual(await flush(), {})

  // 界面语言：标题和正文都译出，课程名原样保留
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '18:00', endTime: '19:00' })
  await sendChanges(later())
  const inbox = await send(a.token, 'GET', '/common/notifications', undefined, 200, { 'accept-language': 'en' })
  assert.match(inbox.items[0].title, /^Lesson changed: Class; X /)
  assert.match(inbox.items[0].content, /^Changed: Class; X /)
  await db.notification.deleteMany()

  // 课前提醒：默认关闭；每节一次；改期后重新提醒；刚发过变动通知的不重复；不改动 updatedAt
  assert.equal(await sendReminders(), 0)
  RULES.lessonRemindHours = 24
  const row = await db.session.findUniqueOrThrow({ where: { id } })
  const before = new Date(+row.startAt - 3_600_000)
  const find = db.session.findMany
  db.session.findMany = (async (...args: any[]) => {
    const rows = await find(...args)
    db.session.findMany = find
    await db.session.update({ where: { id }, data: { startAt: new Date(+row.startAt + 7 * 86400000), endAt: new Date(+row.endAt + 7 * 86400000) } })
    return rows
  }) as typeof find
  try { assert.equal(await sendReminders(before), 0) } finally { db.session.findMany = find }
  assert.equal((await db.session.findUniqueOrThrow({ where: { id } })).remindedFor, null)
  await db.session.update({ where: { id }, data: { startAt: row.startAt, endAt: row.endAt, updatedAt: row.updatedAt } })
  // 两个实例同时提醒：只发一份
  assert.deepEqual((await Promise.all([sendReminders(before), sendReminders(before)])).sort(), [0, 3])
  assert.equal(await sendReminders(before), 0)
  assert.equal(+(await db.session.findUniqueOrThrow({ where: { id } })).updatedAt, +row.updatedAt)
  await db.notification.deleteMany()
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '20:00', endTime: '21:00', notify: false })
  assert.equal(await sendReminders(before), 3)
  await db.notification.deleteMany()
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '19:00', endTime: '20:00' })
  assert.equal(await sendReminders(before), 0, '变动通知发出前不提醒')
  await flush(before)
  assert.equal(await sendReminders(before), 0)
  // 改了又改回，没人收到变动通知：照常提醒
  await db.session.update({ where: { id }, data: { remindedFor: null } })
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '17:00', endTime: '18:00' })
  await send(boss.token, 'PUT', `/schedule/sessions/${id}`, { startTime: '19:00', endTime: '20:00' })
  assert.deepEqual(await flush(before), {})
  assert.equal(await sendReminders(before), 3)
  await db.notification.deleteMany()
  RULES.lessonRemindHours = 0

  // ---- 日历订阅 ----
  assert.equal((await send(a.token, 'GET', '/schedule/calendar')).path, null)
  const mine = (await send(a.token, 'POST', '/schedule/calendar')).path.replace(/^\/api/, '')
  assert.equal('/api' + mine, (await send(a.token, 'GET', '/schedule/calendar')).path)
  const vip = await db.vipPackage.create({ data: { studentId: other.id, name: 'P', totalHours: 10 } as never })
  await db.session.create({ data: { kind: 'VIP', campusId, title: 'SECRET', vipPackageId: vip.id, teacherId: t1.id, hours: 1, note: 'NOTE', startAt: new Date(Date.now() + 86_400_000), endAt: new Date(Date.now() + 90_000_000) } })
  const ics = (await send('', 'GET', mine)).replace(/\r\n /g, '')
  assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/)
  assert.ok(ics.includes('SUMMARY:Class\\; X') && ics.includes('LOCATION:East\\, Tokyo R1') && ics.includes(`UID:session-${id}@`))
  assert.ok(!ics.includes('SECRET') && !ics.includes('NOTE') && !ics.includes(`UID:session-${series[5].id}@`), '只含本人未取消的课')
  assert.ok((await db.calendarFeed.findFirstOrThrow()).lastUsedAt)
  const teacher = (await send(t1.token, 'POST', '/schedule/calendar')).path.replace(/^\/api/, '')
  const tics = await send('', 'GET', teacher)
  assert.ok(tics.includes('SECRET') && !tics.includes('NOTE'))
  // 签名不能换给别人；重置、关闭、停用账号、关闭规则后失效
  const steal = mine.replace(`/s${a.id}-`, `/s${b.id}-`)
  await send(b.token, 'POST', '/schedule/calendar')
  await send('', 'GET', steal, undefined, 404)
  await send('', 'GET', mine.replace(/.{5}\.ics$/, 'AAAAA.ics'), undefined, 404)
  const renewed = (await send(a.token, 'POST', '/schedule/calendar')).path.replace(/^\/api/, '')
  await send('', 'GET', mine, undefined, 404)
  await send('', 'GET', renewed)
  await db.student.update({ where: { id: a.id }, data: { portalEnabled: false } })
  await send('', 'GET', renewed, undefined, 404)
  await db.student.update({ where: { id: a.id }, data: { portalEnabled: true } })
  RULES.portalModules = RULES.portalModules.filter(m => m !== 'timetable')
  await send('', 'GET', renewed, undefined, 404)
  await send(a.token, 'GET', '/schedule/calendar', undefined, 403)
  RULES.portalModules.push('timetable')
  RULES.calendarFeedEnabled = false
  await send('', 'GET', teacher, undefined, 404)
  RULES.calendarFeedEnabled = true
  await db.user.update({ where: { id: t1.id }, data: { status: 'DISABLED' } })
  await send('', 'GET', teacher, undefined, 404)
  await db.user.update({ where: { id: t1.id }, data: { status: 'ACTIVE' } })
  await send('', 'GET', teacher)
  await send(t1.token, 'DELETE', '/schedule/calendar')
  await send('', 'GET', teacher, undefined, 404)
  // 折行不拆开多字节字符，每行不超过 75 字节
  const long = 'SUMMARY:' + '日本語の授業😀'.repeat(20)
  assert.ok(fold(long).split('\r\n').every(l => Buffer.byteLength(l) <= 75 && !l.includes('\ufffd')))
  assert.equal(fold(long).replace(/\r\n /g, ''), long)
  const now = new Date('2026-01-02T03:04:05.678Z')
  assert.ok(toIcs('n', [{ id: 1, title: 'a\r\nb\\', startAt: now, endAt: now, createdAt: now, updatedAt: now, location: '', description: '' }]).includes('DTSTART:20260102T030405Z\r\nDTEND:20260102T030405Z\r\nSUMMARY:a\\nb\\\\'))
  console.log(`课程变动通知与日历订阅：${checks} 次接口检查通过`)
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
