import type { FastifyInstance } from 'fastify'
import type { Prisma } from '../../generated/prisma/client'
import { z } from 'zod'
import ExcelJS from 'exceljs'
import { prisma } from '../../lib/prisma'
import { parse, pageArgs, pageQuery, paged, zId, zIdParam, zOptStr } from '../../lib/http'
import { pickLang, translate } from '../../i18n'
import { badRequest, conflict, forbidden } from '../../lib/errors'
import { audit } from '../../lib/audit'
import { notifyStudent } from '../../lib/notify'
import { digest, zVersion, stale } from '../../lib/version-guard'
import { dayjs, fmtZoned } from '../../lib/time'
import { activeAt } from '../../lib/membership'
import { workbookBuffer } from '../../lib/excel'
import { DICTS, RULES } from '../../dict'
import { EDU, TOTAL_MODES, cleanScores, computeTotal, defaultEdu, eduVersions, examCodesInUse, parseScores, saveEdu, subjectSchema } from '../../lib/educonfig'
import { PRESET_PARTS, PRESET_RULES, applyPreset, presetRuleError, presetSummaries } from '../../lib/presets'
import { saveRules } from '../../lib/rules'
import { andCampus, hasPerm, perm, staff, student, studentOnly } from '../../plugins/auth'
import { assertCanView, loadStudentOr404 } from '../students/service'
import { assessmentFullMark, assertTargets, assessmentScope, computeStats, loadAssessment, readSubjects, type AssessmentSubjects } from './service'

const VIEW = perm('grade.view', 'grade.enter', 'grade.publish', 'grade.manage')
const MANAGE = perm('grade.manage')
/** 录入、发布可单独授权；grade.manage 包含两者 */
const ENTER = perm('grade.enter', 'grade.manage')
const PUBLISH = perm('grade.publish', 'grade.manage')
const canAny = (me: Parameters<typeof hasPerm>[0], ...codes: string[]) => codes.some((c) => hasPerm(me, c))
const EDU_ADMIN = perm('system.edu')

const subjectsBody = z
  .object({
    subjects: z.array(subjectSchema).min(1, '至少一个科目').max(30),
    totalMode: z.enum(TOTAL_MODES).default('sum'),
    scoreStep: z.coerce.number().positive().max(100).default(1),
  })
  .refine((v) => new Set(v.subjects.map((s) => s.key.toLowerCase())).size === v.subjects.length, { message: '科目代码不能重复', path: ['subjects'] })

function checkAverage(conf: AssessmentSubjects, old?: AssessmentSubjects) {
  if (conf.totalMode !== 'avg' || new Set(conf.subjects.map(s => s.max)).size <= 1) return
  const original = old?.totalMode === 'avg' && z.array(subjectSchema).safeParse(old.subjects)
  if (original && original.success && JSON.stringify(conf.subjects) === JSON.stringify(original.data)) return
  throw badRequest('采用各科平均时，各科满分必须一致')
}

const assessmentBody = z.object({
  updatedAt: zVersion,
  name: z.string({ error: '请填写考试名称' }).trim().min(1, '请填写考试名称').max(60),
  kind: z.string({ error: '请选择考试类别' }).trim().min(1, '请选择考试类别').max(30),
  examDate: z.coerce.date({ error: '请选择考试日期' }),
  campusId: zId,
  classGroupId: z.preprocess((v) => (v === '' || v === 0 ? null : v), zId.nullable().optional()),
  conf: subjectsBody,
  published: z.boolean().default(false),
  note: zOptStr,
})

const scoreValues = z.object({
  scores: z.record(z.string(), z.unknown()).nullable().optional(),
  total: z.preprocess((v) => (v === '' ? null : v), z.coerce.number().min(0).nullable().optional()),
  absent: z.boolean().default(false),
  comment: z.string().trim().max(500).nullable().optional(),
})
const scoreRows = z.array(scoreValues.extend({ studentId: zId, was: scoreValues.optional() })).max(1000)

const studentLite = { select: { id: true, name: true, studentNo: true, deletedAt: true } } as const

async function memberIds(classGroupId: number | null | undefined, examDate: Date, extra: number[] = []) {
  const ids = new Set(extra)
  if (classGroupId) {
    const { campus } = await prisma.classGroup.findUniqueOrThrow({ where: { id: classGroupId }, select: { campus: { select: { timezone: true } } } })
    const at = dayjs.tz(fmtZoned(examDate, 'YYYY-MM-DD'), campus.timezone).endOf('day').toDate()
    const links = await prisma.classMembership.findMany({ where: { classGroupId, student: { deletedAt: null }, ...activeAt(at) }, select: { studentId: true } })
    for (const l of links) ids.add(l.studentId)
  }
  return [...ids]
}

