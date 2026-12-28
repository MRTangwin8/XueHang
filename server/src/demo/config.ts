import { randomBytes } from 'node:crypto'
import { totalmem } from 'node:os'
import path from 'node:path'
import { DATA_DIR, SERVER_ROOT } from '../lib/paths'

function number(name: string, fallback: number, min = 1) {
  const value = Number(process.env[name]?.trim() || fallback)
  if (!Number.isFinite(value) || value < min || (!name.endsWith('_MINUTES') && !Number.isSafeInteger(value))) throw new Error(`体验站配置无效：${name}`)
  return value
}
const memory = Math.min(process.constrainedMemory?.() || Infinity, totalmem()) / 1024 ** 2
export const max = number('DEMO_MAX', Math.max(1, Math.min(20, Math.floor((memory - 512) / 300))))
export const warm = Math.min(max, number('DEMO_WARM', 1, 0))
export const idleMinutes = number('DEMO_IDLE_MINUTES', 15, 0.001)
export const maxMinutes = number('DEMO_MAX_MINUTES', 120, 0.001)
export const perIp = number('DEMO_PER_IP', 3)
export const hourly = number('DEMO_PER_IP_HOUR', 20)
export const dir = path.resolve(process.env.DEMO_DIR || (DATA_DIR ? path.join(DATA_DIR, 'demo') : path.join(SERVER_ROOT, '.demo')))
export const fallbackUrl = process.env.DEMO_FALLBACK_URL?.trim() || null
if (fallbackUrl && (!/^https?:\/\//i.test(fallbackUrl) || !URL.canParse(fallbackUrl))) throw new Error('DEMO_FALLBACK_URL 必须是 HTTP 或 HTTPS 地址')
export const random = (size = 32) => randomBytes(size).toString('hex')
