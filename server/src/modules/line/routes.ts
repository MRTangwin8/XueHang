import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { digest, stale } from '../../lib/version-guard'
import { audit } from '../../lib/audit'
import { absoluteLink } from '../../lib/mail'
import { badRequest, notFound } from '../../lib/errors'
import { parse, pageArgs, pageQuery, paged, zIdParam } from '../../lib/http'
import { sealSecret } from '../../lib/secret'
import { anyUser, campusLimit, perm, staff, type StaffPrincipal } from '../../plugins/auth'
import { pickLang, translate } from '../../i18n'
import { change, kinds, push, request, secretOf, settings, tokenOf, type Settings } from './service'
import { issue, owner, webhook } from './webhook'
import { blocked, recordFailure } from './jobs'
import { RULES } from '../../dict'

function scope(me: StaffPrincipal, q?: string) {
  const ids = campusLimit(me)
  const base = { deletedAt: null, ...(ids && { campusId: { in: ids } }) }
  const contains = { contains: q }
  return { OR: [
    { user: { ...base, ...(q && { OR: [{ name: contains }, { staffNo: contains }] }) } },
    { student: { ...base, ...(q && { OR: [{ name: contains }, { studentNo: contains }] }) } },
  ] }
}
const hook = () => absoluteLink('/api/line/webhook')
function versions(s: Settings) {
  return { enabled: digest(s.enabled), kinds: digest(s.kinds), secret: digest(s.secretEnc), token: digest(s.tokenEnc) }
}
async function view(s: Settings, me: StaffPrincipal) {
  const demo = me.readOnly
  return { versions: versions(s), enabled: s.enabled, kinds: s.kinds, hasSecret: !!secretOf(s), hasToken: !!tokenOf(s),
    basicId: demo ? '@example' : s.basicId, displayName: demo ? 'Example School' : s.displayName,
    webhook: demo ? 'https://example.org/api/line/webhook' : await hook(), quota: s.quota, lastError: s.lastError,
    quotaBlockedUntil: s.quotaBlockedUntil, boundCount: await prisma.lineBinding.count({ where: scope(me) }) }
}
const config = z.object({ versions: z.record(z.string(), z.string()).optional(), enabled: z.boolean().optional(), kinds: z.array(z.enum(kinds)).optional(),
  secret: z.string().trim().max(512).optional(), token: z.string().trim().max(4096).optional() })
