/** 项目根目录：node --import tsx scripts/check-schedule.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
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
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-16T12:00:00+09:00') })
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const app = await buildApp({ jobs: false })
app.addHook('onRequest', async () => { mock.timers.tick(1) })
let checks = 0
async function request(token: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const r = await app.inject({ method, url: '/api/' + path, payload, headers: { authorization: 'Bearer ' + token } })
  assert.equal(r.statusCode, expected, method + ' ' + path + ': ' + r.body.slice(0, 350))
  checks++
  return r.json()
}
const send: typeof request = (token, method, path, payload, expected) => request(token, method, 'schedule/sessions' + path, payload, expected)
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
  await db.setting.update({ where: { key: 'lock.schedule' }, data: { value: 'idle' } })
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
  const lock = () => db.setting.findUnique({ where: { key: 'lock.schedule' } })
  assert.equal((await lock())?.value, 'idle', '预览不应获取排课锁')
  const attempts = await Promise.all(Array.from({ length: 6 }, () => app.inject({
    method: 'POST', url: '/api/schedule/sessions', headers: { authorization: 'Bearer ' + token },
    payload: { ...base, date: '2099-06-15', title: 'Concurrent' },
  })))
  assert.deepEqual(attempts.map(r => r.statusCode).sort(), [200, 409, 409, 409, 409, 409])
  assert.equal(await db.session.count({ where: { title: 'Concurrent' } }), 1)
  // SQLite 单连接也可能串行执行未加锁的事务，因此还要验证写入确实使用了共享锁。
  assert.notEqual((await lock())?.value, 'idle')
  async function expectLock<T>(write: () => Promise<T>) {
    await db.setting.update({ where: { key: 'lock.schedule' }, data: { value: 'idle' } })
    const result = await write()
    assert.notEqual((await lock())?.value, 'idle')
    return result
  }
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
  assert.equal((await expectLock(() => create(forced))).created, 3)
  const limited = await preview({ interval: 8, end: count(200) })
  assert.equal(limited.short, limited.count)
  assert.ok(limited.count > 0 && limited.count < 8)
  const original = await create({ ...base, date: '2098-01-01', repeat: { ...weekly, end: count(5) } })
  const [a, b, c, d, e] = await list(original.seriesId)
  // 老数据没有单独修改标记：时间与原规则不一致也要保留。
  await db.session.update({ where: { id: d.id }, data: { endAt: new Date(+d.endAt + 60000) } })
  await db.session.update({ where: { id: e.id }, data: { status: 'CONFIRMED' } })
  await db.makeupPack.create({ data: { sessionId: b.id, note: '', links: '[]' } })
  const all = await expectLock(() => send(token, 'PUT', '/' + a.id, { scope: 'all', note: 'Updated' }))
  assert.equal(all.skipped, 2)
  assert.equal((await row(d.id)).note, null)
  const changes = { ...base, date: '2098-01-01', scope: 'following', sessionId: a.id,
    repeat: { ...weekly, end: count(3), excludeDates: [a.startAt.toISOString().slice(0, 10)] } }
  const remap = await plan(changes)
  assert.deepEqual(remap.retained.map((r: any) => r.reason), ['changed', 'status'])
  assert.deepEqual(remap.changes, { moved: 1, created: 0, cancelled: 0, kept: 2 })
  await expectLock(() => send(token, 'PUT', '/' + a.id, { ...changes, expected: dates(remap) }))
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
  assert.equal((await plan(vip)).expiryWarning, undefined)
  for (const stamp of ['2099-01-01T00:00:00Z', '2099-01-01T00:00:00+09:00', '2099-01-01T23:59:00+09:00']) {
    await db.vipPackage.update({ where: { id: vipPackageId }, data: { expireAt: new Date(stamp) } })
    assert.equal((await plan(vip)).expiryWarning, undefined)
    const late = await plan({ ...vip, date: '2099-01-02', startTime: '00:10', endTime: '01:10' })
    assert.deepEqual(late.expiryWarning, { until: vip.date, dates: ['2099-01-02'] })
  }
  const weeklyVip = await plan({ ...vip, repeat: { ...weekly, skipHolidays: false, excludeDates: ['2099-01-08'] } })
  assert.deepEqual(weeklyVip.expiryWarning.dates, ['2099-01-15', '2099-01-22'])
  const first = await send(token, 'POST', '', vip)
  const movedVip = { ...vip, sessionId: first.id, date: '2099-01-02', scope: 'one' }
  assert.deepEqual((await plan(movedVip)).expiryWarning.dates, [movedVip.date])
  await send(token, 'PUT', '/' + first.id, { date: movedVip.date })
  await send(token, 'PUT', '/' + first.id, { date: vip.date })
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
  await send(token, 'PUT', '/' + initial[1].id, { hours: 0.5 })
  const memo = { ...vip, hours: undefined, note: 'memo', sessionId: first.id, scope: 'following',
    repeat: { ...weekly, end: { mode: 'UNTIL', date: converted.endDate } } }
  const memoPlan = await plan(memo)
  assert.deepEqual(memoPlan.expiryWarning.dates, dates(memoPlan).filter((date: string) => date > vip.date))
  assert.equal(memoPlan.hours, 5)
  await send(token, 'PUT', '/' + first.id, { ...memo, expected: dates(memoPlan) })
  await pending(5)
  assert.equal((await row(initial[1].id)).hours, 0.5)
  await send(token, 'PUT', '/' + initial[1].id, { hours: 1.5 })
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
  assert.equal((await expectLock(() => extendWeeklyClasses(5))).created, 1)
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
  await expectLock(() => send(token, 'PUT', '/' + adhoc.sessions[1].id, { date: date(10) }))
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
  const { RULES } = await import('../server/src/dict.ts')
  const roomless = await db.session.create({ data: { campusId, kind: 'OTHER', title: 'Online', teacherId,
    startAt: new Date('2024-01-08T01:00:15Z'), endAt: new Date('2024-01-08T02:00:15Z') } })
  const roomRule = RULES.sessionRoomRequired
  const online = await newClass('Online', null, {})
  await db.session.updateMany({ where: { classGroupId: online.id }, data: { roomId: null } })
  RULES.sessionRoomRequired = true
  const { needsRepeat } = await import('../web/src/modules/schedule/repeat.ts')
  const series = await db.sessionSeries.findUniqueOrThrow({ where: { id: online.sessions[1].seriesId! } })
  const rule = { ...weekly, weekdays: series.weekdays.split(',').map(Number), mode: 'UNTIL', until: series.endDate, forceDates: [] as string[] }
  assert.equal(needsRepeat(series, rule, date(8)), false)
  assert.equal(needsRepeat(series, { ...rule, until: date(60) }, date(8)), true)
  const movedClass = await newClass('Move time', null, {})
  const move = { ...movedClass.body, repeat: undefined, roomId: movedClass.sessions[0].roomId, sessionId: movedClass.sessions[0].id,
    scope: 'following', startTime: '10:00', endTime: '11:00' }
  await create({ ...base, teacherId: null, roomId: move.roomId, date: date(8) })
  const previewMove = await plan(move)
  assert.deepEqual(previewMove.items.filter((i: any) => i.conflicts.length).map((i: any) => i.date), [date(8)])
  const dialog = readFileSync(join(server, '../web/src/modules/schedule/components/SessionDialog.vue'), 'utf8')
  assert.match(dialog, /<template v-if="rebuild">\s*<b>.*planTotals/)
  assert.match(dialog, /v-if="!rebuild && conflicts.length && canEditAll"[^>]*@click="save\(true\)"/)
  assert.match(dialog, /:disabled="disabled \|\| \(!rebuild && !!conflicts.length\)"/)
  const moveTime = { scope: move.scope, startTime: move.startTime, endTime: move.endTime }
  await send(token, 'PUT', '/' + move.sessionId, moveTime, 409)
  assert.equal((await send(token, 'PUT', '/' + move.sessionId, { ...moveTime, force: true })).forced, true)
  for (const s of movedClass.sessions) assert.equal(local(await row(s.id)).hour(), 10)
  const followingPath = '/' + online.sessions[1].id
  await send(token, 'PUT', followingPath, { scope: 'following', note: 'Online' })
  assert.deepEqual((await list(series.id)).map(s => s.note), [null, 'Online', 'Online'])
  await send(token, 'PUT', followingPath, { scope: 'following', endTime: '19:30' }, 400)
  const unchanged = { date: '2024-01-08', startTime: '10:00', endTime: '11:00', roomId: null }
  await send(token, 'PUT', '/' + roomless.id, { ...unchanged, note: 'Online only' })
  const noted = await row(roomless.id)
  assert.equal(noted.note, 'Online only')
  assert.deepEqual([noted.startAt, noted.endAt], [roomless.startAt, roomless.endAt])
  await send(token, 'PUT', '/' + roomless.id, { ...unchanged, endTime: '11:30' }, 400)
  await send(token, 'PUT', '/' + single.id, { roomId: null }, 400)
  RULES.sessionRoomRequired = roomRule
  RULES.academicEnabled = true
  const firstDay = new Date('2099-03-02T00:00:00Z')
  const term = await db.academicTerm.create({ data: { campusId, name: 'Spring', startDate: firstDay, endDate: firstDay } })
  const course = await db.academicCourse.create({ data: { campusId, name: 'Math', code: 'M', credits: 1, category: 'Core' } })
  const group = await db.classGroup.create({ data: { campusId, teacherId, name: 'Math' } })
  const section = await db.academicSection.create({ data: {
    classGroupId: group.id, termId: term.id, courseId: course.id,
    slots: JSON.stringify([{ id: 'one', weekday: firstDay.getUTCDay() || 7, period: 1, roomId }]),
  } })
  await db.setting.create({ data: { key: 'academic.periods', value: JSON.stringify({ [campusId]: [{ no: 1, start: '10:00', end: '11:00' }] }) } })
  async function generate(preview: boolean) {
    const r = await app.inject({ method: 'POST', url: `/api/academic/sections/${section.id}/generate`,
      headers: { authorization: 'Bearer ' + token }, payload: { preview } })
    assert.equal(r.statusCode, 200, r.body)
    return r.json()
  }
  const beforePreview = await lock()
  assert.equal((await generate(true)).generate.length, 1)
  assert.deepEqual(await lock(), beforePreview)
  assert.equal((await expectLock(() => generate(false))).generate.length, 1)
  RULES.vipStudentConfirm = true
  RULES.vipRecordRequired = false
  await db.student.update({ where: { id: student.id }, data: { portalEnabled: true, status: 'ENROLLED' } })
  const studentToken = signToken(app, 'student', student.id, null)
  const pkg = await db.vipPackage.create({ data: { name: 'Portal', studentId: student.id, totalHours: 2 } })
  const lesson = await send(token, 'POST', '', { ...base, kind: 'VIP', vipPackageId: pkg.id, date: '2020-01-01' })
  await send(token, 'PUT', '/' + lesson.id, { hours: 2, updatedAt: lesson.updatedAt })
  await send(token, 'PUT', '/' + lesson.id, { note: 'old', updatedAt: lesson.updatedAt }, 409)
  const outdated = await app.inject({ method: 'POST', url: `/api/schedule/portal/sessions/${lesson.id}/confirm`,
    headers: { authorization: 'Bearer ' + studentToken }, payload: { updatedAt: lesson.updatedAt } })
  assert.equal(outdated.statusCode, 409)
  const confirmed = await expectLock(() => app.inject({ method: 'POST', url: `/api/schedule/portal/sessions/${lesson.id}/confirm`,
    headers: { authorization: 'Bearer ' + studentToken }, payload: {} }))
  assert.equal(confirmed.statusCode, 200, confirmed.body)
  assert.equal((await row(lesson.id)).confirmedBy, 'STUDENT')
  await send(token, 'POST', '/' + lesson.id + '/cancel', { expectedStatus: 'SCHEDULED' }, 409)
  assert.equal((await row(lesson.id)).status, 'CONFIRMED')
  const checkLesson = await send(token, 'POST', '', { ...base, date: '2020-02-04' })
  const signed = await db.session.update({ where: { id: checkLesson.id }, data: { checkInAt: new Date(checkLesson.startAt), checkOutAt: new Date(checkLesson.endAt) } })
  const swap = { teacherId: newTeacher.id, updatedAt: signed.updatedAt.toISOString() }
  await send(token, 'PUT', '/' + checkLesson.id, swap, 409)
  await send(token, 'PUT', '/' + checkLesson.id, { date: '2090-02-04' }, 409)
  await send(token, 'PUT', '/' + checkLesson.id, { ...swap, clearCheckin: true })
  assert.equal((await row(checkLesson.id)).checkOutAt, null)
  assert.equal((await row(checkLesson.id)).checkInAt, null)
  const checkPath = `/${checkLesson.id}/check`, times = { checkInAt: checkLesson.startAt, checkOutAt: checkLesson.endAt }
  await send(token, 'PUT', checkPath, { ...times, updatedAt: swap.updatedAt }, 409)
  assert.equal((await row(checkLesson.id)).checkInAt, null)
  const fixed = await send(token, 'PUT', checkPath, times)
  assert.equal((await send(token, 'PUT', checkPath, { ...times, updatedAt: fixed.updatedAt })).updatedAt, fixed.updatedAt)
  await send(token, 'PUT', checkPath, { updatedAt: fixed.updatedAt, checkInAt: null, checkOutAt: null })
  const recordPath = `/${checkLesson.id}/record`
  const rec = await send(token, 'PUT', recordPath, { content: 'first', updatedAt: null })
  await send(token, 'PUT', recordPath, { content: 'duplicate', updatedAt: null }, 409)
  const revised = await send(token, 'PUT', recordPath, { content: 'second', updatedAt: rec.updatedAt })
  await send(token, 'PUT', recordPath, { content: 'old', updatedAt: rec.updatedAt }, 409)
  await send(token, 'PUT', recordPath, { content: 'history', updatedAt: revised.updatedAt })
  assert.equal((await send(token, 'GET', '/' + checkLesson.id)).record.content, 'history')
  await plan({ ...base, sessionId: checkLesson.id, date: '2090-02-04', repeat: weekly }, 400)
  const isolated = await db.classGroup.create({ data: { name: 'Trial', campusId } })
  const trial = { ...base, kind: 'CLASS', classGroupId: isolated.id, teacherId: null, roomId: (await room('Trial')).id }
  const t1 = await send(token, 'POST', '', { ...trial, date: '2093-03-01' })
  const t2 = await send(token, 'POST', '', { ...trial, date: '2093-03-02' })
  const customer = await db.customer.create({ data: { name: 'Trial customer', campusId, ownerId: teacherId, status: 'NEW' } })
  for (const s of [t1, t2]) await expectLock(() => request(token, 'POST', `operations/customers/${customer.id}/trials`, { sessionId: s.id, status: 'BOOKED' }))
  assert.match(JSON.stringify(await send(token, 'PUT', '/' + t1.id, { date: '2093-03-02', force: true }, 409)), /Trial customer/)
  await send(token, 'POST', '/' + t1.id + '/confirm', {})
  await send(token, 'POST', '/' + t2.id + '/cancel', {})
  const remove = () => app.inject({ method: 'DELETE', url: '/api/schedule/classes/' + isolated.id, headers: { authorization: 'Bearer ' + token } })
  assert.equal((await remove()).statusCode, 400)
  await send(token, 'POST', '/' + t1.id + '/cancel', {})
  const history = await send(token, 'POST', '', { ...trial, date: '2020-03-02' })
  assert.equal((await remove()).statusCode, 200)
  await send(token, 'PUT', '/' + history.id, { date: '2093-03-03' }, 400)
  await send(token, 'GET', '/' + history.id)
  const inactive = await newClass('Unavailable', null, {})
  await db.room.update({ where: { id: inactive.sessions[0].roomId! }, data: { active: false } })
  await extendWeeklyClasses(6)
  assert.equal((await later(inactive.id)).length, 0)
  const finished = await newClass('Finish during scan', null, {})
  const groups = db.classGroup.findMany
  db.classGroup.findMany = (async (...args: any[]) => {
    const result = await groups(...args)
    db.classGroup.findMany = groups
    await db.classGroup.update({ where: { id: finished.id }, data: { status: 'FINISHED' } })
    return result
  }) as typeof groups
  try { await extendWeeklyClasses(6) } finally { db.classGroup.findMany = groups }
  assert.equal((await later(finished.id)).length, 0)
  const rescheduled = await newClass('Room changed during scan', null, { skipHolidays: false })
  const replacement = await room('Replacement')
  const scan = db.session.findMany
  db.session.findMany = (async (args: any) => {
    const rows = await scan(args)
    if (args.where?.classGroupId === rescheduled.id && args.select?.series) {
      db.session.findMany = scan
      await send(token, 'PUT', '/' + rescheduled.sessions[0].id, { scope: 'all', roomId: replacement.id })
    }
    return rows
  }) as typeof scan
  try { await extendWeeklyClasses(6) } finally { db.session.findMany = scan }
  await extendWeeklyClasses(6)
  const extended = await db.session.findMany({ where: { classGroupId: rescheduled.id, note: '按周自动续排' } })
  assert.ok(extended.length && extended.every(s => s.roomId === replacement.id))
  const early = await db.classGroup.create({ data: { campusId, name: 'Midnight' } })
  await send(token, 'POST', '', { ...trial, classGroupId: early.id, date: date(-7), startTime: '00:00', endTime: '00:30' })
  await extendWeeklyClasses(2)
  assert.ok((await later(early.id)).every(d => d.format('YYYY-MM-DD') > date(0)))
  const sub = await staff('Sub', campusId, 'schedule.own', 'schedule.class_own')
  const subLesson = await send(token, 'POST', '', { ...trial, classGroupId, teacherId: sub.id, date: '2093-03-03' })
  const pack = () => app.inject({ method: 'PUT', url: `/api/makeup/sessions/${subLesson.id}`, headers: { authorization: 'Bearer ' + sub.token }, payload: { note: 'sub' } })
  assert.equal((await expectLock(pack)).statusCode, 200)
  await send(token, 'PUT', '/' + subLesson.id, { teacherId })
  assert.equal((await pack()).statusCode, 403)
  await send(token, 'PUT', '/' + subLesson.id, { teacherId: sub.id })
  await send(token, 'POST', '/' + subLesson.id + '/cancel', {})
  await send(sub.token, 'POST', '', { ...trial, classGroupId, teacherId: sub.id, date: '2093-03-04' }, 403)
  const { autoConfirmVip } = await import('../server/src/modules/schedule/jobs.ts')
  RULES.vipAutoConfirmEnabled = true
  const autoPkg = await db.vipPackage.create({ data: { name: 'Auto', studentId: student.id, totalHours: 4 } })
  const savePkg = (updatedAt: string, totalHours: number) => app.inject({ method: 'PUT', url: `/api/schedule/vip/${autoPkg.id}`,
    headers: { authorization: 'Bearer ' + token }, payload: { totalHours, updatedAt } })
  const increased = await savePkg(autoPkg.updatedAt.toISOString(), 8)
  assert.equal(increased.statusCode, 200, increased.body)
  assert.equal((await savePkg(autoPkg.updatedAt.toISOString(), 4)).statusCode, 409)
  assert.equal((await savePkg(increased.json().updatedAt, 9)).statusCode, 200)
  const due = await send(token, 'POST', '', { ...base, kind: 'VIP', vipPackageId: autoPkg.id, date: '2020-04-01' })
  const find = db.session.findMany
  // 候选查出后、真正确认前调到未来。
  db.session.findMany = (async (...args: any[]) => {
    const rows = await find(...args)
    db.session.findMany = find
    await send(token, 'PUT', '/' + due.id, { date: '2093-04-01' })
    return rows
  }) as typeof find
  try { assert.equal(await autoConfirmVip(), 0) } finally { db.session.findMany = find }
  assert.equal((await row(due.id)).status, 'SCHEDULED')
  assert.equal((await db.vipPackage.findUniqueOrThrow({ where: { id: autoPkg.id } })).usedHours, 0)
  await db.vipPackage.update({ where: { id: autoPkg.id }, data: { status: 'FINISHED' } })
  await send(token, 'PUT', '/' + due.id, { date: '2093-04-02' }, 400)
  assert.equal(dayjs((await row(due.id)).startAt).tz('Asia/Tokyo').format('YYYY-MM-DD'), '2093-04-01')
  const studentId = student.id
  const order = await db.order.create({ data: { orderNo: 'VIP-Y', campusId, studentId, status: 'CANCELLED' } })
  const packInput = { studentId, name: 'Linked', teacherIds: [teacherId], totalHours: 2 }
  const linked = { ...packInput, orderId: order.id }
  await request(token, 'POST', 'schedule/vip', linked, 400)
  const standalone = await expectLock(() => request(token, 'POST', 'schedule/vip', packInput))
  const path = `schedule/vip/${standalone.id}`
  await request(token, 'PUT', path, { orderId: order.id }, 400)
  await expectLock(() => request(token, 'POST', path + '/finish'))
  await expectLock(() => request(token, 'POST', path + '/reopen'))
  await request(token, 'DELETE', path)
  await expectLock(() => request(token, 'POST', path + '/restore'))
  await db.order.update({ where: { id: order.id }, data: { status: 'PAID', deletedAt: new Date() } })
  await request(token, 'POST', 'schedule/vip', linked, 400)
  await db.order.update({ where: { id: order.id }, data: { deletedAt: null } })
  await expectLock(() => request(token, 'PUT', path, { orderId: order.id }))
  await request(token, 'POST', path + '/finish')
  await request(token, 'POST', path + '/reopen') // 手动关联订单的课时包没有对应明细，照常可用
  const item = await db.orderItem.create({ data: { orderId: order.id, vipPackageId: standalone.id, kind: 'VIP', name: 'VIP', price: 10 } })
  await request(token, 'DELETE', path)
  await db.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } })
  await request(token, 'POST', path + '/restore', undefined, 400)
  await db.order.update({ where: { id: order.id }, data: { status: 'PAID' } })
  await db.orderItem.update({ where: { id: item.id }, data: { vipPackageId: null } }) // 改订单时换掉了这一行
  await request(token, 'POST', path + '/restore', undefined, 400)
  assert.ok((await db.vipPackage.findUniqueOrThrow({ where: { id: standalone.id } })).deletedAt)

  // 课次结束后才入班，即使口令还有效也不能补签；已有点名则保留原记录。
  const roster = await db.classGroup.create({ data: { campusId, name: 'Checkin', teacherId } })
  const startAt = new Date(), endAt = new Date(+startAt + 60000)
  const check = await db.session.create({ data: { campusId, teacherId, kind: 'CLASS', title: 'Checkin', classGroupId: roster.id, startAt, endAt } })
  await db.classGroupStudent.create({ data: { classGroupId: roster.id, studentId, joinedAt: new Date(+endAt + 1) } })
  await db.classMembership.create({ data: { classGroupId: roster.id, studentId, startAt: new Date(+endAt + 1) } })
  const state = () => request(token, 'GET', `learning/checkin/sessions/${check.id}`)
  const opened = await request(token, 'POST', `learning/checkin/sessions/${check.id}`, { action: 'open' })
  assert.equal(opened.total, 0)
  const portal = 'learning/portal/checkin', submission = { sessionId: check.id, code: opened.code }
  const listed = async () => (await request(studentToken, 'GET', portal)).sessions.some((s: any) => s.id === check.id)
  assert.equal(await listed(), false)
  await request(studentToken, 'POST', portal, submission, 400)
  await request(studentToken, 'POST', portal, { code: opened.code }, 400)
  await db.attendance.create({ data: { studentId, sessionId: check.id, status: 'LEAVE' } })
  assert.equal(await listed(), true)
  assert.equal((await state()).total, 1)
  assert.equal((await request(studentToken, 'POST', portal, submission)).status, 'LEAVE')

  // 两种批量范围都保留已开始或已有记录的其他课次，当前课次仍可单独取消。
  for (const scope of ['following', 'all']) {
    const group = await create({ ...base, date: scope === 'all' ? '2081-01-01' : '2082-01-01', repeat: { ...weekly, end: count(8) } })
    const [current, started, recorded, attended, signedIn, code, wage, free] = await list(group.seriesId)
    for (const [i,s] of [current, started].entries()) await db.session.update({ where: { id: s.id }, data: {
      startAt: new Date(Date.now() - (2-i)*3600000), endAt: new Date(Date.now() - (1-i)*3600000) } })
    for (const s of [current, recorded]) await db.lessonRecord.create({ data: { sessionId: s.id, content: 'Keep' } })
    await db.attendance.create({ data: { sessionId: attended.id, studentId, status: 'LEAVE' } })
    await db.session.update({ where: { id: signedIn.id }, data: { checkInAt: signedIn.startAt } })
    await db.sessionCheckin.create({ data: { sessionId: code.id, secret: randomUUID(), expiresAt: code.endAt } })
    await db.wageClaim.create({ data: { sessionId: wage.id, userId: teacherId, workDate: wage.startAt, hours: 1, hourlyRate: 100, amount: 100, content: 'Class' } })
    const result = await send(token, 'POST', `/${current.id}/cancel`, { scope })
    assert.deepEqual([result.cancelled, result.skipped], [2, 6])
    assert.equal((await row(current.id)).status, 'CANCELLED')
    assert.equal((await row(free.id)).status, 'CANCELLED')
    assert.equal((await list(group.seriesId)).length, 6)
  }

  const demo = await staff('Demo', campusId, 'schedule.edit', 'schedule.view')
  await db.role.updateMany({ where: { name: 'Demo' }, data: { readOnly: true } })
  RULES.readOnlyCanSchedule = true
  await send(demo.token, 'POST', '', vip, 403)
  const demoClass = await send(demo.token, 'POST', '', { ...base, classGroupId, kind: 'CLASS', date: '2080-01-01', hours: 7 })
  assert.equal(demoClass.hours, 1)
  const demoPath = '/' + demoClass.id
  assert.equal((await send(demo.token, 'GET', demoPath)).canEdit, true)
  await send(demo.token, 'PUT', demoPath, { note: 'Trial' })
  await send(demo.token, 'PUT', demoPath, { hours: 7 }, 403)
  await send(demo.token, 'PUT', demoPath, { scope: 'following' }, 403)
  await send(demo.token, 'POST', demoPath + '/cancel', { scope: 'all' }, 403)
  await send(demo.token, 'PUT', demoPath + '/record', { content: 'Trial' }, 403)
  await send(demo.token, 'POST', demoPath + '/confirm', {}, 403)
  await send(demo.token, 'PUT', demoPath + '/check', times, 403)
  // 在预检返回后、排课事务开始前插入子记录，父课次版本不变。
  for (const method of ['PUT', 'POST'] as const) {
    const original = db.$transaction
    const hook = mock.fn(async (...args: any[]) => {
      await db.attendance.create({ data: { sessionId: demoClass.id, studentId, status: 'LEAVE' } })
      return Reflect.apply(original, db, args)
    })
    db.$transaction = hook as typeof original
    try {
      await send(demo.token, method, demoPath + (method === 'POST' ? '/cancel' : ''), { note: 'Blocked' }, 403)
    } finally { db.$transaction = original }
    assert.equal(hook.mock.callCount(), 1)
    assert.equal((await send(demo.token, 'GET', demoPath)).canEdit, false)
    await db.attendance.deleteMany({ where: { sessionId: demoClass.id } })
  }
  assert.equal((await row(demoClass.id)).note, 'Trial')
  await send(demo.token, 'POST', demoPath + '/cancel', {})
  RULES.readOnlyCanSchedule = false

  const profile = { name: student.name, campusId, email: 'learner@example.org' }
  const studentPath = `students/${studentId}`
  await request(token, 'PUT', studentPath, profile)
  const link = (type = 'student') => db.passwordReset.create({ data: { type, accountId: studentId, tokenHash: randomUUID(), expiresAt: new Date(Date.now() + 60000) } })
  const used = async (id: number) => (await db.passwordReset.findUniqueOrThrow({ where: { id } })).usedAt
  const mailLink = await link(), staffLink = await link('staff')
  await request(token, 'PUT', studentPath, profile)
  assert.equal(await used(mailLink.id), null)
  await request(token, 'PUT', studentPath, { ...profile, email: '' })
  assert.ok(await used(mailLink.id))
  const passwordLink = await link()
  await request(token, 'POST', studentPath + '/reset-portal-password')
  assert.ok(await used(passwordLink.id))
  assert.equal(await used(staffLink.id), null)
  const vipBody = { ...vip, date: '2094-05-01' }
  await db.student.update({ where: { id: student.id }, data: { deletedAt: new Date() } })
  await send(token, 'POST', '', vipBody, 404)
  await send(token, 'PUT', '/' + first.id, { date: vipBody.date }, 400)
  console.log(`PASS: schedule — ${checks} HTTP checks`)
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