function checkKind(kind: string) {
  if (!(DICTS.assessmentKinds as readonly string[]).includes(kind)) throw badRequest('考试类别不在可选范围内')
}

/** 学生某次考试的成绩行（含排名、班级均分） */
async function studentHistory(studentId: number, where: Prisma.AssessmentWhereInput = {}) {
  const rows = await prisma.assessmentScore.findMany({
    where: { studentId, assessment: { deletedAt: null, ...where } },
    include: { assessment: { include: { scores: { select: { studentId: true, scores: true, total: true, absent: true } } } } },
    orderBy: { assessment: { examDate: 'asc' } },
  })
  return rows.map((r) => {
    const a = r.assessment
    const conf = readSubjects(a.subjects)
    const stats = computeStats(conf, a.scores)
    const avgOf = Object.fromEntries(stats.subjects.map((s) => [s.key, s.avg]))
    return {
      assessmentId: a.id,
      name: a.name,
      kind: a.kind,
      examDate: a.examDate,
      conf,
      scores: parseScores(r.scores),
      total: r.total,
      absent: r.absent,
      comment: r.comment,
      rank: stats.rank.get(studentId) ?? null,
      ranked: stats.rank.size,
      avg: stats.summary.avg,
      fullMark: stats.summary.fullMark,
      subjectAvg: avgOf,
    }
  })
}

