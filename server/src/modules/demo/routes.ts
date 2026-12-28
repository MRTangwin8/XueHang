import type { FastifyInstance } from 'fastify'
import { timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { roleBody, type Role } from '../../demo/roles'
import { conflict, notFound } from '../../lib/errors'
import { parse } from '../../lib/http'
import { prisma } from '../../lib/prisma'
import { assertNotLocked } from '../../lib/rateLimit'
import { portalAllowed, setFileCookie, signToken } from '../../plugins/auth'

export default async function (app: FastifyInstance) {
  if (process.env.DEMO_SANDBOX !== '1' || !process.env.DEMO_KEY) return
  const key = Buffer.from(process.env.DEMO_KEY)
  const ids: Record<Role, number> = JSON.parse(await readFile(path.join(process.env.DATA_DIR!, 'roles.json'), 'utf8'))
  app.post('/internal', { onRequest: async req => {
    const value = Buffer.from(String(req.headers['x-demo-key'] ?? ''))
    if (value.length !== key.length || !timingSafeEqual(value, key)) throw notFound()
  } }, async (req, reply) => {
    const { role } = parse(roleBody, req.body)
    const id = ids[role]
    const type = role === 'student' ? 'student' : 'staff'
    const unavailable = () => conflict('账号已停用或删除，请点击「恢复原状」')
    const check = (account: string) => {
      try { assertNotLocked(`${type}:${account.toLowerCase()}`, req.ip) } catch { throw unavailable() }
    }
    let hash: string
    if (type === 'student') {
      const s = await prisma.student.findFirst({ where: { id, deletedAt: null, portalEnabled: true } })
      if (!s?.portalPasswordHash || !portalAllowed(s.status)) throw unavailable()
      check(s.studentNo)
      hash = s.portalPasswordHash
    } else {
      const u = await prisma.user.findFirst({ where: { id, deletedAt: null, status: 'ACTIVE' } })
      if (!u) throw unavailable()
      check(u.staffNo)
      hash = u.passwordHash
    }
    const token = signToken(app, type, id, hash)
    setFileCookie(req, reply, token)
    return { token, type, path: type === 'student' ? '/portal' : '/' }
  })
}
