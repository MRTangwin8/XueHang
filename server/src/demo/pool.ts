import { stat } from 'node:fs/promises'
import path from 'node:path'
import { AppError } from '../lib/errors'
import { dir, fallbackUrl, hourly, idleMinutes, max, maxMinutes, perIp, random, warm } from './config'
import { copyGold, refreshing, remove, site, start, stopping } from './workers'
import type { Role } from './roles'

type Worker = Awaited<ReturnType<typeof start>>
type Box = { folder: string; jwt: string; ready: Promise<Worker>; worker?: Worker; dead: boolean; closing?: Promise<void> }
type Session = { box: Box; ip: string; role: Role; last: number; end: number }
const boxes = new Set<Box>()
const cleaning = new Set<Promise<void>>()
const spare: Box[] = []
const sessions = new Map<string, Session>()
const pending = new Map<string, string>()
const history = new Map<string, number[]>()
const locks = new Map<string, Promise<unknown>>()
export const expired = () => new AppError(401, '本次体验已结束，请重新进入', 'DEMO_EXPIRED')
export const unavailable = () => new AppError(503, '体验环境暂时不可用，请稍后重试', 'DEMO_START')

function discard(box: Box) {
  if (box.closing) return box.closing
  box.dead = true
  const index = spare.indexOf(box)
  if (index >= 0) spare.splice(index, 1)
  for (const [id, session] of sessions) if (session.box === box) sessions.delete(id)
  box.closing = (async () => {
    const worker = await box.ready.catch(() => undefined)
    if (worker) await worker.stop()
    await remove(box.folder)
    boxes.delete(box)
  })()
  cleaning.add(box.closing)
  void box.closing.finally(() => cleaning.delete(box.closing!))
  return box.closing
}

function create(folder = path.join(dir, `box-${random(16)}`), restore?: string) {
  const jwt = restore ?? random()
  const box = { folder, jwt, dead: false } as Box
  box.ready = (async () => {
    if (!restore) await copyGold(folder)
    if (box.dead || stopping) throw new Error('这份在启动前已收回')
    return start(folder, jwt)
  })()
  boxes.add(box)
  void box.ready.then(worker => {
    box.worker = worker
    void worker.closed.then(() => { if (!box.dead) void discard(box) })
  }, err => { if (!box.dead) console.error('体验进程启动失败', err); void discard(box) })
  return box
}

// 单份数据库写到 100 MB 就回收，防止有人反复写入占满磁盘
async function tooBig(box: Box) {
  const size = await stat(path.join(box.folder, 'xuehang.db')).then(s => s.size, () => 0)
  if (size > 100 * 1024 ** 2 && !box.dead) void discard(box)
}

export async function reclaim() { await Promise.all([...spare].map(discard)) }

export function maintain() {
  for (const id of sessions.keys()) current(id)
  for (const box of boxes) if (box.worker) void tooBig(box)
  for (const [ip, times] of history) if (times.at(-1)! <= Date.now() - 3600_000) history.delete(ip)
  if (site() && !stopping && !refreshing) while (boxes.size < max && spare.length < warm) spare.push(create())
}

export function current(id: string) {
  const s = sessions.get(id)
  if (!s) return
  if (!pending.has(id) && Date.now() >= Math.min(s.end, s.last + idleMinutes * 60_000)) {
    void discard(s.box)
    return
  }
  return s
}

export function full() { return !spare.length && boxes.size >= max }

// 同一 Cookie 的切换和恢复按顺序执行；不同访客在第一次 await 前占好名额。
export async function enter(id: string, ip: string, role: Role, reset: boolean, language: string) {
  const previous = locks.get(id)
  const task = (previous ?? Promise.resolve()).catch(() => {}).then(() => allocate(id, ip, role, reset, language))
  locks.set(id, task)
  try { return await task } finally { if (locks.get(id) === task) locks.delete(id) }
}

async function allocate(id: string, ip: string, role: Role, reset: boolean, language: string) {
  if (stopping || !site()) throw unavailable()
  const old = current(id)
  const fresh = reset || !old
  let box = old?.box
  let paused = false
  if (fresh) {
    if (!old && full()) throw new AppError(503, '体验站人数已满，请稍后再试', 'DEMO_FULL', { fallbackUrl })
    const times = (history.get(ip) ?? []).filter(t => t > Date.now() - 3600_000)
    const count = [...sessions].filter(([k, s]) => k !== id && !pending.has(k) && s.ip === ip).length + [...pending.values()].filter(v => v === ip).length
    if (times.length >= hourly || count >= perIp) throw new AppError(429, '体验次数过多，请稍后再试', 'DEMO_LIMIT')
    history.set(ip, [...times, Date.now()])
    pending.set(id, ip)
    // 满员时先停旧进程，保留目录和密钥，失败再从原目录启动。
    if (old && full()) {
      paused = true
      old.box.dead = true
      await old.box.worker!.stop()
      boxes.delete(old.box)
    }
    box = paused ? create() : spare.shift() ?? create()
  }
  const target = box!
  try {
    const worker = await target.ready
    const response = await fetch(`http://127.0.0.1:${worker.port}/api/demo/internal`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-demo-key': worker.key, 'accept-language': language },
      body: JSON.stringify({ role }), signal: AbortSignal.timeout(10_000), redirect: 'error',
    })
    const data = await response.json()
    if (!response.ok) throw new AppError(response.status, data.message, data.code)
    if (target.dead || stopping) throw fresh ? unavailable() : expired()
    const last = Date.now()
    sessions.set(id, { box: target, ip: fresh ? ip : old!.ip, role, last, end: fresh ? last + maxMinutes * 60_000 : old!.end })
    if (old && fresh) void discard(old.box)
    return { data: { ...data, fresh }, cookies: response.headers.getSetCookie() }
  } catch (err) {
    if (paused) boxes.add(old!.box)
    if (fresh) await discard(target)
    if (paused && old && !stopping) {
      boxes.delete(old.box)
      old.box = create(old.box.folder, old.box.jwt)
      await old.box.ready.catch(() => undefined)
    }
    if (old && fresh && !old.box.dead) old.last = Date.now()
    if (err instanceof AppError) throw err
    if (!fresh && target.dead) throw expired()
    if (target.worker) console.error(err)
    throw unavailable()
  } finally { pending.delete(id) }
}

export async function drain() {
  await Promise.allSettled(locks.values())
  await Promise.all([...boxes].map(discard))
  await Promise.all(cleaning)
}
