import type { FastifyInstance } from 'fastify'
import { cleanUnused } from './files'

export default function (app: FastifyInstance) {
  const tick = () => cleanUnused().catch(err => app.log.error(err, '清理申请暂存文件失败'))
  const timer = setInterval(tick, 60 * 60_000).unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
