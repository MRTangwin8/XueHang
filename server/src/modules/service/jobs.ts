import type { FastifyInstance } from 'fastify'
import { dispatchScheduledClassNotices } from './notices'
import { retryWageSync } from './wage-rules'

/** 到点后按当时的班级名单通知，应用关闭时停止轮询。 */
export default function (app: FastifyInstance) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try { await dispatchScheduledClassNotices() }
    catch (err) { app.log.error(err, '定时课程公告提醒失败') }
    try { await retryWageSync(app.log) }
    catch (err) { app.log.error(err, '自动工资重试失败') }
    finally { running = false }
  }
  const timer = setInterval(tick, 60_000).unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
