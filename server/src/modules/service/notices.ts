import type { FastifyInstance } from 'fastify'
import { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import { claimVersion, stale, zVersion } from '../../lib/version-guard'
import { prisma, type Tx } from '../../lib/prisma'
import { ensureMembers } from '../../lib/membership'
import { parse, pageQuery, pageArgs, paged, zId, zIdParam, zOptStr } from '../../lib/http'
import { forbidden, notFound } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { createClassNotice, noticeLinks, notifyClass } from '../../lib/classnotice'
import { mailIfEnabled } from '../../lib/notify'
import { assertCampus, campusLimit, hasPerm, inCampus, perm, staff, staffOnly, type StaffPrincipal } from '../../plugins/auth'
import { assertUploadUrl, toPlainText } from './util'

const AUD = z.enum(['STAFF', 'STUDENT', 'ALL'])

/** 教职工可见（通用：供资料下载与看板使用）：audience STAFF/ALL 且 campusId 为空或本校区 */
type VisibleWhere = { deletedAt: null; audience: { in: string[] }; OR: { campusId: number | null }[] }
export function staffVisible(me: StaffPrincipal): VisibleWhere {
  return {
    deletedAt: null,
    audience: { in: ['STAFF', 'ALL'] },
    OR: [{ campusId: null }, ...(me.campusId ? [{ campusId: me.campusId }] : [])],
  }
}

/** 教职工可见的全校公告（排除课程公告） */
export function staffNoticeVisible(me: StaffPrincipal): Prisma.NoticeWhereInput {
  return { ...staffVisible(me), classGroupId: null, publishedAt: { lte: new Date() } }
}

/** 学生可见（通用：供资料下载使用）：audience STUDENT/ALL 且 campusId 为空或本校区 */
export function studentVisible(campusId: number): VisibleWhere {
  return { deletedAt: null, audience: { in: ['STUDENT', 'ALL'] }, OR: [{ campusId: null }, { campusId }] }
}

/** 当前学员在班的班课 ID 列表 */
export async function studentClassIds(studentId: number): Promise<number[]> {
  await ensureMembers()
  const links = await prisma.classGroupStudent.findMany({
    where: { studentId, classGroup: { deletedAt: null } },
    select: { classGroupId: true },
  })
  return links.map((l) => l.classGroupId)
}

/**
 * 学生可见公告的统一过滤口径（首页最新公告、公告列表、公告详情三处共用）：
 * 仅未删除、已到发布时间（publishedAt <= now），且为全校公告（按校区/受众）或本人当前在班课程的公告。
 */
export async function studentNoticeVisible(studentId: number, campusId: number, now = new Date()): Promise<Prisma.NoticeWhereInput> {
  const classIds = await studentClassIds(studentId)
  return {
    deletedAt: null,
    publishedAt: { lte: now },
    OR: [
      {
        classGroupId: null,
        audience: { in: ['STUDENT', 'ALL'] },
        OR: [{ campusId: null }, { campusId }],
      },
      ...(classIds.length ? [{ classGroupId: { in: classIds } }] : []),
    ],
  }
}

const dueNotices = (now: Date): Prisma.NoticeWhereInput => ({
  dispatchedAt: null, publishedAt: { lte: now }, deletedAt: null, classGroup: { deletedAt: null },
})

// 与标记一起提交，仅跳过升级时已经发布的课程公告。
export async function upgradeClassNotices() {
  const key = 'notice.dispatchedAt.v1'
  if (await prisma.setting.findUnique({ where: { key } })) return
  try {
    await prisma.$transaction(async tx => {
      await tx.setting.create({ data: { key, value: '1' } })
      const now = new Date()
      await tx.notice.updateMany({ where: dueNotices(now), data: { dispatchedAt: now } })
    })
  } catch (err) {
    // 另一个实例已成功提交升级事务。
    if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')) throw err
  }
}

export async function dispatchScheduledClassNotices(now = new Date(), onlyId?: number): Promise<number> {
  await ensureMembers()
  let cursor = 0, sentCount = 0
  for (;;) {
    const scheduled = await prisma.notice.findMany({
      where: { ...dueNotices(now), id: { gt: cursor, equals: onlyId } },
      select: { id: true, updatedAt: true }, orderBy: { id: 'asc' }, take: 200,
    })
    if (!scheduled.length) break
    cursor = Number(scheduled[scheduled.length - 1]!.id)
    for (const row of scheduled) {
      const id = Number(row.id)
      const link = `/portal/notices/${id}`
      const sent = await prisma.$transaction(async tx => {
        const claim = await tx.notice.updateMany({ where: { id, updatedAt: row.updatedAt, ...dueNotices(now) }, data: { dispatchedAt: now, updatedAt: row.updatedAt } })
        if (!claim.count) return null
        const n = await tx.notice.findUniqueOrThrow({ where: { id }, select: { classGroupId: true, title: true, publishedAt: true } })
        const log = { action: 'dispatch', entity: 'Notice', entityId: String(id), detail: n.publishedAt.toISOString() }
        if (!n.classGroupId) return null
        const targets = await notifyClass(tx, id, n.classGroupId, n.title, link)
        await tx.operationLog.create({ data: log })
        return { title: n.title, targets }
      })
      if (!sent) continue
      sentCount += sent.targets.length
      for (const { student } of sent.targets) void mailIfEnabled(student.email, sent.title, { link })
    }
    if (scheduled.length < 200) break
  }
  return sentCount
}

async function withdraw(tx: Tx, id: number) {
  const where = { OR: [{ link: { in: noticeLinks(id) } },
    { link: { startsWith: '/portal/academic/timetable?termId=', endsWith: `&noticeId=${id}` } }] }
  const rows = await tx.notification.findMany({ where, select: { id: true } })
  if (!rows.length) return
  await tx.linePush.updateMany({ where: { notificationId: { in: rows.map(r => r.id) }, status: 'PENDING' }, data: { status: 'SKIPPED' } })
  await tx.notification.deleteMany({ where })
}

const noticeBody = z.object({
  title: z.string().trim().min(1, '请填写标题').max(200),
  content: z.string().min(1, '请填写内容').transform(toPlainText).refine(v => Buffer.byteLength(v) <= 65000, '公告正文太长，请缩短后重试'),
  audience: AUD.default('STAFF'),
  pinned: z.boolean().default(false),
  campusId: z.number().int().optional().nullable(),
  classGroupId: z.coerce.number().int().positive().optional().nullable(),
  publishedAt: z.coerce.date().nullable().optional(),
})

function fileScope(me: StaffPrincipal) {
  const lim = campusLimit(me)
  return { deletedAt: null, ...(lim && { campusId: { in: lim } }) }
}

const fileBody = z.object({
  title: z.string().trim().min(1, '请填写标题').max(200),
  description: zOptStr,
  fileUrl: z.string().min(1, '请上传文件'),
  fileName: z.string().min(1),
  fileSize: z.number().int().optional().nullable(),
  audience: AUD.default('STAFF'),
  campusId: z.number().int().optional().nullable(),
})

export const noticeSelect = {
  author: { select: { id: true, name: true } },
  campus: { select: { id: true, name: true } },
  classGroup: { select: { id: true, name: true } },
} satisfies Prisma.NoticeInclude

function canManageClassNotice(me: StaffPrincipal, g: { campusId: number; teacherId: number | null }) {
  return (hasPerm(me, 'notice.manage') && inCampus(me, g.campusId)) || g.teacherId === me.id
}

export default async function (app: FastifyInstance) {
  app.addHook('onReady', upgradeClassNotices)
  // ---------------- 通知公告 ----------------
  /** 可发布课程公告的班课列表（notice.manage 为数据范围内全部班课；普通教师为本人主讲的班课） */
  app.get('/notice-classes', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const ors: Prisma.ClassGroupWhereInput[] = [{ teacherId: me.id }]
    if (hasPerm(me, 'notice.manage')) {
      const lim = campusLimit(me)
      if (lim == null) {
        return prisma.classGroup.findMany({
          where: { deletedAt: null },
          orderBy: { id: 'desc' },
          select: { id: true, name: true, campusId: true, teacherId: true, status: true, campus: { select: { name: true } } },
          take: 500,
        })
      }
      ors.push({ campusId: { in: lim } })
    }
    return prisma.classGroup.findMany({
      where: { deletedAt: null, OR: ors },
      orderBy: { id: 'desc' },
      select: { id: true, name: true, campusId: true, teacherId: true, status: true, campus: { select: { name: true } } },
      take: 500,
    })
  })

  /** 某班课的课程公告列表（主讲老师或数据范围内有 notice.manage 的教务） */
  app.get('/notices/class/:classGroupId', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const { classGroupId } = parse(z.object({ classGroupId: zId }), req.params)
    const q = parse(pageQuery.extend({ q: z.string().optional() }), req.query)
    const g = await prisma.classGroup.findFirst({
      where: { id: classGroupId, deletedAt: null },
      select: { id: true, name: true, campusId: true, teacherId: true },
    })
    if (!g) throw notFound('班课不存在')
    if (!canManageClassNotice(me, g)) throw forbidden('无权查看或管理该班课的课程公告')
    const canManageAll = hasPerm(me, 'notice.manage') && inCampus(me, g.campusId)
    const where: Prisma.NoticeWhereInput = {
      deletedAt: null,
      classGroupId: g.id,
      ...(q.q ? { title: { contains: q.q } } : {}),
    }
    const [items, total] = await Promise.all([
      prisma.notice.findMany({ where, ...pageArgs(q), orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }], include: noticeSelect }),
      prisma.notice.count({ where }),
    ])
    return {
      ...paged(
        items.map((n) => ({ ...n, canEdit: canManageAll || n.authorId === me.id })),
        total,
        q,
      ),
      classGroup: g,
      canManageAll,
    }
  })

  app.get('/notices', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const q = parse(pageQuery.extend({
      q: z.string().optional(),
      audience: z.string().optional(),
      manage: z.string().optional(),
      scope: z.enum(['school', 'class', 'all']).default('school'),
      classGroupId: z.coerce.number().int().positive().optional(),
    }), req.query)
    const manage = (q.manage === '1' || q.manage === 'true') && hasPerm(me, 'notice.manage')
    let where: Prisma.NoticeWhereInput
    if (manage) {
      const lim = campusLimit(me)
      const classScopeWhere: Prisma.NoticeWhereInput = lim == null ? {} : { campusId: { in: lim } }
      if (q.classGroupId) {
        const g = await prisma.classGroup.findFirst({ where: { id: q.classGroupId, deletedAt: null }, select: { id: true, campusId: true, teacherId: true } })
        if (!g) throw notFound('班课不存在')
        if (!canManageClassNotice(me, g)) throw forbidden('无权查看该班课的课程公告')
        where = { deletedAt: null, classGroupId: g.id }
      } else if (q.scope === 'class') {
        where = { deletedAt: null, classGroupId: { not: null }, ...classScopeWhere }
      } else if (q.scope === 'all') {
        where = { deletedAt: null, ...classScopeWhere }
      } else {
        // 默认不显示课程公告
        where = { deletedAt: null, classGroupId: null, ...classScopeWhere }
      }
      if (q.audience) where.audience = q.audience
    } else {
      where = staffNoticeVisible(me)
    }
    if (q.q) where = { AND: [where, { title: { contains: q.q } }] }
    const [items, total] = await Promise.all([
      prisma.notice.findMany({ where, ...pageArgs(q), orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }], include: noticeSelect }),
      prisma.notice.count({ where }),
    ])
    return paged(items, total, q)
  })

  app.get('/notices/:id', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const n = await prisma.notice.findFirst({
      where: { id, deletedAt: null },
      include: { ...noticeSelect, classGroup: { select: { id: true, name: true, campusId: true, teacherId: true } } },
    })
    if (!n) throw notFound('通知不存在')
    if (n.classGroupId != null) {
      const ok = n.classGroup ? canManageClassNotice(me, n.classGroup) : hasPerm(me, 'notice.manage') && inCampus(me, n.campusId)
      if (!ok) throw notFound('通知不存在')
    } else if (!hasPerm(me, 'notice.manage') || !inCampus(me, n.campusId)) {
      const { manage } = parse(z.object({ manage: z.string().optional() }), req.query)
      if (manage === '1' || manage === 'true') throw notFound('通知不存在')
      const okSchool = (n.audience === 'STAFF' || n.audience === 'ALL') && (n.campusId == null || (me.campusId != null && n.campusId === me.campusId))
      if (!okSchool || n.publishedAt > new Date()) throw notFound('通知不存在')
    }
    return {
      ...n,
      classGroup: n.classGroup ? { id: n.classGroup.id, name: n.classGroup.name } : null,
    }
  })

  app.post('/notices', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const b = parse(noticeBody, req.body)
    const now = new Date()
    const publishedAt = b.publishedAt ?? now
    if (b.classGroupId != null) {
      const g = await prisma.classGroup.findFirst({
        where: { id: b.classGroupId, deletedAt: null },
        select: { id: true, campusId: true, teacherId: true },
      })
      if (!g) throw notFound('班课不存在')
      if (!canManageClassNotice(me, g)) throw forbidden('无权向该班课发布课程公告')
      const isScheduled = publishedAt.getTime() > now.getTime()
      const created = await createClassNotice({
        classGroupId: g.id,
        title: b.title,
        content: b.content,
        authorId: me.id,
        createdAt: now,
        publishedAt,
        notify: !isScheduled, pinned: b.pinned,
      })
      if (!created) throw notFound('班课不存在')
      const n = await prisma.notice.findUniqueOrThrow({ where: { id: created.id }, include: noticeSelect })
      await audit(req, 'create', 'Notice', n.id, { title: n.title, classGroupId: g.id, scheduled: isScheduled })
      return n
    }
    if (!hasPerm(me, 'notice.manage')) throw forbidden('没有发布全校公告的权限')
    assertCampus(me, b.campusId)
    const { classGroupId: _cg, ...rest } = b
    void _cg
    const n = await prisma.notice.create({
      data: { ...rest, classGroupId: null, content: b.content, authorId: me.id, publishedAt },
      include: noticeSelect,
    })
    await audit(req, 'create', 'Notice', n.id, { title: n.title })
    return n
  })

  app.put('/notices/:id', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { updatedAt, ...b } = parse(noticeBody.extend({ updatedAt: zVersion }), req.body)
    const { saved, targets } = await prisma.$transaction(async tx => {
      const claim = (version?: Date) => tx.notice.updateMany({ where: { id, deletedAt: null, updatedAt: version }, data: { updatedAt: new Date() } })
      if (updatedAt) await claimVersion(updatedAt, claim)
      else if (!(await claim()).count) throw notFound('通知不存在')
      const old = await tx.notice.findFirst({
        where: { id, deletedAt: null },
        include: { classGroup: { select: { id: true, campusId: true, teacherId: true, deletedAt: true } } },
      })
      if (!old || (old.classGroupId == null && !inCampus(me, old.campusId))) throw notFound('通知不存在')

      if (old.classGroupId != null) {
        const manageAll = hasPerm(me, 'notice.manage') && inCampus(me, old.classGroup?.campusId ?? old.campusId)
        const isOwnTeacher = !!old.classGroup && !old.classGroup.deletedAt && old.classGroup.teacherId === me.id && old.authorId === me.id
        if (!manageAll && !isOwnTeacher) throw forbidden('无权编辑该课程公告')
      } else if (!hasPerm(me, 'notice.manage')) {
        throw forbidden('没有编辑全校公告的权限')
      }

      const publishedAt = b.publishedAt === null ? new Date() : b.publishedAt ?? old.publishedAt
      const nextClassGroupId = b.classGroupId !== undefined ? b.classGroupId : old.classGroupId
      const changed = nextClassGroupId !== old.classGroupId
      if (nextClassGroupId != null) {
        const target = await tx.classGroup.findFirst({
          where: { id: nextClassGroupId, deletedAt: null },
          select: { id: true, campusId: true, teacherId: true },
        })
        if (!target) throw notFound('班课不存在')
        if (changed && !canManageClassNotice(me, target)) throw forbidden('无权将公告关联到该班课')
        const now = new Date()
        const rescheduled = changed || (old.dispatchedAt != null && publishedAt > now)
        if (rescheduled && old.classGroupId != null) await withdraw(tx, id)
        const dispatch = (rescheduled || !old.dispatchedAt) && publishedAt <= now
        const saved = await tx.notice.update({
          where: { id }, data: {
            title: b.title, content: b.content, pinned: b.pinned, audience: 'STUDENT',
            campusId: target.campusId, classGroupId: target.id, publishedAt,
            dispatchedAt: dispatch ? now : rescheduled ? null : old.dispatchedAt,
          }, include: noticeSelect,
        })
        const targets = dispatch ? await notifyClass(tx, id, target.id, saved.title, `/portal/notices/${id}`) : []
        if (dispatch) await tx.operationLog.create({ data: { action: 'dispatch', entity: 'Notice', entityId: String(id), detail: publishedAt.toISOString() } })
        else if (!rescheduled && old.title !== saved.title) {
          await tx.notification.updateMany({ where: { link: { in: noticeLinks(id) } }, data: { title: saved.title } })
        }
        return { saved, targets }
      }
      if (!hasPerm(me, 'notice.manage')) throw forbidden('没有将课程公告改为全校公告的权限')
      assertCampus(me, b.campusId === undefined ? old.campusId : b.campusId)
      if (changed) await withdraw(tx, id)
      const saved = await tx.notice.update({ where: { id }, data: { ...b, publishedAt, classGroupId: null, dispatchedAt: null }, include: noticeSelect })
      return { saved, targets: [] }
    })
    for (const { student } of targets) void mailIfEnabled(student.email, saved.title, { link: `/portal/notices/${id}` })
    await audit(req, 'update', 'Notice', id, { title: saved.title, classGroupId: saved.classGroupId })
    return saved
  })

  app.delete('/notices/:id', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { updatedAt } = parse(z.object({ updatedAt: zVersion }), req.query)
    const old = await prisma.notice.findFirst({
      where: { id, deletedAt: null },
      include: { classGroup: { select: { id: true, campusId: true, teacherId: true, deletedAt: true } } },
    })
    if (!old || (old.classGroupId == null && !inCampus(me, old.campusId))) throw notFound('通知不存在')
    if (old.classGroupId != null) {
      const manageAll = hasPerm(me, 'notice.manage') && inCampus(me, old.classGroup?.campusId ?? old.campusId)
      const isOwnTeacher = !!old.classGroup && !old.classGroup.deletedAt && old.classGroup.teacherId === me.id && old.authorId === me.id
      if (!manageAll && !isOwnTeacher) throw forbidden('无权删除该课程公告')
    } else if (!hasPerm(me, 'notice.manage')) {
      throw forbidden('没有删除全校公告的权限')
    }
    await prisma.$transaction(async tx => {
      const r = await tx.notice.updateMany({ where: { id, campusId: old.campusId, classGroupId: old.classGroupId, deletedAt: null,
        updatedAt: updatedAt ? new Date(updatedAt) : undefined }, data: { deletedAt: new Date() } })
      if (!r.count) throw updatedAt ? stale() : notFound('通知不存在')
      await withdraw(tx, id)
    })
    await audit(req, 'delete', 'Notice', id)
    return { ok: true }
  })

  // ---------------- 资料下载 ----------------
  app.get('/files', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const q = parse(pageQuery.extend({ q: z.string().optional(), audience: z.string().optional(), manage: z.string().optional() }), req.query)
    const manage = (q.manage === '1' || q.manage === 'true') && hasPerm(me, 'file.manage')
    const where: Prisma.SharedFileWhereInput = manage ? fileScope(me) : staffVisible(me)
    if (q.q) where.AND = [{ OR: [{ title: { contains: q.q } }, { fileName: { contains: q.q } }, { description: { contains: q.q } }] }]
    if (q.audience && manage) where.audience = q.audience
    const [items, total] = await Promise.all([
      prisma.sharedFile.findMany({
        where,
        ...pageArgs(q),
        orderBy: { createdAt: 'desc' },
        include: { uploadedBy: { select: { id: true, name: true } }, campus: { select: { id: true, name: true } } },
      }),
      prisma.sharedFile.count({ where }),
    ])
    return paged(items, total, q)
  })

  app.get('/files/:id', { preHandler: staffOnly }, async (req) => {
    const me = staff(req), { id } = parse(zIdParam, req.params)
    const { manage } = parse(z.object({ manage: z.string().optional() }), req.query)
    const admin = manage === '1' || manage === 'true'
    if (admin && !hasPerm(me, 'file.manage')) throw forbidden()
    const row = await prisma.sharedFile.findFirst({ where: { id, ...(admin ? fileScope(me) : staffVisible(me)) } })
    if (!row) throw notFound('资料不存在')
    return row
  })

  app.post('/files', { preHandler: perm('file.manage') }, async (req) => {
    const me = staff(req)
    const b = parse(fileBody, req.body)
    assertUploadUrl(b.fileUrl)
    assertCampus(me, b.campusId)
    const f = await prisma.sharedFile.create({ data: { ...b, uploadedById: me.id } })
    await audit(req, 'create', 'SharedFile', f.id, { title: f.title })
    return f
  })

  app.put('/files/:id', { preHandler: perm('file.manage') }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const b = parse(fileBody, req.body)
    assertUploadUrl(b.fileUrl)
    const old = await prisma.sharedFile.findFirst({ where: { id, ...fileScope(staff(req)) } })
    if (!old) throw notFound('资料不存在')
    if (b.campusId !== undefined) assertCampus(staff(req), b.campusId)
    const f = await prisma.sharedFile.update({ where: { id, ...fileScope(staff(req)) }, data: b })
    await audit(req, 'update', 'SharedFile', id)
    return f
  })

  app.delete('/files/:id', { preHandler: perm('file.manage') }, async (req) => {
    const { id } = parse(zIdParam, req.params)
    const r = await prisma.sharedFile.updateMany({ where: { id, ...fileScope(staff(req)) }, data: { deletedAt: new Date() } })
    if (!r.count) throw notFound('资料不存在')
    await audit(req, 'delete', 'SharedFile', id)
    return { ok: true }
  })
}
