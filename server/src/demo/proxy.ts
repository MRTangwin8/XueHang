import type { FastifyReply, FastifyRequest } from 'fastify'
import { request, type IncomingHttpHeaders } from 'node:http'
import { Transform } from 'node:stream'
import { AppError } from '../lib/errors'
import { current, expired, unavailable } from './pool'

export const limit = 10 * 1024 ** 2
export const oversized = () => new AppError(413, '体验站每次请求不能超过 10 MB', 'DEMO_SIZE')
export function cookies(values: string[], secure: boolean) {
  return values.filter(v => !/^\s*xh_demo=/i.test(v)).map(v => secure && !/;\s*secure\b/i.test(v) ? v + '; Secure' : v)
}

function clean(input: IncomingHttpHeaders) {
  const headers = { ...input }
  const connection = input.connection?.toLowerCase().split(',').map(v => v.trim()) ?? []
  for (const name of ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'x-demo-key', ...connection]) delete headers[name]
  return headers
}

// 通知、签到、LINE 绑定轮询和首页自动刷新不续期；写操作及其他业务读取续期。
const poll = /^\/api\/(common\/notifications|learning\/(portal\/checkin|checkin\/sessions\/\d+)|line\/me|service\/dashboard|common\/dicts|site|auth\/me)\/?$/

export function proxy(req: FastifyRequest, reply: FastifyReply, session: NonNullable<ReturnType<typeof current>>) {
  const { box } = session
  if (box.dead || !box.worker) throw unavailable()
  if (req.method !== 'GET' || !poll.test(req.url.split('?')[0])) session.last = Date.now()
  const headers = clean(req.headers)
  for (const name of Object.keys(headers)) {
    if (!/^(accept(-encoding|-language)?|authorization|content-(length|type|encoding)|cookie|if-.*|range|user-agent|x-(intake|quiz)-token)$/.test(name)) delete headers[name]
  }
  if (headers.cookie) headers.cookie = headers.cookie.split(';').filter(v => !/^\s*xh_demo\s*=/i.test(v)).join(';')
  return new Promise<void>((resolve, reject) => {
    const upstream = request({ hostname: '127.0.0.1', port: box.worker!.port, method: req.method, path: req.url, headers, agent: false }, res => {
      if (reply.sent || reply.raw.destroyed) return res.destroy()
      const out = clean(res.headers)
      if (out['set-cookie']) out['set-cookie'] = cookies(out['set-cookie'], req.protocol === 'https')
      out['cache-control'] = 'private, no-store'
      reply.hijack()
      reply.raw.writeHead(res.statusCode!, out)
      res.on('error', () => reply.raw.destroy())
      reply.raw.once('close', () => res.destroy())
      res.pipe(reply.raw)
      resolve()
    })
    upstream.setTimeout(60_000, () => upstream.destroy(new Error('timeout')))
    upstream.on('error', () => { req.raw.resume(); reject(box.dead ? expired() : unavailable()) })
    reply.raw.once('close', () => { upstream.destroy(); resolve() })
    req.raw.once('error', () => upstream.destroy())
    req.raw.once('aborted', () => upstream.destroy())
    let size = 0
    const meter = new Transform({ transform(chunk, _, done) {
      size += chunk.length
      if (size > limit) done(oversized())
      else done(null, chunk)
    } })
    meter.on('error', err => { reject(err); upstream.destroy(); req.raw.resume() })
    req.raw.pipe(meter).pipe(upstream)
  })
}
