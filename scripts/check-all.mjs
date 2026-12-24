/**
 * 运行 scripts/ 下全部回归检查（check-*.mts）：npm test
 * 每个脚本用自己的临时 SQLite，互不影响，因此并行运行。只跑几个：npm test -- schedule orders
 */
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const only = process.argv.slice(2)
const queue = readdirSync(import.meta.dirname).map(f => /^check-(.+)\.mts$/.exec(f)?.[1]).filter(n => n && (!only.length || only.includes(n)))
if (!queue.length) { console.error('没有匹配的检查'); process.exit(1) }

const TIMEOUT = 5 * 60_000
const run = (name) => new Promise((resolve) => {
  const start = Date.now()
  let out = ''
  const p = spawn(process.execPath, ['--import', 'tsx', path.join('..', 'scripts', `check-${name}.mts`)], { cwd: path.join(root, 'server'), windowsHide: true })
  const timer = setTimeout(() => { out += '\n超时'; p.kill() }, TIMEOUT)
  p.stdout.on('data', d => out += d)
  p.stderr.on('data', d => out += d)
  p.on('error', e => out += e)
  p.on('close', code => {
    clearTimeout(timer)
    console.log(`${code === 0 ? '✓' : '✗'} ${name}（${((Date.now() - start) / 1000).toFixed(0)} 秒）`)
    if (code !== 0) console.log(out.trim())
    resolve(code === 0)
  })
})

const results = []
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, async () => {
  for (let name; (name = queue.shift());) results.push(await run(name))
}))
const failed = results.filter(ok => !ok).length
console.log(failed ? `${failed} 项未通过` : `全部 ${results.length} 项通过`)
process.exit(failed ? 1 : 0)
