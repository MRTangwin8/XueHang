import { runUpgrades } from './lib/upgrades'
import { ensureMembers, syncMembers } from './lib/membership'
import { RULES } from './dict'
import Fastify, { type FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Prisma } from './generated/prisma/client'
import { ZodError } from 'zod'
import authPlugin, { authorizeFileRequest, filePrincipal } from './plugins/auth'
import { canReadFile, HW_URL } from './modules/homework/service'
import { canReadCourseFile, COURSE_URL } from './modules/course/service'
import { APP_URL, canReadApplicationFile } from './modules/application/files'
import { canRead as canReadIntake } from './modules/intake/files'
import { AppError, notFound } from './lib/errors'
import { limitDemoUpload, UPLOAD_ROOT } from './lib/upload'
import { loadSettings } from './lib/rules'
import { VERSION_INFO } from './lib/version'
import { pickLang, translate } from './i18n'
import { registerCompression } from './lib/compress'
import { registerWebStatic } from './lib/webstatic'
import { trustedProxies } from './lib/trusted-proxies'
export { trustedProxies }

const here = path.dirname(fileURLToPath(import.meta.url))

/**
 * 模块自动注册：src/modules/<name>/routes.ts 默认导出 `async (app) => {}`，
 * 挂载到 /api/<name>。可选 src/modules/<name>/jobs.ts 默认导出 `(app) => void` 启动定时任务。
 * 新增模块无需修改本文件。
 */
async function registerModules(app: FastifyInstance, startJobs: boolean) {
  const dir = path.join(here, 'modules')
  for (const name of readdirSync(dir).sort()) {
    if (name === 'demo' && process.env.DEMO_SANDBOX !== '1') continue
    for (const ext of ['.ts', '.js']) {
      const routes = path.join(dir, name, `routes${ext}`)
      if (existsSync(routes)) {
        const mod = await import(pathToFileURL(routes).href)
        await app.register(mod.default, { prefix: `/api/${name}` })
        break
      }
    }
    if (!startJobs) continue
    for (const ext of ['.ts', '.js']) {
      const jobs = path.join(dir, name, `jobs${ext}`)
      if (existsSync(jobs)) {
        const mod = await import(pathToFileURL(jobs).href)
        app.addHook('onReady', async () => mod.default(app))
        break
      }
    }
  }
}

