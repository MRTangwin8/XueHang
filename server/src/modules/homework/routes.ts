/**
 * 作业：/api/homework
 *   教职工（homework.own 本人相关 / homework.manage 数据范围内全部）：布置、发布、名单（免交 / 延期 / 补加）、批改、退回、催交、「待批改」工作台
 *   学生端（/portal/*，业务规则可关闭）：我的作业、提交 / 重交、看批改
 *   文件：POST /upload（教职工）、POST /portal/upload（学生）→ 存 uploads/hw/，按文件逐个鉴权
 */
import type { FastifyInstance } from 'fastify'
import { recomputeLater } from '../learning/alerts'
import type { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import { digest, stale, zVersion } from '../../lib/version-guard'
import { prisma, type Tx } from '../../lib/prisma'
import { ensureMembers } from '../../lib/membership'
import { pageArgs, pageQuery, paged, parse, zIdParam } from '../../lib/http'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { notifyStudent } from '../../lib/notify'
import { fmtZoned } from '../../lib/time'
import { saveUpload } from '../../lib/upload'
import { assessmentScope } from '../grades/service'
import { currentTarget, gradedScores, homeworkToGrades } from './togrades'
import { campusLimit, hasPerm, perm, staff, student, studentOnly, type StaffPrincipal } from '../../plugins/auth'
import {
  bindFiles, canManage, effectiveDue, latestByStudent, parseFiles, pendingHomework, pendingWhere, rosterOf, scopeWhere, stateOf, submitBlock, summarize, zFileUrls,
  type AsgCore,
} from './service'

const any = perm('homework.own', 'homework.manage')

const asgBody = z.object({
  title: z.string().trim().min(1, '请填写作业标题').max(100),
  body: z.string().trim().max(5000).nullable().optional(),
  attachments: zFileUrls,
  dueAt: z.coerce.date({ error: '请选择截止时间' }),
  allowLate: z.boolean().default(true),
  allowResubmit: z.boolean().default(true),
  submitType: z.enum(['any', 'text', 'file']).default('any'),
  maxScore: z.coerce.number().int().min(1).max(1000).nullable().optional(),
})
const createBody = asgBody.extend({
  sessionId: z.coerce.number().int().positive().optional(),
  classGroupId: z.coerce.number().int().positive().optional(),
  publish: z.boolean().default(false),
})

const asgInclude = {
  session: { select: { id: true, title: true, startAt: true, endAt: true, status: true, classGroupId: true } },
} satisfies Prisma.AssignmentInclude

type AsgRow = Prisma.AssignmentGetPayload<{ include: typeof asgInclude }>

async function names(rows: { classGroupId: number | null; vipPackageId: number | null; teacherId: number | null }[]) {
  const gIds = [...new Set(rows.map((r) => r.classGroupId).filter((v): v is number => v != null))]
  const vIds = [...new Set(rows.map((r) => r.vipPackageId).filter((v): v is number => v != null))]
  const tIds = [...new Set(rows.map((r) => r.teacherId).filter((v): v is number => v != null))]
  const [groups, vips, teachers] = await Promise.all([
    gIds.length ? prisma.classGroup.findMany({ where: { id: { in: gIds } }, select: { id: true, name: true } }) : [],
    vIds.length ? prisma.vipPackage.findMany({ where: { id: { in: vIds } }, select: { id: true, name: true, student: { select: { name: true } } } }) : [],
    tIds.length ? prisma.user.findMany({ where: { id: { in: tIds } }, select: { id: true, name: true } }) : [],
  ])
  return {
    group: new Map(groups.map((g) => [g.id, g.name])),
    vip: new Map(vips.map((v) => [v.id, `${v.student.name} · ${v.name}`])),
    teacher: new Map(teachers.map((t) => [t.id, t.name])),
  }
}

// 提交、批改和催交也会更新父记录，只有表单内容变了才拦截旧编辑。
function editDigest(a: Prisma.AssignmentGetPayload<object>) {
  return digest([a.title, a.body, a.attachments, a.dueAt, a.allowLate, a.allowResubmit, a.submitType, a.maxScore])
}

function asgDto(a: AsgRow, n: Awaited<ReturnType<typeof names>>) {
  return {
    id: a.id,
    updatedAt: a.updatedAt, editDigest: editDigest(a),
    title: a.title,
    body: a.body,
    attachments: parseFiles(a.attachments),
    dueAt: a.dueAt,
    allowLate: a.allowLate,
    allowResubmit: a.allowResubmit,
    submitType: a.submitType,
    maxScore: a.maxScore,
    status: a.status,
    publishedAt: a.publishedAt,
    remindedAt: a.remindedAt,
    assessmentId: a.assessmentId,
    campusId: a.campusId,
    sessionId: a.sessionId,
    session: a.session,
    classGroupId: a.classGroupId,
    classGroupName: a.classGroupId ? n.group.get(a.classGroupId) ?? null : null,
    vipPackageId: a.vipPackageId,
    vipName: a.vipPackageId ? n.vip.get(a.vipPackageId) ?? null : null,
    teacherId: a.teacherId,
    teacherName: a.teacherId ? n.teacher.get(a.teacherId) ?? null : null,
    createdAt: a.createdAt,
  }
}

async function loadAsg(me: StaffPrincipal, id: number, write = true) {
  const a = await prisma.assignment.findFirst({ where: { id, deletedAt: null }, include: asgInclude })
  if (!a) throw notFound('作业不存在')
  if (!(await canManage(me, a))) throw write ? forbidden('只能管理本人相关的作业') : notFound('作业不存在')
  return a
}

async function lockAssignment(tx: Tx, id: number) {
  const lock = await tx.assignment.updateMany({ where: { id, deletedAt: null }, data: { updatedAt: new Date() } })
  if (!lock.count) throw notFound('作业不存在')
}

async function publish(tx: Tx, id: number) {
  const r = await tx.assignment.updateMany({ where: { id, deletedAt: null, status: 'DRAFT' }, data: { status: 'PUBLISHED', publishedAt: new Date() } })
  if (!r.count) throw stale()
  const a = await tx.assignment.findUniqueOrThrow({ where: { id } })
  const roster = await rosterOf(a, tx)
  if (!roster.length) throw badRequest('名单里还没有学员，不能发布')
  await tx.assignmentTarget.createMany({ data: roster.map((studentId) => ({ assignmentId: id, studentId })) })
  return { a, roster }
}

async function notifyPublished({ a, roster }: Awaited<ReturnType<typeof publish>>) {
  const due = fmtZoned(a.dueAt, 'MM-DD HH:mm')
  for (const sid of roster) void notifyStudent(sid, `新作业：${a.title}`, { content: `截止：${due}`, link: `/portal/homework/${a.id}` }).catch(() => undefined)
}

/** 学员列表里显示的提交信息 */
const subBrief = (s: { id: number; version: number; submittedAt: Date; late: boolean; status: string; score: number | null } | undefined) =>
  s ? { id: s.id, version: s.version, submittedAt: s.submittedAt, late: s.late, status: s.status, score: s.score } : null

function subDto(s: Prisma.SubmissionGetPayload<object>, forStudent = false) {
  const showFeedback = !forStudent || s.status === 'GRADED' || s.status === 'RETURNED'
  return {
    id: s.id,
    updatedAt: s.gradedAt ?? s.submittedAt,
    version: s.version,
    text: s.text,
    files: parseFiles(s.files),
    submittedAt: s.submittedAt,
    late: s.late,
    status: s.status,
    score: showFeedback ? s.score : null,
    feedback: showFeedback ? s.feedback : null,
    feedbackFiles: showFeedback ? parseFiles(s.feedbackFiles) : [],
    gradedAt: showFeedback ? s.gradedAt : null,
  }
}

export default async function (app: FastifyInstance) {
  // 升级：给已有角色补上作业权限（能排本人课的 → 本人作业；能排全部课的 → 全部作业），只做一次
  app.addHook('onReady', async () => {
    try {
      const key = 'migrated.homeworkPerms'
      if (await prisma.setting.findUnique({ where: { key } })) return
      const rows = await prisma.rolePermission.findMany({ where: { code: { in: ['schedule.own', 'schedule.edit'] } } })
      for (const r of rows) {
        const code = r.code === 'schedule.edit' ? 'homework.manage' : 'homework.own'
        const has = await prisma.rolePermission.findFirst({ where: { roleId: r.roleId, code } })
        if (!has) await prisma.rolePermission.create({ data: { roleId: r.roleId, code } })
      }
      await prisma.setting.create({ data: { key, value: new Date().toISOString() } })
    } catch (e) {
      app.log.error(e, '作业权限升级失败')
    }
  })

  // ---------------- 文件 ----------------

  app.post('/upload', { preHandler: any }, async (req) => {
    const me = staff(req)
    const f = await saveUpload(req, 'homework')
    await prisma.homeworkFile.create({ data: { url: f.url, name: f.name.slice(0, 180), size: f.size, userId: me.id } })
    return { url: f.url, name: f.name, size: f.size }
  })

  app.post('/portal/upload', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const f = await saveUpload(req, 'homework')
    await prisma.homeworkFile.create({ data: { url: f.url, name: f.name.slice(0, 180), size: f.size, studentId: me.id } })
    return { url: f.url, name: f.name, size: f.size }
  })

  // ---------------- 教职工 ----------------

  /** 可以直接布置作业的班课（不经过课次） */
  app.get('/meta', { preHandler: any }, async (req) => {
    const me = staff(req)
    const where: Prisma.ClassGroupWhereInput = { deletedAt: null, status: 'ACTIVE' }
    if (!(hasPerm(me, 'homework.manage'))) where.teacherId = me.id
    else {
      const lim = campusLimit(me)
      if (lim) where.OR = [{ campusId: { in: lim } }, ...(hasPerm(me, 'homework.own') ? [{ teacherId: me.id }] : [])]
    }
    const groups = await prisma.classGroup.findMany({ where, select: { id: true, name: true, campusId: true }, orderBy: { id: 'desc' }, take: 300 })
    return { classGroups: groups }
  })

  app.get('/assignments', { preHandler: any }, async (req) => {
    const me = staff(req)
    const q = parse(
      pageQuery.extend({
        status: z.enum(['DRAFT', 'PUBLISHED', 'CLOSED']).optional(),
        classGroupId: z.coerce.number().int().positive().optional(),
        q: z.string().trim().max(50).optional(),
        todo: z.coerce.boolean().optional(),
        mine: z.coerce.boolean().optional(),
      }),
      req.query,
    )
    const where: Prisma.AssignmentWhereInput = { deletedAt: null, AND: [await scopeWhere(me, q.mine)] }
    if (q.status) where.status = q.status
    if (q.classGroupId) where.classGroupId = q.classGroupId
    if (q.q) where.title = { contains: q.q }
    if (q.todo) Object.assign(where, await pendingWhere(where))
    const [total, rows] = await Promise.all([
      prisma.assignment.count({ where }),
      prisma.assignment.findMany({ where, include: asgInclude, orderBy: [{ dueAt: 'desc' }, { id: 'desc' }], ...pageArgs(q) }),
    ])
    const [n, counts] = await Promise.all([names(rows), summarize(rows.map((r) => r.id))])
    return paged(rows.map((r) => ({ ...asgDto(r, n), counts: counts.get(r.id) })), total, q)
  })

  /** 课次详情里的作业 */
  app.get('/sessions/:id', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const s = await prisma.session.findUnique({ where: { id }, select: { id: true, campusId: true, teacherId: true, classGroupId: true, vipPackageId: true, kind: true, status: true } })
    if (!s) throw notFound('课次不存在')
    const core: AsgCore = { campusId: s.campusId, teacherId: s.teacherId, createdById: null, classGroupId: s.classGroupId, sessionId: s.id, vipPackageId: s.vipPackageId }
    const canCreate = s.kind !== 'OTHER' && s.status !== 'CANCELLED' && (await canManage(me, core))
    const rows = await prisma.assignment.findMany({ where: { sessionId: id, deletedAt: null }, include: asgInclude, orderBy: { id: 'asc' } })
    const visible = []
    for (const r of rows) if (await canManage(me, r)) visible.push(r)
    const [n, counts] = await Promise.all([names(visible), summarize(visible.map((r) => r.id))])
    return { canCreate, items: visible.map((r) => ({ ...asgDto(r, n), counts: counts.get(r.id) })) }
  })

  app.post('/assignments', { preHandler: any }, async (req) => {
    const me = staff(req)
    const b = parse(createBody, req.body)
    let core: AsgCore
    if (b.sessionId) {
      const s = await prisma.session.findUnique({ where: { id: b.sessionId } })
      if (!s) throw notFound('课次不存在')
      if (s.kind === 'OTHER' || (!s.classGroupId && !s.vipPackageId)) throw badRequest('这节课没有学员，不能布置作业')
      if (s.status === 'CANCELLED') throw badRequest('课次已取消')
      core = { campusId: s.campusId, teacherId: s.teacherId ?? me.id, createdById: me.id, classGroupId: s.classGroupId, sessionId: s.id, vipPackageId: s.vipPackageId }
      // 判断权限时用课次本身的老师（代课老师按课次授权）
      if (!(await canManage(me, { ...core, createdById: null, teacherId: s.teacherId }))) throw forbidden('只能给本人的课布置作业')
    } else if (b.classGroupId) {
      const g = await prisma.classGroup.findFirst({ where: { id: b.classGroupId, deletedAt: null } })
      if (!g) throw notFound('班课不存在')
      core = { campusId: g.campusId, teacherId: g.teacherId ?? me.id, createdById: me.id, classGroupId: g.id, sessionId: null, vipPackageId: null }
      if (!(await canManage(me, { ...core, createdById: null, teacherId: g.teacherId }))) throw forbidden('只能给本人任课的班级布置作业')
    } else throw badRequest('请选择课次或班课')
    if (b.publish && core.classGroupId) await ensureMembers()
    const { a, published } = await prisma.$transaction(async (tx) => {
      const created = await tx.assignment.create({
        data: {
          ...core,
          title: b.title, body: b.body ?? null, dueAt: b.dueAt, allowLate: b.allowLate, allowResubmit: b.allowResubmit,
          submitType: b.submitType, maxScore: b.maxScore ?? null,
        },
      })
      const files = await bindFiles(tx, b.attachments, { userId: me.id }, { role: 'ATTACHMENT', assignmentId: created.id })
      await tx.assignment.update({ where: { id: created.id }, data: { attachments: files.length ? JSON.stringify(files) : null } })
      return { a: created, published: b.publish ? await publish(tx, created.id) : null }
    })
    await audit(req, 'create', 'Assignment', a.id)
    if (published) await notifyPublished(published)
    return { id: a.id }
  })

  app.put('/assignments/:id', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(asgBody.extend({ updatedAt: zVersion, editDigest: z.string().optional() }), req.body)
    await loadAsg(me, id)
    const saved = await prisma.$transaction(async (tx) => {
      const locked = await tx.assignment.updateMany({
        where: { id, deletedAt: null, ...(b.updatedAt && !b.editDigest ? { updatedAt: b.updatedAt } : {}) }, data: { updatedAt: new Date() },
      })
      if (!locked.count) throw stale()
      const a = await tx.assignment.findUniqueOrThrow({ where: { id } })
      if (b.updatedAt && b.editDigest && b.editDigest !== editDigest(a)) throw stale()
      if ((b.maxScore ?? null) !== a.maxScore) {
        const subs = await tx.submission.findMany({ where: { assignmentId: id }, select: { studentId: true, version: true, score: true } })
        for (const s of latestByStudent(subs).values()) {
          if (s.score != null && (b.maxScore == null || s.score > b.maxScore)) throw badRequest('满分不能低于已录入的分数')
        }
      }
      const files = await bindFiles(tx, b.attachments, { userId: me.id }, { role: 'ATTACHMENT', assignmentId: id, retained: parseFiles(a.attachments) })
      return tx.assignment.update({
        where: { id },
        data: {
          title: b.title, body: b.body ?? null, dueAt: b.dueAt, allowLate: b.allowLate, allowResubmit: b.allowResubmit,
          submitType: b.submitType, maxScore: b.maxScore ?? null, attachments: files.length ? JSON.stringify(files) : null,
          // 改了截止时间：截止前提醒重新发
          dueRemindedAt: +a.dueAt === +b.dueAt ? undefined : null,
        },
      })
    })
    await audit(req, 'update', 'Assignment', id)
    return { ok: true, updatedAt: saved.updatedAt, editDigest: editDigest(saved) }
  })

  /** 发布 / 结束 / 重新开放 */
  app.post('/assignments/:id/status', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { status } = parse(z.object({ status: z.enum(['PUBLISHED', 'CLOSED']) }), req.body)
    const a = await loadAsg(me, id)
    if (status === 'PUBLISHED' && a.status === 'DRAFT') {
      if (a.classGroupId) await ensureMembers()
      await notifyPublished(await prisma.$transaction((tx) => publish(tx, id)))
    } else if ((status === 'PUBLISHED' && a.status === 'CLOSED') || (status === 'CLOSED' && a.status === 'PUBLISHED')) {
      const changed = await prisma.assignment.updateMany({ where: { id, status: a.status, deletedAt: null }, data: { status } })
      if (!changed.count) throw stale()
    } else throw badRequest('当前状态不能这样操作')
    await audit(req, 'update', 'Assignment', id, { status })
    return { ok: true }
  })

  app.delete('/assignments/:id', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    await loadAsg(me, id)
    await prisma.$transaction(async (tx) => {
      await lockAssignment(tx, id)
      if (await tx.submission.count({ where: { assignmentId: id } })) throw badRequest('已有学员提交，不能删除；可以结束作业')
      await tx.assignment.update({ where: { id }, data: { deletedAt: new Date() } })
    })
    await audit(req, 'delete', 'Assignment', id)
    return { ok: true }
  })

  /** 作业详情 + 学员名单与提交情况 */
  app.get('/assignments/:id', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const a = await loadAsg(me, id, false)
    const [targets, subs, n, counts] = await Promise.all([
      prisma.assignmentTarget.findMany({ where: { assignmentId: id }, include: { student: { select: { id: true, name: true, studentNo: true } } } }),
      prisma.submission.findMany({ where: { assignmentId: id }, select: { id: true, studentId: true, assignmentId: true, version: true, status: true, submittedAt: true, late: true, score: true } }),
      names([a]),
      summarize([id]),
    ])
    const latest = latestByStudent(subs)
    const now = new Date()
    const rows = targets
      .map((t) => {
        const l = latest.get(t.studentId)
        const state = stateOf(t.exempt, l)
        const due = effectiveDue(a, t)
        return {
          studentId: t.studentId, name: t.student.name, studentNo: t.student.studentNo, exempt: t.exempt, dueAt: t.dueAt,
          state, overdue: (state === 'TODO' || state === 'RETURNED') && now > due, latest: subBrief(l),
        }
      })
      .sort((x, y) => x.studentNo.localeCompare(y.studentNo))
    // 班里后来加入、还不在名单上的学员（可以补加）
    let candidates: { id: number; name: string; studentNo: string }[] = []
    if (a.status !== 'DRAFT') {
      const roster = await rosterOf(a)
      const missing = roster.filter((sid) => !targets.some((t) => t.studentId === sid))
      if (missing.length) candidates = await prisma.student.findMany({ where: { id: { in: missing } }, select: { id: true, name: true, studentNo: true } })
    }
    return { ...asgDto(a, n), counts: counts.get(id), students: rows, candidates }
  })

  /** 成绩转入：当前已转入的考试、可并入的考试（同校区、数据范围内，本班的排前面）、已打分人数 */
  app.get('/assignments/:id/grade-targets', { preHandler: any }, async (req) => {
    const me = staff(req)
    if (!hasPerm(me, 'grade.manage')) throw forbidden('需要「成绩管理：创建 / 编辑考试」权限')
    const { id } = parse(zIdParam, req.params)
    const a = await loadAsg(me, id, false)
    const classId = a.classGroupId ?? a.session?.classGroupId ?? null
    const [current, graded, list] = await Promise.all([
      currentTarget(me, a),
      gradedScores(id),
      prisma.assessment.findMany({
        where: { deletedAt: null, campusId: a.campusId, AND: [assessmentScope(me)] },
        orderBy: [{ examDate: 'desc' }, { id: 'desc' }],
        take: 50,
        select: { id: true, name: true, kind: true, examDate: true, classGroupId: true, published: true },
      }),
    ])
    const candidates = [...list.filter((x) => classId && x.classGroupId === classId), ...list.filter((x) => !classId || x.classGroupId !== classId)]
    return { current: current ? { id: current.id, name: current.name, published: current.published } : null, graded: graded.size, candidates }
  })

  /** 作业成绩转入「成绩管理」（需要成绩管理权限） */
  app.post('/assignments/:id/to-grades', { preHandler: any }, async (req) => {
    const me = staff(req)
    if (!hasPerm(me, 'grade.manage')) throw forbidden('需要「成绩管理：创建 / 编辑考试」权限')
    const { id } = parse(zIdParam, req.params)
    const a = await loadAsg(me, id)
    const b = parse(
      z.object({
        mode: z.enum(['new', 'append']).default('new'),
        expectedTargetId: z.number().int().positive().nullable().optional(),
        assessmentId: z.coerce.number().int().positive().nullable().optional(),
        kind: z.string().trim().min(1).max(30),
        examDate: z.coerce.date(),
        publish: z.boolean().default(false),
      }),
      req.body,
    )
    const r = await homeworkToGrades(me, a, b)
    await audit(req, 'toGrades', 'Assignment', id, r)
    return r
  })

  /** 补加学员（插班生等） */
  app.post('/assignments/:id/targets', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { studentIds } = parse(z.object({ studentIds: z.array(z.coerce.number().int().positive()).min(1).max(500) }), req.body)
    const a = await loadAsg(me, id)
    if (a.status === 'DRAFT') throw badRequest('草稿发布时会自动生成名单')
    const roster = new Set(await rosterOf(a))
    const ok = studentIds.filter((s) => roster.has(s))
    if (!ok.length) throw badRequest('只能补加班里的学员')
    const exist = new Set((await prisma.assignmentTarget.findMany({ where: { assignmentId: id, studentId: { in: ok } }, select: { studentId: true } })).map((t) => t.studentId))
    const add = ok.filter((s) => !exist.has(s))
    if (add.length) await prisma.assignmentTarget.createMany({ data: add.map((studentId) => ({ assignmentId: id, studentId })) })
    if (a.status === 'PUBLISHED') {
      for (const sid of add) void notifyStudent(sid, `新作业：${a.title}`, { content: `截止：${fmtZoned(a.dueAt, 'MM-DD HH:mm')}`, link: `/portal/homework/${a.id}` }).catch(() => undefined)
    }
    await audit(req, 'update', 'Assignment', id, { addTargets: add })
    return { added: add.length }
  })

  /** 单个学员：免交 / 延期 */
  app.put('/assignments/:id/targets/:studentId', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id, studentId } = parse(z.object({ id: z.coerce.number().int().positive(), studentId: z.coerce.number().int().positive() }), req.params)
    const b = parse(z.object({ exempt: z.boolean().optional(), dueAt: z.coerce.date().nullable().optional() }), req.body)
    await loadAsg(me, id)
    const t = await prisma.assignmentTarget.findUnique({ where: { assignmentId_studentId: { assignmentId: id, studentId } } })
    if (!t) throw notFound('这名学员不在名单上')
    await prisma.assignmentTarget.update({
      where: { id: t.id },
      data: { ...(b.exempt !== undefined ? { exempt: b.exempt } : {}), ...(b.dueAt !== undefined ? { dueAt: b.dueAt } : {}) },
    })
    await audit(req, 'update', 'AssignmentTarget', t.id, b)
    recomputeLater([studentId])
    return { ok: true }
  })

  /** 某个学员在这份作业上的全部提交（批改页用） */
  app.get('/assignments/:id/students/:studentId', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id, studentId } = parse(z.object({ id: z.coerce.number().int().positive(), studentId: z.coerce.number().int().positive() }), req.params)
    const a = await loadAsg(me, id, false)
    const t = await prisma.assignmentTarget.findUnique({
      where: { assignmentId_studentId: { assignmentId: id, studentId } },
      include: { student: { select: { id: true, name: true, studentNo: true } } },
    })
    if (!t) throw notFound('这名学员不在名单上')
    const subs = await prisma.submission.findMany({ where: { assignmentId: id, studentId }, orderBy: { version: 'desc' } })
    return {
      student: t.student, exempt: t.exempt, dueAt: effectiveDue(a, t), personalDue: t.dueAt,
      state: stateOf(t.exempt, subs[0]), submissions: subs.map((s) => subDto(s)),
    }
  })

  /** 批改 / 退回重交（只能处理最新一次提交） */
  app.post('/submissions/:id/grade', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(
      z.object({
        updatedAt: zVersion,
        action: z.enum(['grade', 'return']),
        score: z.coerce.number().int().min(0).nullable().optional(),
        feedback: z.string().trim().max(5000).nullable().optional(),
        feedbackFiles: zFileUrls,
      }),
      req.body,
    )
    const source = await prisma.submission.findUnique({ where: { id }, select: { assignmentId: true } })
    if (!source) throw notFound('提交记录不存在')
    await loadAsg(me, source.assignmentId)
    const { a, s, status, score } = await prisma.$transaction(async (tx) => {
      await lockAssignment(tx, source.assignmentId)
      const a = await tx.assignment.findUniqueOrThrow({ where: { id: source.assignmentId } })
      const s = await tx.submission.findUniqueOrThrow({ where: { id } })
      if (b.updatedAt && +new Date(b.updatedAt) !== +(s.gradedAt ?? s.submittedAt)) throw stale()
      if (b.action === 'return' && a.status !== 'PUBLISHED') throw badRequest('请先重新开放作业，再退回重交')
      const newer = await tx.submission.count({ where: { assignmentId: s.assignmentId, studentId: s.studentId, version: { gt: s.version } } })
      if (newer || s.status === 'REPLACED') throw badRequest('学员已经重新提交，请批改最新的一次')
      let score: number | null = null
      if (b.action === 'grade' && a.maxScore != null) {
        if (b.score == null) throw badRequest('请填写分数')
        if (b.score > a.maxScore) throw badRequest('得分必须在 0 到 {0} 之间'.replace('{0}', String(a.maxScore)))
        score = b.score
      }
      if (b.action === 'return' && !b.feedback) throw badRequest('退回时请写明需要修改的地方')
      const status = b.action === 'grade' ? 'GRADED' : 'RETURNED'
      const files = await bindFiles(tx, b.feedbackFiles, { userId: me.id }, { role: 'FEEDBACK', assignmentId: a.id, submissionId: s.id, retained: parseFiles(s.feedbackFiles) })
      const changed = await tx.submission.updateMany({
        where: { id, status: s.status, gradedAt: s.gradedAt },
        data: {
          status, score: b.action === 'grade' ? score : s.score, feedback: b.feedback ?? null,
          feedbackFiles: files.length ? JSON.stringify(files) : null, gradedById: me.id, gradedAt: new Date(),
        },
      })
      if (!changed.count) throw stale()
      return { a, s, status, score }
    })
    if (s.status !== status) {
      const title = status === 'GRADED' ? `作业已批改：${a.title}` : `作业被退回，请修改后重新提交：${a.title}`
      void notifyStudent(s.studentId, title, { link: `/portal/homework/${a.id}` }).catch(() => undefined)
    }
    await audit(req, 'update', 'Submission', id, { action: b.action, score })
    return { ok: true }
  })

  /** 催交：通知还没交（或被退回）的学员；同一份作业 1 小时内只能催一次 */
  app.post('/assignments/:id/remind', { preHandler: any }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const a = await loadAsg(me, id)
    if (a.status !== 'PUBLISHED') throw badRequest('作业未发布或已结束')
    if (a.remindedAt && Date.now() - a.remindedAt.getTime() < 3_600_000) throw badRequest('1 小时内已经催交过了，请稍后再试')
    const [targets, subs] = await Promise.all([
      prisma.assignmentTarget.findMany({ where: { assignmentId: id, exempt: false }, select: { studentId: true, dueAt: true } }),
      prisma.submission.findMany({ where: { assignmentId: id }, select: { studentId: true, version: true, status: true } }),
    ])
    const latest = latestByStudent(subs)
    const pending = targets.filter((t) => {
      const st = stateOf(false, latest.get(t.studentId))
      return st === 'TODO' || st === 'RETURNED'
    })
    if (!pending.length) throw badRequest('所有学员都已提交')
    const claimed = await prisma.assignment.updateMany({
      where: { id, deletedAt: null, status: 'PUBLISHED', OR: [{ remindedAt: null }, { remindedAt: { lte: new Date(Date.now() - 3_600_000) } }] },
      data: { remindedAt: new Date() },
    })
    if (!claimed.count) throw badRequest('1 小时内已经催交过了，请稍后再试')
    for (const t of pending)
      void notifyStudent(t.studentId, `请尽快提交作业：${a.title}`, { content: `截止：${fmtZoned(effectiveDue(a, t), 'MM-DD HH:mm')}`, link: `/portal/homework/${a.id}` }).catch(() => undefined)
    await audit(req, 'update', 'Assignment', id, { remind: pending.length })
    return { count: pending.length }
  })

  /** 「待批改」工作台：作业、测验主观题、分配给本人的文书 */
  app.get('/todo', { preHandler: any }, async (req) => {
    const me = staff(req)
    const where = await pendingHomework(me)
    const rows = await prisma.assignment.findMany({ where, include: asgInclude, orderBy: { dueAt: 'asc' }, take: 100 })
    const oldestBy = new Map<number, Date>()
    const [n, counts] = await Promise.all([names(rows), summarize(rows.map((r) => r.id), oldestBy)])
    const homework = rows
      .filter((r) => counts.get(r.id)?.toGrade)
      .map((r) => ({ ...asgDto(r, n), counts: counts.get(r.id), oldestAt: oldestBy.get(r.id) ?? null }))
      .sort((x, y) => (x.oldestAt?.getTime() ?? 0) - (y.oldestAt?.getTime() ?? 0))

    let quiz: { id: number; title: string; count: number }[] = []
    if (hasPerm(me, 'quiz.manage')) {
      const pw: Prisma.PaperWhereInput = { deletedAt: null }
      // 与题库模块的测验数据范围一致
      if (!(me.perms.includes('*') || me.dataScope === 'ALL'))
        pw.OR = me.dataScope === 'CAMPUS' ? [{ campusId: { in: campusLimit(me) ?? [] } }, { campusId: null }, { createdById: me.id }] : [{ createdById: me.id }]
      const g = await prisma.quizAttempt.groupBy({ by: ['paperId'], where: { needsGrading: true, status: 'SUBMITTED', paper: pw }, _count: { _all: true } })
      const ids = g.map((x) => x.paperId).filter((v): v is number => v != null)
      const papers = ids.length ? await prisma.paper.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } }) : []
      quiz = papers.map((p) => ({ id: p.id, title: p.title, count: g.find((x) => x.paperId === p.id)?._count._all ?? 0 }))
    }

    let documents: { id: number; title: string; studentName: string; dueAt: Date }[] = []
    if (hasPerm(me, 'document.review')) {
      const docs = await prisma.documentRequest.findMany({
        where: { assignedTeacherId: me.id, status: 'ASSIGNED', deletedAt: null },
        select: { id: true, title: true, dueAt: true, student: { select: { name: true } } },
        orderBy: { dueAt: 'asc' },
        take: 100,
      })
      documents = docs.map((d) => ({ id: d.id, title: d.title, studentName: d.student.name, dueAt: d.dueAt }))
    }
    const total = homework.reduce((s, h) => s + (h.counts?.toGrade ?? 0), 0) + quiz.reduce((s, q) => s + q.count, 0) + documents.length
    return { total, homework, quiz, documents }
  })

  // ---------------- 学生端 ----------------

  async function myRows(sid: number) {
    const targets = await prisma.assignmentTarget.findMany({
      where: { studentId: sid, assignment: { deletedAt: null, status: { not: 'DRAFT' } } },
      include: { assignment: { include: asgInclude } },
    })
    const ids = targets.map((t) => t.assignmentId)
    const subs = ids.length
      ? await prisma.submission.findMany({ where: { studentId: sid, assignmentId: { in: ids } }, select: { assignmentId: true, studentId: true, version: true, status: true, submittedAt: true, late: true, score: true, id: true } })
      : []
    const latest = new Map<number, (typeof subs)[number]>()
    for (const s of subs) {
      const cur = latest.get(s.assignmentId)
      if (!cur || s.version > cur.version) latest.set(s.assignmentId, s)
    }
    const n = await names(targets.map((t) => t.assignment))
    const now = new Date()
    return targets.map((t) => {
      const a = t.assignment
      const l = latest.get(a.id)
      const state = stateOf(t.exempt, l)
      const due = effectiveDue(a, t)
      const open = a.status === 'PUBLISHED'
      return {
        id: a.id, title: a.title, dueAt: due, state, status: a.status, maxScore: a.maxScore,
        score: state === 'GRADED' ? l?.score ?? null : null, late: !!l?.late, submittedAt: l?.submittedAt ?? null,
        overdue: (state === 'TODO' || state === 'RETURNED') && now > due,
        todo: open && (state === 'TODO' || state === 'RETURNED') && !(now > due && !a.allowLate && state === 'TODO'),
        classGroupName: a.classGroupId ? n.group.get(a.classGroupId) ?? null : null,
        teacherName: a.teacherId ? n.teacher.get(a.teacherId) ?? null : null,
        sessionAt: a.session?.startAt ?? null,
      }
    })
  }

  app.get('/portal/list', { preHandler: studentOnly }, async (req) => {
    const rows = await myRows(student(req).id)
    const todo = rows.filter((r) => r.todo).sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
    const done = rows.filter((r) => !r.todo).sort((a, b) => b.dueAt.getTime() - a.dueAt.getTime())
    return { todo, done }
  })

  /** 首页「近期截止」 */
  app.get('/portal/due', { preHandler: studentOnly }, async (req) => {
    const rows = (await myRows(student(req).id)).filter((r) => r.todo).sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())
    return { total: rows.length, items: rows.slice(0, 5) }
  })

  app.get('/portal/:id', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const { id } = parse(zIdParam, req.params)
    const t = await prisma.assignmentTarget.findUnique({
      where: { assignmentId_studentId: { assignmentId: id, studentId: me.id } },
      include: { assignment: { include: asgInclude } },
    })
    if (!t || t.assignment.deletedAt || t.assignment.status === 'DRAFT') throw notFound('作业不存在')
    const a = t.assignment
    const subs = await prisma.submission.findMany({ where: { assignmentId: id, studentId: me.id }, orderBy: { version: 'desc' } })
    const n = await names([a])
    const dto = asgDto(a, n)
    return {
      id: a.id, updatedAt: subs[0]?.gradedAt ?? subs[0]?.submittedAt ?? t.createdAt, title: a.title, body: a.body, attachments: dto.attachments, dueAt: effectiveDue(a, t), allowLate: a.allowLate,
      allowResubmit: a.allowResubmit, submitType: a.submitType, maxScore: a.maxScore, status: a.status,
      classGroupName: dto.classGroupName, teacherName: dto.teacherName, session: a.session,
      exempt: t.exempt, state: stateOf(t.exempt, subs[0]), block: submitBlock(a, t, subs[0]),
      submissions: subs.map((s) => subDto(s, true)),
    }
  })

  app.post('/portal/:id/submit', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const { id } = parse(zIdParam, req.params)
    const b = parse(z.object({ updatedAt: zVersion, text: z.string().trim().max(20000).nullable().optional(), files: zFileUrls }), req.body)
    const sub = await prisma.$transaction(async (tx) => {
      await lockAssignment(tx, id)
      const t = await tx.assignmentTarget.findUnique({
        where: { assignmentId_studentId: { assignmentId: id, studentId: me.id } },
        include: { assignment: true },
      })
      if (!t) throw notFound('作业不存在')
      const a = t.assignment
      const latest = await tx.submission.findFirst({ where: { assignmentId: id, studentId: me.id }, orderBy: { version: 'desc' } })
      if (b.updatedAt && Date.parse(b.updatedAt) !== +(latest?.gradedAt ?? latest?.submittedAt ?? t.createdAt)) throw stale()
      const block = submitBlock(a, t, latest)
      if (block) throw badRequest(block)
      const text = b.text || null
      if (a.submitType === 'text' && !text) throw badRequest('请填写作业内容')
      if (a.submitType === 'file' && !b.files.length) throw badRequest('请上传作业文件')
      if (!text && !b.files.length) throw badRequest('请填写内容或上传文件')
      if (latest?.status === 'SUBMITTED' && Date.now() - latest.submittedAt.getTime() < 10_000) throw badRequest('刚刚已经提交过了')
      const now = new Date()
      const returned = latest?.status === 'RETURNED'
      if (latest?.status === 'SUBMITTED') {
        const changed = await tx.submission.updateMany({ where: { id: latest.id, status: 'SUBMITTED' }, data: { status: 'REPLACED' } })
        if (!changed.count) throw stale()
      }
      const created = await tx.submission.create({
        data: { assignmentId: id, studentId: me.id, version: (latest?.version ?? 0) + 1, text, submittedAt: now, late: !returned && now > effectiveDue(a, t) },
      })
      const files = await bindFiles(tx, b.files, { studentId: me.id }, { role: 'SUBMISSION', assignmentId: id, submissionId: created.id })
      if (files.length) await tx.submission.update({ where: { id: created.id }, data: { files: JSON.stringify(files) } })
      return created
    })
    recomputeLater([me.id])
    return { id: sub.id, version: sub.version, late: sub.late }
  })
}
