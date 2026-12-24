/**
 * 清理过期的操作日志和站内通知（业务规则 → 数据清理，默认不清理）。
 * 日志只清理下列日常操作：学籍、成绩、收费、权限等记录是业务依据（学籍异动页直接读取），一律保留。
 */
import type { FastifyInstance } from 'fastify'
import { RULES } from '../../dict'
import { prisma } from '../../lib/prisma'
import { dayjs } from '../../lib/time'

const ROUTINE = [
  'Session', 'SessionSeries', 'CalendarFeed', 'Room', 'DailyReport', 'Assignment', 'AssignmentTarget', 'Submission',
  'Question', 'QuestionGroup', 'QuizAttempt', 'CourseUnit', 'CourseItem', 'MakeupPack', 'InterviewSlot', 'DocumentRequest', 'PrintRequest',
  'Notice', 'SharedFile', 'Survey', 'LineBindCode',
]
/** 每批删除的条数：分批提交，不长时间占用数据库 */
const BATCH = 500

async function drain(find: () => Promise<{ id: number }[]>, remove: (ids: number[]) => Promise<{ count: number }>) {
  let count = 0
  for (;;) {
    const rows = await find()
    if (rows.length) count += (await remove(rows.map(r => r.id))).count
    if (rows.length < BATCH) return count
  }
}

export async function cleanup(now = new Date()) {
  const before = (months: number) => ({ lt: dayjs(now).subtract(months, 'month').toDate() })
  const page = { select: { id: true }, orderBy: { id: 'asc' }, take: BATCH } as const
  let logs = 0, notices = 0
  if (RULES.logKeepMonths) {
    const where = { createdAt: before(RULES.logKeepMonths), OR: [{ entity: { in: ROUTINE } }, { entity: 'User', action: 'login' }] }
    logs = await drain(() => prisma.operationLog.findMany({ where, ...page }), ids => prisma.operationLog.deleteMany({ where: { id: { in: ids } } }))
  }
  if (RULES.noticeKeepMonths) {
    const where = { createdAt: before(RULES.noticeKeepMonths) }
    notices = await drain(() => prisma.notification.findMany({ where, ...page }), ids => prisma.notification.deleteMany({ where: { id: { in: ids } } }))
  }
  return { logs, notices }
}

export default function (app: FastifyInstance) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      const r = await cleanup()
      if (r.logs || r.notices) app.log.info(r, '已清理过期的操作日志和通知')
    } catch (e) {
      app.log.error(e, '数据清理任务异常')
    } finally {
      running = false
    }
  }
  const first = setTimeout(tick, 60_000).unref()
  const timer = setInterval(tick, 6 * 60 * 60_000).unref()
  app.addHook('onClose', async () => { clearTimeout(first); clearInterval(timer) })
}
