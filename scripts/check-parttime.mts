/** 项目根目录：node --import tsx scripts/check-parttime.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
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
const { buildApp } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const { RULES } = await import('../server/src/dict.ts')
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
  assert.deepEqual(intervals(calculate([0, 31, 63].map(i => shift(plus(d, i), 60)), { ...p, workPermit: false }, d, plus(d, 63))).map(r => r.minutes), [120, 60])
  const manager = await staff('manager', campusId, ['residence.manage']), other = await staff('other', west.id, ['residence.manage']), reader = await staff('reader', campusId, ['residence.view'])
  const create = async (name: string) => db.student.create({ data: { name, studentNo: name, campusId, mainTeacherId: reader.id, residence: { create: { status: '留学', workPermit: true } } } })
  const a = await create('A'), b = await create('B'), portal = signToken(app, 'student', a.id, null), stranger = signToken(app, 'student', b.id, null)
  const root = 'parttime', path = root + '/students/' + a.id, me = root + '/portal'
  await app.ready()
  Object.assign(RULES, { workHoursEnabled: true, residenceEnabled: true, residencePortal: true, workHoursReport: true })
  const post = (url: string, data: object, code = 200, token = manager.token) => request(token, 'POST', url, data, code)
  const job = { startedOn: plus(today, -150), employer: 'A' }
  const j = await post(path + '/jobs', job), j2 = await post(path + '/jobs', { ...job, employer: 'B' })
  await request(other.token, 'GET', path, undefined, 404)
  await post(path + '/jobs', job, 403, reader.token)
  await post(me + '/shifts', { jobId: j.id, ...shift(today, 60) }, 404, stranger)
  await request(stranger, 'DELETE', me + '/jobs/' + j.id, undefined, 404)
  const enter = (delta: number, end: number, start = 0, jobId = j.id) => ({ jobId, ...shift(plus(today, delta), end, start) })
  const url = path + '/shifts'
  await post(url, enter(-3, 720))
  await post(url, enter(-2, 720, 0, j2.id))
  await post(url, enter(-1, 240))
  assert.equal(await db.partTimeAlert.count(), 0)
  const preview = await post(me + '/shifts', { ...enter(0, 120), preview: true }, 200, portal)
  assert.equal(preview.warnings[0].minutes, 1800)
  const [x, y] = await Promise.all([post(url, enter(0, 60)), post(url, enter(0, 120, 60, j2.id))])
  assert.equal(await db.partTimeAlert.count(), 1)
  const alert = await db.partTimeAlert.findFirstOrThrow()
  assert.equal(alert.minutes, 1800)
  assert.equal(await db.notification.count({ where: { userId: manager.id } }), 0)
  assert.equal(await db.notification.count({ where: { userId: reader.id } }), 1)
  const close = root + '/alerts/' + alert.id + '/close'
  await post(close, { record: ' ' }, 400)
  await post(close, { record: 'done' })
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
  await db.residenceInfo.update({ where: { studentId: b.id }, data: { workPermit: false } })
  const readerNotices = () => db.notification.count({ where: { userId: reader.id, title: '打工时间超过上限' } })
  const prior = await readerNotices()
  await post(bPath + '/shifts', { jobId: bj.id, ...shift(future, 300) })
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
  console.log('PASS parttime', checks, 'HTTP checks + calculation, concurrency, export and reminders')
} finally {
  await app.close(); await db.$disconnect(); unlinkSync(file); rmdirSync(join(dir, 'uploads')); rmdirSync(dir)
}
