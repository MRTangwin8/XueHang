import type { FastifyInstance } from 'fastify'
import { cleanOnce } from '../../lib/once'
import { prisma } from '../../lib/prisma'

export default function (app: FastifyInstance) {
  const clean = () => cleanOnce(prisma).catch(e => app.log.error(e))
  const timer = setInterval(clean, 3600000).unref()
  void clean()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