export async function buildApp(opts: { logger?: boolean; jobs?: boolean } = {}) {
  const sandbox = process.env.DEMO_SANDBOX === '1'
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: trustedProxies(process.env.TRUST_PROXY), bodyLimit: 1024 * 1024 })

  // 前端经同源代理访问 API，默认不开放跨域；确需跨域时用 CORS_ORIGIN=https://a.com,https://b.com
  const origins = process.env.CORS_ORIGIN?.split(',').map((s) => s.trim()).filter(Boolean)
  if (origins?.length) await app.register(cors, { origin: origins })
  // 单文件大小上限由「业务规则」uploadMaxMB 决定（lib/upload.ts 每次上传时读取），这里设硬上限 100MB
  await app.register(multipart, { limits: { fileSize: 100 * 1024 * 1024, files: 1, fields: 10 } })
  if (sandbox) app.addHook('preHandler', async (req, reply) => {
    if (req.isMultipart()) limitDemoUpload(req)
    const url = req.routeOptions.url
    if (url === '/api/auth/forgot/available') return reply.send({ enabled: false })
    if (url === '/api/auth/forgot' || url === '/api/guardian/:id/:contactId/send' || url === '/api/rollcall/cases/:id/resend' ||
      (url === '/api/intake/applicants/:id/link' && (req.body as { email?: boolean })?.email)) throw new AppError(403, '体验站不发送邮件')
    if (url === '/api/line/check' || url === '/api/line/test' || url === '/api/line/webhook') throw new AppError(403, '体验站不连接 LINE')
  })
  await app.register(authPlugin)
  registerCompression(app)

  // 安全响应头
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('X-Frame-Options', 'DENY')
    const pathname = _req.url.split('?')[0]
    const noStore = /^\/(?:api\/registrar\/)?verify\/?$/.test(pathname) || /^\/intake\/upload\/?$/.test(pathname) || pathname.startsWith('/api/intake-public/')
    if (noStore) reply.header('Cache-Control', 'no-store')
    const briefing = noStore || /^\/guardian\/view\/?$/.test(pathname)
    reply.header('Referrer-Policy', briefing ? 'no-referrer' : 'same-origin')
    if (briefing) reply.header('X-Robots-Tag', 'noindex, nofollow')
    reply.header('Cross-Origin-Resource-Policy', 'same-origin')
  })

  // 上传文件需登录后才能访问（Cookie 或 Bearer），防止文件地址外泄后被任意下载
  app.addHook('onRequest', async (req, reply) => {
    if (/^\/verify\/?$/.test(req.url.split('?')[0]) && !RULES.academicEnabled) return reply.code(404).send()
    if (!req.url.startsWith('/uploads/')) return
    // 站点 Logo 目录公开（登录页需要显示）；路径中含 .. 或编码字符的一律走鉴权
    if (/^\/uploads\/public\/[0-9a-f]{32}\.(png|jpe?g|webp)$/.test(req.url)) return
    // 作业文件、课程资料：逐个文件鉴权（不走「登录即可访问」）
    // 作业文件：只有本人、该作业的老师和可管理的教务能看
    // 先把地址解码、规范化再判断，避免用 %68w、..、大小写、反斜杠等写法绕过
    const raw = req.url.split('?')[0]!
    let norm: string
    try {
      norm = path.posix.normalize(decodeURIComponent(raw).replace(/\\/g, '/')).toLowerCase()
    } catch {
      return reply.status(400).send({ code: 'BAD_REQUEST', message: '非法路径' })
    }
    // 第一级目录名去掉 Windows 会忽略的结尾点 / 空格和 :流名 后再比较（hw. 、hw::$DATA 都指向 hw）
    const top = (norm.split('/')[2] ?? '').split(':')[0]!.replace(/[. ]+$/, '')
    if (top === 'intake') {
      reply.header('Cache-Control', 'private, no-store')
      const p = await filePrincipal(app, req)
      if (!p || !await canReadIntake(p, raw)) return reply.status(404).send({ code: 'NOT_FOUND', message: '文件不存在' })
      return
    }
    if (top === 'hw') {
      const p = await filePrincipal(app, req)
      if (!p) return reply.status(401).send({ code: 'UNAUTHORIZED', message: '请先登录' })
      if (!HW_URL.test(raw) || !(await canReadFile(p, raw))) return reply.status(404).send({ code: 'NOT_FOUND', message: '文件不存在' })
      return
    }
    // 课程资料：上传者本人，或引用它的条目对此人可见（老师能管理该班 / 学生在班且单元已公开）
    if (top === 'course') {
      const p = await filePrincipal(app, req)
      if (!p) return reply.status(401).send({ code: 'UNAUTHORIZED', message: '请先登录' })
      if (!COURSE_URL.test(raw) || !(await canReadCourseFile(p, raw))) return reply.status(404).send({ code: 'NOT_FOUND', message: '文件不存在' })
      return
    }
    // 各种申请的附件和办理结果：申请人本人、当前或经手的审批人、数据范围内有审批权限的教务
    if (top === 'app') {
      const p = await filePrincipal(app, req)
      if (!p) return reply.status(401).send({ code: 'UNAUTHORIZED', message: '请先登录' })
      if (!APP_URL.test(raw) || !(await canReadApplicationFile(p, raw))) return reply.status(404).send({ code: 'NOT_FOUND', message: '文件不存在' })
      return
    }
    if (!(await authorizeFileRequest(app, req))) return reply.status(401).send({ code: 'UNAUTHORIZED', message: '请先登录' })
  })

  mkdirSync(UPLOAD_ROOT, { recursive: true })
  await app.register(fastifyStatic, { root: UPLOAD_ROOT, prefix: '/uploads/', decorateReply: true, list: false, dotfiles: 'deny', index: false })

  app.setErrorHandler((err, req, reply) => {
    const lang = pickLang(req.headers['accept-language'])
    const message = (value: string) => translate(value, lang)
    const details = (value: unknown) => Array.isArray(value) ? value.map((item: unknown) => {
      if (item && typeof item === 'object' && 'message' in item && typeof item.message === 'string') {
        return { ...item, message: message(item.message) }
      }
      return item
    }) : value
    if (req.routeOptions.url === '/api/registrar/verify' && (err as { statusCode?: number }).statusCode !== 429) {
      const missing = notFound()
      return reply.status(404).send({ code: missing.code, message: message(missing.message) })
    }
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send({ code: err.code, message: message(err.message), details: details(err.details) })
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({
        code: 'BAD_REQUEST', message: message(err.issues[0]?.message ?? '参数错误'), details: details(err.issues),
      })
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') return reply.status(409).send({ code: 'DUPLICATE', message: message('数据重复（唯一字段已存在）') })
      if (err.code === 'P2034') return reply.status(409).send({ code: 'CONFLICT', message: message('数据刚被其他人修改，请重试') })
      if (err.code === 'P2025') return reply.status(404).send({ code: 'NOT_FOUND', message: message('记录不存在') })
      if (err.code === 'P2003') return reply.status(409).send({ code: 'FK', message: message('存在关联数据，无法操作') })
    }
    const status = (err as { statusCode?: number }).statusCode
    if (status && status < 500) return reply.status(status).send({ code: 'ERROR', message: message((err as Error).message) })
    req.log.error(err)
    return reply.status(500).send({ code: 'INTERNAL', message: message('服务器内部错误') })
  })

  // 查询参数中的空字符串视为未传（前端筛选框清空后常发 ?month=&status=），避免可选参数校验失败
  app.addHook('preHandler', async (req) => {
    const q = req.query as Record<string, unknown> | undefined
    if (q && typeof q === 'object') for (const k of Object.keys(q)) if (q[k] === '') delete q[k]
  })

  app.get('/api/health', async () => ({ ok: true, ...VERSION_INFO }))
  // 安装向导在切换到正式应用后据此确认安装完成
  app.get('/api/install/status', async () => ({ installed: true }))
  // 业务规则与下拉选项（后台可配置）在注册模块、启动定时任务之前载入
  await runUpgrades()
  await syncMembers()
  app.addHook('preHandler', async () => ensureMembers())
  if (opts.jobs ?? true) {
    const timer = setInterval(() => void ensureMembers().catch(err => app.log.error(err)), 10_000)
    timer.unref()
    app.addHook('onClose', async () => { clearInterval(timer) })
  }
  await loadSettings()
  await registerModules(app, opts.jobs ?? true)
  // 有前端构建产物（web/dist）时由后端直接提供页面
  if (await registerWebStatic(app, false)) app.log.info('已启用内置前端页面（web/dist）')
  return app
}
