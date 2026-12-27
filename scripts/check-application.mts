/** 根目录：node --import tsx scripts/check-application.mts。仅用临时 SQLite、虚构用户和进程内请求。 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/)
const tmp = realpathSync(tmpdir())
const dir = mkdtempSync(join(tmp, 'xh-application-'))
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
const { ensurePresets } = await import('../server/src/modules/application/presets.ts')
const { cleanUnused } = await import('../server/src/modules/application/files.ts')
const { RULES } = await import('../server/src/dict.ts')
const app = await buildApp({ jobs: false })
let checks = 0
async function user(name: string, campusId: number, permissions: string[] = [], dataScope = 'CAMPUS') {
  const role = await db.role.create({ data: { name, dataScope, permissions: { create: permissions.map(code => ({ code })) } } })
  const u = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash) }
}
async function pupil(name: string, campusId: number, mainTeacherId?: number) {
  const s = await db.student.create({ data: { campusId, name, mainTeacherId, studentNo: name } })
  return { id: s.id, token: signToken(app, 'student', s.id, null) }
}
async function call(token: string, path: string, body?: object, status = 200, method: 'GET' | 'POST' | 'PUT' | 'DELETE' = body ? 'POST' : 'GET') {
  const res = await app.inject({ method, url: '/api/application/' + path, payload: body, headers: { authorization: 'Bearer ' + token } })
  assert.equal(res.statusCode, status, `${path}: ${res.statusCode} ${res.body.slice(0, 320)}`)
  checks++
  return res.json()
}
async function dashboard(token: string, key: string) {
  const r = await app.inject({ method: 'GET', url: '/api/service/dashboard', headers: { authorization: 'Bearer ' + token } })
  assert.equal(r.statusCode, 200)
  checks++
  return r.json().todos.find((item: {key: string}) => item.key === key)?.count ?? 0
}
async function upload(token: string, base: string, expected = 200) {
  const boundary = randomUUID()
  const res = await app.inject({
    method: 'POST', url: `/api/application/${base}/upload`,
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, authorization: 'Bearer ' + token },
    payload: `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="document.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF-1.4\r\n--${boundary}--\r\n`,
  })
  assert.equal(res.statusCode, expected, res.body)
  checks++
  return res.json()
}
async function download(token: string, url: string, status = 200) {
  const res = await app.inject({ method: 'GET', url, headers: { authorization: 'Bearer ' + token } })
  assert.equal(res.statusCode, status, res.body)
  if (status === 200) assert.match(res.body, /^%PDF/)
  checks++
}

try {
  await app.ready()
  await ensurePresets()
  assert.equal(await db.applicationType.count(), 8)
  assert.equal(await db.applicationType.count({ where: { active: true } }), 0)
  const { id: campus } = await db.campus.create({ data: { name: 'East', code: 'E' } })
  const { id: west } = await db.campus.create({ data: { name: 'West', code: 'W' } })
  const { token: admin } = await user('Manager', campus, ['application.manage'], 'ALL')
  const { token: office } = await user('Office', campus, ['application.review', 'application.manage'])
  const { token: other } = await user('Other', west, ['application.review'])
  const { token: stranger } = await user('Stranger', campus)
  const teacher = await user('Teacher', campus)
  const a = await pupil('A', campus, teacher.id)
  const b = await pupil('B', campus)
  const w = await pupil('W', west)
  const leave = (await call(admin, 'types')).items.find((t: any) => t.preset === 'LEAVE')
  const settings = 'types/' + leave.id
  await call(admin, settings, undefined, 400, 'DELETE')
  await call(office, settings, leave, 403, 'PUT')
  assert.deepEqual(await call(a.token, 'portal/types'), [])
  const config = { ...leave, campusId: campus, active: true, needFile: true }
  const enabled = await call(admin, settings, config, 200, 'PUT')
  await call(admin, settings, { ...leave, name: 'Stale' }, 409, 'PUT')
  assert.equal((await call(a.token, 'portal/types'))[0].updatedAt, enabled.updatedAt)
  assert.deepEqual(await call(w.token, 'portal/types'), [])
  const body = { typeId: leave.id, data: { start: '2027-01-01', end: '2027-02-01', reason: 'Family', extra: 'ignore' } }
  const submit = 'portal/requests'
  await call(w.token, submit, body, 404)
  await call(a.token, submit, body, 400)
  const attachment = await upload(a.token, 'portal')
  await download(a.token, attachment.url, 404)
  const draft = { ...body, files: [attachment] }
  await call(b.token, submit, draft, 400)
  await call(a.token, submit, { ...draft, data: { ...body.data, start: '2027-02-30' } }, 400)
  await call(a.token, submit, { ...draft, data: { ...body.data, reason: '' } }, 400)
  const { id } = await call(a.token, submit, draft)
  await call(a.token, submit, draft, 400)
  const path = `requests/${id}`
  const portal = 'portal/' + path
  await call(admin, settings, { ...config, updatedAt: enabled.updatedAt, name: 'Edited', fields: [], flow: 'ONE' }, 200, 'PUT')
  const detail = await call(a.token, portal)
  assert.equal(detail.step, 1)
  assert.equal(detail.name, leave.name)
  assert.equal(detail.data.extra, undefined)
  assert.equal(detail.files[0].ticket, undefined)
  assert.equal((await call(teacher.token, 'requests?pending=1')).todo, 1)
  assert.equal(await dashboard(teacher.token, 'reviewRequests'), 1)
  assert.equal(await dashboard(office, 'reviewRequests'), 0)
  assert.equal((await call(office, 'requests?pending=1')).todo, 0)
  await call(b.token, portal, undefined, 404)
  await call(stranger, path, undefined, 404)
  await call(other, path, undefined, 404)
  await call(admin, path, undefined, 404)
  for (const token of [a.token, office, teacher.token]) await download(token, attachment.url)
  for (const token of [b.token, other, stranger]) await download(token, attachment.url, 404)
  console.log('PASS: presets, campus scope, frozen fields and private upload ownership')

  const review = path + '/review'
  const first = { step: 1, version: 1, action: 'APPROVE' }
  const second = { ...first, step: 2 }
  await call(office, review, first, 403)
  await call(teacher.token, review, second, 409)
  const two = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url: '/api/application/' + review, payload: first,
    headers: { authorization: 'Bearer ' + teacher.token } })))
  assert.deepEqual(two.map(r => r.statusCode).sort(), [200, 409], two.map(r => r.body).join(' '))
  checks += 2
  await call(teacher.token, review, second, 403)
  assert.equal((await call(office, 'requests?pending=1')).todo, 1)
  assert.equal(await dashboard(office, 'reviewRequests'), 1)
  assert.equal(await dashboard(teacher.token, 'reviewRequests'), 0)
  await call(office, review, { ...second, action: 'RETURN' }, 400)
  await call(office, review, { ...second, action: 'RETURN', note: 'Update' })
  await db.student.update({ where: { id: a.id }, data: { mainTeacherId: null } })
  await call(a.token, portal + '/resubmit', { ...second, data: { ...body.data, reason: 'New' }, files: [await upload(a.token, 'portal')] })
  const updated = await call(teacher.token, path)
  assert.notEqual(updated.files[0].url, attachment.url)
  await download(teacher.token, attachment.url)
  await download(b.token, attachment.url, 404)
  assert.equal(updated.version, 2)
  assert.equal(updated.step, 1)
  assert.equal(updated.logs.at(-1).previous.data.reason, 'Family')
  assert.equal(updated.logs.at(-1).previous.files[0].url, attachment.url)
  assert.equal(updated.data.reason, 'New')
  await call(teacher.token, review, first, 409)
  await call(teacher.token, review, { ...first, version: 2 })
  await upload(office, path, 409)
  await call(office, review, { ...second, version: 2 })
  assert.equal(await dashboard(office, 'finishRequests'), 1)
  assert.equal(await dashboard(other, 'finishRequests'), 0)
  await upload(other, path, 404)
  const result = await upload(office, path)
  const complete = { ...second, version: 2, action: 'DONE', note: 'Handled', files: [result] }
  await call(teacher.token, review, complete, 403)
  await call(office, review, complete)
  assert.equal(await dashboard(office, 'finishRequests'), 0)
  assert.equal((await call(a.token, portal)).status, 'DONE')
  assert.equal((await db.student.findUniqueOrThrow({ where: { id: a.id } })).status, 'ENROLLED')
  assert.equal(await db.notification.count({ where: { studentId: a.id } }), 5)
  for (const token of [a.token, office, teacher.token]) await download(token, result.url)
  for (const token of [b.token, other, stranger]) await download(token, result.url, 404)
  console.log('PASS: concurrent decisions, return, immutable reviewer, resubmission history, completion and notifications')

  const typeBody = { name: 'Test', campusId: campus, flow: 'TWO', active: true, fields: [] }
  const custom = await call(office, 'types', typeBody)
  const secondId = (await call(b.token, submit, { typeId: custom.id })).id
  const bp = `requests/${secondId}`
  assert.equal((await call(office, bp)).step, 2)
  await call(office, 'types/' + custom.id, undefined, 400, 'DELETE')
  await call(b.token, 'portal/' + bp + '/cancel', second)
  await call(office, bp + '/review', second, 409)
  const thirdId = (await call(b.token, submit, { typeId: custom.id })).id
  const reject = `requests/${thirdId}/review`
  await call(office, reject, { ...second, action: 'REJECT' }, 400)
  await call(office, reject, { ...second, action: 'REJECT', note: 'No' })
  const one = await call(office, 'types', { ...typeBody, flow: 'ONE', fields: [
    { key: 'agreed', label: 'Agreed', type: 'boolean', required: true },
    { key: 'destination', label: 'Destination', type: 'select', options: ['A', 'B'], required: true },
  ] })
  await db.student.update({ where: { id: a.id }, data: { mainTeacherId: teacher.id } })
  await call(a.token, submit, { typeId: one.id, data: { agreed: false, destination: 'A' } }, 400)
  await call(a.token, submit, { typeId: one.id, data: { agreed: true, destination: 'C' } }, 400)
  const oneId = (await call(a.token, submit, { typeId: one.id, data: { agreed: true, destination: 'A' } })).id
  const onePath = 'requests/' + oneId
  await call(teacher.token, onePath, undefined, 404)
  assert.equal((await call(office, onePath)).step, 2)
  await call(office, onePath + '/review', { ...second, action: 'RETURN', note: 'More' })
  await call(a.token, 'portal/' + onePath + '/cancel', second)
  await call(a.token, 'portal/' + onePath + '/resubmit', { ...second, data: { agreed: true, destination: 'B' } }, 409)
  const current = (await call(a.token, 'portal/types')).find((t: any) => t.id === custom.id)
  await db.applicationType.update({ where: { id: custom.id }, data: { name: 'Changed', updatedAt: new Date(Date.parse(current.updatedAt) + 1000) } })
  await call(a.token, submit, { typeId: custom.id, updatedAt: current.updatedAt }, 409)
  const stuck = 'requests/' + (await call(a.token, submit, { typeId: custom.id })).id
  const returned = 'requests/' + (await call(a.token, submit, { typeId: custom.id })).id
  await call(teacher.token, returned + '/review', { ...first, action: 'RETURN', note: 'Supplement' })
  await db.user.update({ where: { id: teacher.id }, data: { status: 'LOCKED' } })
  await call(a.token, submit, { typeId: custom.id }, 400)
  assert.equal((await call(office, stuck)).canReassign, true)
  await call(office, stuck + '/reassign', first)
  const assigned = await call(office, stuck)
  assert.equal(assigned.canReview, true)
  assert.equal(assigned.logs.at(-1).action, 'REASSIGN')
  await call(office, stuck + '/review', { ...first, version: assigned.version })
  await call(a.token, 'portal/' + returned + '/resubmit', first, 400)
  await db.student.update({ where: { id: a.id }, data: { mainTeacherId: null } })
  await call(a.token, 'portal/' + returned + '/resubmit', first)
  const routed = await call(office, returned)
  assert.deepEqual([routed.step, routed.version, routed.canReview], [2, 2, true])
  assert.deepEqual(routed.logs.slice(-2).map((l: any) => l.action), ['RETURN', 'RESUBMIT'])
  await call(office, returned + '/review', { ...second, version: 2 })
  RULES.academicEnabled = true
  RULES.graduatePortal = true
  const { ensureCertificate } = await import('../server/src/modules/application/presets.ts')
  await ensureCertificate()
  const cert = (await call(admin, 'types')).items.find((t: any) => t.preset === 'CERTIFICATE')
  const certPath = 'types/' + cert.id
  await call(admin, certPath, { ...cert, fields: cert.fields.filter((f: any) => f.key !== 'lang') }, 400, 'PUT')
  await call(admin, certPath, { ...cert, active: true }, 200, 'PUT')
  const answers = { kind: 'ENROLLMENT', lang: 'ja', purpose: 'Test', copies: 1 }
  await call(a.token, submit, { typeId: cert.id, data: { ...answers, lang: 'invalid' } }, 400)
  const cid = (await call(a.token, submit, { typeId: cert.id, data: answers })).id
  const cp = 'requests/' + cid
  RULES.academicEnabled = false
  assert.equal((await call(office, cp)).canReview, false)
  await call(office, cp + '/review', second, 403)
  RULES.academicEnabled = true
  await db.application.update({ where: { id: cid }, data: { data: '{}', typeSnapshot: JSON.stringify({ ...cert, fields: [] }) } })
  await call(office, cp + '/review', second, 400)
  await db.application.update({ where: { id: cid }, data: { status: 'APPROVED' } })
  assert.equal((await call(office, cp)).canReturn, true)
  assert.equal((await call(office, cp)).awaitIssue, false)
  const issuer = await user('Issuer', campus, ['application.review', 'academic.grade'])
  const approved = (await call(issuer.token, 'requests?status=APPROVED')).items.find((r: any) => r.id === cid)
  assert.equal(approved.canIssue, false)
  assert.ok(!('data' in approved) && !('approverId' in approved))
  await call(office, cp + '/review', { ...second, action: 'RETURN', note: 'Correct' })
  await call(a.token, 'portal/' + cp + '/resubmit', { ...second, data: answers })
  await call(office, cp + '/review', { ...second, version: 2 })
  assert.equal((await call(issuer.token, cp)).canIssue, true)
  assert.equal((await call(office, cp)).canIssue, false)
  assert.equal((await call(office, cp)).awaitIssue, true)
  RULES.academicEnabled = false
  assert.equal((await call(office, cp)).awaitIssue, false)
  RULES.academicEnabled = true
  assert.equal((await call(issuer.token, 'requests?status=APPROVED')).items.find((r: any) => r.id === cid).canIssue, true)
  await call(office, stuck + '/review', { ...second, version: assigned.version, action: 'RETURN', note: 'More' })
  assert.equal((await call(a.token, 'portal/' + stuck)).canResubmit, true)
  await db.student.update({ where: { id: a.id }, data: { status: 'GRADUATED' } })
  const history = await call(a.token, 'portal/' + stuck)
  assert.equal(history.canCancel, false)
  assert.equal(history.canResubmit, false)
  await db.student.update({ where: { id: a.id }, data: { status: 'ENROLLED' } })
  RULES.academicEnabled = false
  const unused = await call(office, 'types', typeBody)
  await call(office, 'types/' + unused.id, undefined, 200, 'DELETE')
  await call(b.token, submit, { typeId: unused.id }, 404)
  const orphan = await upload(b.token, 'portal')
  await cleanUnused(Date.now() + 4 * 86400_000)
  assert.equal(await db.setting.count({ where: { key: orphan.ticket } }), 0)
  await download(a.token, attachment.url)
  RULES.portalModules = RULES.portalModules.filter(m => m !== 'applications')
  await download(a.token, result.url, 404)
  await call(a.token, portal, undefined, 403)
  console.log('PASS: direct office routing, cancellation, rejection, deletion, upload cleanup and portal switch')
  console.log(`${checks} HTTP checks passed`)
} finally {
  await app.close()
  await db.$disconnect()
  assert.equal(dirname(realpathSync(dir)), tmp)
  assert.match(basename(dir), /^xh-application-[a-zA-Z0-9]+$/)
  rmSync(dir, { recursive: true, force: true })
}
