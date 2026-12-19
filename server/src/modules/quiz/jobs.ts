/** 测验：每 5 分钟把已过截止时间仍在作答中的记录按已保存的答案自动交卷 */
import type { FastifyInstance } from 'fastify'
import { prisma } from '../../lib/prisma'
import { submitAttempt } from './service'

export default function (app: FastifyInstance) {
  const tick = async () => {
    try {
      const due = await prisma.quizAttempt.findMany({ where: { status: 'IN_PROGRESS', deadlineAt: { lt: new Date(Date.now() - 60_000) } }, select: { id: true }, take: 200 })
      for (const a of due) await submitAttempt(a.id)
      if (due.length) app.log.info(`测验自动交卷 ${due.length} 份`)
    } catch (e) {
      app.log.error(e, '测验自动交卷失败')
    }
  }
  setTimeout(tick, 20_000).unref()
  setInterval(tick, 5 * 60_000).unref()
}
