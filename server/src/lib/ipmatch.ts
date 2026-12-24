/**
 * IP / CIDR 匹配（学生自助签到的「只允许校内网络」）。支持 IPv4、IPv6、IPv4-mapped IPv6（::ffff:1.2.3.4）。
 *   ipAllowed('203.0.113.7', '203.0.113.0/24, 2001:db8::/32') → true
 */
import { isIP } from 'node:net'

/** 给只读（演示）账号看的 IP：只留第一位和最后一位，如 203.0.113.45 → 2.**.**.5 */
export function maskIp(ip: string): string
export function maskIp(ip: string | null): string | null
export function maskIp(ip: string | null) {
  if (!ip) return ip
  const v4 = ip.replace(/^::ffff:(?=\d+\.)/i, '')
  const dot = v4.includes('.') ? '.' : ':'
  return [v4[0], '**', '**', v4.at(-1)].join(dot)
}

function toBig(ip: string): { v: 4 | 6; n: bigint } | null {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped) ip = mapped[1]
  const kind = isIP(ip)
  if (kind === 4) return { v: 4, n: ip.split('.').reduce((acc, p) => (acc << 8n) + BigInt(Number(p)), 0n) }
  if (kind !== 6) return null
  const [head, tail] = ip.split('::')
  const h = head ? head.split(':') : []
  const t = tail !== undefined ? (tail ? tail.split(':') : []) : []
  // 末尾可能是 IPv4 写法
  const expand = (parts: string[]) => parts.flatMap((p) => (p.includes('.') ? (() => { const n = toBig(p)!.n; return [Number(n >> 16n).toString(16), Number(n & 0xffffn).toString(16)] })() : [p]))
  const hh = expand(h), tt = expand(t)
  const groups = tail !== undefined ? [...hh, ...Array(8 - hh.length - tt.length).fill('0'), ...tt] : hh
  if (groups.length !== 8) return null
  return { v: 6, n: groups.reduce((acc, g) => (acc << 16n) + BigInt(parseInt(g || '0', 16)), 0n) }
}

function parseRule(rule: string): { v: 4 | 6; net: bigint; bits: number } | null {
  const [addr, len] = rule.trim().split('/')
  const a = toBig(addr)
  if (!a) return null
  const max = a.v === 4 ? 32 : 128
  const bits = len === undefined ? max : Number(len)
  if (!Number.isInteger(bits) || bits < 0 || bits > max) return null
  const shift = BigInt(max - bits)
  return { v: a.v, net: (a.n >> shift) << shift, bits }
}

export const isIpRule = (rule: string) => parseRule(rule) !== null

export function ipAllowed(ip: string, rules: string): boolean {
  const list = rules.split(/[\s,，]+/).filter(Boolean)
  if (!list.length) return true
  const a = toBig(ip)
  if (!a) return false
  return list.some((r) => {
    const p = parseRule(r)
    if (!p || p.v !== a.v) return false
    const max = p.v === 4 ? 32 : 128
    const shift = BigInt(max - p.bits)
    return ((a.n >> shift) << shift) === p.net
  })
}
