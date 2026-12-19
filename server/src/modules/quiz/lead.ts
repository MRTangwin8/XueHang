/**
 * 公开测验 → CRM 客户线索。
 * 测验开启「登记为客户线索」、作答者填了联系方式并同意使用说明时，交卷后：
 *   - 按联系方式（电话 / 邮箱 / 微信）找已有客户：找到就追加一条跟进记录，不重复建客户；
 *   - 找不到就新建一位客户放进公海（未分配负责人），来源「其他」，并追加跟进记录；
 *   - 从开始到交卷不足 15 秒的作答视为机器提交，不登记。
 * 跟进记录的记录人是测验的创建者，同时给他发站内提醒。
 */
import { prisma } from '../../lib/prisma'
import { notifyUser } from '../../lib/notify'
import { DICTS } from '../../dict'

const pickDict = (key: 'customerSources' | 'followMethods', want: string) => {
  const list = DICTS[key] as readonly string[]
  return list.includes(want) ? want : list[list.length - 1] ?? want
}

export async function registerLead(attemptId: number): Promise<number | null> {
  const a = await prisma.quizAttempt.findUnique({
    where: { id: attemptId },
    include: { paper: { select: { id: true, title: true, campusId: true, publicToLead: true, createdById: true } } },
  })
  if (!a || !a.paper?.publicToLead || a.studentId || !a.guestContact || a.customerId || a.status !== 'SUBMITTED') return null
  if (a.submittedAt && a.submittedAt.getTime() - a.startedAt.getTime() < 15_000) return null
  const contact = a.guestContact.trim()
  const digits = contact.replace(/[^\d]/g, '')
  const isEmail = /@/.test(contact)
  const isPhone = !isEmail && digits.length >= 7 && digits.length >= contact.replace(/[\s\-+()]/g, '').length - 1
  const or = isEmail ? [{ email: contact.toLowerCase() }, { email: contact }] : isPhone ? [{ phone: contact }, { phone: digits }] : [{ wechat: contact }]
  const existing = await prisma.customer.findFirst({ where: { deletedAt: null, OR: or }, orderBy: { id: 'asc' } })
  const authorId = a.paper.createdById ?? (await prisma.user.findFirst({ where: { deletedAt: null }, orderBy: { id: 'asc' }, select: { id: true } }))?.id
  if (!authorId) return null
  const result = a.total ? `${a.score} / ${a.maxScore}` : ''
  let customerId = existing?.id
  if (!customerId) {
    const campusId = a.paper.campusId ?? (await prisma.campus.findFirst({ where: { deletedAt: null }, orderBy: { sort: 'asc' }, select: { id: true } }))?.id
    if (!campusId) return null
    const c = await prisma.customer.create({
      data: {
        campusId, name: a.guestName || contact, ...(isEmail ? { email: contact } : isPhone ? { phone: contact } : { wechat: contact }),
        source: pickDict('customerSources', '其他'), intentLevel: 'C', status: 'NEW', note: `来自公开测验「${a.paper.title}」`,
      },
    })
    customerId = c.id
  }
  await prisma.followUp.create({
    data: { customerId, userId: authorId, method: pickDict('followMethods', '其他'), content: `完成公开测验「${a.paper.title}」，得分 ${result}` },
  })
  await prisma.customer.update({ where: { id: customerId }, data: { lastFollowAt: new Date() } })
  await prisma.quizAttempt.update({ where: { id: attemptId }, data: { customerId } })
  if (a.paper.createdById)
    await notifyUser(a.paper.createdById, `${existing ? '已有客户' : '新的客户线索'}完成了测验：${a.guestName ?? contact}`, {
      content: `「${a.paper.title}」得分 ${result}`, link: existing ? '/crm/all' : '/crm/pool',
    })
  return customerId
}
