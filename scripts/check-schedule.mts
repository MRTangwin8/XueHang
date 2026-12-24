/** 项目根目录：node --import tsx scripts/check-schedule.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-schedule-'))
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
async function send(token: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const r = await app.inject({ method, url: '/api/schedule/sessions' + path, payload, headers: { authorization: 'Bearer ' + token } })
  assert.equal(r.statusCode, expected, method + ' ' + path + ': ' + r.body.slice(0, 350))
  checks++
  return r.json()
}
async function staff(name: string, campusId: number, code: string, ...otherCodes: string[]) {
  const role = await db.role.create({ data: { name, dataScope: code === '*' ? 'ALL' : 'CAMPUS', permissions: { create: [code, ...otherCodes].map(code => ({ code })) } } })
  const u = await db.user.create({ data: { name, staffNo: name, campusId, identity: 'TEACHER', passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
}
try {
  const { id: campusId } = await db.campus.create({ data: { code: 'E', name: 'East', timezone: 'Asia/Tokyo' } })
  const { token, id: teacherId } = await staff('Admin', campusId, '*')
  const own = await staff('Own', campusId, 'schedule.own')
  const room = (name: string) => db.room.create({ data: { name, campusId } })
  const { id: roomId } = await room('A'), other = await room('B')
  const base = { kind: 'OTHER', title: 'Private', campusId, roomId, teacherId, date: '2026-12-22', startTime: '10:00', endTime: '11:00' }
  const count = (count: number) => ({ mode: 'COUNT', count })
  const weekly = { interval: 1, weekdays: [4], end: count(3), skipHolidays: true, includeDates: [], excludeDates: [] }
  const plan = (body: object, status = 200) => send(token, 'POST', '/plan', body, status)
  const dates = (p: any) => p.items.filter((i: any) => i.included).map((i: any) => i.date)
  const preview = (rule = {}) => plan({ ...base, repeat: { ...weekly, ...rule } })
  const create = async (body: object) => send(token, 'POST', '', { ...body, expected: dates(await plan(body)) })
  const row = (id: number) => db.session.findUniqueOrThrow({ where: { id } })
  const list = (seriesId: number) => db.session.findMany({ where: { seriesId, status: 'SCHEDULED' }, orderBy: { startAt: 'asc' } })
  assert.deepEqual(dates(await preview()), ['2026-12-24', '2026-12-31', '2027-01-07'])
  assert.deepEqual(dates(await preview({ interval: 2 })), ['2026-12-24', '2027-01-07', '2027-01-21'])
  // 隔周从第一个符合星期的日子算起：周五开始、选周一，下周一就是第一节
  assert.deepEqual(dates(await plan({ ...base, date: '2026-12-25', repeat: { ...weekly, interval: 2, weekdays: [1], end: count(2) } })), ['2026-12-28', '2027-01-11'])
  await plan({ ...base, kind: 'CLASS', roomId: null, teacherId: null })
  await plan({ ...base, repeat: { ...weekly, end: { mode: 'UNTIL', date: '2028-01-01' } } }, 400)
  const holidays = async (holidays: string[]) => {
    const value = JSON.stringify({ holidays })
    await db.setting.upsert({ where: { key: 'wage' }, create: { key: 'wage', value }, update: { value } })
  }
  await holidays(['2026-12-31'])
  assert.deepEqual(dates(await preview({ excludeDates: ['2026-12-24'] })), ['2027-01-07', '2027-01-14', '2027-01-21'])
  assert.equal(dates(await preview({ includeDates: ['2026-12-31'] }))[1], '2026-12-31')
  const stale = dates(await preview())
  const single = await send(token, 'POST', '', { ...base, date: '2026-12-24' })
  await send(token, 'POST', '', { ...base, repeat: weekly, expected: stale }, 409)
  // 只确认过「节假日照排」的日期，后来出现的冲突不能悄悄放行
  assert.equal(dates(await preview({ includeDates: ['2026-12-24'] }))[0], '2027-01-07')
  const p = await preview()
  assert.equal(p.items[0].status, 'CONFLICT')
  assert.equal(p.endDate, '2027-01-21')
  assert.deepEqual(Object.fromEntries(p.rooms.map((r: any) => [r.id, r.busy])), { [roomId]: 1, [other.id]: 0 })
  const forced = { ...base, teacherId: own.id, repeat: { ...weekly, forceDates: ['2026-12-24'] } }
  await send(own.token, 'POST', '/plan', forced, 403)
  await send(own.token, 'POST', '', { ...forced, expected: stale }, 403)
  const hidden = await send(own.token, 'POST', '/plan', { ...forced, repeat: weekly, focusDate: '2026-12-24' })
  assert.equal(hidden.day.busy[0].title, '已占用')
  assert.equal(hidden.items[0].conflicts[0].title, '已占用')
  const [[masked]] = await send(own.token, 'POST', '/check', { items: [single] })
  assert.equal(masked.title, '已占用')
  assert.equal(masked.student, null)
  assert.equal(masked.teacher, null)
  assert.deepEqual(masked.reasons, ['ROOM'])
  const west = await db.campus.create({ data: { code: 'W', name: 'West', timezone: 'Asia/Tokyo' } })
  const far = await db.room.create({ data: { name: 'W1', campusId: west.id } })
  await send(token, 'PUT', '/' + single.id, { roomId: far.id }, 400)
  assert.equal((await create(forced)).created, 3)
  const limited = await preview({ interval: 8, end: count(200) })
  assert.equal(limited.short, limited.count)
  assert.ok(limited.count > 0 && limited.count < 8)
  const original = await create({ ...base, date: '2098-01-01', repeat: { ...weekly, end: count(5) } })
  const [a, b, c, d, e] = await list(original.seriesId)
  // 老数据没有单独修改标记：时间与原规则不一致也要保留。
  await db.session.update({ where: { id: d.id }, data: { endAt: new Date(+d.endAt + 60000) } })
  await db.session.update({ where: { id: e.id }, data: { status: 'CONFIRMED' } })
  const all = await send(token, 'PUT', '/' + a.id, { scope: 'all', note: 'Updated' })
  assert.equal(all.skipped, 2)
  assert.equal((await row(d.id)).note, null)
  const changes = { ...base, date: '2098-01-01', scope: 'following', sessionId: a.id,
    repeat: { ...weekly, end: count(3), excludeDates: [a.startAt.toISOString().slice(0, 10)] } }
  const remap = await plan(changes)
  assert.deepEqual(remap.changes, { moved: 1, created: 0, cancelled: 0, kept: 2 })
  await send(token, 'PUT', '/' + a.id, { ...changes, expected: dates(remap) })
  assert.equal(+(await row(b.id)).startAt, +b.startAt)
  assert.equal(+(await row(c.id)).startAt, +c.startAt)
  assert.ok((await row(a.id)).startAt > e.startAt)
  assert.equal((await row(e.id)).status, 'CONFIRMED')
  // 拆分后旧的一组：截止日期为剩余课次的最后一天，不会早于开始日期
  const before = await db.sessionSeries.findUniqueOrThrow({ where: { id: original.seriesId } })
  assert.equal(before.ended, true)
  assert.equal(before.endDate, e.startAt.toISOString().slice(0, 10))
  // 已排在节假日的单次课改成重复：原课保留为第一节，只有新增的日期避开节假日。
  await holidays(['2095-01-06', '2095-01-13'])
  const onHoliday = await send(token, 'POST', '', { ...base, date: '2095-01-06' })
  const kept = { ...base, date: '2095-01-06', sessionId: onHoliday.id, scope: 'one', repeat: weekly }
  const keptPlan = await plan(kept)
  assert.deepEqual(dates(keptPlan), ['2095-01-06', '2095-01-20', '2095-01-27'])
  assert.deepEqual(keptPlan.changes, { moved: 0, created: 2, cancelled: 0, kept: 0 })
  // 旧版本批量改过时间、但规则没更新的一组课：仍能整组修改；从已开始的课改星期时不补建过去的日期。
  const legacy = await create({ ...base, date: '2097-01-03', repeat: { ...weekly, end: count(3) } })
  for (const s of await list(legacy.seriesId)) await db.session.update({ where: { id: s.id }, data: { startAt: new Date(+s.startAt + 3600000), endAt: new Date(+s.endAt + 3600000) } })
  const [old] = await list(legacy.seriesId)
  assert.equal((await send(token, 'PUT', '/' + old.id, { scope: 'all', note: 'Legacy' })).updated, 3)
  const past = await create({ ...base, date: '2025-01-02', roomId: other.id, teacherId: null, repeat: { ...weekly, end: count(3) } })
  const [begun] = await list(past.seriesId)
  const shifted = await plan({ ...base, date: '2025-01-02', roomId: other.id, teacherId: null, scope: 'following', sessionId: begun.id, repeat: { ...weekly, weekdays: [5], end: { mode: 'UNTIL', date: '2025-06-01' } } })
  assert.deepEqual(dates(shifted), [])
  const student = await db.student.create({ data: { name: 'Learner', studentNo: 'A', campusId } })
  const { id: vipPackageId } = await db.vipPackage.create({ data: { name: 'VIP', studentId: student.id, totalHours: 6 } })
  const pending = async (hours: number) => assert.equal((await db.vipPackage.findUniqueOrThrow({ where: { id: vipPackageId } })).pendingHours, hours)
  const vip = { ...base, date: '2099-01-01', kind: 'VIP', vipPackageId, hours: 1.5 }
  const first = await send(token, 'POST', '', vip)
  const edit = async (sessionId: number, rule: object, scope = 'following', hours = 1.5) => {
    const body = { ...vip, sessionId, scope, hours, repeat: { ...weekly, ...rule } }
    const p = await plan(body)
    const response = await send(token, 'PUT', '/' + sessionId, { ...body, expected: dates(p) })
    assert.deepEqual(response.changes, p.changes)
    return response
  }
  const converted = await edit(first.id, { end: { mode: 'HOURS' } }, 'one')
  await pending(6)
  const initial = await list(converted.seriesId)
  assert.equal(initial[0].id, first.id)
  assert.equal(initial.length, 4)
  await plan({ ...vip, repeat: { ...weekly, end: { mode: 'HOURS' } } }, 400)
  const detached = initial[1].id
  await send(token, 'PUT', '/' + detached, { roomId: other.id })
  assert.equal((await row(detached)).detached, true)
  await db.lessonRecord.create({ data: { sessionId: initial[2].id, content: 'Keep' } })
  const moved = await edit(first.id, { weekdays: [5], end: count(3) }, 'following', 1)
  assert.deepEqual(moved.changes, { moved: 2, created: 1, cancelled: 0, kept: 2 })
  assert.equal((await row(detached)).roomId, other.id)
  assert.equal((await row(initial[2].id)).seriesId, converted.seriesId)
  await pending(6)
  const short = await edit(first.id, { weekdays: [5], end: count(1) }, 'following', 1)
  assert.equal(short.changes.cancelled, 2)
  await pending(4)
  const longer = await edit(first.id, { weekdays: [5], end: count(3) }, 'following', 1)
  assert.equal(longer.changes.created, 2)
  await pending(6)
  await db.session.update({ where: { id: first.id }, data: { termSlot: 'slot' } })
  await send(token, 'PUT', '/' + first.id, { scope: 'following', repeat: weekly, expected: [] }, 400)
  const { dayjs } = await import('../server/src/lib/time.ts')
  const { extendWeeklyClasses } = await import('../server/src/modules/schedule/extend.ts')
  const { id: classGroupId } = await db.classGroup.create({ data: { name: 'Class', campusId } })
  const now = dayjs().tz('Asia/Tokyo')
  const date = (days: number) => now.add(days, 'day').format('YYYY-MM-DD')
  await holidays([date(14)])
  const cls = await create({ ...base, kind: 'CLASS', classGroupId, date: date(0), startTime: '16:00', endTime: '17:00',
    repeat: { ...weekly, weekdays: [now.isoWeekday()], interval: 2, end: count(1) } })
  assert.equal((await extendWeeklyClasses(5)).created, 1)
  assert.equal(dayjs((await list(cls.seriesId))[1].startAt).tz('Asia/Tokyo').format('YYYY-MM-DD'), date(28))
  assert.equal((await extendWeeklyClasses(7)).created, 1)
  // 临时调课、已改掉的旧星期都不算规律；关闭「避开节假日」的照常续排
  const local = (s: { startAt: Date }) => dayjs(s.startAt).tz('Asia/Tokyo')
  const newClass = async (name: string, teacherId: number | null, rule: object) => {
    const g = await db.classGroup.create({ data: { name, campusId } })
    const body = { ...base, kind: 'CLASS', classGroupId: g.id, teacherId, roomId: null, date: date(1), startTime: '18:00', endTime: '19:00',
      repeat: { ...weekly, weekdays: [now.add(1, 'day').isoWeekday()], end: count(3), ...rule } }
    const r = await create({ ...body, roomId: (await room(name)).id })
    return { id: g.id, body, sessions: await list(r.seriesId) }
  }
  const adhoc = await newClass('Adhoc', null, {})
  await send(token, 'PUT', '/' + adhoc.sessions[1].id, { date: date(10) })
  const changed = await newClass('Changed', null, {})
  const { roomId: changedRoom } = changed.sessions[1]
  const next = { ...changed.body, roomId: changedRoom, date: date(8), scope: 'following', sessionId: changed.sessions[1].id,
    repeat: { ...weekly, weekdays: [now.add(2, 'day').isoWeekday()], end: count(2) } }
  await send(token, 'PUT', '/' + changed.sessions[1].id, { ...next, expected: dates(await plan(next)) })
  await holidays([date(29)])
  const open = await newClass('Open', null, { skipHolidays: false })
  await extendWeeklyClasses(5)
  const later = async (classGroupId: number) => (await db.session.findMany({ where: { classGroupId, note: '按周自动续排' } })).map(local)
  const weekday = (days: number) => now.add(days, 'day').isoWeekday()
  const [x, y, z] = [await later(adhoc.id), await later(changed.id), await later(open.id)]
  assert.ok(x.length && x.every(d => d.isoWeekday() === weekday(1)))
  assert.ok(y.length && y.every(d => d.isoWeekday() === weekday(2)))
  assert.ok(z.some(d => d.format('YYYY-MM-DD') === date(29)))
  assert.ok(x.every(d => d.format('YYYY-MM-DD') !== date(29)))
  // 取消最后一节后再续排，不会把它补回来
  const last = await db.session.findFirstOrThrow({ where: { classGroupId: changed.id }, orderBy: { startAt: 'desc' } })
  await db.session.update({ where: { id: last.id }, data: { status: 'CANCELLED' } })
  await extendWeeklyClasses(5)
  assert.equal(await db.session.count({ where: { classGroupId: changed.id, startAt: last.startAt } }), 1)
  // 最后一节用「仅本次」挪到别的日子后再续排，原时间不会又多出一节
  const lastMoved = await newClass('Moved', null, {})
  await send(token, 'PUT', '/' + lastMoved.sessions[2].id, { date: date(17) })
  await extendWeeklyClasses(5)
  assert.equal(await db.session.count({ where: { classGroupId: lastMoved.id, startAt: lastMoved.sessions[2].startAt } }), 0)
  assert.deepEqual((await later(lastMoved.id)).map(d => d.format('YYYY-MM-DD')).sort(), [date(22)])
  // 从某一周起换教室和老师后，只按新的安排续排，不会同一时间建两节
  const switched = await newClass('Switched', teacherId, {})
  const newRoom = (await room('Switched 2')).id, newTeacher = await staff('Second', campusId, '')
  await send(token, 'PUT', '/' + switched.sessions[1].id, { scope: 'following', roomId: newRoom, teacherId: newTeacher.id })
  await extendWeeklyClasses(6)
  const added = await db.session.findMany({ where: { classGroupId: switched.id, note: '按周自动续排' } })
  assert.ok(added.length > 1)
  assert.equal(new Set(added.map(s => +s.startAt)).size, added.length)
  assert.ok(added.every(s => s.roomId === newRoom && s.teacherId === newTeacher.id))
  console.log(`PASS: schedule — ${checks} HTTP checks`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
