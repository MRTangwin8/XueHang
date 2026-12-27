/** 项目根目录：node --import tsx scripts/check-presets.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const server = resolve(import.meta.dirname, '../server')
const require = createRequire(join(server, 'package.json'))
assert.match(readFileSync(join(server, 'prisma/schema/base.prisma'), 'utf8'), /provider\s*=\s*"sqlite"/, '请在 SQLite 工作副本运行')
const dir = mkdtempSync(join(tmpdir(), 'xh-presets-'))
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
const { RULES } = await import('../server/src/dict.ts')
const { PRESETS, PRESET_RULES } = await import('../server/src/lib/presets.ts')
const { EDU, eduSchema, computeTotal, writeEdu } = await import('../server/src/lib/educonfig.ts')
const { dictSchema, loadSettings } = await import('../server/src/lib/rules.ts')

async function staff(name: string, codes: string[]) {
  const role = await db.role.create({ data: { name, dataScope: 'ALL', permissions: { create: codes.map(code => ({ code })) } } })
  const user = await db.user.create({ data: { name, staffNo: name, passwordHash: randomUUID(), roles: { create: { roleId: role.id } } } })
  return signToken(app, 'staff', user.id, user.passwordHash)
}
async function apply(token: string, id: string, payload: object, expected = 200) {
  const res = await app.inject({ method: 'POST', url: `/api/grades/presets/${id}/apply`, payload, headers: { authorization: 'Bearer ' + token } })
  assert.equal(res.statusCode, expected, `${id}: ${res.statusCode} ${res.body.slice(0, 300)}`)
}
try {
  await app.ready()
  const teacher = await staff('teacher', ['system.edu'])
  const admin = await staff('admin', ['system.edu', 'system.rules'])
  assert.equal(new Set(PRESETS.map(p => p.id)).size, PRESETS.length)
  for (const p of PRESETS) {
    const config = eduSchema.parse({ preset: p.id, ...p.edu })
    for (const values of Object.values(p.dicts)) dictSchema.parse({ values })
    await apply(teacher, p.id, {})
    await loadSettings()
    assert.deepEqual(EDU, config)
    assert.equal(PRESET_RULES.some(k => RULES[k]), false)
    for (const e of p.edu.examTypes) {
      const total = (...scores: number[]) => computeTotal(e.subjects, Object.fromEntries(e.subjects.map((s, i) => [s.key, scores[i]])), e.totalMode, e.scoreStep)
      if (e.code === 'TOEFL6') assert.equal(total(4, 5, 4, 4), 4.5)
      if (e.code === 'ACT') assert.equal(total(31, 32, 32), 32)
      if (e.code === 'KYOTSU' || e.code === 'FE') assert.equal(total(80, 90), null)
    }
  }
  // 已有学员成绩的考试类型：换模板后回数、科目、等级都不变，代码大小写不同也算同一种
  await apply(teacher, 'language', {})
  const jlpt = structuredClone(EDU.examTypes.find(e => e.code === 'JLPT')!)
  const own = { ...jlpt, code: 'sat', name: 'SAT', levels: ['校内'] }
  await writeEdu({ ...EDU, examTypes: [...EDU.examTypes, own] })
  const campus = await db.campus.create({ data: { name: 'c', code: 'c' } })
  const pupil = await db.student.create({ data: { name: 's', studentNo: 's1', campusId: campus.id } })
  await db.studentExam.createMany({ data: ['JLPT', 'JLPT', 'sat'].map((examType, i) => ({ studentId: pupil.id, examType, attempt: i + 1, scores: '{"vocab":50}' })) })
  const headers = { authorization: 'Bearer ' + teacher }
  const config = async (payload?: object) => app.inject({ method: payload ? 'PUT' : 'GET', url: '/api/grades/config', headers, payload })
  const { updatedAt } = (await config()).json()
  for (const change of [{ subjects: [] }, { maxAttempts: 1 }]) {
    const examTypes = EDU.examTypes.map(e => e.code === 'JLPT' ? { ...e, ...change } : e)
    assert.equal((await config({ examTypes, updatedAt })).statusCode, 400)
  }
  assert.equal((await config({ updatedAt, preset: 'custom' })).statusCode, 200)
  assert.equal((await config({ updatedAt, preset: 'stale' })).statusCode, 409)
  assert.equal((await config({ updatedAt, customFields: [] })).json().preset, 'custom')
  for (const id of ['jp-juku', 'study-abroad', 'vocational', 'general']) {
    await apply(teacher, id, {})
    const has = (code: string) => PRESETS.find(p => p.id === id)!.edu.examTypes.some(e => e.code.toUpperCase() === code)
    assert.deepEqual(EDU.examTypes.find(e => e.code === 'JLPT'), { ...jlpt, hidden: !has('JLPT') })
    assert.deepEqual(EDU.examTypes.filter(e => e.code.toUpperCase() === 'SAT'), [{ ...own, hidden: !has('SAT') }])
  }
  const school = 'jp-language-school'
  const before = await db.setting.findMany({ orderBy: { key: 'asc' } })
  await apply(teacher, school, { parts: ['profile'], rules: ['billingEnabled'] }, 403)
  await apply(admin, school, { parts: [], rules: [] }, 400)
  await apply(admin, school, { rules: ['workHoursEnabled'] }, 400)
  await apply(admin, school, { rules: ['intakeEnabled', 'academicEnabled'] }, 400)
  await apply(admin, school, { rules: ['loginLockEnabled'] }, 400)
  assert.deepEqual(await db.setting.findMany({ orderBy: { key: 'asc' } }), before)
  await apply(admin, school, { parts: [], rules: ['residenceEnabled', 'workHoursEnabled'] })
  assert.equal(EDU.preset, 'general')
  assert.ok(RULES.residenceEnabled && RULES.workHoursEnabled)
  await apply(admin, school, { parts: [], rules: ['workHoursEnabled'] })
  for (const p of PRESETS.filter(p => p.rules.length)) await apply(admin, p.id, { parts: [], rules: p.rules })
  await apply(teacher, 'language', { parts: ['grades'] })
  await loadSettings()
  assert.ok(PRESET_RULES.every(k => RULES[k]))
  assert.ok(await db.applicationType.count({ where: { preset: 'CERTIFICATE' } }))
  const log = await db.operationLog.findFirstOrThrow({ where: { entity: 'Rules', action: 'update', entityId: 'rules' }, orderBy: { id: 'asc' } })
  assert.deepEqual(JSON.parse(log.detail!), { residenceEnabled: true, workHoursEnabled: true })
  console.log(`PASS presets: ${PRESETS.length} templates, totals, permissions, rules, migration and audit`)
} finally {
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