export default async function (app: FastifyInstance) {
  // ==================================================================
  // 成绩与档案设置 / 行业模板
  // ==================================================================
  app.get('/config', { preHandler: EDU_ADMIN }, async () => ({
    config: structuredClone(EDU), updatedAt: eduVersions(EDU),
    defaults: defaultEdu(),
    inUse: await examCodesInUse(),
    kinds: DICTS.assessmentKinds,
  }))

  app.put('/config', { preHandler: EDU_ADMIN }, async (req) => {
    const conf = await saveEdu(req.body)
    await audit(req, 'update', 'EduConfig', null)
    return { ...conf, updatedAt: eduVersions(conf) }
  })

  app.get('/presets', { preHandler: EDU_ADMIN }, async () => presetSummaries())

  app.post('/presets/:pid/apply', { preHandler: EDU_ADMIN }, async (req) => {
    const { pid } = parse(z.object({ pid: z.string() }), req.params)
    const { parts, rules } = parse(z.object({
      parts: z.array(z.enum(PRESET_PARTS)).default([...PRESET_PARTS]),
      rules: z.array(z.enum(PRESET_RULES)).default([]),
    }), req.body ?? {})
    if (!parts.length && !rules.length) throw badRequest('请至少选择一项')
    if (rules.length && !hasPerm(staff(req), 'system.rules')) throw forbidden()
    const error = presetRuleError(pid, rules, RULES.residenceEnabled)
    if (error) throw badRequest(error)
    const result = await applyPreset(pid, parts)
    if (rules.length) {
      const patch = Object.fromEntries(rules.map((key) => [key, true]))
      await saveRules(patch)
      await audit(req, 'update', 'Rules', 'rules', patch)
    }
    await audit(req, 'apply', 'Preset', pid, { parts, rules, result })
    return { ok: true, result, config: EDU }
  })

  // ==================================================================
  // 考试列表 / 新建 / 编辑 / 删除
  // ==================================================================
  app.get('/assessments', { preHandler: VIEW }, async (req) => {
    const me = staff(req)
    const q = parse(
      pageQuery.extend({
        q: z.string().optional(),
        kind: z.string().optional(),
        campusId: z.coerce.number().int().optional(),
        classGroupId: z.coerce.number().int().optional(),
        from: z.coerce.date().optional(),
        to: z.coerce.date().optional(),
        deleted: z.coerce.boolean().optional(),
      }),
      req.query,
    )
    const where: Prisma.AssessmentWhereInput = { deletedAt: q.deleted ? { not: null } : null, ...assessmentScope(me) }
    if (q.q) where.name = { contains: q.q }
    if (q.kind) where.kind = q.kind
    andCampus(where, q.campusId)
    if (q.classGroupId) where.classGroupId = q.classGroupId
    if (q.from || q.to) where.examDate = { ...(q.from ? { gte: q.from } : {}), ...(q.to ? { lte: q.to } : {}) }
    const [items, total] = await Promise.all([
      prisma.assessment.findMany({
        where,
        ...pageArgs(q),
        orderBy: [{ examDate: 'desc' }, { id: 'desc' }],
        include: {
          campus: { select: { id: true, name: true } },
          classGroup: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
          scores: { select: { studentId: true, scores: true, total: true, absent: true } },
        },
      }),
      prisma.assessment.count({ where }),
    ])
    return paged(
      items.map(({ scores, subjects, ...a }) => {
        const conf = readSubjects(subjects)
        const s = computeStats(conf, scores)
        return { ...a, conf, summary: s.summary }
      }),
      total,
      q,
    )
  })

  app.get('/assessments/:id', { preHandler: VIEW }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const a = await loadAssessment(me, id)
    const full = await prisma.assessment.findUniqueOrThrow({
      where: { id: a.id },
      include: {
        campus: { select: { id: true, name: true } },
        classGroup: { select: { id: true, name: true } },
        createdBy: { select: { id: true, name: true } },
        scores: { include: { student: studentLite } },
      },
    })
    const conf = readSubjects(full.subjects)
    const stats = computeStats(conf, full.scores)
    const { subjects: _s, scores, ...rest } = full
    return {
      ...rest,
      conf,
      configVersion: digest([full.campusId, conf]),
      rows: scores
        .map((r) => ({
          studentId: r.studentId,
          updatedAt: r.updatedAt,
          student: r.student,
          scores: parseScores(r.scores),
          total: r.total,
          absent: r.absent,
          comment: r.comment,
          rank: stats.rank.get(r.studentId) ?? null,
        }))
        .sort((x, y) => x.student.studentNo.localeCompare(y.student.studentNo)),
      stats: { summary: stats.summary, subjects: stats.subjects, bands: stats.bands },
      canManage: hasPerm(me, 'grade.manage'),
      canEnter: canAny(me, 'grade.enter', 'grade.manage'),
      canPublish: canAny(me, 'grade.publish', 'grade.manage'),
    }
  })

  app.post('/assessments', { preHandler: MANAGE }, async (req) => {
    const me = staff(req)
    const body = parse(assessmentBody.extend({ studentIds: z.array(zId).max(1000).default([]) }), req.body)
    checkKind(body.kind)
    checkAverage(body.conf)
    // 校区、关联班课、追加的学员都必须在当前账号的数据范围内（班课名单随班课一起授权）
    await assertTargets(me, { campusId: body.campusId, classGroupId: body.classGroupId, studentIds: body.studentIds })
    const ids = await memberIds(body.classGroupId, body.examDate, body.studentIds)
    const a = await prisma.assessment.create({
      data: {
        name: body.name,
        kind: body.kind,
        examDate: body.examDate,
        campusId: body.campusId,
        classGroupId: body.classGroupId ?? null,
        subjects: JSON.stringify(body.conf),
        published: body.published,
        note: body.note ?? null,
        createdById: me.id,
        scores: { create: ids.map((studentId) => ({ studentId })) },
      },
    })
    await audit(req, 'create', 'Assessment', a.id, { name: a.name, students: ids.length })
    return { id: a.id }
  })

  app.put('/assessments/:id', { preHandler: MANAGE }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const old = await loadAssessment(me, id)
    const body = parse(assessmentBody, req.body)
    checkKind(body.kind)
    const moving = body.campusId !== old.campusId
    if (moving && body.classGroupId && !await prisma.classGroup.count({ where: { id: body.classGroupId, campusId: body.campusId, deletedAt: null } }))
      body.classGroupId = null
    if (moving || (body.classGroupId && body.classGroupId !== old.classGroupId))
      await assertTargets(me, { campusId: body.campusId, classGroupId: body.classGroupId })
    checkAverage(body.conf, readSubjects(old.subjects))
    const conf = body.conf as AssessmentSubjects
    // 科目变化后重新计算总分（删除的科目分数一并移除）
    await prisma.$transaction(async (tx) => {
      // 第一条语句须是 updateMany（见 lib/lock.ts），否则 MySQL 会按旧快照重算总分
      const locked = await tx.assessment.updateMany({
        where: { id, deletedAt: null, updatedAt: body.updatedAt ?? old.updatedAt },
        data: {
          name: body.name, kind: body.kind, examDate: body.examDate, campusId: body.campusId, classGroupId: body.classGroupId ?? null,
          subjects: JSON.stringify(conf), published: body.published, note: body.note ?? null,
        },
      })
      if (!locked.count) throw stale()
      const rows = await tx.assessmentScore.findMany({ where: { assessmentId: id }, include: { student: { select: { name: true } } } })
      if (moving && rows.some(r => r.total != null || r.absent || r.comment || Object.keys(parseScores(r.scores)).length))
        throw badRequest('已有成绩的考试不能更换校区')
      if (moving) {
        await tx.assessmentScore.deleteMany({ where: { assessmentId: id, student: { campusId: { not: body.campusId } } } })
        return
      }
      const previous = readSubjects(old.subjects)
      if (conf.totalMode === 'manual' && (previous.totalMode !== 'manual' || assessmentFullMark(conf) < assessmentFullMark(previous))) {
        const max = assessmentFullMark(conf)
        const over = rows.filter(r => r.total != null && r.total > max)
        if (over.length) throw badRequest(`${over.map(r => r.student.name).join('、')}「总分」分数应在 0–${max} 之间`)
      }
      for (const r of rows) {
        const kept: Record<string, number> = {}
        const map = parseScores(r.scores)
        for (const s of conf.subjects) if (typeof map[s.key] === 'number') kept[s.key] = Math.min(map[s.key], s.max)
        const total = conf.totalMode === 'manual' ? r.total : computeTotal(conf.subjects, kept, conf.totalMode, conf.scoreStep)
        await tx.assessmentScore.update({ where: { id: r.id }, data: { scores: Object.keys(kept).length ? JSON.stringify(kept) : null, total: r.absent ? null : total } })
      }
    })
    if (body.published && !old.published) await notifyPublished(id)
    await audit(req, 'update', 'Assessment', id)
    return { ok: true }
  })

  /** 发布 / 取消发布到学生端 */
  app.post('/assessments/:id/publish', { preHandler: PUBLISH }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const { published, updatedAt } = parse(z.object({ published: z.boolean(), updatedAt: zVersion }), req.body)
    const a = await loadAssessment(me, id)
    if (!(await prisma.assessment.updateMany({ where: { id, deletedAt: null, updatedAt: updatedAt ?? a.updatedAt }, data: { published } })).count) throw stale()
    if (published && !a.published) await notifyPublished(id)
    await audit(req, published ? 'publish' : 'unpublish', 'Assessment', id)
    return { ok: true }
  })

  async function notifyPublished(id: number) {
    const a = await prisma.assessment.findUniqueOrThrow({ where: { id }, include: { scores: { select: { studentId: true, total: true, absent: true } } } })
    for (const s of a.scores) if (s.total != null || s.absent) await notifyStudent(s.studentId, `成绩已发布：${a.name}`, { link: '/portal/grades' })
  }

  app.delete('/assessments/:id', { preHandler: MANAGE }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const a = await loadAssessment(me, id)
    const { updatedAt } = parse(z.object({ updatedAt: zVersion }), req.query)
    if (!(await prisma.assessment.updateMany({ where: { id, deletedAt: null, updatedAt: updatedAt ?? a.updatedAt }, data: { deletedAt: new Date() } })).count) throw stale()
    await audit(req, 'delete', 'Assessment', id)
    return { ok: true }
  })

  app.post('/assessments/:id/restore', { preHandler: MANAGE }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const a = await prisma.assessment.findFirst({ where: { id, deletedAt: { not: null }, ...assessmentScope(me) } })
    if (!a) throw badRequest('考试不存在或未删除')
    await prisma.assessment.update({ where: { id }, data: { deletedAt: null } })
    await audit(req, 'restore', 'Assessment', id)
    return { ok: true }
  })

  // ==================================================================
  // 参考名单 / 成绩录入
  // ==================================================================
  app.post('/assessments/:id/students', { preHandler: MANAGE }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const a = await loadAssessment(me, id)
    const body = parse(z.object({ studentIds: z.array(zId).max(1000).default([]), fromClass: z.boolean().default(false) }), req.body)
    if (body.fromClass && a.classGroupId) await assertTargets(me, { campusId: a.campusId, classGroupId: a.classGroupId })
    await assertTargets(me, { studentIds: body.studentIds })
    const ids = await memberIds(body.fromClass ? a.classGroupId : null, a.examDate, body.studentIds)
    const valid = await prisma.student.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true } })
    const add = await prisma.$transaction(async tx => {
      if (!(await tx.assessment.updateMany({ where: { id, deletedAt: null, campusId: a.campusId, classGroupId: a.classGroupId, examDate: a.examDate }, data: { updatedAt: new Date() } })).count) throw stale()
      const existing = new Set((await tx.assessmentScore.findMany({ where: { assessmentId: id }, select: { studentId: true } })).map(r => r.studentId))
      const add = valid.map(s => s.id).filter(sid => !existing.has(sid))
      if (add.length) await tx.assessmentScore.createMany({ data: add.map(studentId => ({ assessmentId: id, studentId })) })
      return add
    })
    await audit(req, 'addStudents', 'Assessment', id, { added: add.length })
    return { added: add.length }
  })

  app.delete('/assessments/:id/students/:studentId', { preHandler: MANAGE }, async (req) => {
    const me = staff(req)
    const { id, studentId } = parse(z.object({ id: zId, studentId: zId }), req.params)
    const a = await loadAssessment(me, id)
    const { updatedAt } = parse(z.object({ updatedAt: zVersion }), req.query)
    await prisma.$transaction(async tx => {
      if (!(await tx.assessment.updateMany({ where: { id, deletedAt: null, campusId: a.campusId }, data: { updatedAt: new Date() } })).count) throw stale()
      const removed = await tx.assessmentScore.deleteMany({ where: { assessmentId: id, studentId, updatedAt } })
      if (updatedAt && !removed.count) throw stale()
    })
    await audit(req, 'removeStudent', 'Assessment', id, { studentId })
    return { ok: true }
  })

  /** 批量保存成绩（只更新传入的学生；学生必须已在本次考试名单中） */
  app.put('/assessments/:id/scores', { preHandler: ENTER }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const opened = await loadAssessment(me, id)
    const { rows, configVersion } = parse(z.object({ rows: scoreRows, configVersion: z.string().optional() }), req.body)
    const lang = pickLang(req.headers['accept-language'])
    await prisma.$transaction(async (tx) => {
      // 先锁考试，再读科目和成绩，避免并发请求从同一份旧快照合并。
      const locked = await tx.assessment.updateMany({ where: { id, deletedAt: null, campusId: opened.campusId }, data: { updatedAt: new Date() } })
      if (!locked.count) throw badRequest('考试不存在或已删除')
      const a = await tx.assessment.findUniqueOrThrow({ where: { id } })
      const conf = readSubjects(a.subjects)
      if (configVersion && configVersion !== digest([a.campusId, conf])) throw stale()
      const roster = await tx.assessmentScore.findMany({
        where: { assessmentId: id, studentId: { in: rows.map(r => r.studentId) } },
        include: { student: { select: { name: true } } },
      })
      const current = new Map(roster.map(r => [r.studentId, r]))
      const conflicts: string[] = []
      const updates = rows.map(r => {
        const db = current.get(r.studentId)
        if (!db) throw badRequest(`学员 ${r.studentId} 不在本次考试名单中，请先添加学员`)
        const name = db.student.name
        const fields = new Set<string>()
        const was = r.was
        function merge<T>(field: string, before: T, now: T, next: T): T {
          if (!was) return next
          if (next === before) return now
          if (now !== before && now !== next) fields.add(field)
          return next
        }
        const absent = merge(translate('缺考', lang), was?.absent ?? false, db.absent, r.absent)
        const comment = merge(translate('评语', lang), was?.comment || null, db.comment || null, r.comment || null)
        const scores = r.absent ? {} : cleanScores(conf.subjects, r.scores, name)
        const saved = parseScores(db.scores)
        // 满分可能刚被调低，旧分数只用来比较，不做上限校验
        const before: Record<string, number> = {}
        for (const [key, value] of Object.entries(was?.scores ?? {})) if (value != null && value !== '') before[key] = Number(value)
        for (const subject of conf.subjects) {
          const key = subject.key
          const value = merge(subject.name, before[key], saved[key], scores[key])
          if (value == null) delete scores[key]
          else scores[key] = value
          // 缺考会清空分数，不得吞掉另一人刚录入的成绩。
          if (absent && value != null) fields.add(subject.name)
        }
        const totalLabel = translate('总分', lang)
        const total = conf.totalMode === 'manual'
          ? merge(totalLabel, was?.total ?? null, db.total, r.absent ? null : r.total ?? null)
          : computeTotal(conf.subjects, scores, conf.totalMode, conf.scoreStep)
        if (conf.totalMode === 'manual' && total != null && total > assessmentFullMark(conf) && total !== db.total)
          throw badRequest(`${name}「${totalLabel}」分数应在 0–${assessmentFullMark(conf)} 之间`)
        if (absent && total != null && conf.totalMode === 'manual') fields.add(totalLabel)
        if (fields.size) conflicts.push(`${name} (${[...fields].join(', ')})`)
        return { id: db.id, data: { absent, comment, total: absent ? null : total,
          scores: absent || !Object.keys(scores).length ? null : JSON.stringify(scores) } }
      })
      if (conflicts.length) throw conflict(`以下成绩已被他人修改：${conflicts.slice(0, 5).join('; ')}`)
      for (const update of updates) await tx.assessmentScore.update({ where: { id: update.id }, data: update.data })
    }, { timeout: 30_000 })
    await audit(req, 'saveScores', 'Assessment', id, { rows: rows.length })
    return { saved: rows.length }
  })

  /** 导出 Excel：成绩单 + 统计 */
  app.get('/assessments/:id/export', { preHandler: VIEW }, async (req, reply) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const a = await loadAssessment(me, id)
    const conf = readSubjects(a.subjects)
    const scores = await prisma.assessmentScore.findMany({ where: { assessmentId: id }, include: { student: studentLite } })
    const stats = computeStats(conf, scores)
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('成绩单')
    ws.addRow([a.name, fmtZoned(a.examDate, 'YYYY-MM-DD')])
    ws.addRow(['名次', '学号', '姓名', ...conf.subjects.map((s) => `${s.name}（${s.max}）`), '总分', '缺考', '评语'])
    const sorted = [...scores].sort((x, y) => (stats.rank.get(x.studentId) ?? 1e9) - (stats.rank.get(y.studentId) ?? 1e9) || x.student.studentNo.localeCompare(y.student.studentNo))
    for (const r of sorted) {
      const m = parseScores(r.scores)
      ws.addRow([stats.rank.get(r.studentId) ?? '', r.student.studentNo, r.student.name, ...conf.subjects.map((s) => m[s.key] ?? ''), r.total ?? '', r.absent ? '是' : '', r.comment ?? ''])
    }
    ws.getRow(2).font = { bold: true }
    ws.columns.forEach((c) => (c.width = 12))
    const st = wb.addWorksheet('统计')
    st.addRow(['科目', '满分', '及格线', '人数', '平均分', '最高分', '最低分', '及格率%'])
    for (const s of stats.subjects) st.addRow([s.name, s.max, s.pass, s.count, s.avg ?? '', s.high ?? '', s.low ?? '', s.passRate ?? ''])
    st.addRow([])
    st.addRow(['总分', stats.summary.fullMark, '', stats.summary.entered, stats.summary.avg ?? '', stats.summary.high ?? '', stats.summary.low ?? ''])
    st.getRow(1).font = { bold: true }
    st.columns.forEach((c) => (c.width = 12))
    const name = `${a.name}-成绩单.xlsx`
    reply
      .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
    return reply.send(await workbookBuffer(wb))
  })

  // ==================================================================
  // 学员成绩档案（学员详情「成绩」页签）
  // ==================================================================
  app.get('/students/:id', { preHandler: perm('grade.view', 'grade.enter', 'grade.publish', 'grade.manage', 'student.view', 'student.all', 'teacher.students') }, async (req) => {
    const me = staff(req)
    const { id } = parse(zIdParam, req.params)
    const s = await loadStudentOr404(id)
    const byGrade = canAny(me, 'grade.view', 'grade.enter', 'grade.publish', 'grade.manage')
    if (!byGrade) assertCanView(me, s)
    // 有成绩权限：可看范围内的考试；否则（只能看该学员）看全部
    return studentHistory(id, byGrade ? assessmentScope(me) : {})
  })

  // ==================================================================
  // 学生端：我的成绩（只含已发布的考试）
  // ==================================================================
  app.get('/portal/mine', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const rows = await studentHistory(me.id, { published: true })
    // 业务规则 → 学生端：可以不向学生显示名次 / 平均分
    return rows.map((r) => ({
      ...r,
      ...(RULES.portalGradeShowRank ? {} : { rank: null, ranked: null }),
      ...(RULES.portalGradeShowAverage ? {} : { avg: null, subjectAvg: {} }),
    }))
  })
}
