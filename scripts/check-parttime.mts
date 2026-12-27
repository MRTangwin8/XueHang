/** 项目根目录：node --import tsx scripts/check-parttime.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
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
const dir = mkdtempSync(join(tmpdir(), 'xh-parttime-'))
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
  const { calculate, plus, intervals, split, permit } = await import('../server/src/modules/parttime/service.ts')
  const { runParttime } = await import('../server/src/modules/parttime/jobs.ts')
  const { fmtZoned, dayjs } = await import('../server/src/lib/time.ts')
  const today = fmtZoned(new Date(), 'YYYY-MM-DD', 'Asia/Shanghai'), month = today.slice(0, 7)
  const shift = (date: string, endMin: number, startMin = 0) => ({ date, startMin, endMin, breakMinutes: 0, breakNext: 0 })
  const d = '2027-01-02', p = { today: d, weekly: 1680, daily: 480, status: '留学', workPermit: true, changes: [], vacations: [] }
  assert.deepEqual(split({ ...shift(d, 1560, 1320), breakMinutes: 15, breakNext: 30 }), [105, 90])
  const week = [shift('2026-12-27', 720), shift('2026-12-31', 720), shift(d, 240)]
  assert.equal(calculate(week, p, d, d)[0].flags.length, 0)
  week.push(shift(d, 245, 240))
  assert.equal(calculate(week, p, d, d)[0].flags[0].kind, 'WEEK')
  const vacation = { ...p, vacations: [{ fromOn: d, toOn: plus(d, 8) }] }
  assert.equal(calculate(week, vacation, d, d)[0].flags[0].kind, 'CHECK')
  assert.equal(calculate(week, { ...vacation, status: '家族滞在' }, d, d)[0].flags[0].kind, 'WEEK')
  assert.deepEqual(calculate(week, { ...p, status: '永住者', workPermit: false }, d, d)[0].flags, [])
  const days = calculate(Array.from({ length: 7 }, (_, i) => shift(plus(d, i), i === 1 ? 485 : 480)), vacation, d, plus(d, 6))
  assert.equal(days[0].flags.length, 0)
  assert.equal(days[1].flags[0].kind, 'DAY')
  assert.equal(days[6].flags[0].kind, 'CHECK')
  const leave = { ...p, changes: [{ type: 'LEAVE', effectiveOn: d, endOn: null }, { type: 'RETURN', effectiveOn: plus(d, 1), endOn: null }] }
  for (const policy of [leave, { ...p, permitAt: plus(d, 1) }, { ...p, expires: plus(d, -1) }, { ...p, suspended: true }, { ...p, left: plus(d, -1) }]) assert.equal(calculate([shift(d, 5)], policy, d, d)[0].flags[0].kind, 'PERMIT')
  assert.equal(permit(leave, plus(d, 1)), 'VALID')
  const night = { ...shift(d, 1560, 1320), breakMinutes: 15, breakNext: 30 }
  const permits = (policy: typeof p & { expires?: string; permitAt?: string }) =>
    calculate([night], policy, d, plus(d, 1)).map(day => day.flags.filter(f => f.kind === 'PERMIT').map(f => f.minutes))
  assert.deepEqual(permits({ ...p, expires: d }), [[], [90]])
  assert.deepEqual(permits({ ...p, permitAt: plus(d, 1) }), [[105], []])
  assert.deepEqual(permits({ ...p, workPermit: false }), [[105], [90]])
  assert.deepEqual(intervals(calculate([0, 31, 63].map(i => shift(plus(d, i), 60)), { ...p, workPermit: false }, d, plus(d, 63))).map(r => r.minutes), [120, 60])
  const manager = await staff('manager', campusId, ['residence.manage']), other = await staff('other', west.id, ['residence.manage']), reader = await staff('reader', campusId, ['residence.view'])
  const create = async (name: string) => db.student.create({ data: { name, studentNo: name, campusId, mainTeacherId: reader.id, residence: { create: { status: '留学', workPermit: true } } } })
  const a = await create('A'), b = await create('B'), portal = signToken(app, 'student', a.id, null), stranger = signToken(app, 'student', b.id, null)
  const root = 'parttime', path = root + '/students/' + a.id, me = root + '/portal'
  await app.ready()
  Object.assign(RULES, { workHoursEnabled: true, residenceEnabled: true, residencePortal: true, workHoursReport: true })
  const post = (url: string, data: object, code = 200, token = manager.token) => request(token, 'POST', url, data, code)
  const job = { startedOn: plus(today, -150), employer: 'A' }
  await post(path + '/jobs', { ...job, content: '字'.repeat(192) }, 400)
  await post(path + '/jobs', { ...job, workplace: '字'.repeat(192) }, 400)
  const j = await post(path + '/jobs', job), j2 = await post(path + '/jobs', { ...job, employer: 'B' })
  await request(other.token, 'GET', path, undefined, 404)
  await post(path + '/jobs', job, 403, reader.token)
  await post(me + '/shifts', { jobId: j.id, ...shift(today, 60) }, 404, stranger)
  await request(stranger, 'DELETE', me + '/jobs/' + j.id, undefined, 404)
  const enter = (delta: number, end: number, start = 0, jobId = j.id) => ({ jobId, ...shift(plus(today, delta), end, start) })
  const url = path + '/shifts'
  const early = await post(url, enter(-3, 720))
  await post(url, enter(-2, 720, 0, j2.id))
  await post(url, enter(-1, 240))
  assert.equal(await db.partTimeAlert.count(), 0)
  const preview = await post(me + '/shifts', { ...enter(0, 120), preview: true }, 200, portal)
  assert.equal(preview.warnings[0].minutes, 1800)
  const [x, y] = await Promise.all([post(url, enter(0, 60)), post(url, enter(0, 120, 60, j2.id))])
  assert.equal(await db.partTimeAlert.count(), 1)
  const alert = await db.partTimeAlert.findFirstOrThrow()
  assert.equal(alert.minutes, 1800)
  const flagged = (await request(manager.token, 'GET', root + '?filter=over&month=' + month)).items.find((r: any) => r.id === a.id)
  assert.equal(flagged.latestAlert.id, alert.id)
  assert.equal(flagged.latestAlert.peakOn, today)
  assert.deepEqual(flagged.kinds, ['WEEK'])
  assert.equal(await db.notification.count({ where: { userId: manager.id } }), 0)
  assert.equal(await db.notification.count({ where: { userId: reader.id } }), 1)
  const close = root + '/alerts/' + alert.id + '/close'
  await post(close, { record: ' ' }, 400)
  assert.equal(flagged.latestAlert.minutes, 1800)
  assert.equal(flagged.latestAlert.updatedAt, alert.updatedAt.toISOString())
  const extra = await post(me + '/shifts', enter(0, 240, 120), 200, portal)
  await post(close, { record: 'legacy' }, 409)
  await post(close, { record: 'stale', updatedAt: flagged.latestAlert.updatedAt }, 409)
  await request(portal, 'DELETE', me + '/shifts/' + extra.id)
  const reviewed = (await request(manager.token, 'GET', path)).alerts[0]
  await request(manager.token, 'PUT', path + '/jobs/' + j.id, { ...j, phone: '123' })
  await post(close, { record: 'done', updatedAt: reviewed.updatedAt })
  await request(portal, 'DELETE', me + '/shifts/' + early.id, undefined, 403)
  await request(portal, 'PUT', me + '/shifts/' + early.id, enter(-3, 600), 403)
  await request(portal, 'DELETE', me + '/jobs/' + j.id, undefined, 403)
  await post(close, { record: 'done' }, 409)
  await request(portal, 'DELETE', me + '/shifts/' + x.id, undefined, 403)
  await request(portal, 'PUT', me + '/shifts/' + y.id, enter(6, 60), 403)
  await post(url, enter(0, 60), 400)
  const worse = await post(url, enter(0, 125, 120))
  assert.equal(await db.partTimeAlert.count({ where: { status: 'OPEN' } }), 1)
  for (const r of [worse, x, y]) await request(manager.token, 'DELETE', url + '/' + r.id)
  assert.equal((await db.partTimeAlert.findFirstOrThrow({ orderBy: { id: 'desc' } })).record, '更正记录后不再超时')
  const batch = { ...enter(8, 1500, 1380), fromOn: plus(today, 8), toOn: plus(today, 9), weekdays: [1, 2, 3, 4, 5, 6, 7] }
  assert.equal((await post(url + '/batch', batch)).added, 2)
  assert.equal((await post(url + '/batch', batch)).skipped, 2)
  await post(url, enter(9, 30, 0, j2.id), 400)
  await post(url, enter(61, 30), 400)
  const v = { campusId, name: 'winter', fromOn: today, toOn: plus(today, 7) }
  await post(root + '/vacations', v, 403, other.token)
  const vac = await post(root + '/vacations', v)
  await post(root + '/vacations', v, 400)
  await request(manager.token, 'DELETE', root + '/vacations/' + vac.id)
  const unreported = () => request(reader.token, 'GET', root + '?filter=unreported&month=' + month)
  assert.equal((await unreported()).total, 2)
  await post(me + '/report', { month, worked: false }, 200, stranger)
  assert.equal((await unreported()).total, 1)
  const now = dayjs.utc(month + '-02T05:00:00Z').toDate()
  await runParttime(now); await runParttime(now)
  assert.equal(await db.notification.count({ where: { studentId: a.id, title: '请确认上个月的打工情况' } }), 1)
  assert.equal(await db.partTimeReport.count({ where: { studentId: a.id } }), 0)
  assert.equal((await request(portal, 'GET', me + '/me')).used, 1680)
  const future = plus(today, 12), bPath = root + '/students/' + b.id
  const bj = await post(bPath + '/jobs', job)
  await db.residenceInfo.update({ where: { studentId: b.id }, data: { expiresAt: new Date(future + 'T04:00:00Z') } })
  const overnight = await post(bPath + '/shifts', { jobId: bj.id, ...night, date: future, preview: true })
  assert.deepEqual(overnight.warnings, [{ date: plus(future, 1), kind: 'PERMIT', minutes: 90 }])
  await db.residenceInfo.update({ where: { studentId: b.id }, data: { expiresAt: null } })
  await db.residenceInfo.update({ where: { studentId: b.id }, data: { workPermit: false } })
  const readerNotices = () => db.notification.count({ where: { userId: reader.id, title: '打工时间超过上限' } })
  const prior = await readerNotices()
  await post(bPath + '/shifts', { jobId: bj.id, ...shift(future, 300) })
  const permitOnly = (await request(manager.token, 'GET', root + '?filter=over&month=' + future.slice(0, 7))).items.find((r: any) => r.id === b.id)
  assert.deepEqual(permitOnly.kinds, ['PERMIT'])
  assert.equal(permitOnly.latestAlert.fromOn, future)
  assert.equal(await readerNotices(), prior)
  assert.equal(await db.notification.count({ where: { studentId: b.id, title: '打工时间超过上限' } }), 1)
  const onDay = new Date(future + 'T04:00:00Z')
  await runParttime(onDay); await runParttime(onDay)
  assert.equal(await readerNotices(), prior + 1)
  await db.residenceInfo.update({ where: { studentId: b.id }, data: { workPermit: true, updatedAt: new Date(+onDay + 100) } })
  await runParttime(new Date(+onDay + 3600000))
  assert.equal(await db.partTimeAlert.count({ where: { studentId: b.id, status: 'OPEN' } }), 0)
  await post(me + '/report', { month: plus(today, -1).slice(0, 7), worked: false }, 400, portal)
  await post(me + '/shifts', enter(-61, 30), 403, portal)
  await post(url, { ...enter(14, 1500, 1380), breakNext: 65 }, 400)
  await post(url, { ...enter(14, 1500, 1380), breakMinutes: 65 }, 400)
  await request(reader.token, 'GET', root + '/export', undefined, 403)
  assert.equal((await request(other.token, 'GET', root + '/alerts')).total, 0)
  const fileRes = await app.inject({ method: 'GET', url: '/api/parttime/export', headers: { authorization: 'Bearer ' + manager.token } })
  assert.equal(fileRes.rawPayload.subarray(0, 2).toString(), 'PK')
  for (const key of ['residencePortal', 'workHoursEnabled', 'residenceEnabled'] as const) {
    RULES[key] = false
    await request(portal, 'GET', me + '/me', undefined, 403)
    if (key !== 'residencePortal') await request(manager.token, 'GET', path, undefined, 403)
    RULES[key] = true
  }
  const c = await create('C'), cp = root + '/students/' + c.id, ct = signToken(app, 'student', c.id, null)
  const cj = await post(cp + '/jobs', { ...job, content: '字'.repeat(191) })
  const jobPath = cp + '/jobs/' + cj.id
  const renamed = await request(manager.token, 'PUT', jobPath, { ...cj, employer: 'New' })
  await request(ct, 'PUT', me + '/jobs/' + cj.id, { ...cj, phone: '123' }, 409)
  await request(manager.token, 'PUT', jobPath, { ...renamed, phone: '456' })
  const add = (delta: number) => post(me + '/shifts', { jobId: cj.id, ...shift(plus(today, delta), 360) }, 200, ct)
  const open = () => db.partTimeAlert.count({ where: { studentId: c.id, status: 'OPEN' } })
  for (let i = -4; i < 0; i++) await add(i)
  const fifth = await add(0)
  const shiftPath = me + '/shifts/' + fifth.id
  await request(ct, 'PUT', shiftPath, { ...fifth, preview: true })
  const corrected = await request(manager.token, 'PUT', cp + '/shifts/' + fifth.id, { ...fifth, endMin: 420 })
  await request(ct, 'PUT', shiftPath, fifth, 409)
  await request(ct, 'PUT', shiftPath, { ...corrected, endMin: 360 })
  assert.equal(await open(), 1)
  await request(ct, 'DELETE', me + '/shifts/' + fifth.id)
  assert.equal(await open(), 0)
  assert.equal((await request(manager.token, 'GET', cp)).alerts[0].status, 'CLOSED')
  const again = await add(0)
  assert.equal(await open(), 1)
  await request(ct, 'DELETE', me + '/shifts/' + again.id)
  await runParttime(new Date())
  RULES.workHoursWeekly = 20
  await runParttime(new Date())
  assert.equal(+(await db.student.findUniqueOrThrow({ where: { id: c.id } })).updatedAt, +c.updatedAt)
  assert.equal(await open(), 1)
  const boundary = plus(month + '-01', -1)
  await db.partTimeShift.create({ data: { studentId: c.id, jobId: cj.id, ...night, date: boundary } })
  const detail = await request(ct, 'GET', me + '/me?month=' + month)
  assert.equal(detail.shifts.find((s: any) => s.date === boundary).monthMinutes, 90)
  // CHECK 最早贡献日只在午夜后有工时；另一班次的午夜后全是休息，不应被保护。
  const isolated = await create('N'), nt = signToken(app, 'student', isolated.id, null)
  const firstDay = plus(today, -7)
  const nj = await post(me + '/jobs', job, 200, nt)
  const work = await post(me + '/shifts', { jobId: nj.id, ...night, date: firstDay }, 200, nt)
  await db.partTimeAlert.create({ data: { studentId: isolated.id, kind: 'CHECK', fromOn: today, toOn: today, peakOn: today,
    minutes: 1800, status: 'CLOSED', handledById: manager.id, handledAt: new Date() } })
  await request(nt, 'DELETE', me + '/jobs/' + nj.id, undefined, 403)
  await request(nt, 'DELETE', me + '/shifts/' + work.id, undefined, 403)
  await request(manager.token, 'DELETE', root + '/students/' + isolated.id + '/shifts/' + work.id)
  const rest = await post(me + '/shifts', { jobId: nj.id, ...night, date: firstDay, breakNext: 120 }, 200, nt)
  await request(nt, 'DELETE', me + '/shifts/' + rest.id)
  const off = plus(today, -5)
  await post(root + '/vacations', { campusId, name: 'Break', fromOn: off, toOn: off })
  const vacationShift = { jobId: nj.id, ...night, date: off, breakNext: 120 }
  await post(me + '/shifts', vacationShift, 403, nt) // CHECK 包含休业日
  await db.partTimeAlert.updateMany({ where: { studentId: isolated.id, kind: 'CHECK' }, data: { kind: 'WEEK' } })
  await post(me + '/shifts', { ...vacationShift, breakNext: 0 }, 403, nt)
  const allowed = await post(me + '/shifts', vacationShift, 200, nt)
  await request(nt, 'DELETE', me + '/shifts/' + allowed.id)
  console.log('PASS parttime', checks, 'HTTP checks + calculation, concurrency, export and reminders')
} finally {
  mock.timers.reset()
  await app.close(); await db.$disconnect(); unlinkSync(file); rmdirSync(join(dir, 'uploads')); rmdirSync(dir)
}
