/** 项目根目录：node --import tsx scripts/check-timezone.mts。仅使用全新的临时 SQLite 库，不读取站点配置。 */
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
const dir = mkdtempSync(join(tmpdir(), 'xh-timezone-'))
const file = join(dir, 'test.db')
Object.assign(process.env, {
  DATA_DIR: dir, DATABASE_URL: 'file:' + file.replaceAll('\\', '/'), JWT_SECRET: randomUUID(),
  WEB_DIST: join(dir, 'no-web'), PRISMA_HIDE_UPDATE_MESSAGE: '1',
})
// 仅从本地 schema 读取 SQLite 标量、默认值和唯一键，在空白文件建测试表，不调用 Prisma 迁移或生成命令。
const sqlite = new (require('better-sqlite3'))(file)
const schemaDir = join(server, 'prisma/schema')
try {
  for (const f of readdirSync(schemaDir).filter(x => x.endsWith('.prisma'))) {
    const src = readFileSync(join(schemaDir, f), 'utf8')
    for (const [, name, body] of src.matchAll(/model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)) {
      const cols: string[] = []
      for (const line of body.split('\n')) {
        const field = /^\s*(\w+)\s+(String|Int|Float|DateTime|Boolean|BigInt|Bytes|Json)(\??)(?:\s|$)/.exec(line)
        if (!field) continue
        const [, key, type, opt] = field
        const types: Record<string, string> = { String: 'TEXT', Json: 'TEXT', Float: 'REAL', Bytes: 'BLOB', DateTime: 'DATETIME' }
        const sqlType = types[type] ?? 'INTEGER'
        const def = /@default\(("(?:\\.|[^"\\])*"|[\d.-]+|true|false|now\(\))\)/.exec(line)?.[1]
        const value = def?.startsWith('"') ? "'" + JSON.parse(def).replaceAll("'", "''") + "'" : def === 'now()' ? '(unixepoch()*1000)' : def
        cols.push(`"${key}" ${sqlType}` + (line.includes('@id') ? ' PRIMARY KEY' : '') + (line.includes('@unique') ? ' UNIQUE' : '') +
          (opt ? '' : ' NOT NULL') + (value ? ` DEFAULT ${value}` : ''))
      }
      for (const [, keys] of body.matchAll(/@@(?:unique|id)\(\[([^\]]+)\]/g)) {
        cols.push(`UNIQUE (${keys.split(',').map(k => '"' + k.trim() + '"').join(',')})`)
      }
      sqlite.exec(`CREATE TABLE "${name}" (${cols.join(',')})`)
    }
  }
} finally {
  sqlite.close()
}
const { prisma: db } = await import('../server/src/lib/prisma.ts')
const { loadSettings, saveRules, resetRules } = await import('../server/src/lib/rules.ts')
const { RULES } = await import('../server/src/dict.ts')
const time = await import('../server/src/lib/time.ts')
const web = await import('../web/src/utils/time.ts')
// 只有日期的字段两种存法并存：UTC 零点、业务时区零点（默认日本）
assert.equal(web.fmtDay('2027-03-31T00:00:00.000Z'), '2027-03-31')
assert.equal(web.fmtDay('2027-03-30T15:00:00.000Z'), '2027-03-31')
assert.equal(web.fmtDay(null), '')
const { nextOrderNo } = await import('../server/src/modules/orders/service.ts')
const { nextStudentNo } = await import('../server/src/modules/students/service.ts')
const { todayStr, statRange, dayRange } = await import('../server/src/modules/crm/util.ts')
const { monthRange, campusTz } = await import('../server/src/modules/service/util.ts')
const { buildApp } = await import('../server/src/app.ts')
const tokyo = 'Asia/Tokyo'
const shanghai = 'Asia/Shanghai'
const instant = new Date('2026-12-31T15:30:00Z')
const app = await buildApp({ jobs: false })
async function publicDict() {
  const response = await app.inject({ method: 'GET', url: '/api/common/dicts' })
  assert.equal(response.statusCode, 200)
  return response.json()
}