const number = (v: unknown) => typeof v === 'number' ? v : undefined
const string = (v: unknown) => typeof v === 'string' ? v : undefined
export default async function (app: FastifyInstance) {
  await app.register(webhook)
  const admin = { preHandler: perm('system.line') }, mine = { preHandler: anyUser }
  app.get('/settings', admin, async req => view(await settings(), staff(req)))
  app.put('/settings', admin, async req => {
    const b = parse(config, req.body)
    const site = await hook()
    const saved = await change(s => {
      const current = versions(s)
      for (const field of Object.keys(current) as (keyof typeof current)[]) {
        if (b[field] !== undefined && b.versions?.[field] && b.versions[field] !== current[field]) throw stale()
      }
      const enabled = b.enabled ?? s.enabled
      if (enabled && !site) throw badRequest('请先在「邮件（SMTP）设置」中填写系统访问地址')
      if (b.secret) s.secretEnc = sealSecret('line.secret', b.secret)
      if (b.token && b.token !== tokenOf(s)) {
        s.tokenEnc = sealSecret('line.token', b.token)
        delete s.basicId; delete s.displayName; delete s.quota; delete s.authBlockedUntil
      }
      if (enabled && (!secretOf(s) || !tokenOf(s))) throw badRequest('请先填写 LINE 的两个密钥')
      if (enabled && !s.enabled) s.enabledSince = new Date().toISOString()
      s.enabled = enabled
      if (b.kinds) s.kinds = [...new Set(b.kinds)]
    })
    await audit(req, 'update', 'Setting', 'line', { enabled: saved.enabled, kinds: saved.kinds })
    return view(saved, staff(req))
  })
  app.post('/check', admin, async req => {
    const s = await settings()
    if (!tokenOf(s)) throw badRequest('请先填写 LINE 的两个密钥')
    const [info, quota, used] = await Promise.all(['info', 'message/quota', 'message/quota/consumption'].map(p => request(s, p)))
    const failed = [info, quota, used].find(r => r.status !== 200)
    const saved = await change(current => {
      if (current.tokenEnc !== s.tokenEnc) throw badRequest('设置已变更，请重试')
      if (info.status === 200) {
        current.basicId = string(info.data.basicId) ?? current.basicId
        current.displayName = string(info.data.displayName) ?? current.displayName
      }
      current.quota = { value: number(quota.data.value), unlimited: quota.data.type === 'none', totalUsage: number(used.data.totalUsage) }
      if (failed) current.lastError = { at: new Date().toISOString(), code: String(failed.status || 'NETWORK') }
      else if (!blocked(current, new Date())) delete current.lastError
    })
    await audit(req, 'test', 'Setting', 'line')
    if (info.status !== 200) throw badRequest('无法连接 LINE，请检查密钥和网络')
    return view(saved, staff(req))
  })
  app.post('/test', admin, async req => {
    const b = await prisma.lineBinding.findUnique({ where: owner(req.user) })
    if (!b) throw badRequest('请先在个人设置中绑定 LINE')
    const s = await settings()
    if (!s.enabled) throw badRequest('学校尚未开通 LINE 通知')
    if (blocked(s, new Date())) throw badRequest('LINE 暂停发送，请检查最近错误')
    const result = await push(s, b.lineUserId, translate('这是一条 LINE 测试通知', pickLang(b.lang)), randomUUID())
    await audit(req, 'test', 'Setting', 'line', { status: result.status })
    if (![200, 409].includes(result.status)) {
      await recordFailure(result.status, result.monthly, new Date())
      throw badRequest('测试发送失败，请检查密钥和本月额度')
    }
    return { ok: true }
  })
  app.get('/me', mine, async req => {
    const s = await settings(), b = await prisma.lineBinding.findUnique({ where: owner(req.user) })
    const basicId = req.user.type === 'staff' && req.user.readOnly ? 'example' : s.basicId?.replace(/^@/, '')
    const readOnly = req.user.type === 'staff' ? req.user.readOnly : RULES.academicEnabled && req.user.status === 'GRADUATED'
    return { enabled: s.enabled, readOnly, bound: !!b, boundAt: b?.boundAt ?? null,
      friendUrl: s.enabled && basicId ? 'https://line.me/R/ti/p/%40' + encodeURIComponent(basicId) : null }
  })
  app.post('/me/code', mine, async (req, reply) => {
    if (!(await settings()).enabled) throw badRequest('学校尚未开通 LINE 通知')
    reply.header('Cache-Control', 'no-store')
    return issue(req.user, pickLang(req.headers['accept-language']))
  })
  app.delete('/me', mine, async req => {
    const where = owner(req.user)
    await prisma.$transaction([prisma.lineBindCode.deleteMany({ where }), prisma.lineBinding.deleteMany({ where })])
    await audit(req, 'unbind', 'LineBinding', null, where)
    return { ok: true }
  })
  app.get('/bindings', admin, async req => {
    const q = parse(pageQuery.extend({ q: z.string().trim().max(100).optional() }), req.query)
    const where = scope(staff(req), q.q)
    const rows = await prisma.lineBinding.findMany({ where, ...pageArgs(q), orderBy: { id: 'desc' }, select: {
      id: true, boundAt: true, user: { select: { name: true, staffNo: true } }, student: { select: { name: true, studentNo: true } },
    } })
    return paged(rows, await prisma.lineBinding.count({ where }), q)
  })
  app.delete('/bindings/:id', admin, async req => {
    const { id } = parse(zIdParam, req.params)
    await prisma.$transaction(async tx => {
      const where = { id, ...scope(staff(req)) }
      const b = await tx.lineBinding.findFirst({ where, select: { userId: true, studentId: true } })
      if (!b) throw notFound()
      await tx.lineBindCode.deleteMany({ where: b })
      await tx.lineBinding.deleteMany({ where })
    })
    await audit(req, 'unbind', 'LineBinding', id)
    return { ok: true }
  })
}
