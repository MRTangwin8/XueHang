import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { AppError } from '../../lib/errors'
import { pickLang, translate, type Lang } from '../../i18n'
import { portalAllowed, type Principal } from '../../plugins/auth'
import { request, secretOf, settings } from './service'

const minute = 60000
const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const hash = (code: string) => createHash('sha256').update(code).digest('hex')
export const owner = (p: Principal) => p.type === 'staff' ? { userId: p.id } : { studentId: p.id }
export async function issue(p: Principal, lang: Lang) {
  const code = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('')
  const expiresAt = new Date(Date.now() + 10 * minute)
  const data = { codeHash: hash(code), lang, expiresAt }
  const entityId = `${p.type}:${p.id}`
  await prisma.$transaction(async tx => {
    const where = owner(p)
    await tx.lineBindCode.upsert({ where, create: { ...where, ...data }, update: data })
    const log = { entity: 'LineBindCode', entityId, action: 'issue' }
    if (await tx.operationLog.count({ where: { ...log, createdAt: { gt: new Date(Date.now() - 60 * minute) } } }) >= 10)
      throw new AppError(429, '每小时最多生成 10 次绑定码')
    await tx.operationLog.create({ data: { ...log, userId: p.type === 'staff' ? p.id : null } })
  })
  return { code, expiresAt }
}
const guide = '请在个人设置或学生端打开 LINE 通知，发送绑定码。'
const invalid = '绑定码无效或已过期，请重新生成。'
const taken = '这个 LINE 已绑定其他账号，请先在原账号解绑'
const fallback = {
  [guide]: ['学校サイトで連携コードを取得して送信してください。', 'Send the code from LINE notifications in your school account.'],
  [invalid]: ['コードが無効です。再発行してください。', 'Invalid or expired code. Get a new one.'],
}
function message(text: keyof typeof fallback, lang?: string) {
  if (lang) return translate(text, pickLang(lang))
  const short = (l: Lang, i: number) => translate(text, l) === text ? fallback[text][i] : translate(text, l)
  return [short('ja', 0), text, short('en', 1)].join('\n')
}
async function consume(code: string, lineUserId: string) {
  const codeHash = hash(code)
  return prisma.$transaction(async tx => {
    const row = await tx.lineBindCode.findUnique({ where: { codeHash } })
    if (!row || !(await tx.lineBindCode.deleteMany({ where: { codeHash, expiresAt: { gt: new Date() } } })).count) return
    const { userId, studentId, lang } = row
    const account = userId ? await tx.user.findFirst({ where: { id: userId, status: 'ACTIVE', deletedAt: null,
      roles: { none: { role: { readOnly: true } } } }, select: { name: true, status: true } }) : studentId ? await tx.student.findFirst({
      where: { id: studentId, deletedAt: null, portalEnabled: true }, select: { name: true, status: true } }) : null
    if (!account || (studentId && !portalAllowed(account.status))) return
    const existing = await tx.lineBinding.findUnique({ where: { lineUserId } })
    if (existing && (existing.userId !== userId || existing.studentId !== studentId)) return translate(taken, pickLang(existing.lang))
    // 换绑必须换主键：旧账号已排队的消息不能投给新 LINE。
    await tx.lineBinding.deleteMany({ where: { userId, studentId } })
    const binding = await tx.lineBinding.create({ data: { userId, studentId, lineUserId, lang, boundAt: new Date() } })
    await tx.operationLog.create({ data: { action: 'bind', entity: 'LineBinding', entityId: String(binding.id), userId } })
    return translate(`绑定成功：${account.name}`, pickLang(lang))
  })
}
const event = z.object({ type: z.string(), mode: z.string().optional(), webhookEventId: z.string().optional(), timestamp: z.number().optional(),
  source: z.object({ type: z.string(), userId: z.string().min(1).optional() }), replyToken: z.string().optional(),
  message: z.object({ type: z.string(), text: z.string().optional() }).optional() })
interface Limits { errors: number[]; muted: number; guided: number }
export async function webhook(app: FastifyInstance) {
  const seen = new Map<string, number>(), limits = new Map<string, Limits>()
  const timer = setInterval(() => {
    const now = Date.now()
    for (const [id, until] of seen) if (until < now) seen.delete(id)
    for (const [id, l] of limits) if (Math.max(l.guided, l.muted, (l.errors.at(-1) ?? 0) + 10 * minute) < now) limits.delete(id)
  }, 10 * minute).unref()
  app.addHook('onClose', async () => clearInterval(timer))
  app.removeContentTypeParser('application/json')
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (_req, bytes, done) => done(null, bytes))
  app.post('/webhook', { bodyLimit: 1024 * 1024 }, async (req, reply) => {
    const s = await settings(), secret = secretOf(s)
    if (!s.enabled || !secret || !Buffer.isBuffer(req.body)) return reply.code(404).send()
    const sig = Buffer.from(String(req.headers['x-line-signature'] ?? ''))
    const expected = Buffer.from(createHmac('sha256', secret).update(req.body).digest('base64'))
    if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return reply.code(401).send()
    let events: unknown[]
    try { events = z.object({ events: z.array(z.unknown()) }).parse(JSON.parse(req.body.toString())).events }
    catch { return reply.code(400).send() }
    for (const raw of events) {
      const parsed = event.safeParse(raw)
      if (!parsed.success) continue
      const e = parsed.data, id = e.source.userId, key = e.webhookEventId, now = Date.now()
      if (!id || e.source.type !== 'user' || e.mode === 'standby' || (key && seen.has(key))) continue
      if (key) seen.set(key, now + 1440 * minute)
      try {
        if (e.type === 'unfollow') {
          if (e.timestamp) await prisma.lineBinding.deleteMany({ where: { lineUserId: id, boundAt: { lte: new Date(e.timestamp) } } })
          continue
        }
        if (e.type !== 'follow' && !(e.type === 'message' && e.message?.type === 'text')) continue
        const l = limits.get(id) ?? { errors: [], muted: 0, guided: 0 }
        limits.set(id, l)
        const code = (e.message?.text ?? '').normalize('NFKC').replace(/\s/g, '').toUpperCase()
        const looksLikeCode = /^[A-Z0-9]{8}$/.test(code)
        if (l.muted > now) continue
        let text = looksLikeCode ? await consume(code, id) : undefined
        if (!text) {
          if (l.muted > now) continue
          if (looksLikeCode) {
            l.errors = l.errors.filter(t => t > now - 10 * minute).concat(now)
            if (l.errors.length >= 5) l.muted = now + 10 * minute
          } else {
            if (l.guided > now) continue
            l.guided = now + 60 * minute
          }
          const b = await prisma.lineBinding.findUnique({ where: { lineUserId: id } })
          text = message(looksLikeCode ? invalid : guide, b?.lang)
        }
        if (e.replyToken) void request(s, 'message/reply', { replyToken: e.replyToken, messages: [{ type: 'text', text }] })
      } catch (err) { if (key) seen.delete(key); throw err }
    }
    return { ok: true }
  })
}
