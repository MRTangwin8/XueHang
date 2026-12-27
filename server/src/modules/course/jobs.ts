/**
 * 课程内容定时任务（每 5 分钟）：
 * 1. 到了定时公开时间的单元：记首次公开时间、把单元里的测验指派给本班
 * 2. 通知：已公开、要通知、还没通知过、且有学生能看到的内容的单元 → 按学员合并成一条通知
 *    （保存时不立即通知：给老师留出撤回的时间，也避免连续建几个单元时连发几条）
 * 3. 清理：上传后 3 天还没被任何条目用过的课程文件
 */
import type { FastifyInstance } from 'fastify'
import { unlink } from 'node:fs/promises'
import { prisma } from '../../lib/prisma'
import { notifyStudent } from '../../lib/notify'
import { uploadPath } from '../../lib/upload'
import { RULES } from '../../dict'
import { visibleContent, memberIds, syncVisible, visibleUnitWhere } from './service'

export async function notifyPublished(now = new Date()) {
  await syncVisible({ publishedAt: null }, now)
  const units = await prisma.courseUnit.findMany({
    where: { ...visibleUnitWhere(now), notify: true, notifiedAt: null, classGroup: { deletedAt: null } },
    select: {
      id: true, title: true, classGroupId: true, classGroup: { select: { name: true } },
      items: { where: { deletedAt: null }, select: { kind: true, paperId: true, assignmentId: true } },
    },
    take: 300,
  })
  if (!units.length) return 0
  const visible = await visibleContent(units.flatMap((u) => u.items))
  const perStudent = new Map<number, { classGroupId: number; className: string; title: string; unitId: number }[]>()
  for (const u of units) {
    const recipients = (await memberIds(u.classGroupId)).filter((sid) => visible(u, sid))
    if (!recipients.length) continue
    const claimed = await prisma.courseUnit.updateMany({
      where: { id: u.id, ...visibleUnitWhere(now), notify: true, notifiedAt: null }, data: { notifiedAt: now },
    })
    if (!claimed.count || !RULES.portalModules.includes('course')) continue
    for (const sid of recipients) {
      ;(perStudent.get(sid) ?? perStudent.set(sid, []).get(sid)!).push({ classGroupId: u.classGroupId, className: u.classGroup.name, title: u.title, unitId: u.id })
    }
  }
  for (const [sid, list] of perStudent) {
    const one = list.length === 1 ? list[0]! : null
    const sameClass = list.every((x) => x.classGroupId === list[0]!.classGroupId)
    const title = one ? `《${one.className}》有新的课程内容：${one.title}` : `有 ${list.length} 个单元的新课程内容`
    const link = one ? `/portal/course/${one.classGroupId}?unit=${one.unitId}` : sameClass ? `/portal/course/${list[0]!.classGroupId}` : '/portal/course'
    const content = one ? undefined : list.map((x) => `${x.className} · ${x.title}`).join('\n')
    await notifyStudent(sid, title, { content, link }).catch(() => undefined)
  }
  return perStudent.size
}

async function cleanOrphans() {
  const old = await prisma.courseFile.findMany({ where: { createdAt: { lt: new Date(Date.now() - 3 * 86_400_000) }, items: { none: {} } }, take: 500 })
  for (const f of old) {
    await unlink(uploadPath(f.url)).catch(() => undefined)
    await prisma.courseFile.delete({ where: { id: f.id } }).catch(() => undefined)
  }
  return old.length
}

export default function (app: FastifyInstance) {
  const tick = async () => {
    try {
      const n = await notifyPublished()
      if (n) app.log.info(`课程内容公开通知：${n} 名学员`)
      const c = await cleanOrphans()
      if (c) app.log.info(`清理未使用的课程文件 ${c} 个`)
    } catch (e) {
      app.log.error(e, '课程内容定时任务失败')
    }
  }
  setTimeout(tick, 40_000).unref()
  setInterval(tick, 5 * 60_000).unref()
}