// 在 Node 中使用真实的 Pinia 和页面脚本，替换浏览器依赖和网络请求。
function loadWeb(file: string, mocks: Record<string, unknown>, expose = '') {
  const ts = require('typescript')
  const source = readFileSync(join(server, '../web/src', file), 'utf8')
  const script = file.endsWith('.vue') ? require('@vue/compiler-sfc').parse(source).descriptor.scriptSetup.content : source
  const { outputText } = ts.transpileModule(script + expose, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports: Record<string, any> = {}
  const resolveModule = (id: string) => mocks[id] ?? require(id)
  new Function('require', 'exports', outputText)(resolveModule, exports)
  return exports
}

async function checkRulesPage(dict: any) {
  let confirmations = 0
  let writes = 0
  const page = loadWeb('modules/system/views/Rules.vue', {
    '@/utils/portal': {}, '@/utils/format': {}, '@/utils/time': web,
    '@/utils/version': { useVersion: () => ({}) }, '@/stores/dict': { useDict: () => dict },
    'vue-router': { useRoute: () => ({ query: {} }), useRouter: () => ({ replace() {} }), onBeforeRouteLeave() {} }, 'vue-i18n': { useI18n: () => ({ t: (key: string) => key }) },
    vue: { ...require('vue'), onMounted: () => {} },
    'element-plus': { ElMessageBox: { confirm: async () => {
      confirmations++
      throw new Error('cancel')
    } } },
    '../api': { rulesApi: { save: () => { writes++ } } }, '../ruleGroups': loadWeb('modules/system/ruleGroups.ts', {}),
  }, '\nexport { form, saveRules, numberPreview, defaults }')
  Object.assign(page.form, RULES); page.defaults.value = {}
  mock.timers.enable({ apis: ['Date'], now: instant })
  assert.equal(page.numberPreview('orderNoPrefix'), 'SO2026000001')
  page.form.timezone = tokyo
  assert.equal(page.numberPreview('orderNoPrefix'), 'SO2027000001')
  mock.timers.reset()
  await page.saveRules()
  assert.equal(confirmations, 1)
  assert.equal(writes, 0)
  assert.equal(web.TZ, shanghai)
}

try {
  const { useDict } = loadWeb('stores/dict.ts', {
    '@/utils/time': web, '@/api/http': { api: { get: publicDict } }, '@/i18n': {},
  })
  const dict = useDict(require('pinia').createPinia())
  assert.equal(time.DEFAULT_TZ, tokyo)
  assert.equal(web.fmtDateTime(instant), '2027-01-01 00:30')
  process.env.INSTALL_PAYLOAD = JSON.stringify({
    campus: { name: 'Shanghai', code: 'SH', timezone: shanghai },
    admin: { name: 'Admin', staffNo: 'admin', password: randomUUID() },
  })
  await import('../server/scripts/bootstrap.ts')
  const campus = await db.campus.findFirstOrThrow()
  assert.equal(campus.timezone, shanghai)
  const installed = await db.setting.findUniqueOrThrow({ where: { key: 'rules' } })
  assert.equal(JSON.parse(installed.value).timezone, shanghai)
  await loadSettings()
  assert.equal(time.DEFAULT_TZ, shanghai)
  await dict.load()
  assert.equal(dict.rules.timezone, shanghai)
  assert.equal(web.TZ, shanghai)

  // 已有上海校区不代表历史课次是按上海录入的。
  await db.setting.update({ where: { key: 'rules' }, data: { value: JSON.stringify({ uploadMaxMB: 17 }) } })
  await loadSettings()
  assert.equal(RULES.uploadMaxMB, 17)
  assert.equal(time.DEFAULT_TZ, tokyo)
  await dict.load(true)
  assert.equal(web.TZ, tokyo)
  assert.equal(await campusTz(campus.id), shanghai)
  mock.timers.enable({ apis: ['Date'], now: instant })
  assert.equal(await nextOrderNo(), 'SO2027000001')
  assert.equal(await nextStudentNo(), 'S2027001')
  assert.equal(todayStr(), '2027-01-01')
  assert.equal(monthRange('2027-01').start.toISOString(), '2026-12-31T15:00:00.000Z')

  await saveRules({ timezone: shanghai })
  assert.equal(time.DEFAULT_TZ, shanghai)
  assert.equal(await nextOrderNo(), 'SO2026000001')
  assert.equal(await nextStudentNo(), 'S2026001')
  assert.equal(todayStr(), '2026-12-31')
  assert.equal(time.startOfZonedDay(instant).toISOString(), '2026-12-30T16:00:00.000Z')
  assert.equal(time.fmtZoned(instant, 'YYYY-MM-DD HH:mm', tokyo), '2027-01-01 00:30')
  const start = new Date('2026-11-30T16:00:00Z')
  const end = new Date('2026-12-31T16:00:00Z')
  assert.deepEqual(monthRange('2026-12'), { start, end })
  assert.deepEqual(statRange(), { from: '2026-12-01', to: '2026-12-31', gte: start, lt: end })
  mock.timers.reset()
  await dict.load(true)
  await checkRulesPage(dict)
  assert.equal(web.TZ, shanghai)
  assert.equal(web.fmtDateTime(instant), '2026-12-31 23:30')
  assert.equal(web.toApi('2026-12-31', '23:30'), instant.toISOString())
  for (const timezone of ['Mars/Olympus', '+08:00', '']) {
    await assert.rejects(saveRules({ timezone }), /IANA/)
  }
  await loadSettings()
  assert.equal(time.DEFAULT_TZ, shanghai)
  await saveRules({ timezone: 'America/New_York' })
  await dict.load(true)
  const { examSessionLabel } = loadWeb('modules/students/api.ts', {
    '@/utils/time': web, '@/api/http': {},
    '@/i18n': { currentLocale: () => 'en', t: (_key: string, args: { p2: string }) => args.p2 },
  })
  assert.equal(examSessionLabel('2026-03-01'), 'Mar')
  assert.equal(web.fmtDate('2026-03-01T00:00:00Z'), '2026-02-28')
  assert.deepEqual(dayRange('2026-03-08', '2026-03-08'), {
    gte: new Date('2026-03-08T05:00:00Z'), lt: new Date('2026-03-09T04:00:00Z'),
  })
  await resetRules()
  assert.equal(time.DEFAULT_TZ, tokyo)
  await dict.load(true)
  assert.equal(web.fmtDateTime(instant), '2027-01-01 00:30')
  console.log('PASS timezone: bootstrap, legacy settings, public rules, dates, numbering, ranges, validation and reset')
} finally {
  mock.timers.reset()
  await app.close()
  await db.$disconnect()
  unlinkSync(file)
  rmdirSync(join(dir, 'uploads'))
  rmdirSync(dir)
}
