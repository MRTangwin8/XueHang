import { prisma, type Tx } from './prisma'
import { mailIfEnabled } from './notify'
import { badRequest } from './errors'

export const noticeLinks = (id: number) => [`/portal/notices/${id}`, `/portal/notices?id=${id}`]

export async function notifyClass(tx: Tx, id: number, classGroupId: number, title: string, link: string) {
  const members = await tx.classGroupStudent.findMany({
    where: { classGroupId, student: { deletedAt: null } },
    select: { studentId: true, student: { select: { email: true } } },
  })
  const existing = await tx.notification.findMany({ where: { link: { in: noticeLinks(id) } }, select: { studentId: true } })
  const already = new Set(existing.map(e => e.studentId))
  const targets = members.filter(m => !already.has(m.studentId))
  if (targets.length) await tx.notification.createMany({ data: targets.map(({ studentId }) => ({ studentId, title, link })) })
  return targets
}

/**
 * 发布一条课程公告（只给该班课当前在班的学员看），并给这些学员发站内提醒。
 * 课程公告页面、任课老师手动发公告、学期时间割的「讲义通知」都走这里，保证可见范围一致。
 * 返回新公告；班课不存在或已删除时返回 null。
 */
export async function createClassNotice(opts: {
  classGroupId: number
  title: string
  /** 纯文本 */
  content: string
  authorId?: number | null
  /** 是否同时给在班学员发站内提醒（默认发） */
  notify?: boolean
  pinned?: boolean
  /** 提醒里的跳转链接（默认学生端通知详情） */
  link?: string
  publishedAt?: Date
  createdAt?: Date
}) {
  if (Buffer.byteLength(opts.content) > 65000) throw badRequest('公告正文太长，请缩短后重试')
  const createdAt = opts.createdAt ?? new Date()
  const publishedAt = opts.publishedAt ?? createdAt
  const immediate = publishedAt <= createdAt
  const group = await prisma.classGroup.findFirst({ where: { id: opts.classGroupId, deletedAt: null }, select: { id: true, campusId: true } })
  if (!group) return null
  const result = await prisma.$transaction(async tx => {
    const n = await tx.notice.create({ data: {
      campusId: group.campusId, classGroupId: group.id, audience: 'STUDENT', pinned: opts.pinned,
      title: opts.title, content: opts.content, authorId: opts.authorId ?? null,
      createdAt, publishedAt, dispatchedAt: immediate ? createdAt : null,
    } })
    const link = opts.link ?? `/portal/notices?id=${n.id}`
    const targets = immediate && opts.notify !== false ? await notifyClass(tx, n.id, group.id, n.title, link) : []
    return { n, targets, link }
  })
  for (const { student } of result.targets) void mailIfEnabled(student.email, result.n.title, { link: result.link })
  return result.n
}
