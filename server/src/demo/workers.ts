import { spawn, type ChildProcess } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdir, readFile, readdir, rm, cp } from 'node:fs/promises'
import path from 'node:path'
import { SERVER_ROOT } from '../lib/paths'
import { dir, random } from './config'

const boxName = /^box-[a-f0-9]{32}$/
const goldName = /^gold-\d{4}-\d{2}-\d{2}-[a-f0-9]{32}$/
const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' })
const children = new Set<ChildProcess>()
export let stopping = false
export function stopWorkers() {
  stopping = true
  for (const p of children) p.kill('SIGKILL')
}

// 被占用等原因没删掉的目录，每分钟再试一次
const leftovers = new Set<string>()
export const retryRemovals = () => { for (const folder of [...leftovers]) void remove(folder) }
export async function remove(folder: string) {
  const target = path.resolve(folder)
  const name = path.basename(target)
  if (path.dirname(target) !== dir || !(boxName.test(name) || goldName.test(name))) throw new Error('拒绝清理体验站目录以外的路径')
  leftovers.delete(target)
  await rm(target, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 })
    .catch(err => { leftovers.add(target); console.error('目录稍后再清理', err) })
}

function launch(folder: string, args: string[], timeout: number, key = '', jwt = random()) {
  if (stopping) throw new Error('网关正在关闭')
  const child = spawn(process.execPath, args, {
    cwd: SERVER_ROOT, windowsHide: true, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    env: { ...process.env, DATA_DIR: folder, DATABASE_URL: 'file:' + path.join(folder, 'xuehang.db').replaceAll('\\', '/'),
      JWT_SECRET: jwt, CERT_SECRET: undefined, DEMO_KEY: key, DEMO_SANDBOX: '1', PORT: '0', HOST: '127.0.0.1', TRUST_PROXY: '0', CORS_ORIGIN: '',
      WEB_DIST: path.join(folder, 'no-web'), PRISMA_HIDE_UPDATE_MESSAGE: '1', CHECKPOINT_DISABLE: '1' },
  })
  children.add(child)
  const timer = setTimeout(() => child.kill('SIGKILL'), timeout)
  const closed = new Promise<number | null>(resolve => {
    const finish = (code: number | null) => {
      clearTimeout(timer)
      children.delete(child)
      resolve(code)
    }
    child.once('exit', finish)
    // 进程没建成时不会有 exit，不处理会一直占着名额
    child.on('error', err => { console.error(err); if (!child.pid) finish(null) })
  })
  return { child, closed, timer }
}

export async function start(folder: string, jwt: string) {
  const key = random()
  const { child, closed, timer } = launch(folder, ['--max-old-space-size=256', '--import', 'tsx', 'src/index.ts'], 30_000, key, jwt)
  const port = await new Promise<number>((resolve, reject) => {
    child.on('message', (m: { port?: number }) => {
      if (m.port && Number.isInteger(m.port)) { clearTimeout(timer); resolve(m.port) }
    })
    void closed.then(code => reject(new Error(`体验进程启动超时或退出：${code}`)))
  })
  if (process.connected) process.send?.({ worker: child.pid, port })
  return { port, key, closed, stop: () => { child.kill('SIGKILL'); return closed } }
}

type Gold = { folder: string; site: object; copies: number }
let gold: Gold | undefined
export const site = () => gold?.site
export async function copyGold(folder: string) {
  const source = gold!
  source.copies++
  try { await cp(source.folder, folder, { recursive: true, errorOnExist: true, force: false }) }
  finally {
    source.copies--
    if (gold !== source && !source.copies) await remove(source.folder)
  }
}

export async function init() {
  const schema = await readFile(path.join(SERVER_ROOT, 'prisma/schema/base.prisma'), 'utf8')
  const client = await readFile(path.join(SERVER_ROOT, 'src/generated/prisma/internal/class.ts'), 'utf8').catch(() => '')
  if (!/datasource\s+db\s*\{\s*provider\s*=\s*"sqlite"/.test(schema) || !/"activeProvider":\s*"sqlite"/.test(client)) {
    throw new Error('体验站只支持 SQLite，请先使用 SQLite schema 并生成对应的 Prisma 客户端')
  }
  await mkdir(dir, { recursive: true })
  const entries = await readdir(dir, { withFileTypes: true })
  // 上次留下的样板可能是旧版本的表结构，一律重建
  for (const entry of entries) {
    if (entry.isDirectory() && (boxName.test(entry.name) || goldName.test(entry.name))) await remove(path.join(dir, entry.name))
  }
}

let built = ''
let retryAt = 0
export let refreshing = false
export const due = () => built !== date.format(new Date()) && Date.now() >= retryAt
/** reclaim：等预热的那份退出，给生成样板腾内存 */
export async function refresh(reclaim: () => Promise<unknown>) {
  const day = date.format(new Date())
  refreshing = true
  const folder = path.join(dir, `gold-${day}-${random(16)}`)
  try {
    await reclaim()
    await mkdir(folder)
    const cli = createRequire(import.meta.url).resolve('prisma/build/index.js')
    for (const args of [[cli, 'db', 'push'], ['--import', 'tsx', 'src/demo/seed.ts']]) {
      const code = await launch(folder, args, 120_000).closed
      if (code !== 0) throw new Error(`体验站生成样板失败：${args.at(-1)} (${code})`)
    }
    const site = JSON.parse(await readFile(path.join(folder, 'site.json'), 'utf8'))
    const old = gold
    gold = { folder, site, copies: 0 }
    built = day
    if (old && !old.copies) await remove(old.folder)
  } catch (err) {
    retryAt = Date.now() + 5 * 60_000
    await remove(folder)
    throw err
  } finally { refreshing = false }
}
