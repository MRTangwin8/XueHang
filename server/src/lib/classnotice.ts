import { prisma } from './prisma'
import { notifyStudent } from './notify'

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
  /** 提醒里的跳转链接（默认学生端通知详情） */
  link?: string
  publishedAt?: Date
  createdAt?: Date
}) {
  const g = await prisma.classGroup.findFirst({
    where: { id: opts.classGroupId, deletedAt: null },
    select: { id: true, campusId: true, students: { where: { student: { deletedAt: null } }, select: { studentId: true } } },
  })
  if (!g) return null
  const createdAt = opts.createdAt ?? new Date()
  const publishedAt = opts.publishedAt ?? createdAt
  const immediate = publishedAt <= createdAt
  const n = await prisma.notice.create({
    data: {
      campusId: g.campusId,
      classGroupId: g.id,
      audience: 'STUDENT',
      title: opts.title,
      content: opts.content,
      authorId: opts.authorId ?? null,
      createdAt, publishedAt,
      dispatchedAt: immediate ? createdAt : null,
    },
  })
  if (immediate && opts.notify !== false) {
    const link = opts.link ?? `/portal/notices?id=${n.id}`
    for (const { studentId } of g.students) await notifyStudent(studentId, opts.title, { link })
  }
  return n
}
