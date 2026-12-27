/** 项目根目录：node --import tsx scripts/check-guardian.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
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
const dir = mkdtempSync(join(tmpdir(), 'xh-guardian-'))
const file = join(dir, 'test.db')
Object.assign(process.env, {
  DATA_DIR: dir, DATABASE_URL: 'file:' + file.replaceAll('\\', '/'), JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'no-web'), PRISMA_HIDE_UPDATE_MESSAGE: '1', TRUST_PROXY: '1',
})
const sql = execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'diff', '--from-empty', '--to-schema', 'prisma/schema', '--script'], {
  cwd: server, encoding: 'utf8', windowsHide: true,
})
const sqlite = new (require('better-sqlite3'))(file)
try { sqlite.exec(sql) } finally { sqlite.close() }
const { buildApp, trustedProxies } = await import('../server/src/app.ts')
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { signToken } = await import('../server/src/plugins/auth.ts')
const { RULES } = await import('../server/src/dict.ts')
const app = await buildApp({ jobs: false })
let checks = 0
async function request(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const res = await app.inject({ remoteAddress: (payload as any)?.token === 'invalid' ? '192.0.2.2' : '192.0.2.1', method, url: '/api/' + path, payload, headers: token ? { authorization: 'Bearer ' + token } : {} })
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
  for (const [config, expected] of [['', '192.0.2.1'], ['0', '192.0.2.1'], ['1', '192.0.2.2'], ['2', '198.51.100.3'], ['192.0.2.1, 192.0.2.2/32', '198.51.100.3'], ['10.0.0.0/8', '192.0.2.1']]) {
    const proxy = require('fastify')({ trustProxy: trustedProxies(config) })
    proxy.get('/', (req: any) => req.ip)
    const r = await proxy.inject({ url: '/', remoteAddress: '192.0.2.1', headers: { 'x-forwarded-for': '203.0.113.4, 198.51.100.3, 192.0.2.2' } })
    assert.equal(r.body, expected); await proxy.close()
  }
  const { id: campusId } = await db.campus.create({ data: { name: 'East', code: 'E', timezone: 'Asia/Shanghai' } })
  const west = await db.campus.create({ data: { name: 'West', code: 'W' } })

  const manager = await staff('Manager', campusId, ['student.all', 'student.edit', 'residence.manage', 'residence.view'])
  const other = await staff('West', west.id, ['student.all', 'student.edit', 'residence.manage'])
  const teacher = await staff('Teacher', campusId, ['teacher.students'])
  const contract = await staff('Contract', campusId, ['teacher.students'])
  const sales = await staff('Sales', campusId, ['student.view'])
  const a = await db.student.create({ data: { name: 'Alice', studentNo: 'E1', campusId, visaStatus: '留学', salesId: sales.id, mainTeacherId: teacher.id, contractTeacherId: contract.id, enrolledAt: new Date('2025-01-01') } })
  const b = await db.student.create({ data: { name: 'SECRET', studentNo: 'W2', campusId: west.id } })
  const portal = signToken(app, 'student', a.id, null)
  const path = 'guardian/' + a.id, pub = 'guardian-view', privacy = 'guardian/portal/privacy'
  const contact = { name: 'Parent', email: 'guardian@example.org', relation: 'MOTHER', language: 'ja', monthly: true, low: true, expiry: true }
  await request(manager.token, 'GET', path, undefined, 403)
  await request('', 'POST', pub, { token: 'invalid' }, 403)
  RULES.guardianEnabled = true
  RULES.loginMaxFailures = 20; RULES.loginIpMaxFailures = 30
  for (const u of [sales, teacher]) await request(u.token, 'GET', path, undefined, 403)
  await request(other.token, 'GET', path, undefined, 404)
  const { id } = await request(manager.token, 'POST', path, contact)
  const url = path + '/' + id
  await Promise.all([1, 2].map(i => request(manager.token, 'POST', path, { ...contact, email: `p${i}@example.org` })))
  await request(manager.token, 'POST', path, { ...contact, email: 'p3@example.org' }, 409)
  assert.equal((await db.student.findUniqueOrThrow({ where: { id: a.id } })).updatedAt.getTime(), a.updatedAt.getTime())
  await request(manager.token, 'POST', url + '/send', undefined, 400)
  const { saveSmtp } = await import('../server/src/lib/mail.ts')
  const smtp = { enabled: true, host: 'smtp.invalid', fromAddress: 'school@example.org', fromName: 'School', port: 465, user: '', secure: true, notifyByEmail: false, siteUrl: '' }
  await saveSmtp(smtp)
  assert.match((await request(manager.token, 'POST', url + '/send', undefined, 400)).message, /邮件（SMTP）设置/)
  assert.equal(await db.guardianLink.count(), 0)
  await saveSmtp({ ...smtp, siteUrl: 'https://school.example.org/' })
  const { deliver, canChoose, notifyGuardians } = await import('../server/src/modules/guardian/service.ts')
  const oldContact = (await request(manager.token, 'GET', path))[0]
  const disabledContact = await request(manager.token, 'PUT', url, { ...oldContact, email: 'changed@example.org', status: 'DISABLED' })
  await request(manager.token, 'PUT', url, { ...oldContact, language: 'en' }, 409)
  assert.equal((await request(manager.token, 'GET', path))[0].status, 'DISABLED')
  await request(manager.token, 'PUT', url, { ...contact, updatedAt: disabledContact.updatedAt })
  const sent: string[] = []
  const mail = async (to: string, subject: string, text: string) => { assert.equal(to, contact.email); sent.push(text); return true }
  const issue = async () => { await deliver(id, 'manual', new Date(), mail); return sent.at(-1)!.split('#t=')[1] }
  const view = (token: string, expected = 200) => request('', 'POST', pub, { token, studentId: b.id }, expected)
  const old = await issue(), token = await issue()
  assert.match(sent[0], /保護者向けレポート/)
  assert.match(sent[0], /https:\/\/school.example.org\/guardian\/view#t=/)
  assert.ok(token && !JSON.stringify(await db.guardianLink.findMany()).includes(token))
  assert.ok(!JSON.stringify(await request(manager.token, 'GET', path)).includes('tokenHash'))
  await view(old, 404)
  await db.assessment.create({ data: { campusId, name: 'Exam', kind: 'Trial', examDate: new Date('2026-09-30T15:00:00Z'), published: true, createdById: manager.id, subjects: '[]', scores: { create: [{ studentId: a.id, total: 77, comment: 'SECRET' }, { studentId: b.id, total: 99 }] } } })
  await db.learningReport.create({ data: { studentId: a.id, campusId, fromDate: new Date(), toDate: new Date(), langs: 'en,ja', comments: JSON.stringify({ summary: { en: 'English', ja: '日本語 /uploads/x' }, homework: { ja: 'SECRET' } }), data: JSON.stringify({ interviews: ['SECRET'], quiz: { items: ['SECRET'] } }), status: 'PUBLISHED', publishedAt: new Date(), createdById: manager.id } })
  await db.residenceInfo.create({ data: { studentId: a.id, status: '留学', note: 'SECRET', expiresAt: new Date('2030-01-01') } })
  RULES.residenceEnabled = true
  const result = await view(token)
  assert.equal(result.grades[0].date, '2026-10-01') // 东京业务日期，上海校区仍是前一天
  assert.equal(result.name, 'Alice'); assert.equal(result.grades[0].total, 77); assert.match(result.reports[0].summary, /日本語/)
  assert.equal(result.attendance.length, 3); assert.equal(result.expiresAt, '2030-01-01')
  assert.doesNotMatch(JSON.stringify(result), /SECRET|uploads|studentId|interviews|comment|note|tokenHash|cardLast4/)
  assert.equal((await db.guardianLink.findFirstOrThrow({ where: { revokedAt: null } })).viewCount, 1)
  assert.ok(!JSON.stringify(await db.operationLog.findMany()).includes(token))
  const failed: string[] = []
  const failMail = async (_to: string, _subject: string, text: string) => { failed.push(text.split('#t=')[1]!); return false }
  await assert.rejects(deliver(id, 'manual', new Date(), failMail), /邮件发送失败/)
  await view(failed[0]!, 404); await view(token)
  for (let i = 0; i < 6; i++) {
    const attempt = deliver(id, 'monthly', new Date('2026-10-01T01:00:00Z'), failMail)
    if (i < 3) await assert.rejects(attempt, /邮件发送失败/)
    else assert.equal(await attempt, false)
  }
  assert.equal(failed.length, 4); await view(token)
  RULES.residenceEnabled = false
  assert.ok(!('expiresAt' in await view(token)))
  RULES.residenceEnabled = true
  const settings = { attendance: true, grades: false, reports: true, residence: false }
  const priorPrivacy = await request(portal, 'GET', privacy)
  const savedPrivacy = await request(portal, 'PUT', privacy, { ...settings, updatedAt: priorPrivacy.updatedAt })
  await request(portal, 'PUT', privacy, { ...priorPrivacy.settings, attendance: false, updatedAt: priorPrivacy.updatedAt }, 409)
  assert.deepEqual(Object.keys(await view(token)).sort(), ['attendance', 'classes', 'language', 'name'])
  await request(portal, 'PUT', privacy, { ...settings, grades: true, attendance: false, updatedAt: savedPrivacy.updatedAt })
  assert.deepEqual(Object.keys(await view(token)).sort(), ['classes', 'grades', 'language', 'name'])
  assert.equal(await deliver(id, 'low', new Date(), mail), false)
  assert.equal(await deliver(id, 'expiry', new Date(), mail), false)
  const first = new Date('2026-11-30T16:00:00Z')
  assert.equal(await deliver(id, 'monthly', first, mail), true)
  assert.equal(await deliver(id, 'monthly', first, mail), false)
  assert.doesNotMatch(sent.at(-1)!.split('https://')[0], /出席|公開済みレポート数|77|SECRET/)
  await view(token, 404)
  await request(portal, 'PUT', privacy, { ...settings, grades: true })
  assert.equal(await deliver(id, 'monthly', new Date('2027-01-01T00:00Z'), mail), true)
  assert.match(sent.at(-1)!, /月間出席率: .*\n公開済みレポート数:/)
  assert.doesNotMatch(sent.at(-1)!.split('https://')[0], /77|SECRET|Exam/)
  await db.student.update({ where: { id: a.id }, data: { birthday: new Date('2019-01-01') } })
  await request(portal, 'PUT', privacy, settings, 403)
  assert.equal(canChoose(new Date('2008-12-01'), 'Asia/Shanghai', first), true)
  const time = await import('../server/src/lib/time.ts')
  const prior = time.DEFAULT_TZ
  time.setBusinessTimezone('Asia/Tokyo')
  const birthday = time.zonedDateTime('2009-01-02', '00:00')
  assert.equal(canChoose(birthday, 'Asia/Shanghai', new Date('2027-01-01T15:59Z')), false)
  assert.equal(canChoose(birthday, 'Asia/Shanghai', new Date('2027-01-01T16:00Z')), true)
  time.setBusinessTimezone(prior)
  RULES.guardianMinorCanOptOut = true
  await request(portal, 'PUT', privacy, settings)
  const minor = await issue()
  assert.ok(!('grades' in await view(minor)))
  RULES.guardianMinorCanOptOut = false
  assert.deepEqual((await request(portal, 'GET', privacy)).settings, { attendance: true, grades: true, reports: true, residence: true })
  assert.deepEqual(await view(minor), result)
  RULES.residenceEnabled = false
  assert.equal((await request(portal, 'GET', privacy)).settings.residence, false)
  assert.ok(!('expiresAt' in await view(minor)))
  RULES.residenceEnabled = true
  const originalExpiry = new Date('2030-01-01'), originalTick = new Date('2029-11-15T02:00Z')
  assert.equal(await deliver(id, 'expiry', originalTick, mail, originalExpiry), true)
  RULES.guardianMinorCanOptOut = true
  assert.equal(await deliver(id, 'expiry', originalTick, mail, originalExpiry), false)
  RULES.guardianMinorCanOptOut = false
  for (const kind of ['low', 'expiry'] as const) {
    const attempts: string[] = []
    const mock = async (to: string) => { attempts.push(to); return to !== contact.email || attempts.length > 3 }
    const at = new Date('2030-11-15T02:00Z'), renewed = new Date('2031-01-01')
    if (kind === 'expiry') {
      await db.residenceInfo.update({ where: { studentId: a.id }, data: { expiresAt: renewed } })
      await notifyGuardians(kind, originalTick, a.id, mock, originalExpiry)
      await notifyGuardians(kind, originalTick, a.id, mock, renewed)
      await notifyGuardians(kind, at, a.id, mock, new Date('2031-01-02'))
      assert.equal(attempts.length, 0)
      assert.equal(await db.guardianLink.count({ where: { month: 'expiry:2031-01-01' } }), 0)
    }
    assert.deepEqual(await notifyGuardians(kind, at, a.id, async to => { attempts.push(to); return to !== contact.email }, renewed), [id])
    for (const minutes of [30, 60]) await notifyGuardians(kind, new Date(+at + minutes * 60000), a.id, mock, renewed)
    assert.equal(attempts.length, 4)
    assert.equal(attempts.filter(to => to === contact.email).length, 2)
  }
  const expired = await issue()
  const invalid = await view('unknown', 404)
  await db.guardianLink.updateMany({ data: { expiresAt: new Date(0) } }); assert.deepEqual(await view(expired, 404), invalid)
  const revoked = await issue(); await request(manager.token, 'POST', url + '/revoke'); assert.deepEqual(await view(revoked, 404), invalid)
  const valid = await issue()
  async function proxied(path: string, payload: object, i: number, expected: number, ip = '198.51.100.7') {
    const r = await app.inject({ remoteAddress: '192.0.2.100', method: 'POST', url: '/api/' + path, payload, headers: { 'x-forwarded-for': `203.0.113.${i}, ${ip}` } })
    assert.equal(r.statusCode, expected, r.body); checks++
    return r.body
  }
  RULES.loginMaxFailures = 3; RULES.loginIpMaxFailures = 3
  for (let i = 1; i <= 4; i++) await proxied('auth/login', { staffNo: 'missing' + i, password: 'bad' }, i, i === 4 ? 429 : 401)
  assert.equal((await db.operationLog.findFirstOrThrow({ where: { action: 'login_failed' } })).ip, '198.51.100.7')
  await proxied('auth/login', { staffNo: 'different', password: 'bad' }, 5, 401, '198.51.100.8')
  for (let i = 1; i <= 30; i++) {
    await proxied(pub, { token: 'bad' }, i, 404)
    if (i === 29) await proxied(pub, { token: valid }, 99, 200)
  }
  assert.match(await proxied(pub, { token: 'bad' }, 31, 429), /链接验证失败次数过多/)
  await proxied(pub, { token: valid }, 32, 200, '198.51.100.8')
  const changed = await issue(); await request(manager.token, 'PUT', url, { ...contact, email: 'new@example.org' }); await view(changed, 404)
  await request(manager.token, 'PUT', url, contact)
  const disabled = await issue(); await request(manager.token, 'PUT', url, { ...contact, status: 'DISABLED' }); await request(manager.token, 'PUT', url, contact); await view(disabled, 404)
  const left = await issue(); await request(manager.token, 'POST', `students/${a.id}/status`, { status: 'LEFT' }); await request(manager.token, 'POST', `students/${a.id}/status`, { status: 'ENROLLED' }); await view(left, 404)
  const deleted = await issue(); await request(manager.token, 'DELETE', `students/${a.id}`); await request(manager.token, 'POST', `students/${a.id}/restore`); await view(deleted, 404)
  const removed = await issue(); await request(manager.token, 'DELETE', url); await view(removed, 404)
  console.log('PASS guardian', checks, 'HTTP checks + mail privacy and deduplication')
} finally {
  await app.close(); await db.$disconnect(); unlinkSync(file); rmdirSync(join(dir, 'uploads')); rmdirSync(dir)
}
