/**
 * 课程内容：/api/course
 *   教职工（course.own 本人主讲的班课 / course.manage 数据范围内全部）：单元（新建、从课次生成、定时公开、批量公开）、
 *     条目（文件 / 链接 / 文字 / 测验 / 作业）、阅览名单、提醒未看、复制到其他班课
 *   学生端（/portal/*，业务规则可关闭）：我的课程、打开资料（记录阅览）
 *   文件：POST /upload → 存 uploads/course/，按文件逐个鉴权
 */
import type { FastifyInstance } from 'fastify'
import type { CourseUnit, Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import { stale, digest } from '../../lib/version-guard'
import { withLock } from '../../lib/lock'
import { prisma, type Tx } from '../../lib/prisma'
import { parse, zIdParam } from '../../lib/http'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { notifyStudent } from '../../lib/notify'
import { dayjs, DEFAULT_TZ, zonedDateTime } from '../../lib/time'
import { saveUpload } from '../../lib/upload'
import { RULES } from '../../dict'
import { hasPerm, perm, staff, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import { effectiveDue, latestByStudent, stateOf } from '../homework/service'
import { effectivePaper, personalLimits, paperOpenError, paperScope, rateLimit } from '../quiz/service'
import {
  KINDS, MATERIAL_KINDS, SECTIONS, assignmentOfClass, canManageClass, classScope, isMember, isUnitVisible, memberIds, syncVisible,
  unitPublishedTime, unitState, visibleContent, visibleUnitWhere,
} from './service'
import { planCopy, previewDto, runCopy } from './copy'

const any = perm('course.own', 'course.manage')
const NEW_DAYS = 7
const REOPEN_MS = 5 * 60_000

const unitBody = z.object({
  title: z.string().trim().min(1, '请填写单元标题').max(100),
  summary: z.string().trim().max(3000).nullable().optional(),
  sessionId: z.coerce.number().int().positive().nullable().optional(),
  hidden: z.boolean().optional(),
  publishAt: z.coerce.date().nullable().optional(),
  notify: z.boolean().optional(),
})
// 后台标记已公开、已通知不应使编辑窗口失效。
const unitVersion = (u: CourseUnit) => digest([u.title, u.summary, u.sessionId, u.hidden, u.publishAt, u.notify])
const itemBody = z.object({
  section: z.enum(SECTIONS).default('CLASS'),
  kind: z.enum(KINDS),
  title: z.string().trim().max(200).optional(),
  body: z.string().trim().max(20000).nullable().optional(),
  url: z.string().trim().max(2000).nullable().optional(),
  fileId: z.coerce.number().int().positive().nullable().optional(),
  paperId: z.coerce.number().int().positive().nullable().optional(),
  assignmentId: z.coerce.number().int().positive().nullable().optional(),
})
const itemPatch = z.object({
  section: z.enum(SECTIONS).optional(),
  title: z.string().trim().max(200).optional(),
  body: z.string().trim().max(20000).nullable().optional(),
  url: z.string().trim().max(2000).nullable().optional(),
  fileId: z.coerce.number().int().positive().nullable().optional(),
})
const moveBody = z.object({ dir: z.union([z.literal(-1), z.literal(1)]) })

const classSelect = { id: true, name: true, campusId: true, teacherId: true, status: true, color: true, teacher: { select: { name: true } } } satisfies Prisma.ClassGroupSelect

async function loadClass(me: StaffPrincipal, id: number) {
  const g = await prisma.classGroup.findFirst({ where: { id, deletedAt: null }, select: classSelect })
  if (!g || !canManageClass(me, g)) throw notFound('班课不存在')
  return g
}
async function loadUnit(me: StaffPrincipal, id: number) {
  const u = await prisma.courseUnit.findFirst({ where: { id, deletedAt: null, classGroup: { deletedAt: null } }, include: { classGroup: { select: classSelect } } })
  if (!u || !canManageClass(me, u.classGroup)) throw notFound('单元不存在')
  return u
}
async function loadItem(me: StaffPrincipal, id: number) {
  const i = await prisma.courseItem.findFirst({
    where: { id, deletedAt: null, unit: { deletedAt: null, classGroup: { deletedAt: null } } },
    include: { unit: { include: { classGroup: { select: classSelect } } } },
  })
  if (!i || !canManageClass(me, i.unit.classGroup)) throw notFound('内容不存在')
  return i
}

/** 课次必须属于本班、没取消、还没有别的单元 */
async function checkSession(tx: Tx, classGroupId: number, sessionId: number, unitId: number | null) {
  const s = await tx.session.findFirst({ where: { id: sessionId, classGroupId }, select: { id: true, status: true } })
  if (!s) throw badRequest('课次不属于这个班课')
  if (s.status === 'CANCELLED') throw badRequest('课次已取消')
  const used = await tx.courseUnit.findFirst({ where: { sessionId, deletedAt: null, ...(unitId ? { id: { not: unitId } } : {}) }, select: { id: true } })
  if (used) throw badRequest('这节课已经有单元了')
}

/** 按当前顺序重新编号（顺序 = 传入的 id 列表） */
async function renumber(ids: number[]) {
  for (let i = 0; i < ids.length; i++) await prisma.courseUnit.update({ where: { id: ids[i]! }, data: { sort: i + 1 } })
}

const isHttpUrl = (s: string) => {
  if (!/^https?:\/\/\S+$/i.test(s)) return false
  try {
    new URL(s)
    return true
  } catch {
    return false
  }
}

/** 校验条目内容，返回要写入的字段 */
async function itemData(me: StaffPrincipal, classGroupId: number, unitId: number, b: z.infer<typeof itemBody>, prevFileId?: number | null) {
  const title = b.title?.trim() ?? ''
  switch (b.kind) {
    case 'FILE': {
      if (!b.fileId) throw badRequest('请上传文件')
      const f = await prisma.courseFile.findUnique({ where: { id: b.fileId } })
      if (!f) throw badRequest('文件不存在，请重新上传')
      // 只能用本人上传的文件，或本班已经在用的文件（防止借别班的文件地址越权）
      if (f.userId !== me.id && b.fileId !== prevFileId) {
        const used = await prisma.courseItem.count({ where: { fileId: f.id, deletedAt: null, unit: { classGroupId, deletedAt: null } } })
        if (!used) throw badRequest('文件不存在，请重新上传')
      }
      return { title: title || f.name, body: b.body ?? null, fileId: f.id, url: null }
    }
    case 'LINK': {
      const url = b.url?.trim() ?? ''
      if (!isHttpUrl(url)) throw badRequest('请填写以 http:// 或 https:// 开头的链接')
      return { title: title || new URL(url).hostname, body: b.body ?? null, url, fileId: null }
    }
    case 'TEXT': {
      const body = b.body?.trim() ?? ''
      if (!body) throw badRequest('请填写内容')
      return { title: title || body.split('\n')[0]!.slice(0, 40), body, url: null, fileId: null }
    }
    case 'QUIZ': {
      if (!hasPerm(me, 'quiz.manage')) throw forbidden('需要「题库与测验：录题、组卷、发布、指派」权限')
      if (!b.paperId) throw badRequest('请选择测验')
      const p = await prisma.paper.findFirst({ where: { id: b.paperId, deletedAt: null, AND: [paperScope(me)] }, select: { id: true, title: true } })
      if (!p) throw badRequest('测验不存在，或不在您的数据范围内')
      if (await prisma.courseItem.count({ where: { unitId, paperId: p.id, deletedAt: null } })) throw badRequest('这个单元里已经有这份测验了')
      return { title: p.title, body: b.body ?? null, paperId: p.id }
    }
    case 'HOMEWORK': {
      if (!b.assignmentId) throw badRequest('请选择作业')
      const a = await assignmentOfClass(b.assignmentId, classGroupId)
      if (!a) throw badRequest('只能添加本班的作业')
      if (await prisma.courseItem.count({ where: { unitId, assignmentId: a.id, deletedAt: null } })) throw badRequest('这个单元里已经有这份作业了')
      return { title: a.title, body: b.body ?? null, assignmentId: a.id }
    }
  }
}

/** 课次编号：班里未取消的课次按时间排第几节 */
async function sessionNumbers(classGroupId: number) {
  const list = await prisma.session.findMany({ where: { classGroupId, status: { not: 'CANCELLED' } }, orderBy: { startAt: 'asc' }, select: { id: true } })
  return new Map(list.map((s, i) => [s.id, i + 1]))
}

export default async function (app: FastifyInstance) {
  // 升级：给已有角色补上课程内容权限（本人作业 → 本人主讲班课；全部作业 → 全部班课），只做一次
  app.addHook('onReady', async () => {
    try {
      const key = 'migrated.coursePerms'
      if (await prisma.setting.findUnique({ where: { key } })) return
      const rows = await prisma.rolePermission.findMany({ where: { code: { in: ['homework.own', 'homework.manage'] } } })
      for (const r of rows) {
        const code = r.code === 'homework.manage' ? 'course.manage' : 'course.own'
        const has = await prisma.rolePermission.findFirst({ where: { roleId: r.roleId, code } })
        if (!has) await prisma.rolePermission.create({ data: { roleId: r.roleId, code } })
      }
      await prisma.setting.create({ data: { key, value: new Date().toISOString() } })
    } catch (e) {
      app.log.error(e, '课程内容权限升级失败')
    }
  })

  // ---------------- 文件 ----------------

  app.post('/upload', { preHandler: any }, async (req) => {
    const me = staff(req)
    const f = await saveUpload(req, 'course')
    const row = await prisma.courseFile.create({ data: { url: f.url, name: f.name.slice(0, 200), size: f.size, userId: me.id } })
    return { id: row.id, url: row.url, name: row.name, size: row.size }
  })

  // ---------------- 班课 ----------------

  app.get('/classes', { preHandler: any }, async (req) => {
    const me = staff(req)
    const q = parse(z.object({ q: z.string().trim().max(50).optional(), status: z.enum(['ACTIVE', 'FINISHED', 'all']).default('ACTIVE') }), req.query)
    const list = await prisma.classGroup.findMany({
      where: { AND: [classScope(me), q.q ? { name: { contains: q.q } } : {}, q.status === 'all' ? {} : { status: q.status }] },
      orderBy: [{ status: 'asc' }, { startDate: 'desc' }, { id: 'desc' }],
      take: 300,
      select: { ...classSelect, startDate: true, endDate: true, campus: { select: { name: true } }, _count: { select: { students: true } } },
    })
    const units = list.length
      ? await prisma.courseUnit.findMany({
          where: { classGroupId: { in: list.map((g) => g.id) }, deletedAt: null },
          select: { classGroupId: true, hidden: true, publishAt: true, deletedAt: true, updatedAt: true, _count: { select: { items: { where: { deletedAt: null } } } } },
        })
      : []
    const now = new Date()
    return list.map((g) => {
      const mine = units.filter((u) => u.classGroupId === g.id)
      return {
        id: g.id, name: g.name, status: g.status, color: g.color, campusName: g.campus.name, teacherName: g.teacher?.name ?? null,
        startDate: g.startDate, endDate: g.endDate, studentCount: g._count.students,
        unitCount: mine.length,
        publishedCount: mine.filter((u) => isUnitVisible(u, now)).length,
        itemCount: mine.reduce((n, u) => n + u._count.items, 0),
        updatedAt: mine.reduce<Date | null>((m, u) => (!m || u.updatedAt > m ? u.updatedAt : m), null),
      }
    })
  })

  app.get('/classes/:id', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const g = await loadClass(me, id)
    const [units, members, numbers] = await Promise.all([
      prisma.courseUnit.findMany({
        where: { classGroupId: id, deletedAt: null },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
        include: {
          session: { select: { id: true, title: true, startAt: true, endAt: true, status: true } },
          items: { where: { deletedAt: null }, orderBy: [{ sort: 'asc' }, { id: 'asc' }], include: { file: { select: { id: true, url: true, name: true, size: true } } } },
        },
      }),
      memberIds(id),
      sessionNumbers(id),
    ])
    const items = units.flatMap((u) => u.items)
    const matIds = items.filter((i) => MATERIAL_KINDS.includes(i.kind)).map((i) => i.id)
    const paperIds = [...new Set(items.map((i) => i.paperId).filter((v): v is number => v != null))]
    const asgIds = [...new Set(items.map((i) => i.assignmentId).filter((v): v is number => v != null))]
    const [views, papers, attempts, asgs, targets, subs] = await Promise.all([
      matIds.length && members.length ? prisma.courseView.findMany({ where: { itemId: { in: matIds }, studentId: { in: members } }, select: { itemId: true } }) : [],
      paperIds.length ? prisma.paper.findMany({ where: { id: { in: paperIds } }, select: { id: true, title: true, status: true, openAt: true, closeAt: true, deletedAt: true } }) : [],
      paperIds.length && members.length
        ? prisma.quizAttempt.findMany({ where: { paperId: { in: paperIds }, studentId: { in: members }, status: 'SUBMITTED' }, select: { paperId: true, studentId: true } })
        : [],
      asgIds.length ? prisma.assignment.findMany({ where: { id: { in: asgIds } }, select: { id: true, title: true, status: true, dueAt: true, maxScore: true, deletedAt: true } }) : [],
      asgIds.length ? prisma.assignmentTarget.findMany({ where: { assignmentId: { in: asgIds }, exempt: false }, select: { assignmentId: true, studentId: true } }) : [],
      asgIds.length ? prisma.submission.findMany({ where: { assignmentId: { in: asgIds } }, select: { assignmentId: true, studentId: true } }) : [],
    ])
    const viewCount = new Map<number, number>()
    for (const v of views) viewCount.set(v.itemId, (viewCount.get(v.itemId) ?? 0) + 1)
    const memberSet = new Set(members)
    const quizDone = new Map<number, Set<number>>()
    for (const a of attempts) (quizDone.get(a.paperId!) ?? quizDone.set(a.paperId!, new Set()).get(a.paperId!)!).add(a.studentId!)
    const subKey = new Set(subs.map((s) => `${s.assignmentId}:${s.studentId}`))
    const now = new Date()
    return {
      class: { id: g.id, name: g.name, status: g.status, color: g.color, teacherName: g.teacher?.name ?? null, studentCount: members.length },
      perms: { quiz: hasPerm(me, 'quiz.manage'), homework: hasPerm(me, 'homework.own') || hasPerm(me, 'homework.manage') },
      units: units.map((u) => ({
        id: u.id, title: u.title, summary: u.summary, sort: u.sort, hidden: u.hidden, publishAt: u.publishAt, publishedAt: u.publishedAt,
        notify: u.notify, notifiedAt: u.notifiedAt, state: unitState(u, now), updatedAt: unitVersion(u),
        session: u.session ? { ...u.session, no: numbers.get(u.session.id) ?? null } : null,
        items: u.items.map((i) => {
          const p = i.paperId ? papers.find((x) => x.id === i.paperId) : null
          const a = i.assignmentId ? asgs.find((x) => x.id === i.assignmentId) : null
          let stat: { done: number; total: number } | null = null
          if (MATERIAL_KINDS.includes(i.kind)) stat = { done: viewCount.get(i.id) ?? 0, total: members.length }
          else if (p) stat = { done: [...(quizDone.get(p.id) ?? [])].filter((s) => memberSet.has(s)).length, total: members.length }
          else if (a) {
            const ts = targets.filter((t) => t.assignmentId === a.id)
            stat = { done: ts.filter((t) => subKey.has(`${a.id}:${t.studentId}`)).length, total: ts.length }
          }
          return {
            id: i.id, section: i.section, kind: i.kind, title: p && !p.deletedAt ? p.title : a && !a.deletedAt ? a.title : i.title,
            body: i.body, url: i.url, file: i.file, sort: i.sort, stat,
            paper: p ? { id: p.id, title: p.title, status: p.status, openAt: p.openAt, closeAt: p.closeAt, deleted: !!p.deletedAt } : null,
            assignment: a ? { id: a.id, title: a.title, status: a.status, dueAt: a.dueAt, maxScore: a.maxScore, deleted: !!a.deletedAt } : null,
          }
        }),
      })),
    }
  })

  /** 本班课次（从课次生成单元、单元关联课次用） */
  app.get('/classes/:id/sessions', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadClass(me, id)
    const list = await prisma.session.findMany({
      where: { classGroupId: id, status: { not: 'CANCELLED' } },
      orderBy: { startAt: 'asc' },
      select: {
        id: true, title: true, startAt: true, endAt: true, status: true,
        courseUnits: { where: { deletedAt: null }, select: { id: true, title: true } },
        _count: { select: { assignments: { where: { deletedAt: null } } } },
      },
    })
    return list.map((s, i) => ({ id: s.id, no: i + 1, title: s.title, startAt: s.startAt, endAt: s.endAt, status: s.status, unit: s.courseUnits[0] ?? null, homework: s._count.assignments }))
  })

  /** 本班作业（添加作业条目用） */
  app.get('/classes/:id/assignments', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadClass(me, id)
    return prisma.assignment.findMany({
      where: { deletedAt: null, OR: [{ classGroupId: id }, { session: { classGroupId: id } }] },
      orderBy: { dueAt: 'desc' },
      take: 300,
      select: { id: true, title: true, status: true, dueAt: true, maxScore: true, session: { select: { startAt: true } } },
    })
  })

  /** 可选测验（数据范围内，需要测验管理权限） */
  app.get('/papers', { preHandler: any }, async (req) => {
    const me = staff(req)
    if (!hasPerm(me, 'quiz.manage')) return []
    const q = parse(z.object({ q: z.string().trim().max(50).optional() }), req.query)
    return prisma.paper.findMany({
      where: { deletedAt: null, AND: [paperScope(me), q.q ? { title: { contains: q.q } } : {}] },
      orderBy: { id: 'desc' },
      take: 100,
      select: { id: true, title: true, status: true, openAt: true, closeAt: true },
    })
  })

  // ---------------- 单元 ----------------

  app.post('/classes/:id/units', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const g = await loadClass(me, id)
    const b = parse(unitBody, req.body)
    const u = await withLock('schedule', async (tx) => {
      if (b.sessionId) await checkSession(tx, g.id, b.sessionId, null)
      const max = await tx.courseUnit.aggregate({ where: { classGroupId: g.id, deletedAt: null }, _max: { sort: true } })
      return tx.courseUnit.create({
        data: {
          classGroupId: g.id, title: b.title, summary: b.summary || null, sessionId: b.sessionId ?? null, hidden: b.hidden ?? true,
          publishAt: b.publishAt ?? null, notify: b.notify ?? true, sort: (max._max.sort ?? 0) + 1, createdById: me.id,
        },
      })
    })
    await syncVisible({ id: u.id })
    await audit(req, 'create', 'CourseUnit', u.id)
    return { id: u.id }
  })

  app.put('/units/:id', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadUnit(me, id)
    const b = parse(unitBody.partial().extend({ updatedAt: z.string().optional() }), req.body)
    if (b.updatedAt == null && Object.keys(b).length > 1) throw stale()
    const updatedAt = await withLock('schedule', async (tx) => {
      const u = await tx.courseUnit.findFirst({ where: { id, deletedAt: null } })
      if (!u) throw stale()
      if (b.updatedAt != null && b.updatedAt !== unitVersion(u)) throw stale()
      if (!Object.keys(b).some(k => k !== 'updatedAt')) return unitVersion(u)
      if (b.sessionId && b.sessionId !== u.sessionId) await checkSession(tx, u.classGroupId, b.sessionId, u.id)
      const changed = await tx.courseUnit.updateMany({
        where: { id, deletedAt: null, sessionId: u.sessionId, updatedAt: b.updatedAt == null ? undefined : u.updatedAt },
        data: {
          ...(b.title !== undefined ? { title: b.title } : {}),
          ...(b.summary !== undefined ? { summary: b.summary || null } : {}),
          ...(b.sessionId !== undefined ? { sessionId: b.sessionId } : {}),
          ...(b.hidden !== undefined ? { hidden: b.hidden } : {}),
          ...(b.publishAt !== undefined ? { publishAt: b.publishAt } : {}),
          ...(b.notify !== undefined ? { notify: b.notify } : {}),
        },
      })
      if (!changed.count) throw stale()
      return unitVersion(await tx.courseUnit.findUniqueOrThrow({ where: { id } }))
    })
    await syncVisible({ id })
    await audit(req, 'update', 'CourseUnit', id)
    return { ok: true, updatedAt }
  })

  app.delete('/units/:id', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadUnit(me, id)
    // 释放课次，之后可以重新为这节课生成单元
    await prisma.courseUnit.update({ where: { id }, data: { deletedAt: new Date(), sessionId: null } })
    await audit(req, 'delete', 'CourseUnit', id)
    return { ok: true }
  })

  app.post('/units/:id/move', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const u = await loadUnit(me, id)
    const { dir } = parse(moveBody, req.body)
    const list = await prisma.courseUnit.findMany({ where: { classGroupId: u.classGroupId, deletedAt: null }, orderBy: [{ sort: 'asc' }, { id: 'asc' }], select: { id: true } })
    const ids = list.map((x) => x.id)
    const i = ids.indexOf(id)
    const j = i + dir
    if (j < 0 || j >= ids.length) return { ok: true }
    ;[ids[i], ids[j]] = [ids[j]!, ids[i]!]
    await renumber(ids)
    return { ok: true }
  })

  /** 批量：立即公开 / 设为草稿 / 按课次定时公开（课前 N 天的某个时间）/ 按课次日期重新排序 */
  app.post('/classes/:id/units/batch', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const g = await loadClass(me, id)
    const b = parse(
      z.object({
        action: z.enum(['publish', 'hide', 'schedule', 'resort']),
        unitIds: z.array(z.coerce.number().int().positive()).max(500).default([]),
        daysBefore: z.coerce.number().int().min(0).max(30).default(1),
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '时间格式不对').default('18:00'),
      }),
      req.body,
    )
    const where = { classGroupId: g.id, deletedAt: null, id: { in: b.unitIds } }
    if (b.action === 'resort') {
      const list = await prisma.courseUnit.findMany({ where: { classGroupId: g.id, deletedAt: null }, orderBy: [{ sort: 'asc' }, { id: 'asc' }], select: { id: true, session: { select: { startAt: true } } } })
      const free = list.filter((u) => !u.session)
      const dated = list.filter((u) => u.session).sort((a, c) => a.session!.startAt.getTime() - c.session!.startAt.getTime())
      await renumber([...free, ...dated].map((u) => u.id))
      return { updated: list.length, skipped: 0 }
    }
    if (!b.unitIds.length) throw badRequest('请选择单元')
    if (b.action === 'publish') {
      const r = await prisma.courseUnit.updateMany({ where, data: { hidden: false, publishAt: null } })
      await syncVisible(where)
      await audit(req, 'batchPublish', 'ClassGroup', g.id, { units: b.unitIds })
      return { updated: r.count, skipped: 0 }
    }
    if (b.action === 'hide') {
      const r = await prisma.courseUnit.updateMany({ where, data: { hidden: true } })
      return { updated: r.count, skipped: 0 }
    }
    const list = await prisma.courseUnit.findMany({ where, select: { id: true, session: { select: { startAt: true } } } })
    let updated = 0
    for (const u of list) {
      if (!u.session) continue
      const day = dayjs(u.session.startAt).tz(DEFAULT_TZ).subtract(b.daysBefore, 'day').format('YYYY-MM-DD')
      await prisma.courseUnit.update({ where: { id: u.id }, data: { hidden: false, publishAt: zonedDateTime(day, b.time) } })
      updated++
    }
    await syncVisible(where)
    await audit(req, 'batchSchedule', 'ClassGroup', g.id, { units: b.unitIds, daysBefore: b.daysBefore, time: b.time })
    return { updated, skipped: list.length - updated }
  })

  /** 从课次生成单元（标题由前端按界面语言生成，如「第 3 课」「第3回」）；课次上已有的作业放进「复习」 */
  app.post('/classes/:id/generate', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const g = await loadClass(me, id)
    const b = parse(
      z.object({ items: z.array(z.object({ sessionId: z.coerce.number().int().positive(), title: z.string().trim().min(1).max(100) })).min(1, '请选择课次').max(300) }),
      req.body,
    )
    const sessions = await withLock('schedule', async (tx) => {
      const sessions = await tx.session.findMany({
        where: { id: { in: b.items.map((i) => i.sessionId) }, classGroupId: g.id, status: { not: 'CANCELLED' }, courseUnits: { none: { deletedAt: null } } },
        orderBy: { startAt: 'asc' },
        select: { id: true, assignments: { where: { deletedAt: null }, orderBy: { id: 'asc' }, select: { id: true, title: true } } },
      })
      const max = await tx.courseUnit.aggregate({ where: { classGroupId: g.id, deletedAt: null }, _max: { sort: true } })
      let sort = (max._max.sort ?? 0) + 1
      for (const s of sessions) {
        const title = b.items.find((i) => i.sessionId === s.id)!.title
        await tx.courseUnit.create({
          data: {
            classGroupId: g.id, title, sessionId: s.id, hidden: true, sort: sort++, createdById: me.id,
            items: { create: s.assignments.map((a, k) => ({ section: 'REVIEW', kind: 'HOMEWORK', title: a.title, assignmentId: a.id, sort: k, createdById: me.id })) },
          },
        })
      }
      return sessions
    }, { timeout: 30_000 })
    await audit(req, 'generate', 'ClassGroup', g.id, { units: sessions.length })
    return { created: sessions.length, skipped: b.items.length - sessions.length }
  })

  // ---------------- 条目 ----------------

  app.post('/units/:id/items', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const u = await loadUnit(me, id)
    const b = parse(itemBody, req.body)
    const data = await itemData(me, u.classGroupId, u.id, b)
    const max = await prisma.courseItem.aggregate({ where: { unitId: u.id, section: b.section, deletedAt: null }, _max: { sort: true } })
    const item = await prisma.courseItem.create({ data: { ...data, unitId: u.id, section: b.section, kind: b.kind, sort: (max._max.sort ?? -1) + 1, createdById: me.id } })
    if (b.kind === 'QUIZ') await syncVisible({ id: u.id })
    await audit(req, 'create', 'CourseItem', item.id)
    return { id: item.id }
  })

  app.put('/items/:id', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const i = await loadItem(me, id)
    const b = parse(itemPatch, req.body)
    let data: Prisma.CourseItemUncheckedUpdateInput = {}
    if (MATERIAL_KINDS.includes(i.kind)) {
      data = await itemData(
        me, i.unit.classGroupId, i.unitId,
        { kind: i.kind as 'FILE', section: i.section as 'CLASS', title: b.title ?? i.title, body: b.body !== undefined ? b.body : i.body, url: b.url !== undefined ? b.url : i.url, fileId: b.fileId !== undefined ? b.fileId : i.fileId },
        i.fileId,
      )
    } else {
      // 测验、作业条目：只能改说明和分栏，标题跟随原测验 / 作业
      if (b.body !== undefined) data.body = b.body
    }
    if (b.section && b.section !== i.section) {
      const max = await prisma.courseItem.aggregate({ where: { unitId: i.unitId, section: b.section, deletedAt: null }, _max: { sort: true } })
      data.section = b.section
      data.sort = (max._max.sort ?? -1) + 1
    }
    await prisma.courseItem.update({ where: { id }, data })
    await audit(req, 'update', 'CourseItem', id)
    return { ok: true }
  })

  app.delete('/items/:id', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadItem(me, id)
    // 只移除引用：作业、测验本身和已有的测验指派都保留
    await prisma.courseItem.update({ where: { id }, data: { deletedAt: new Date() } })
    await audit(req, 'delete', 'CourseItem', id)
    return { ok: true }
  })

  app.post('/items/:id/move', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const i = await loadItem(me, id)
    const { dir } = parse(moveBody, req.body)
    const list = await prisma.courseItem.findMany({ where: { unitId: i.unitId, section: i.section, deletedAt: null }, orderBy: [{ sort: 'asc' }, { id: 'asc' }], select: { id: true } })
    const ids = list.map((x) => x.id)
    const k = ids.indexOf(id)
    const j = k + dir
    if (j < 0 || j >= ids.length) return { ok: true }
    ;[ids[k], ids[j]] = [ids[j]!, ids[k]!]
    for (let n = 0; n < ids.length; n++) await prisma.courseItem.update({ where: { id: ids[n]! }, data: { sort: n } })
    return { ok: true }
  })

  /** 阅览名单：当前在班的学员，谁打开过、首次 / 最近 / 次数 */
  app.get('/items/:id/views', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const i = await loadItem(me, id)
    if (!MATERIAL_KINDS.includes(i.kind)) throw badRequest('只有资料记录阅览')
    const members = await prisma.classGroupStudent.findMany({
      where: { classGroupId: i.unit.classGroupId, student: { deletedAt: null } },
      select: { student: { select: { id: true, name: true, studentNo: true } } },
      orderBy: { student: { studentNo: 'asc' } },
    })
    const views = await prisma.courseView.findMany({ where: { itemId: id, studentId: { in: members.map((m) => m.student.id) } } })
    const byStudent = new Map(views.map((v) => [v.studentId, v]))
    return members.map(({ student: s }) => {
      const v = byStudent.get(s.id)
      return { studentId: s.id, name: s.name, studentNo: s.studentNo, firstAt: v?.firstAt ?? null, lastAt: v?.lastAt ?? null, count: v?.count ?? 0 }
    })
  })

  /** 提醒还没打开的学员（同一份资料 1 小时内只能提醒一次） */
  app.post('/items/:id/remind', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const i = await loadItem(me, id)
    if (!MATERIAL_KINDS.includes(i.kind)) throw badRequest('只有资料记录阅览')
    if (!isUnitVisible(i.unit)) throw badRequest('单元还没公开，学员看不到')
    if (!RULES.portalModules.includes('course')) throw badRequest('学生端「我的课程」已关闭')
    rateLimit(`course-remind:${id}`, 1, 3_600_000)
    const members = await memberIds(i.unit.classGroupId)
    const seen = new Set((await prisma.courseView.findMany({ where: { itemId: id }, select: { studentId: true } })).map((v) => v.studentId))
    const todo = members.filter((s) => !seen.has(s))
    for (const sid of todo) {
      void notifyStudent(sid, `请查看课程资料：${i.title}`, { content: `${i.unit.classGroup.name} · ${i.unit.title}`, link: `/portal/course/${i.unit.classGroupId}?unit=${i.unitId}` }).catch(() => undefined)
    }
    await audit(req, 'remind', 'CourseItem', id, { students: todo.length })
    return { sent: todo.length }
  })

  // ---------------- 复制到其他班课 ----------------

  app.get('/classes/:id/copy-targets', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadClass(me, id)
    return prisma.classGroup.findMany({
      where: { AND: [classScope(me), { id: { not: id } }] },
      orderBy: [{ status: 'asc' }, { startDate: 'desc' }, { id: 'desc' }],
      take: 300,
      select: { id: true, name: true, status: true, startDate: true },
    })
  })

  const copyBody = z.object({
    targetId: z.coerce.number().int().positive(),
    unitIds: z.array(z.coerce.number().int().positive()).min(1, '请选择要复制的单元').max(300),
    startSessionId: z.coerce.number().int().positive().nullable().optional(),
    copyHomework: z.boolean().default(true),
    mapping: z.array(z.object({ unitId: z.number(), from: z.coerce.date().nullable(), to: z.object({ sessionId: z.number(), startAt: z.coerce.date() }).nullable() })).max(300).optional(),
  })
  async function copyArgs(me: StaffPrincipal, srcId: number, body: unknown) {
    const b = parse(copyBody, body)
    if (b.targetId === srcId) throw badRequest('请选择另一个班课')
    const [src, dst] = await Promise.all([loadClass(me, srcId), loadClass(me, b.targetId)])
    return { b, src, dst, plan: await planCopy(me, src, dst, b.unitIds, b.startSessionId) }
  }

  app.post('/classes/:id/copy/preview', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { plan } = await copyArgs(me, id, req.body)
    return previewDto(plan)
  })

  app.post('/classes/:id/copy', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { b, dst, plan } = await copyArgs(me, id, req.body)
    const mapping = plan.mapping.map(({ unitId, from, to }) => ({ unitId, from, to }))
    if (!b.mapping || digest(mapping) !== digest(b.mapping)) throw stale()
    const r = await runCopy(me, dst, plan, b.copyHomework)
    await audit(req, 'copy', 'ClassGroup', id, { target: dst.id, ...r })
    return { ...r, skippedQuizzes: plan.skippedQuizzes }
  })

  // ======================================================================
  // 学生端
  // ======================================================================

  app.get('/portal/classes', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const links = await prisma.classGroupStudent.findMany({
      where: { studentId: me.id, classGroup: { deletedAt: null } },
      select: { classGroup: { select: { id: true, name: true, status: true, color: true, teacher: { select: { name: true } } } } },
    })
    if (!links.length) return []
    const now = new Date()
    const units = await prisma.courseUnit.findMany({
      where: { classGroupId: { in: links.map((l) => l.classGroup.id) }, ...visibleUnitWhere(now) },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      select: {
        id: true, classGroupId: true, title: true, publishedAt: true, publishAt: true, updatedAt: true,
        items: { where: { deletedAt: null }, select: { id: true, kind: true, createdAt: true, assignmentId: true, paperId: true } },
      },
    })
    const visible = await visibleContent(units.flatMap((u) => u.items), me.id)
    const matIds = units.flatMap((u) => u.items.filter((i) => MATERIAL_KINDS.includes(i.kind)).map((i) => i.id))
    const seen = new Set(matIds.length ? (await prisma.courseView.findMany({ where: { studentId: me.id, itemId: { in: matIds } }, select: { itemId: true } })).map((v) => v.itemId) : [])
    const since = now.getTime() - NEW_DAYS * 86_400_000
    return links
      .map(({ classGroup: g }) => {
        const mine = units.filter((u) => u.classGroupId === g.id && visible(u, me.id))
        let newCount = 0
        for (const u of mine) {
          const pub = unitPublishedTime(u).getTime()
          for (const i of u.items) if (MATERIAL_KINDS.includes(i.kind) && !seen.has(i.id) && Math.max(pub, i.createdAt.getTime()) >= since) newCount++
        }
        const latest = mine.reduce<(typeof mine)[number] | null>((m, u) => (!m || unitPublishedTime(u) > unitPublishedTime(m) ? u : m), null)
        return {
          id: g.id, name: g.name, status: g.status, color: g.color, teacherName: g.teacher?.name ?? null, unitCount: mine.length, newCount,
          latest: latest ? { title: latest.title, publishedAt: unitPublishedTime(latest) } : null,
        }
      })
      .filter((g) => g.unitCount > 0)
      .sort((a, b) => (a.status === b.status ? 0 : a.status === 'ACTIVE' ? -1 : 1))
  })

  app.get('/portal/classes/:id', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const { id } = parse(zIdParam, req.params)
    const g = await prisma.classGroup.findFirst({ where: { id, deletedAt: null }, select: { id: true, name: true, status: true, color: true, teacher: { select: { name: true } } } })
    if (!g || !(await isMember(me.id, id))) throw notFound('班课不存在')
    const now = new Date()
    await syncVisible({ classGroupId: id }, now)
    const units = await prisma.courseUnit.findMany({
      where: { classGroupId: id, ...visibleUnitWhere(now) },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      include: {
        session: { select: { startAt: true, endAt: true, status: true } },
        items: { where: { deletedAt: null }, orderBy: [{ sort: 'asc' }, { id: 'asc' }], include: { file: { select: { url: true, name: true, size: true } } } },
      },
    })
    const items = units.flatMap((u) => u.items)
    const quizOn = RULES.portalModules.includes('quiz')
    const hwOn = RULES.portalModules.includes('homework')
    const paperIds = quizOn ? [...new Set(items.map((i) => i.paperId).filter((v): v is number => v != null))] : []
    const asgIds = hwOn ? [...new Set(items.map((i) => i.assignmentId).filter((v): v is number => v != null))] : []
    const matIds = items.filter((i) => MATERIAL_KINDS.includes(i.kind)).map((i) => i.id)
    const [views, papers, attempts, asgs, targets, subs] = await Promise.all([
      matIds.length ? prisma.courseView.findMany({ where: { studentId: me.id, itemId: { in: matIds } } }) : [],
      paperIds.length
        ? prisma.paper.findMany({ where: { id: { in: paperIds }, deletedAt: null, status: { in: ['PUBLISHED', 'CLOSED'] } }, select: { id: true, title: true, status: true, openAt: true, closeAt: true, maxAttempts: true, timeLimitMin: true, deletedAt: true, overrides: personalLimits(me.id) } })
        : [],
      paperIds.length ? prisma.quizAttempt.findMany({ where: { studentId: me.id, paperId: { in: paperIds } }, select: { id: true, paperId: true, status: true, score: true, maxScore: true, needsGrading: true } }) : [],
      asgIds.length ? prisma.assignment.findMany({ where: { id: { in: asgIds }, deletedAt: null, status: { not: 'DRAFT' } }, select: { id: true, title: true, status: true, dueAt: true, maxScore: true } }) : [],
      asgIds.length ? prisma.assignmentTarget.findMany({ where: { studentId: me.id, assignmentId: { in: asgIds } } }) : [],
      asgIds.length ? prisma.submission.findMany({ where: { studentId: me.id, assignmentId: { in: asgIds } }, select: { assignmentId: true, studentId: true, version: true, status: true, score: true } }) : [],
    ])
    const viewOf = new Map(views.map((v) => [v.itemId, v]))
    const since = now.getTime() - NEW_DAYS * 86_400_000
    const out = units
      .map((u) => {
        const pub = unitPublishedTime(u)
        const list = u.items
          .map((i) => {
            const base = { id: i.id, section: i.section, kind: i.kind, title: i.title, body: i.body }
            if (MATERIAL_KINDS.includes(i.kind)) {
              const v = viewOf.get(i.id)
              return {
                ...base, url: i.kind === 'LINK' ? i.url : i.kind === 'FILE' ? i.file?.url ?? null : null,
                fileName: i.file?.name ?? null, fileSize: i.file?.size ?? null,
                viewed: v ? { count: v.count, firstAt: v.firstAt, lastAt: v.lastAt } : null,
                isNew: !v && Math.max(pub.getTime(), i.createdAt.getTime()) >= since,
              }
            }
            if (i.kind === 'QUIZ') {
              const row = papers.find((x) => x.id === i.paperId)
              if (!row) return null
              const p = effectivePaper(row)
              const mine = attempts.filter((a) => a.paperId === p.id)
              const done = mine.filter((a) => a.status === 'SUBMITTED')
              // 各次作答的满分可能不同，按得分率取最好的一次
              const best = done.filter(a => !a.needsGrading).sort((a, b) => b.score / (b.maxScore || 1) - a.score / (a.maxScore || 1))[0]
              const going = mine.find((a) => a.status === 'IN_PROGRESS') ?? null
              const left = p.maxAttempts === 0 ? null : Math.max(0, p.maxAttempts - mine.length)
              const closed = paperOpenError(p)
              return {
                ...base, title: p.title,
                quiz: {
                  id: p.id, status: p.status, openAt: p.openAt, closeAt: p.closeAt, timeLimitMin: p.timeLimitMin, attempts: done.length,
                  best: best?.score ?? null, maxScore: best?.maxScore ?? null,
                  inProgressId: going?.id ?? null, canStart: !closed && !going && (left == null || left > 0), closedReason: closed,
                },
              }
            }
            if (i.kind === 'HOMEWORK') {
              const a = asgs.find((x) => x.id === i.assignmentId)
              const t = a ? targets.find((x) => x.assignmentId === a.id) : null
              if (!a || !t) return null
              const latest = latestByStudent(subs.filter((s) => s.assignmentId === a.id)).get(me.id)
              const state = stateOf(t.exempt, latest)
              return { ...base, title: a.title, homework: { id: a.id, dueAt: effectiveDue(a, t), state, score: state === 'GRADED' ? latest?.score ?? null : null, maxScore: a.maxScore, closed: a.status === 'CLOSED' } }
            }
            return null
          })
          .filter((x): x is NonNullable<typeof x> => x != null)
        return {
          id: u.id, title: u.title, summary: u.summary, session: u.session, publishedAt: pub, items: list,
          isNew: list.some((i) => 'isNew' in i && i.isNew),
        }
      })
      .filter((u) => u.items.length)
    return { class: { id: g.id, name: g.name, status: g.status, color: g.color, teacherName: g.teacher?.name ?? null }, units: out }
  })

  /** 打开资料：记录阅览（5 分钟内重复打开只更新最近时间，不累加次数） */
  app.post('/portal/items/:id/open', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const { id } = parse(zIdParam, req.params)
    const i = await prisma.courseItem.findFirst({
      where: { id, deletedAt: null, kind: { in: [...MATERIAL_KINDS] } },
      select: { id: true, unit: { select: { classGroupId: true, hidden: true, publishAt: true, deletedAt: true, classGroup: { select: { deletedAt: true } } } } },
    })
    if (!i || i.unit.classGroup.deletedAt || !isUnitVisible(i.unit) || !(await isMember(me.id, i.unit.classGroupId))) throw notFound('内容不存在')
    const now = new Date()
    const v = await prisma.courseView.findUnique({ where: { itemId_studentId: { itemId: id, studentId: me.id } } })
    if (v) {
      await prisma.courseView.update({ where: { id: v.id }, data: { lastAt: now, ...(now.getTime() - v.lastAt.getTime() >= REOPEN_MS ? { count: { increment: 1 } } : {}) } })
    } else {
      try {
        await prisma.courseView.create({ data: { itemId: id, studentId: me.id, firstAt: now, lastAt: now } })
      } catch {
        // 同时打开两次：另一条已经建好了
      }
    }
    return { ok: true }
  })
}
