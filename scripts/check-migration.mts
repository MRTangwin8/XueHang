/** node --experimental-transform-types scripts/check-migration.mts；仅使用临时 SQLite。 */
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
// 禁止启动 esbuild 子进程的环境可用 Node 24：node --experimental-transform-types scripts/check-migration.mts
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
const dir = mkdtempSync(join(tmpdir(), 'xh-migration-'))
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
import { mock } from 'node:test'
import ExcelJS from 'exceljs'
const { RULES } = await import('../server/src/dict.ts')
const { periods } = await import('../server/src/lib/membership.ts')
const { nextStudentNo } = await import('../server/src/modules/students/service.ts')
const { verifyPassword } = await import('../server/src/lib/password.ts')
mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-20T03:00:00Z') })
try {
  RULES.residenceEnabled = true
  const { id: campusId } = await db.campus.create({ data: { code: 'A', name: 'A', timezone: 'Asia/Shanghai' } })
  const west = await db.campus.create({ data: { code: 'B', name: 'B' } })
  async function staff(staffNo: string, codes: string[], readOnly = false) {
    const role = await db.role.create({ data: { name: staffNo, dataScope: 'CAMPUS', readOnly, permissions: { create: codes.map(code => ({ code })) } } })
    const u = await db.user.create({ data: { name: 'Teacher ' + staffNo, staffNo, campusId, identity: 'TEACHER', passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
    return { id: u.id, authorization: 'Bearer ' + signToken(app, 'staff', u.id, u.passwordHash) }
  }
  const { DEFAULT_ROLES } = await import('../server/src/lib/defaults.ts')
  const codes = (key: string) => DEFAULT_ROLES.find(r => r.key === key)!.codes
  const admin = await staff('T1', codes('academic')), clerk = await staff('C', codes('clerk'))
  const limited = await staff('T2', ['student.import']), viewer = await staff('R', ['student.import'], true)
  const sales = await staff('S', codes('sales'))
  const target = '?kind=migration&id=' + campusId
  async function template(actor = admin) {
    const res = await app.inject({ method: 'GET', url: '/api/batch/template' + target, headers: { authorization: actor.authorization } })
    assert.equal(res.statusCode, 200)
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(res.rawPayload)
    assert.equal(book.worksheets.length, 2)
    const sheet = book.worksheets[0]
    assert.equal(sheet.getColumn(1).numFmt, '@'); assert.equal(sheet.getColumn(7).numFmt, '@')
    assert.equal(sheet.getCell('A2').text, '00123')
    sheet.spliceRows(2, 1)
    return { book, sheet }
  }
  async function send(book: ExcelJS.Workbook, suffix = '', expected = 200, actor = admin) {
    const b = randomUUID()
    const res = await app.inject({ method: 'POST', url: '/api/batch/excel' + target + suffix,
      headers: { authorization: actor.authorization, 'content-type': `multipart/form-data; boundary=${b}` },
      payload: Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="migration.xlsx"\r\n\r\n`),
        Buffer.from(await book.xlsx.writeBuffer()), Buffer.from(`\r\n--${b}--\r\n`)]) })
    assert.equal(res.statusCode, expected, res.body.slice(0, 170))
    return res.json()
  }
  for (const actor of [sales, viewer]) assert.equal((await app.inject({ method: 'GET', url: '/api/batch/template' + target, headers: { authorization: actor.authorization } })).statusCode, 403)
  const { book, sheet } = await template(), restricted = await template(limited)
  await template(clerk)
  assert.equal(restricted.sheet.getCell('O1').text, 'note')
  assert.equal(sheet.getCell('O1').text, 'status')
  const base = ['00123', 'Hanako', 'ハナコ', 'F', '2004/2/29', 'JP', '09012345678', 'test@example.org', 'wx', '令和8年4月1日', 'A；B', '', 'Teacher T1']
  sheet.addRow([...base, '', '留学', '2027-04-01', 'memo'])
  restricted.sheet.addRow(base)
  await send(book, '', 403, limited); await send(restricted.book, '', 403, viewer)
  const restrictedPreview = await send(restricted.book, '', 200, limited)
  await send(restricted.book, '', 403, sales)
  assert.deepEqual(restrictedPreview.missing, ['A', 'B'])
  assert.equal(restrictedPreview.lines[0].hidden, true)
  await send(restricted.book, `&confirm=${restrictedPreview.token}&create=${restrictedPreview.missingVersion}`, 403, limited)
  await db.student.create({ data: { campusId: west.id, studentNo: '00234', name: 'private' } })
  await db.classGroup.create({ data: { campusId: west.id, name: 'A' } })
  const term = await db.academicTerm.create({ data: { campusId, name: 'T', startDate: new Date(), endDate: new Date() } })
  const course = await db.academicCourse.create({ data: { name: 'C', code: 'C', category: 'A', credits: 1 } })
  await db.classGroup.create({ data: { campusId, name: 'Section', section: { create: { termId: term.id, courseId: course.id } } } })
  const add = (no: string, day = '2026/4/1', group = '') => sheet.addRow([no, 'Name', '', '', '', '', '', '', '', day, group])
  add('00234'); add('00235', '2026/2/29'); add('00236', '2026-04-01', 'Section'); add('00444'); add('00444'); add('0123')
  const pre = await send(book)
  assert.deepEqual(pre.missing, ['A', 'B']); assert.equal(JSON.stringify(pre).includes('private'), false)
  assert.deepEqual(pre.lines.slice(1, 6).map((l: any) => l.issues[0]), ['taken', 'date:enrolledAt', 'section:Section', 'repeat:6, 7', 'repeat:6, 7'])
  assert.deepEqual(pre.lines[6].warnings, ['zero'])
  await send(book, `&confirm=${pre.token}&create=0000000000000000`, 409)
  assert.equal((await send(book, `&confirm=${pre.token}&create=${pre.missingVersion}`)).count, 2)
  assert.equal((await send(book, `&confirm=${pre.token}&create=${pre.missingVersion}`)).count, 0)
  const preview = await send(book)
  assert.equal(preview.lines[0].enrolledAt, '2026-04-01')
  const batch = (p: any, ...indexes: number[]) => `&confirm=${p.token}&batch=` + indexes.map(i => `${p.lines[i].row}:${p.lines[i].version}`).join(',')
  async function cached(actor: typeof admin, suffix: string, expected = 200) {
    const res = await app.inject({ method: 'POST', url: '/api/batch/excel' + target + suffix, headers: { authorization: actor.authorization }, payload: {} })
    assert.equal(res.statusCode, expected, res.body.slice(0, 170))
    return res.json()
  }
  assert.deepEqual(await cached(clerk, batch(preview, 0)), { upload: true })
  await cached(sales, batch(preview, 0), 403)
  await send(book, batch(preview, 0, 6), 409)
  assert.equal(await db.student.count({ where: { campusId } }), 0)
  await db.classGroup.updateMany({ where: { campusId, name: 'A' }, data: { status: 'FINISHED' } })
  await cached(admin, batch(preview, 0), 409)
  await db.classGroup.updateMany({ where: { campusId, name: 'A' }, data: { status: 'ACTIVE' } })
  const clerkPreview = await send(book, '', 200, clerk)
  const first = await cached(clerk, batch(clerkPreview, 0))
  const student = await db.student.findUniqueOrThrow({ where: { studentNo: '00123' }, include: { residence: true } })
  assert.equal(student.salesId, null); assert.equal(student.mainTeacherId, admin.id); assert.equal(student.phone, '09012345678')
  assert.equal(student.enrolledAt.toISOString(), '2026-03-31T16:00:00.000Z')
  assert.equal(student.residence?.expiresAt?.toISOString(), '2027-04-01T00:00:00.000Z')
  assert.equal(await verifyPassword(first.results[0].password, student.portalPasswordHash), true)
  const history = await periods(db, { studentIds: [student.id] })
  assert.equal(history.length, 2); assert.ok(history.every(p => p.source === 'IMPORT' && +p.startAt === +student.enrolledAt))
  const retry = (await send(book, batch(clerkPreview, 0), 200, clerk)).results[0]
  assert.equal(retry.password, undefined); assert.equal(retry.recover, true); assert.equal(retry.resetId, undefined)
  const recovered = (await send(book)).lines[0]
  assert.equal(recovered.resetId, student.id); assert.equal(recovered.values.teacher, 'Teacher T1 (T1)')
  assert.equal(recovered.values.expiresAt, '2027-04-01'); assert.equal(recovered.values.joinedAt, '2026-04-01')
  const reset = (actor: typeof admin) => app.inject({ method: 'POST', url: `/api/students/${student.id}/reset-portal-password`, headers: { authorization: actor.authorization } })
  assert.equal((await reset(clerk)).statusCode, 403)
  const replacement = await reset(admin)
  assert.equal(replacement.statusCode, 200); assert.notEqual(replacement.json().password, first.results[0].password)
  const { migrationWorkbook } = await import('../web/src/modules/batch/migration-export.ts')
  const passwords = [['ID', 'Password'], ['00123', replacement.json().password]]
  for (let i = 0; i < 2; i++) {
    const excel = new ExcelJS.Workbook()
    await excel.xlsx.load(await migrationWorkbook(passwords))
    assert.equal(excel.worksheets[0].getCell('A2').text, '00123')
    assert.equal(excel.worksheets[0].getCell('B2').text, replacement.json().password)
  }
  assert.equal((await send(book)).lines[0].status, 'skip')
  assert.equal((await send(book, batch(preview, 6) + '&checked=1')).results[0].password.length, 10)
  assert.equal(await db.student.count({ where: { campusId } }), 2)
  assert.deepEqual(await Promise.all([db.customer.count(), db.order.count(), db.payment.count(), db.attendance.count()]), [0, 0, 0, 0])
  for (let i = 2; i <= 8; i++) sheet.getRow(i).values = []
  sheet.getRow(2).values = ['S2026001', ...base.slice(1, 10), '', '', 'T1', 'T2']
  const same = await send(book)
  assert.deepEqual(same.lines[0].warnings, ['same'], JSON.stringify(same.lines))
  await send(book, batch(same, 0) + '&checked=1')
  assert.equal((await db.student.findUniqueOrThrow({ where: { studentNo: 'S2026001' } })).salesId, limited.id)
  await db.student.create({ data: { campusId, studentNo: 'S202699999999999999999999', name: 'Old' } })
  await db.student.create({ data: { campusId, studentNo: 'S2026' + '9'.repeat(15), name: 'Old' } })
  assert.equal(await nextStudentNo(), 'S2026002')
  for (let i = 1; i < 500; i++) add(`N${i}`)
  assert.equal((await send(book)).lines.length, 500)
  add('N500'); await send(book, '', 400)
  const roster = new ExcelJS.Workbook(), list = roster.addWorksheet('在籍名簿')
  list.mergeCells('A1:E1'); list.getCell('A1').value = '2026'
  list.getRow(10).values = ['入学年月日', '学籍番号', '氏名', 'クラス', '担任', '生年月日', '電話番号', '宿舍', '入班日期', '在留期間満了日', '在留資格']
  list.getCell('L10').numFmt = '@'
  list.addRow(['Ｒ８．４．１', ' Ａｂ０１ ', '山田 花子', 'A', 'T1', '２００５／９／１', 9012345678, 'X', '2026-04-03', '2028年4月1日', '留学'])
  list.getCell('G11').numFmt = '000-0000-0000'
  list.addRow([])
  list.addRow([new Date('2026-04-01'), 123, '山田　花子', null, null, '2005-09-01', 9012345678])
  list.getCell('B13').numFmt = '000-000'
  for (const col of ['D', 'E', 'I']) list.mergeCells(`${col}11:${col}13`)
  list.addRow([46113, 'ab01', '山田花子', 'B', 'T1', '2005-09-01', '090-1234-5678', '', '2026-04-03', '2028-04-01', '留学'])
  list.addRow(['2026年4月1日', '0123', 'Other', 'A、B'])
  list.addRow(['2026/4/1', 'X1111', 'X', 'A/B'])
  await db.classGroup.create({ data: { campusId, name: 'A/B' } })
  const a = await db.classGroup.findFirstOrThrow({ where: { campusId, name: 'A' } })
  for (const [date, status] of [['02','CONFIRMED'], ['03','SCHEDULED'], ['04','CANCELLED']]) {
    await db.session.create({ data: { campusId, kind: 'CLASS', title: date, classGroupId: a.id, status,
      startAt: new Date(`2026-04-${date}T02:00Z`), endAt: new Date(`2026-04-${date}T03:00Z`) } })
  }
  const original = await send(roster)
  assert.equal(original.header, 10); assert.deepEqual(original.ignored, ['宿舍']); assert.equal(original.lines.length, 4)
  const [multi, second, skipped, exact] = original.lines
  assert.deepEqual(multi.sources, [11, 14]); assert.deepEqual(multi.classes, ['A', 'B']); assert.equal(multi.studentNo, 'Ab01')
  assert.equal(multi.values.phone, '090-1234-5678'); assert.equal(multi.values.birthday, '2005-09-01')
  assert.equal(multi.values.expiresAt, '2028-04-01'); assert.deepEqual(multi.history, [{ name: 'A', count: 1 }])
  assert.equal(second.studentNo, '000-123'); assert.equal(second.values.joinedAt, '2026-04-03'); assert.equal(second.values.teacher, 'Teacher T1 (T1)')
  assert.ok(second.warnings.includes('numeric:phone') && second.warnings.includes('same')); assert.deepEqual(second.classes, ['A'])
  assert.equal(skipped.status, 'skip'); assert.ok(skipped.warnings.includes('mismatch')); assert.deepEqual(skipped.classes, ['A', 'B'])
  assert.deepEqual(exact.classes, ['A/B'])
  await send(roster, batch(original, 0, 1) + '&checked=1')
  const moved = await db.student.findMany({ where: { studentNo: { in: ['Ab01', '000-123'] } } })
  assert.equal(moved.length, 2); assert.equal((await periods(db, { studentIds: moved.map(s => s.id) })).length, 3)
  assert.equal(await db.attendance.count(), 0)
  const { attendance } = await import('../server/src/modules/learning/residence.ts')
  const monthly = await attendance(moved, 'Asia/Shanghai', '2026-04', 1, new Date(), db)
  for (const s of moved) {
    const month = monthly.get(s.id)![0]
    assert.ok(month.expected > 0 && month.missing > 0); assert.equal(month.rate, 0)
  }
  const check = new ExcelJS.Workbook(), data = check.addWorksheet('original')
  data.addRow(['Student ID', '氏名', '宿舍'])
  assert.deepEqual((await send(check)).errors, ['required:enrolledAt'])
  data.getRow(1).values = ['Student ID', '氏名', '入学日', 'Date of birth', '在留期限', '在留資格', '班级']
  for (const value of [2026, 202604, 46113, '1999-12-31', '2027-12-21', '2026-02-29', { formula: '1+1', result: 46113 }]) data.addRow(['D' + data.rowCount, 'Test', value])
  data.addRow(['D8', 'Test', '2026-04-01', '1929-12-31', '2036-12-21', '留学'])
  data.addRow(['D9', 'Test', '2026-04-01', '2026-04-01'])
  data.addRow(['D10', 'Test', '2026-04-01']); data.mergeCells('B11:C11')
  const invalid = (await send(check)).lines
  assert.ok(invalid.every((l: any) => l.status === 'problem'))
  assert.deepEqual(invalid[6].issues, ['formula:enrolledAt']); assert.deepEqual(invalid[7].issues, ['range:birthday', 'range:expiresAt'])
  assert.deepEqual(invalid[9].issues, ['merge:B11:C11'])
  const ids = new ExcelJS.Workbook(), nums = ids.addWorksheet('学生')
  nums.addRow(['学号', '姓名', '入学日期', '生日', '班级'])
  nums.addRow(['0123', '不同', '2026/4/1']); nums.addRow(['ab０１', '山田花子', '2026/4/1', '2000-01-01'])
  nums.addRow(['Y0001', '山田花子', '2026/4/1', '2005-09-01', 'A；B;C、D，E,F/G\nH'])
  for (const no of ['Y0002', 'ｙ０００２', 'Z0003', 'Z0004', 'Z0005', 'Z0006']) nums.addRow([no, no, '2026/4/1'])
  const p = await send(ids)
  assert.ok(p.lines[0].warnings.includes('zero') && p.lines[0].warnings.includes('mismatch'))
  assert.equal(p.lines[1].status, 'skip'); assert.ok(p.lines[1].warnings.includes('mismatch')); assert.ok(p.lines[2].warnings.includes('same'))
  assert.deepEqual(p.lines[2].classes, [...'ABCDEFGH']); assert.ok(p.lines[3].issues[0].startsWith('repeat:'))
  await db.student.create({ data: { campusId: west.id, studentNo: 'ｚ0003', name: 'secret' } })
  await db.student.create({ data: { campusId, studentNo: 'z0004', name: 'deleted', deletedAt: new Date() } })
  const conflict = await send(ids, batch(p, 5), 409)
  assert.match(conflict.message, /第 7 行/)
  const after = await send(ids)
  assert.deepEqual(after.lines.slice(5, 7).map((l: any) => l.issues), [['taken'], ['taken']]); assert.ok(!JSON.stringify(after).includes('secret'))
  const { languages } = await import('../server/src/i18n/lang.ts')
  const { translate } = await import('../server/src/i18n/index.ts')
  const { labels } = await import('../server/src/modules/batch/migration-sheet.ts')
  for (const lang of languages) {
    const localized = new ExcelJS.Workbook(), s = localized.addWorksheet(lang)
    s.addRow(translate(labels, lang).split(',')); s.addRow(base)
    const preview = await send(localized)
    assert.deepEqual(preview.ignored, []); assert.equal(preview.lines[0].studentNo, '00123')
  }
  // 上面已验证真实密码。仅大名单压缩散列耗时，仍走全部 50 批事务、分班和审计。
  const bcrypt = (await import('bcryptjs')).default
  const hash = mock.method(bcrypt, 'hash', async () => student.portalPasswordHash!)
  try {
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('在籍者名簿')
    ws.mergeCells('A1:L1'); ws.getCell('A1').value = '2026年度　在籍学生名簿（2026年12月1日現在）'
    ws.addRow([]); ws.addRow(['No','学籍番号','氏名','フリガナ','性別','生年月日','国籍','電話番号','クラス','入学年月日','担任','在留期間満了日','アルバイト先'])
    const cls = ['初級A','初級B','中級A','中級B','上級A','進学クラス'], sei=['王','李','グエン','シャルマ','キム','陳'], mei=['小明','雪','ティ','ラム','ミンジ','浩然']
    for (let i = 0; i < 240; i++) {
      const y = i % 3, d = 1 + i % 28
      const enrol = [new Date(Date.UTC(2026, 3, 1)), '2026年10月1日', '令和8年4月1日'][y]
      const row = ws.addRow([i + 1, i % 40 === 7 ? 25001 + i : '0' + (25001 + i), sei[i % 6] + '　' + mei[(i / 6 | 0) % 6] + (i >= 36 ? i : ''), '', i % 2 ? '女' : '男',
        i % 5 ? new Date(Date.UTC(2003 + y, i % 12, d)) : `平成${15 + y}年${1 + i % 12}月${d}日`, ['中国','中国','ベトナム','ネパール','韓国','中国'][i % 6], 8012340000 + i, i % 20 === 3 ? cls[i % 6] + '、会話クラス' : cls[i % 6], enrol, '', new Date(Date.UTC(2027, 2 + i % 6, d)), '〇〇店'])
      row.getCell(8).numFmt = '000-0000-0000'
    }
    ws.addRow([]); ws.addRow(['', '', '合計 240名'])
    await db.classGroup.createMany({ data: [...cls, '会話クラス'].map(name => ({ campusId, name })) })
    const school = await send(wb, '', 200, clerk)
    assert.equal(school.defaultVisa, true); assert.deepEqual(school.ignored, ['No', 'アルバイト先'])
    assert.equal(school.lines.length, 240)
    for (const [i, line] of school.lines.entries()) {
      assert.equal(line.status, 'add', JSON.stringify(line.issues))
      assert.deepEqual(line.warnings, i % 40 === 7 ? ['zero'] : [])
      assert.equal(line.values.status, '留学'); assert.equal(line.values.teacher, '')
      assert.equal(line.classes.length, i % 20 === 3 ? 2 : 1)
    }
    for (let i = 0; i < 240; i += 10) {
      const saved = await cached(clerk, batch(school, ...Array.from({ length: 10 }, (_, j) => i + j)) + '&checked=1')
      assert.equal(saved.results.filter((r: any) => r.password).length, 10)
    }
    const sample = await db.student.findUniqueOrThrow({ where: { studentNo: '025001' }, include: { residence: true } })
    assert.equal(sample.residence?.status, '留学'); assert.equal(sample.phone, '080-1234-0000')
    const mixed = new ExcelJS.Workbook(), m = mixed.addWorksheet('名簿')
    m.addRow(['学籍番号', '氏名', '入学日', '生年月日', '入班日', '在留期間満了日', '在留資格', '性別', 'ふりがな', '国籍', '学籍状態', '在留カード番号', '住所'])
    m.addRow(['X01', 'A', '平成31年4月30日', 'S60.4.1', '令和元年5月1日', 'R9.4.1', '家族滞在', '女性', 'はなこ', '中国（香港）', '休学'])
    m.addRow(['X02', 'B', 'R8.4.1', 'H15.4.1', '', '令和9年4月1日', '', '男性', '', 'CHN'])
    m.addRow(['X03', 'C', 'R8.4.1', '平成元年1月7日'])
    m.addRow(['', '山田 太郎', '2026/4/1'])
    for (const label of ['合计', '总计', 'Total 5', '小計', '备注：核对']) m.addRow(['', label])
    m.addRow(['  ', '合計 4名']); m.addRow(['Total 4']); m.addRow(['', '', '備考：連絡先'])
    for (const status of ['退学', '除籍', '修了', '卒業']) m.addRow([status, 'D', '', '', '', '', '', '', '', '', status])
    const mix = await send(mixed)
    assert.equal(mix.leftRows, 4); assert.equal(mix.lines.length, 4); assert.equal(mix.defaultVisa, true)
    assert.deepEqual(mix.ignored, ['学籍状態', '在留カード番号', '住所'])
    const [one, two, badEra, noId] = mix.lines
    assert.equal(one.status, 'add'); assert.equal(two.status, 'add')
    assert.deepEqual([one.values.birthday, one.values.joinedAt, one.values.status, one.values.gender, one.values.nameAlt, one.values.nationality], ['1985-04-01', '2019-05-01', '家族滞在', 'F', 'はなこ', '中国（香港）'])
    assert.deepEqual([two.values.birthday, two.values.status, two.values.gender, two.values.nationality], ['2003-04-01', '留学', 'M', 'CHN'])
    assert.deepEqual(badEra.issues, ['date:birthday']); assert.deepEqual(noId.issues, ['required:studentNo'])
    const bulk = new ExcelJS.Workbook(), b = bulk.addWorksheet('在籍')
    b.addRow(['学籍番号', '氏名', '入学日', 'クラス'])
    const names = Array.from({ length: 12 }, (_, i) => `Group ${i}`)
    await db.classGroup.createMany({ data: names.map(name => ({ campusId, name })) })
    for (let i = 0; i < 500; i++) {
      const fields = [`B${String(i).padStart(3, '0')}`, `Name ${i}`, '2026/4/1']
      b.addRow([...fields, names[i % 12]])
      if (i < 20) b.addRow([...fields, names[(i + 1) % 12]])
    }
    const all = await send(bulk, '', 200, clerk)
    assert.equal(all.lines.length, 500)
    let count = 0
    for (let i = 0; i < 500; i += 10) {
      const reply = await cached(clerk, batch(all, ...Array.from({ length: 10 }, (_, j) => i + j)))
      count += reply.results.filter((r: any) => r.password).length
      if (i === 230) assert.equal(count, 240)
    }
    assert.equal(count, 500)
    const groups = await db.classGroup.findMany({ where: { campusId, name: { in: names } } })
    const links = await periods(db, { classGroupIds: groups.map(g => g.id) })
    assert.equal(links.length, 520)
    for (const g of groups) assert.equal(links.filter(l => l.classGroupId === g.id).length, all.lines.filter((l: any) => l.classes.includes(g.name)).length)
    const repeated = await send(bulk, '', 200, clerk)
    assert.ok(repeated.lines.every((l: any) => l.status === 'skip' && l.recover && !l.resetId))
  } finally { hash.mock.restore() }
  console.log('Migration checks passed')
} finally {
  mock.timers.reset()
  await app.close(); await db.$disconnect()
  unlinkSync(file); rmdirSync(join(dir, 'uploads')); rmdirSync(dir)
}
