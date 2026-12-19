/** 根目录执行 node --import tsx scripts/check-transcript-render.mts；只做组件渲染，不监听端口或访问数据库。 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { compile, createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createI18n } from 'vue-i18n'
import type { Issue, Language, Snapshot } from '../web/src/modules/academic-grades/api.ts'

const root = resolve(import.meta.dirname, '../web')
const locales = ['zh-CN', 'en', 'ja', 'fr', 'es', 'ru', 'pt', 'de']
const student = { id: 1, name: '甲', nameAlt: 'Test Student', studentNo: 'S-01', academicYear: 2,
  campus: { id: 1, name: '校区 A' }, program: { id: 2, name: '信息学', nameEn: 'Informatics' } }
const data: Snapshot = {
  student,
  grades: [
    { id: 1, termId: 2, term: { id: 2, name: 'Spring', startDate: '2026-04-01' },
      course: { id: 1, code: 'A12', name: '算术', nameEn: 'Arithmetic', category: 'A' },
      kind: 'GRADE', score: 85, letter: 'A', gp: 3, passed: true, countsInGpa: true, credits: 2 },
    { id: 2, termId: null, term: null, course: { id: 2, code: 'B22', name: '作曲', nameEn: null, category: 'B' },
      kind: 'TRANSFER', score: null, letter: null, gp: null, passed: true, countsInGpa: false, credits: 1 },
  ],
  termGpa: { 2: 3 }, gpa: 3, earned: 3, inProgress: 1, byCategory: [{ category: 'A', credits: 2 }, { category: 'B', credits: 1 }],
  graduation: { required: 5, earned: 3, remaining: 2, byCategory: [] },
}
const serial = 'T-2026-000017'
const issue = (lang: Language): Issue => ({ id: 17, serial, student, studentId: student.id, lang,
  issuedAt: '2026-12-19T01:00:00Z', voidedAt: null, voidReason: null, replacesId: null })

const messages: Record<string, Record<string, Record<string, string>>> = {}
for (const code of locales) {
  messages[code] = {}
  for (const name of ['academic-grades', 'academic', 'report', 'home']) {
    Object.assign(messages[code], (await import(`../web/src/modules/${name}/locales/${code}.ts`)).default)
  }
}
const home = readFileSync(resolve(root, 'src/modules/home/views/Home.vue'), 'utf8')
const summary = home.match(/<div class="summary"[\s\S]*?<\/div>/)?.[0]
assert.ok(summary)
const renderSummary = compile(summary)
for (const loading of [true, false]) {
  const i18n = createI18n({ legacy: false, locale: 'zh-CN', messages })
  const app = createSSRApp({ render: renderSummary, setup: () => ({ loading, data: { todaySessions: [] }, todoTotal: 3, tr: i18n.global.t }) })
  app.use(i18n)
  const html = await renderToString(app)
  if (loading) assert.doesNotMatch(html, /待处理事项/)
  else assert.match(html, /您有 3 项待处理事项/)
}
const layout = readFileSync(resolve(root, 'src/layouts/AdminLayout.vue'), 'utf8')
assert.match(layout, /min-width: 768px\) and \(max-width: 1280px\)\s*\{\s*\.uname, .*\.lang-btn \.name\).*display: none/)
assert.match(layout, /\.lang-btn\), \.user \{ white-space: nowrap/)
const server = await createServer({ root, configFile: false, plugins: [vue(), {
  name: 'ssr-dayjs-extensions', enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('/utils/time.ts')) return code.replace(/(dayjs\/(?:plugin|locale)\/[\w-]+)'/g, "$1.js'")
  },
}], appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null }, resolve: { alias: { '@': resolve(root, 'src') } },
  environments: { ssr: { resolve: { builtins: [/^vue($|\/)/, /^vue-i18n$/, /^dayjs($|\/)/] } } },
  optimizeDeps: { noDiscovery: true } })
try {
  const choice = (await server.ssrLoadModule('/src/modules/academic/components/ChoiceStatus.vue')).default
  for (const status of ['WAITLIST', 'CONFIRMED']) {
    const app = createSSRApp(choice, { status, position: 2 })
    app.use(createI18n({ legacy: false, locale: 'zh-CN', messages }))
    app.component('el-tag', { template: '<span><slot /></span>' })
    const html = await renderToString(app)
    assert.equal(html.includes('候补第 2 位'), status === 'WAITLIST')
    assert.equal(html.includes('已选'), status === 'CONFIRMED')
  }
  const component = (await server.ssrLoadModule('/src/modules/academic-grades/components/Transcript.vue')).default
  async function check(locale: string, issued?: Issue) {
    const lang = issued?.lang ?? locale
    const labels = messages[lang].transcript
    const app = createSSRApp(component, { issue: issued, data })
    app.use(createI18n({ legacy: false, locale, messages }))
    app.component('el-button', { template: '<button><slot /></button>' })
    const html = await renderToString(app)
    assert(html.includes(issued ? labels.official : labels.unofficial), lang)
    assert.equal(html.includes(serial), !!issued, lang)
    assert.equal(html.includes(labels.requirements), !issued, lang)
    assert.equal(html.includes('Arithmetic'), lang === 'en', lang)
    assert.equal(html.includes('Test Student'), lang === 'en', lang)
    assert(html.includes('作曲') && html.includes(labels.transfer) && html.includes('3.00'), lang)
    assert.equal(html.includes('<button'), !issued?.voidedAt, lang)
    if (issued?.voidedAt) assert(html.includes(labels.voided) && html.includes(issued.voidReason!), lang)
    assert.doesNotMatch(html, /(?:transcript|academic|report)\.[a-zA-Z]/)
  }
  for (const code of locales) await check(code)
  // 正式件的语言由签发记录决定，即便经办人的界面使用其他语言。
  for (const lang of ['zh-CN', 'en', 'ja'] as const) await check('fr', issue(lang))
  await check('fr', { ...issue('ja'), voidedAt: '2026-12-19T02:00:00Z', voidReason: '更正学号' })
  console.log('PASS: transcript renders — 8 student views, 3 issued languages, 1 voided copy')
} finally {
  await server.close()
}
