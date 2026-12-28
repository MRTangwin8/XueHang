import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { trustedProxies } from '../lib/trusted-proxies'
import { registerWebStatic } from '../lib/webstatic'
import { AppError, badRequest, notFound } from '../lib/errors'
import { pickLang, translate } from '../i18n'
import { DICTS, DICT_HIDDEN, RULES } from '../dict'
import { DEFAULT_PRESET, findPreset } from '../lib/presets-data'
import { fallbackUrl, idleMinutes, max, maxMinutes, random, warm } from './config'
import { due, init, refresh, retryRemovals, site, stopping, stopWorkers } from './workers'
import { current, drain, enter, expired, full, maintain, reclaim, unavailable } from './pool'
import { cookies, limit, oversized, proxy } from './proxy'
import { roleBody } from './roles'

await init()
const app = Fastify({ trustProxy: trustedProxies(process.env.TRUST_PROXY), bodyLimit: limit, forceCloseConnections: true })
const secret = random()
// 首页或状态查询就下发随机凭证，首次并发进入也共用一把锁；只接受网关签发的值。
function sign(nonce: string) { return createHmac('sha256', secret).update(nonce).digest('hex') }
function visitor(req: FastifyRequest, reply?: FastifyReply) {
  const value = req.headers.cookie?.match(/(?:^|;\s*)xh_demo=([a-f0-9]{128})(?:;|$)/)?.[1]
  if (value && timingSafeEqual(Buffer.from(value.slice(64)), Buffer.from(sign(value.slice(0, 64))))) return value
  if (!reply) return ''
  const nonce = random()
  const id = nonce + sign(nonce)
  reply.header('Set-Cookie', `xh_demo=${id}; Path=/; HttpOnly; SameSite=Lax${req.protocol === 'https' ? '; Secure' : ''}`)
  return id
}

app.setErrorHandler((error, req, reply) => {
  const status = (error as Error & { statusCode?: number }).statusCode
  const err = error instanceof AppError ? error : status === 413 ? oversized() : status && status < 500 ? badRequest('参数错误') : unavailable()
  reply.code(err.statusCode).send({ code: err.code, message: translate(err.message, pickLang(req.headers['accept-language'])), details: err.details })
})
app.addHook('onRequest', async (req, reply) => {
  if (Number(req.headers['content-length']) > limit) throw oversized()
  const path = req.url.split('?')[0]
  if (path.startsWith('/api/')) reply.header('Cache-Control', 'no-store')
  if (req.method === 'GET' && !/^\/(api|uploads|assets)\//.test(path) && (!path.includes('.') || path === '/index.html')) visitor(req, reply)
})
app.get('/api/health', async (_, reply) => {
  if (!site()) return reply.code(503).send({ ok: false, building: true })
  return { ok: true }
})
app.get('/api/install/status', async () => ({ installed: true }))
app.get('/api/demo/status', async (req, reply) => {
  const s = current(visitor(req, reply))
  return { active: !!s, role: s?.role ?? null, idleMinutes, maxMinutes, expiresAt: s ? new Date(s.end).toISOString() : null, full: !s && full(), fallbackUrl }
})
for (const action of ['enter', 'reset']) app.post(`/api/demo/${action}`, async (req, reply) => {
  const body = roleBody.safeParse(req.body)
  if (!body.success) throw badRequest('参数错误')
  // 刚启动时样板还没建好，等一会儿再分配
  if (!site() && building) await Promise.race([building, new Promise(r => setTimeout(r, 25_000).unref())])
  const result = await enter(visitor(req, reply), req.ip, body.data.role, action === 'reset', req.headers['accept-language'] ?? '')
  for (const value of cookies(result.cookies, req.protocol === 'https')) reply.header('Set-Cookie', value)
  return result.data
})

// 只解析网关自己的 JSON；业务请求在解析前转发，保留 multipart 边界和原始字节。
await app.register(async api => {
  api.removeAllContentTypeParsers()
  api.addContentTypeParser('*', (_req, stream, done) => done(null, stream))
  for (const url of ['/api/*', '/uploads/*']) api.all(url, async (req, reply) => {
    const path = req.url.split('?')[0].replace(/\/$/, '')
    if (path.startsWith('/api/demo/') || path.startsWith('/api/install/')) throw notFound()
    const s = current(visitor(req))
    if (s) return proxy(req, reply, s)
    if (req.method === 'GET') {
      if (path === '/api/site') return site() ?? { siteName: '学航' }
      if (path === '/api/auth/forgot/available') return { enabled: false }
      if (path === '/api/common/dicts') {
        const { studentCheckInIps, ...rules } = RULES
        const edu = { preset: DEFAULT_PRESET, customFields: [], ...findPreset(DEFAULT_PRESET)!.edu }
        return { dicts: DICTS, hidden: DICT_HIDDEN, rules: { ...rules, lineEnabled: false }, edu }
      }
    }
    throw expired()
  })
})
await registerWebStatic(app, true, true)
let building: Promise<void> | undefined
function update() {
  retryRemovals()
  if (building || !due()) return
  // 重建期间若有访客用旧样板新开，换完后预热的也换新
  building = refresh(reclaim).then(reclaim).catch(console.error).finally(() => { building = undefined })
}
const daily = setInterval(update, 60_000)
const sweep = setInterval(() => maintain(), 2000)
async function shutdown() {
  if (stopping) return
  clearInterval(daily)
  clearInterval(sweep)
  stopWorkers()
  await Promise.all([app.close(), building, drain()])
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
process.on('disconnect', shutdown)
const address = await app.listen({ host: process.env.HOST || '0.0.0.0', port: Number(process.env.PORT || 3001) })
console.log(`学航体验站 ${address}，最多 ${max} 份（含预热 ${warm} 份）`)
process.send?.({ address })
update()
