/** 项目根目录：node --import tsx scripts/check-access.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
// 禁止启动 esbuild 子进程的环境可用 Node 24：node --experimental-transform-types scripts/check-access.mts
if (process.execArgv.includes('--experimental-transform-types')) {
  registerHooks({ resolve(specifier, context, next) {
    try { return next(specifier, context) } catch (err) {
      if (!specifier.startsWith('.') && !specifier.startsWith('dayjs/')) throw err
      for (const ext of ['.ts', '/index.ts', '.js']) {
        try { return next(specifier + ext, context) } catch { /* 继续查找 */ }
      }
      throw err
    }
  } })
}
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-access-'))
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
        cols.push(`"${key}" ${sqlType}` + (line.includes('@id') ? (line.includes('autoincrement()') ? ' PRIMARY KEY AUTOINCREMENT' : ' PRIMARY KEY') : '') + (line.includes('@unique')?' UNIQUE':'') +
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
async function request(token: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, payload?: object, expected = 200) {
  const res = await app.inject({ method, url: '/api/' + path, payload, headers: token ? { authorization: 'Bearer ' + token } : {} })
  assert.equal(res.statusCode, expected, `${method} ${path}: ${res.statusCode} ${res.body.slice(0, 350)}`)
  checks++
  return res.json()
}

try {
  const campus = async (code: string) => (await db.campus.create({ data: { name: code, code } })).id
  const east = await campus('E'), west = await campus('W'), north = await campus('N')
  const role = (name: string, dataScope: string, ...codes: string[]) => db.role.create({
    data: { name, dataScope, permissions: { create: codes.map(code => ({ code })) } },
  })
  const ops = await role('Ops', 'CAMPUS', 'system.user', 'system.role', 'system.log', 'room.manage',
    'schedule.edit', 'class.manage', 'attendance.manage', 'vip.manage', 'quiz.manage')
  const wide = await role('Wide', 'ALL')
  const mail = await role('Mail', 'SELF', 'system.mail')
  const star = await role('Root', 'SELF', '*')
  const teacher = await role('Teacher', 'SELF', 'schedule.own', 'attendance.manage')
  async function user(name: string, campusId: number | null, roleId: number, extra: number[] = []) {
    const u = await db.user.create({ data: { name, staffNo: name, campusId, passwordHash: randomUUID(),
      roles: { create: { roleId } }, manageCampuses: { create: extra.map(campusId => ({ campusId })) } } })
    return { id: u.id, token: signToken(app, 'staff', u.id, u.passwordHash), name, staffNo: name }
  }
  const me = await user('Operator', east, ops.id, [north])
  const local = await user('Local', north, teacher.id)
  const remote = await user('Remote', west, teacher.id)
  const none = await user('None', null, teacher.id)
  const root = await user('Root', east, star.id)
  const all = await user('All', east, (await role('All', 'ALL', 'system.user', 'system.log')).id)
  const call = (method: Parameters<typeof request>[1], path: string, body?: object, status = 200) =>
    request(me.token, method, path, body, status)
  const users = 'system/users', roles = 'system/roles'
  const password = 'Access123!'
  const form = { name: 'New', staffNo: 'New', campusId: east, password, roleIds: [teacher.id] }
  const account = (id: number) => `${users}/${id}`
  const mine = { ...form, staffNo: me.staffNo, roleIds: [ops.id], manageCampusIds: [north] }
  assert.equal((await call('GET', account(me.id))).accessLocked, true)
  assert.equal((await request(root.token, 'GET', account(root.id))).accessLocked, false)
  assert.equal((await call('GET', users + '?campusId=' + west)).total, 0)
  assert.deepEqual((await call('GET', users)).items.map((u: any) => u.id), [me.id, local.id, root.id, all.id])
  for (const patch of [{ campusId: north }, { manageCampusIds: [] }, { roleIds: [teacher.id] }]) {
    await call('PUT', account(me.id), { ...mine, ...patch }, 403)
  }
  assert.equal((await call('PUT', account(me.id), { ...mine, name: 'Renamed' })).name, 'Renamed')
  const profile = await call('PUT', account(me.id), { staffNo: me.staffNo, name: 'Profile only' })
  assert.deepEqual(profile.roleIds, [ops.id])
  assert.deepEqual(profile.manageCampusIds, [north])
  for (const campusId of [west, null]) {
    await call('POST', users, { ...form, campusId }, 403)
    await call('PUT', account(local.id), { ...form, campusId }, 403)
  }
  await call('POST', users, { ...form, manageCampusIds: [west] }, 403)
  const created = await call('POST', users, form)
  await call('PUT', account(created.id), { ...form, campusId: north })
  await request(all.token, 'GET', account(none.id))
  await request(all.token, 'PUT', account(none.id), { ...form, campusId: null, staffNo: none.name })
  const options = await call('GET', roles)
  const option = (id: number) => options.find((r: any) => r.id === id)
  assert.equal(option(ops.id).canEdit, false)
  assert.equal(option(teacher.id).canAssign, true)
  await call('PUT', `${roles}/${ops.id}`, { name: ops.name }, 403)
  await call('DELETE', `${roles}/${ops.id}`, undefined, 403)
  const simple = { name: 'Business', dataScope: 'SELF', permissions: ['schedule.own'] }
  const editable = await call('POST', roles, simple)
  for (const r of [wide, mail, star]) {
    assert.equal(option(r.id).canAssign, false)
    assert.equal(option(r.id).canEdit, false)
    const elevated = { ...simple, dataScope: r.dataScope, permissions: option(r.id).permissions }
    await call('POST', roles, { ...elevated, name: 'Blocked' }, 403)
    await call('PUT', `${roles}/${editable.id}`, elevated, 403)
    await call('PUT', `${roles}/${r.id}`, { ...simple, name: r.name }, 403)
    await call('DELETE', `${roles}/${r.id}`, undefined, 403)
    await call('POST', users, { ...form, staffNo: 'Blocked', roleIds: [r.id] }, 403)
    await call('PUT', account(local.id), { ...form, roleIds: [r.id] }, 403)
  }
  await call('DELETE', `${roles}/${editable.id}`)
  const elevated = [await user('Wide', east, wide.id), await user('Mail', east, mail.id), await user('Star', east, star.id)]
  for (const u of [remote, none, ...elevated]) {
    const path = account(u.id)
    if (u === remote || u === none) await call('GET', path, undefined, 403)
    else assert.equal((await call('GET', path)).canManage, false)
    await call('PUT', path, { ...form, staffNo: u.name }, 403)
    await call('POST', path + '/reset-password', { password }, 403)
    await call('POST', path + '/lock', {}, 403)
    await call('DELETE', path, undefined, 403)
    await db.user.update({ where: { id: u.id }, data: { status: 'LOCKED' } })
    await call('POST', path + '/unlock', {}, 403)
    await db.user.update({ where: { id: u.id }, data: { deletedAt: new Date() } })
    await call('POST', path + '/restore', {}, 403)
  }
  assert.equal((await call('GET', users + '?deleted=1')).total, elevated.length)
  await request(root.token, 'POST', account(remote.id) + '/restore', {})
  for (const [action, userId] of [['outside', remote.id], ['inside', local.id], ['orphan', null], ['unassigned', none.id]] as const) {
    await db.operationLog.create({ data: { action, entity: action, userId } })
  }
  assert.equal((await call('GET', 'system/logs?userId=' + remote.id)).total, 0)
  assert.equal((await request(all.token, 'GET', 'system/logs?entity=orphan')).total, 1)
  const facets = await call('GET', 'system/logs/facets')
  assert.deepEqual(facets.operators.map((u: any) => u.id), [me.id, local.id, root.id, all.id])
  for (const values of [facets.actions, facets.entities]) {
    assert.ok(values.includes('inside'))
    for (const value of ['outside', 'orphan', 'unassigned']) assert.ok(!values.includes(value))
  }
  const rooms = 'schedule/rooms'
  const room = await call('POST', rooms, { name: 'A', campusId: east })
  const far = await db.room.create({ data: { name: 'B', campusId: west } })
  assert.equal((await call('GET', rooms)).length, 2)
  await call('POST', rooms, { name: 'C', campusId: west }, 403)
  await call('PUT', `${rooms}/${room.id}`, { campusId: west }, 403)
  await call('PUT', `${rooms}/${far.id}`, { campusId: east }, 403)
  await call('DELETE', `${rooms}/${far.id}`, undefined, 403)
  await db.room.update({ where: { id: far.id }, data: { active: false } })
  await call('POST', `${rooms}/${far.id}/restore`, {}, 403)
  const learner = (studentNo: string, campusId: number, name: string) => db.student.create({
    data: { studentNo, name, campusId, phone: '1234567' },
  })
  const away = await learner('A1', west, 'Away')
  const here = await learner('B1', north, 'Here')
  const same = await learner('B2', east, 'Same')
  await learner('A2', west, 'Same')
  const classes = 'schedule/classes'
  const group = { name: 'Group', campusId: east, teacherId: local.id }
  await call('POST', classes, { ...group, studentIds: [away.id] }, 400)
  const c = await call('POST', classes, group)
  const roster = `service/attendance/classes/${c.id}/students`
  assert.equal((await call('POST', `${classes}/${c.id}/students`, { studentIds: [away.id, here.id] })).added, 1)
  const result = await request(local.token, 'POST', roster, { studentIds: [away.id], importText: 'A1\nAway\nMissing' })
  assert.equal(result.added, 0)
  assert.deepEqual(result.matched, [])
  assert.equal(result.unmatched.length, 3)
  assert.equal(new Set(result.unmatched.map((x: any) => x.reason)).size, 1)
  assert.equal((await call('POST', roster, { importText: 'Same' })).matched[0].studentId, same.id)
  assert.equal(await db.classGroupStudent.count({ where: { studentId: away.id } }), 0)
  assert.equal((await request(local.token, 'GET', roster)).items[0].phone, null)
  assert.equal((await call('GET', roster)).items[0].phone, here.phone)
  const pkg = { name: 'Package', totalHours: 8, teacherIds: [local.id], studentId: away.id }
  await call('POST', 'schedule/vip', pkg, 403)
  const vip = await request(root.token, 'POST', 'schedule/vip', pkg)
  assert.deepEqual(await call('GET', 'schedule/vip/options?ids=' + vip.id), [])
  const slot = { campusId: east, roomId: room.id, teacherId: me.id, date: '2099-05-01', startTime: '10:00', endTime: '11:00' }
  await call('POST', 'schedule/sessions', { ...slot, kind: 'VIP', vipPackageId: vip.id }, 403)
  const other = await db.classGroup.create({ data: { name: 'Remote', campusId: west } })
  await call('POST', 'schedule/sessions', { ...slot, kind: 'CLASS', classGroupId: other.id }, 403)
  const own = await call('POST', 'schedule/vip', { ...pkg, studentId: here.id })
  await call('PUT', `schedule/vip/${own.id}`, { teacherIds: [me.id] })
  // 测验只能指派给范围内的班课和学员；别人已经指派过的保留
  const paper = await db.paper.create({ data: { title: 'Quiz', campusId: east, createdById: me.id, targets: { create: { studentId: away.id } } } })
  const targets = `quiz/papers/${paper.id}/targets`
  await call('PUT', targets, { studentIds: [away.id, here.id], classGroupIds: [c.id] })
  await call('PUT', targets, { studentIds: [here.id], classGroupIds: [other.id] }, 400)
  await call('PUT', targets, { studentIds: [here.id] })
  await call('PUT', targets, { studentIds: [away.id] }, 400)
  await call('PUT', targets, { assignAll: true })
  await call('PUT', `quiz/papers/${paper.id}`, { title: 'Quiz', campusId: null }, 400)
  const open = await db.paper.create({ data: { title: 'Open', createdById: me.id } })
  await call('PUT', `quiz/papers/${open.id}/targets`, { assignAll: true }, 400)
  await request(root.token, 'PUT', `quiz/papers/${open.id}/targets`, { assignAll: true })
  await call('PUT', `quiz/papers/${open.id}/targets`, { assignAll: true })
  // 主校区在范围内、但还管理其他校区的账号，不能被接管
  const multi = await user('Multi', east, teacher.id, [west])
  assert.equal((await call('GET', users)).items.find((u: any) => u.id === multi.id).canManage, false)
  await call('POST', account(multi.id) + '/reset-password', { password }, 403)
  await call('POST', account(multi.id) + '/lock', {}, 403)
  // local 同时任教外校区 VIP，移除这项授权后才可重置。
  await call('POST', account(local.id) + '/reset-password', { password }, 403)
  await request(root.token, 'PUT', `schedule/vip/${vip.id}`, { teacherIds: [remote.id] })
  await call('POST', account(local.id) + '/reset-password', { password })
  // 薪资审核范围不能超出自己的校区，也不能改自己的
  const scope = (id: number) => 'service/wage/review-scopes/' + id
  await call('PUT', scope(me.id), { mode: 'CAMPUS' }, 403)
  await call('DELETE', scope(me.id), undefined, 403)
  await call('PUT', scope(multi.id), { mode: 'CAMPUS' }, 403)
  await call('PUT', scope(local.id), { mode: 'ALL' }, 403)
  await call('PUT', scope(local.id), { mode: 'CUSTOM', campusIds: [west] }, 403)
  await call('PUT', scope(local.id), { mode: 'CUSTOM', userIds: [remote.id] }, 403)
  await call('PUT', scope(local.id), { mode: 'CUSTOM', campusIds: [north], userIds: [me.id] })
  await request(root.token, 'PUT', scope(local.id), { mode: 'CUSTOM', campusIds: [west] })
  await call('PUT', scope(local.id), { mode: 'CUSTOM', campusIds: [west, north] }, 403)
  const reviewer = await user('Payroll', east, (await role('Payroll', 'CAMPUS', 'wage.review')).id)
  const payroll = account(reviewer.id)
  for (const config of [{ mode: 'ALL' }, { mode: 'CUSTOM', campusIds: [west] }, { mode: 'CUSTOM', userIds: [remote.id] }, { mode: 'CUSTOM', userIds: [none.id] }]) {
    await request(root.token, 'PUT', scope(reviewer.id), config)
    const detail = await call('GET', payroll)
    assert.equal(detail.canManage, false)
    assert.ok(!('wageReviewScope' in detail))
    assert.equal((await call('GET', users)).items.find(u => u.id === reviewer.id).canManage, false)
    await call('POST', payroll + '/reset-password', { password }, 403)
    await call('PUT', payroll, { ...detail, email: 'blocked@example.invalid' }, 403)
    await call('POST', payroll + '/lock', {}, 403)
    await call('DELETE', scope(reviewer.id), undefined, 403)
    assert.equal((await request(all.token, 'GET', payroll)).canManage, true)
  }
  assert.ok((await call('GET', 'service/wage/review-scopes')).every((r: any) => !r.canManage))
  await request(root.token, 'PUT', scope(reviewer.id), { mode: 'CUSTOM', userIds: [local.id], campusIds: [east] })
  assert.equal((await call('GET', payroll)).canManage, true)
  await call('POST', payroll + '/reset-password', { password })
  await db.student.update({ where: { id: away.id }, data: { mainTeacherId: reviewer.id } })
  assert.equal((await call('GET', payroll)).canManage, false)
  await call('POST', payroll + '/reset-password', { password }, 403)
  const type = await db.applicationType.create({ data: { name: 'Review' } })
  await db.application.create({ data: { typeId: type.id, studentId: away.id, campusId: west, approverId: reviewer.id, step: 1, typeSnapshot: '{}', data: '{}' } })
  await db.student.update({ where: { id: away.id }, data: { mainTeacherId: null } })
  assert.equal((await call('GET', payroll)).canManage, false)
  await call('POST', payroll + '/reset-password', { password }, 403)
  const { RULES } = await import('../server/src/dict.ts')
  const demoRole = await role('ReadOnly', 'ALL', '*')
  await db.role.update({ where: { id: demoRole.id }, data: { readOnly: true } })
  const demo = await user('Demo', east, demoRole.id)
  const sessions = 'schedule/sessions'
  const trial = { ...slot, kind: 'CLASS', classGroupId: c.id }
  await request(demo.token, 'POST', sessions, trial, 403)
  RULES.readOnlyCanSchedule = true
  await request(demo.token, 'POST', sessions + '/plan', trial)
  const scheduled = await request(demo.token, 'POST', sessions, { ...trial, hours: 9 })
  assert.equal(scheduled.hours, 1)
  const lesson = sessions + '/' + scheduled.id
  await request(demo.token, 'PUT', lesson, { note: 'test' })
  await request(demo.token, 'PUT', lesson, { hours: 2 }, 403)
  await request(demo.token, 'POST', lesson + '/cancel', { scope: 'all' }, 403)
  for (const [method, suffix] of [['PUT', 'record'], ['PUT', 'check'], ['POST', 'check-in'], ['POST', 'check-out'], ['POST', 'confirm']] as const) {
    assert.equal((await request(demo.token, method, lesson + '/' + suffix, {}, 403)).code, 'READ_ONLY')
  }
  await request(demo.token, 'POST', sessions, { ...slot, kind: 'VIP', vipPackageId: own.id }, 403)
  await request(demo.token, 'POST', lesson + '/cancel', {})
  const protectedClass = await call('POST', sessions, { ...trial, date: '2099-05-02' })
  const protectedPath = sessions + '/' + protectedClass.id
  await call('PUT', protectedPath + '/record', { content: 'Original' })
  await request(demo.token, 'PUT', protectedPath + '/record', { content: 'Overwrite' }, 403)
  await request(demo.token, 'POST', protectedPath + '/cancel', {}, 403)
  assert.equal((await db.lessonRecord.findUniqueOrThrow({ where: { sessionId: protectedClass.id } })).content, 'Original')
  const booked = await call('POST', sessions, { ...slot, kind: 'VIP', vipPackageId: own.id })
  for (const status of ['SCHEDULED', 'CONFIRMED']) {
    await db.session.update({ where: { id: booked.id }, data: { status } })
    await request(demo.token, 'PUT', sessions + '/' + booked.id, { hours: 2 }, 403)
    await request(demo.token, 'POST', sessions + '/' + booked.id + '/cancel', {}, 403)
  }
  assert.equal((await db.vipPackage.findUniqueOrThrow({ where: { id: own.id } })).pendingHours, 1)
  RULES.readOnlyCanSchedule = false
  const { buildInstallApp, resetProof, supportedNode } = await import('../server/src/install/app.ts')
  const target = { type: 'mysql' as const, host: 'db', user: 'test', password: '', database: 'A' }
  const proof = resetProof(target, ['a', 'b'])
  assert.equal(proof, resetProof(target, ['b', 'a']))
  assert.notEqual(proof, resetProof({ ...target, database: 'B' }, ['a', 'b']))
  assert.notEqual(proof, resetProof(target, ['a', 'c']))
  assert.deepEqual(['22.9.0', '22.11.9', '22.12.0', '23.0.0', '24.0.0'].map(supportedNode), [false, false, true, false, true])
  const wizard = await buildInstallApp(() => assert.fail('不得开始安装'))
  try {
    const env = (await wizard.inject({ url: '/api/install/check' })).json()
    assert.equal(env.nodeOk, supportedNode(process.versions.node))
    // 故意使用无效安装码，即使工号校验失效也不会启动安装。
    for (const staffNo of ['JW01', 't10', 'demo', 'sales02', 'sw01', 'admin']) {
      const res = await wizard.inject({ method: 'POST', url: '/api/install/run', payload: {
        token: '', db: { type: 'sqlite' }, campus: { code: 'E', name: 'East' }, demoData: true,
        admin: { name: 'Admin', staffNo, password: 'Testing123' },
      } })
      assert.equal(res.statusCode, staffNo === 'admin' ? 403 : 400)
      if (staffNo !== 'admin') assert.match(res.json().message, /演示账号/)
      checks++
    }
  } finally {
    await wizard.close()
    unlinkSync(join(dir, '.install-token'))
  }
  const admin = (method: Parameters<typeof request>[1], path: string, payload?: object, status = 200) =>
    request(root.token, method, path, payload, status)
  const custom = await admin('POST', roles, { name: 'Reviewer', permissions: ['system.mail'] })
  const roleUrl = `${roles}/${custom.id}`
  const revoked = await admin('PUT', roleUrl, { ...custom, permissions: [] })
  await admin('PUT', roleUrl, { ...custom, description: 'outdated' }, 409)
  assert.deepEqual((await admin('PUT', roleUrl, { ...revoked, description: 'current' })).permissions, [])
  const site = await admin('GET', 'site')
  const brand = await admin('PUT', 'site', { siteName: 'East', original: { siteName: site.siteName } })
  const footer = await admin('PUT', 'site', { footerText: 'West', original: { footerText: site.footerText } })
  assert.equal(footer.siteName, brand.siteName)
  await admin('PUT', 'site', { siteName: 'North', original: { siteName: site.siteName } }, 409)
  await admin('POST', 'site/reset', { original: brand }, 409)
  assert.deepEqual(await admin('POST', 'site/reset', { original: footer }), site)
  const smtp = await admin('GET', 'mail')
  const savedMail = await admin('PUT', 'mail', { host: 'smtp.invalid', password: randomUUID(), versions: smtp.versions })
  const mergedMail = await admin('PUT', 'mail', { fromName: 'School', versions: smtp.versions })
  assert.equal(mergedMail.host, savedMail.host)
  assert.ok(mergedMail.hasPassword && !('passwordEnc' in mergedMail))
  await admin('PUT', 'mail', { password: '', versions: smtp.versions }, 409)
  assert.equal((await admin('PUT', 'mail', { password: '', versions: mergedMail.versions })).hasPassword, false)
  const path = account(local.id)
  const original = await admin('GET', path)
  const link = async (type: string, accountId: number) => {
    const token = randomUUID()
    await db.passwordReset.create({ data: { type, accountId, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 60000) } })
    return { token, newPassword: 'Reset1234' }
  }
  const staffLink = await link('staff', local.id)
  await admin('POST', path + '/reset-password', { password })
  await request('', 'POST', 'auth/reset', staffLink, 400)
  await request('', 'POST', 'auth/login', { staffNo: original.staffNo, password })
  const pupil = await db.student.create({ data: { campusId: east, studentNo: 'PortalTest', name: 'PortalTest', portalPasswordHash: await require('bcryptjs').hash('123456', 10) } })
  await request(signToken(app, 'student', pupil.id, pupil.portalPasswordHash), 'GET', 'auth/me')
  const login = await request('', 'POST', 'auth/student-login', { studentNo: pupil.studentNo, password: '123456' })
  assert.equal(login.weakPassword, true)
  const oldLink = await link('student', pupil.id)
  const changed = await request(login.token, 'POST', 'auth/change-password', { oldPassword: '123456', newPassword: password })
  await request(login.token, 'GET', 'auth/me', undefined, 401)
  await request(changed.token, 'GET', 'auth/me')
  await request('', 'POST', 'auth/reset', oldLink, 400)
  const reset = await link('student', pupil.id)
  await request('', 'POST', 'auth/reset', reset)
  await request('', 'POST', 'auth/reset', reset, 400)
  await request(changed.token, 'GET', 'auth/me', undefined, 401)
  const course = await db.teachingSubject.create({ data: { name: 'History', category: 'Test' } })
  await admin('PUT', path, { ...original, original, hourlyWage: 2500, bankAccount: '1234' })
  const merged = await admin('PUT', path, { ...original, original, campusId: null, subjectIds: [course.id] })
  assert.deepEqual([merged.campusId, merged.hourlyWage, merged.bankAccount, merged.subjectIds], [null, 2500, '1234', [course.id]])
  const previousMailbox = await link('staff', local.id)
  await admin('PUT', path, { ...merged, original: merged, email: 'new@example.invalid' })
  await request('', 'POST', 'auth/reset', previousMailbox, 400)
  await admin('PUT', path, { ...original, original, hourlyWage: 2600 }, 409)
  const base = (await admin('GET', 'rules')).rules
  await admin('PUT', 'rules', { timezone: 'Asia/Shanghai', original: { timezone: base.timezone } })
  const updated = await admin('PUT', 'rules', { printPriceBW: 17, original: { printPriceBW: base.printPriceBW } })
  assert.equal(updated.rules.timezone, 'Asia/Shanghai')
  await admin('PUT', 'rules', { timezone: 'UTC', original: { timezone: base.timezone } }, 409)
  await admin('PUT', path, { ...merged, updatedAt: '2000-01-01T00:00:00.000Z' }, 409)
  const groups = (await admin('GET', 'rules/dicts')).slice(0, 2)
  await Promise.all(groups.map((g: any) => admin('PUT', 'rules/dicts/' + g.key, { ...g, values: [...g.values, 'New'] })))
  for (const g of (await admin('GET', 'rules/dicts')).slice(0, 2)) assert.ok(g.values.includes('New'))
  await admin('POST', 'rules/dicts/' + groups[0].key + '/reset', { version: groups[0].version }, 409)
  await admin('DELETE', 'system/campuses/' + north)
  const results = await Promise.all([east, west].map(id => app.inject({ method: 'DELETE', url: '/api/system/campuses/' + id,
    headers: { authorization: 'Bearer ' + root.token } })))
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 400])
  assert.equal(await db.campus.count({ where: { deletedAt: null } }), 1)
  console.log(`${checks} HTTP checks passed`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
