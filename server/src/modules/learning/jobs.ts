/** 学员预警：启动 60 秒后算一次，之后每小时一次（同一时间只跑一轮） */
import type { FastifyInstance } from 'fastify'
import { computeAlerts } from './alerts'

let running = false
async function tick(app: FastifyInstance) {
  if (running) return
  running = true
  try {
    const r = await computeAlerts()
    if (r.created || r.resolved || r.notified) app.log.info(r, '[alerts] 学员预警已更新')
  } catch (e) {
    app.log.error(e, '[alerts] 学员预警计算失败')
  } finally {
    running = false
  }
}

export default function (app: FastifyInstance) {
  setTimeout(() => void tick(app), 60_000).unref()
  setInterval(() => void tick(app), 3_600_000).unref()
}
