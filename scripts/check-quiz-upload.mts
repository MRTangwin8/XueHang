/** 用实际组件脚本模拟断网、跨设备作答和替换附件失败，不访问站点。 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { restoreAnswer } from '../web/src/modules/quiz/pending.ts'

const web = join(import.meta.dirname, '../web/src')
const require = createRequire(join(web, '../package.json'))
const ts = require('typescript')
const vue = require('vue')
const noop = () => {}
const source = (file: string) => readFileSync(join(web, file + '.vue'), 'utf8')
function setup(file: string, props: object, emit: Function, expose: string, mocks: Record<string, any>) {
  const script = require('@vue/compiler-sfc').parse(source(file)).descriptor.scriptSetup.content
  const modules: Record<string, any> = {
    vue: { ...vue, onMounted: noop, onBeforeUnmount: noop }, 'vue-i18n': { useI18n: () => ({ t: String }) },
    'element-plus': { ElMessage: { success: noop, info: noop, error: noop }, ElMessageBox: { confirm: noop } },
    '@/utils/format': { useIsMobile: () => false }, '@/utils/demo': { staleDemo: () => false }, '../pending': { restoreAnswer }, ...mocks,
  }
  const { outputText } = ts.transpileModule(script, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  return new Function('require', 'exports', 'defineProps', 'defineEmits', 'defineExpose', 'localStorage', 'setTimeout', 'window',
    outputText + `\nreturn { ${expose} }`)((id: string) => modules[id], {}, () => props, () => emit, noop, storage, mocks.setTimeout ?? noop, { scrollTo: noop, removeEventListener: noop })
}

let cache = ''
const storage = { getItem: () => cache, setItem: (_: string, value: string) => { cache = value }, removeItem: () => { cache = '' } }
let remote: string[] | null = null
let sent: any[] = []
const player = () => setup('modules/quiz/components/QuizPlayer', {
  load: async () => ({ status: 'IN_PROGRESS', serverNow: new Date(), items: [{ id: 1, sort: 1, answer: remote }] }),
  save: async (rows: any[]) => {
    sent.push(...rows)
    if (JSON.stringify(rows[0].base) !== JSON.stringify(remote)) return { saved: 0, accepted: {} }
    remote = rows[0].answer
    return { saved: 1, accepted: { 1: remote } }
  },
  submit: async (rows: any[]) => {
    assert.deepEqual(rows, [])
    return { status: 'SUBMITTED', serverNow: new Date(), items: [{ id: 1, sort: 1, answer: remote }] }
  },
}, noop, 'init, setAnswer, choose, item, flush, answers, conflicts, doSubmit, missed', {})
const offline = player()
await offline.init()
offline.setAnswer(1, ['A'])
remote = ['B']
const resumed = player()
await resumed.init()
await resumed.flush()
await resumed.doSubmit()
assert.equal(sent.length, 0)
assert.deepEqual(resumed.answers[1], ['A'])
assert.deepEqual(resumed.item.value.answer, ['B'])
resumed.choose(resumed.item.value, true)
remote = ['C'] // 选择之后又有一台设备改了答案
await resumed.flush()
assert.deepEqual(sent[0].base, ['B'])
assert.equal(resumed.conflicts.has(1), true)
assert.deepEqual(resumed.answers[1], ['A'])
resumed.choose(resumed.item.value, false)
assert.deepEqual(resumed.answers[1], ['C'])
resumed.setAnswer(1, null)
await resumed.flush()
resumed.setAnswer(1, ['D'])
await resumed.flush()
assert.deepEqual(sent.slice(1).map(x => x.base), [['C'], null])
resumed.setAnswer(1, ['E'])
remote = ['F']
await resumed.flush()
await resumed.doSubmit(true)
assert.deepEqual(resumed.missed.value, [1])
assert.deepEqual(JSON.parse(cache).pending[1], ['E'])
assert.deepEqual(remote, ['F'])

for (const fail of [false, true]) {
  cache = ''
  remote = null
  let unmount: Function, timers = 0
  const pending = Promise.withResolvers<object>()
  const old = setup('modules/quiz/components/QuizPlayer', {
    load: async () => ({ status: 'IN_PROGRESS', serverNow: new Date(), items: [{ id: 1, sort: 1, answer: null }] }),
    save: () => pending.promise,
  }, noop, 'init, setAnswer, flush', {
    vue: { ...vue, onMounted: noop, onBeforeUnmount: (fn: Function) => { unmount = fn } }, setTimeout: () => { timers++ },
  })
  await old.init()
  old.setAnswer(1, ['A'])
  const saving = old.flush()
  unmount!()
  timers = 0
  const current = player()
  await current.init()
  assert.deepEqual(current.answers[1], ['A'])
  current.setAnswer(1, ['B'])
  if (fail) pending.reject(Error('offline'))
  else pending.resolve({ saved: 1, accepted: { 1: ['A'] } })
  await saving
  assert.equal(timers, 0)
  assert.deepEqual(JSON.parse(cache).pending[1], ['B'])
}

for (const kind of ['file', 'document', 'print', 'image', 'audio', 'logo']) {
  let attached, busy = false
  const original = { url: '/a', name: 'A', size: 1 }
  let fail = false
  const component = setup('components/FileUpload', { kind }, (event: string, value: any) => {
    if (event === 'uploaded') attached = value
    else busy = value
  }, 'upload, current', { '@/api/http': { http: { post: async () => {
    if (fail) throw Error('too large')
    return { data: original }
  } } } })
  await component.upload({ file: new Blob(['A']) })
  fail = true
  await assert.rejects(component.upload({ file: new Blob(['B']) }), /too large/)
  assert.equal(busy, false)
  assert.deepEqual(component.current.value, original)
  assert.deepEqual(attached, original)
}
for (const page of ['views/Documents', 'portal/PortalDocuments', 'portal/PortalPrints']) {
  const uploads = source('modules/service/' + page).match(/<FileUpload\s[^>]*?v-model:uploading=/g)
  assert.equal(uploads?.length, page === 'portal/PortalDocuments' ? 2 : 1)
}
console.log('PASS: quiz recovery, conflict resolution and upload replacement')
