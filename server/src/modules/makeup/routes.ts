import { inPeriod } from '../../lib/membership'
/**
 * 缺席补课包路由：/api/makeup
 *   教职工：GET/PUT /sessions/:sessionId
 *   学生端：GET /portal/list、GET /portal/:sessionId、POST /portal/:sessionId/done
 */
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma'
import { stale } from '../../lib/version-guard'
import { withLock } from '../../lib/lock'
import { audit } from '../../lib/audit'
import { badRequest, notFound } from '../../lib/errors'
import { parse, zId } from '../../lib/http'
import { RULES } from '../../dict'
import { staff, staffOnly, student, studentOnly } from '../../plugins/auth'
import {
  buildContentChecker,
  checkStudentEligibility,
  collectMakeupContent,
  isEligibleSession,
  loadManagedSession,
  makeupCutoff,
  makeupPackInput,
} from './service'

const zSessionParam = z.object({ sessionId: zId })

export default async function (app: FastifyInstance) {
  // ======================================================================
  // 教职工接口
  // ======================================================================
  app.get('/sessions/:sessionId', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const { sessionId } = parse(zSessionParam, req.params)
    const s = await loadManagedSession(me, sessionId)
    const now = new Date()
    const content = await collectMakeupContent(s, undefined, now)

    let students: {
      studentId: number
      name: string
      studentNo: string
      attendanceStatus: string
      notifiedAt: Date | null
      viewedAt: Date | null
      doneAt: Date | null
    }[] = []

    if (s.classGroupId && isEligibleSession(s)) {
      const [atts, progs] = await Promise.all([
        prisma.attendance.findMany({
          where: { sessionId, status: { in: RULES.makeupStatuses }, student: { deletedAt: null, memberships: { some: { classGroupId: s.classGroupId, startAt: { lt: s.endAt }, OR: [{ endAt: null }, { endAt: { gt: s.startAt } }] } }, ...(RULES.academicEnabled && { status: 'ENROLLED' }) } },
          orderBy: { studentId: 'asc' },
          select: { studentId: true, status: true, student: { select: { name: true, studentNo: true } } },
        }),
        prisma.makeupProgress.findMany({
          where: { sessionId },
          select: { studentId: true, notifiedAt: true, viewedAt: true, doneAt: true },
        }),
      ])
      const progMap = new Map(progs.map((p) => [p.studentId, p]))
      students = atts.map((a) => {
        const p = progMap.get(a.studentId)
        return {
          studentId: a.studentId,
          name: a.student.name,
          studentNo: a.student.studentNo,
          attendanceStatus: a.status,
          notifiedAt: p?.notifiedAt ?? null,
          viewedAt: p?.viewedAt ?? null,
          doneAt: p?.doneAt ?? null,
        }
      })
    }

    return {
      session: {
        id: s.id,
        title: s.title,
        startAt: s.startAt,
        endAt: s.endAt,
        status: s.status,
        classGroupId: s.classGroupId,
        className: s.classGroup?.name ?? '',
      },
      pack: {
        note: content.note,
        links: content.links,
        updatedAt: s.makeupPack?.updatedAt ?? null,
      },
      preview: {
        units: content.units.map((u) => ({ id: u.id, title: u.title })),
        record: content.record,
        assignments: content.assignments.map((a) => ({ id: a.id, title: a.title, dueAt: a.dueAt })),
      },
      hasContent: content.hasContent,
      students,
    }
  })

  app.put('/sessions/:sessionId', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const { sessionId } = parse(zSessionParam, req.params)
    const b = parse(makeupPackInput, req.body)
    const linksJson = b.links.length ? JSON.stringify(b.links) : null
    const saved = await withLock('schedule', async tx => {
      const current = await loadManagedSession(me, sessionId, tx)
      if (current.status === 'CANCELLED') throw badRequest('已取消的课次不能编辑补课说明')
      if (b.updatedAt !== undefined && b.updatedAt !== (current.makeupPack?.updatedAt.toISOString() ?? null)) throw stale()
      const fields = { note: b.note, links: linksJson, updatedById: me.id }
      return tx.makeupPack.upsert({ where: { sessionId }, create: { sessionId, ...fields }, update: fields })
    })
    await audit(req, 'update', 'MakeupPack', sessionId, { hasNote: !!b.note, links: b.links.length })
    return { sessionId, note: b.note, links: b.links, updatedAt: saved.updatedAt }
  })

  // ======================================================================
  // 学生端接口（前缀 /api/makeup/portal/ 已在 auth.ts 归入「课程」开关）
  // ======================================================================
  app.get('/portal/list', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const q = parse(z.object({ all: z.enum(['0', '1']).default('0') }), req.query)
    const showAll = q.all === '1'
    const now = new Date()
    const cutoff = makeupCutoff(now)

    const page = async (after: number) => {
      const atts = await prisma.attendance.findMany({
        where: {
          id: { gt: after }, studentId: me.id, student:{...(RULES.academicEnabled && { status: 'ENROLLED' })},
          status: { in: RULES.makeupStatuses },
          session: {
            kind: 'CLASS',
            status: { not: 'CANCELLED' },
            startAt: { lte: now },
            classGroup: { deletedAt: null, memberships: { some: { studentId: me.id } } },
            ...(showAll ? {} : { endAt: { gte: cutoff } }),
          },
        },
        orderBy: { id: 'asc' },
        take: 300,
        select: {
          id: true,
          status: true,
          session: {
            select: {
              id: true,
              kind: true,
              status: true,
              title: true,
              startAt: true,
              endAt: true,
              classGroupId: true,
              classGroup: { select: { id: true, name: true, deletedAt: true, memberships: { where: { studentId: me.id }, select: { startAt: true, endAt: true } } } },
              lessonRecord: { select: { content: true, homework: true, studentVisible: true } },
              makeupPack: { select: { note: true, links: true } },
            },
          },
        },
      })

      const eligible = atts.filter(a => isEligibleSession(a.session) && a.session.classGroup?.memberships.some(p => inPeriod(p, a.session)))
      const next = atts.at(-1)?.id
      if (!eligible.length) return { next, items: [] }

      const sessions = eligible.map((a) => a.session)
      const [hasContentFor, progs] = await Promise.all([
        buildContentChecker(sessions, now),
        prisma.makeupProgress.findMany({
          where: { studentId: me.id, sessionId: { in: sessions.map((s) => s.id) } },
          select: { sessionId: true, viewedAt: true, doneAt: true },
        }),
      ])
      const progMap = new Map(progs.map((p) => [p.sessionId, p]))

      // 列表接口不返回录像链接（只在详情接口返回）
      const items = eligible
        .filter((a) => {
          if (!hasContentFor(a.session.id, me.id)) return false
          if (!showAll && progMap.get(a.session.id)?.doneAt) return false
          return true
        })
        .map((a) => {
          const p = progMap.get(a.session.id)
          return {
            sessionId: a.session.id,
            classGroupId: a.session.classGroupId,
            className: a.session.classGroup?.name ?? '',
            title: a.session.title,
            startAt: a.session.startAt,
            endAt: a.session.endAt,
            attendanceStatus: a.status,
            done: !!p?.doneAt,
            doneAt: p?.doneAt ?? null,
            viewedAt: p?.viewedAt ?? null,
          }
        })
      return { next, items }
    }
    const rows = []
    let after = 0
    for (;;) {
      const { items, next } = await page(after)
      rows.push(...items)
      if (!next) break
      after = next
    }
    return rows.sort((a, b) => +b.startAt - +a.startAt || b.sessionId - a.sessionId)
  })

  app.get('/portal/:sessionId', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const { sessionId } = parse(zSessionParam, req.params)
    const elig = await checkStudentEligibility(sessionId, me.id)
    if (!elig) throw notFound('补课内容不存在')
    const now = new Date()
    const content = await collectMakeupContent(elig.session, me.id, now)
    if (!content.hasContent) throw notFound('补课内容不存在')

    // viewedAt 记首次查看时间
    const prog = await prisma.makeupProgress.upsert({
      where: { sessionId_studentId: { sessionId, studentId: me.id } },
      create: { sessionId, studentId: me.id, viewedAt: now },
      update: {},
    })
    if (!prog.viewedAt) {
      await prisma.makeupProgress.updateMany({ where: { id: prog.id, viewedAt: null }, data: { viewedAt: now } })
      prog.viewedAt = now
    }

    return {
      sessionId: elig.session.id,
      classGroupId: elig.session.classGroupId,
      className: elig.session.classGroup?.name ?? '',
      title: elig.session.title,
      startAt: elig.session.startAt,
      endAt: elig.session.endAt,
      teacherName: elig.session.teacher?.name ?? null,
      attendanceStatus: elig.attendanceStatus,
      done: !!prog.doneAt,
      doneAt: prog.doneAt,
      viewedAt: prog.viewedAt,
      units: content.units,
      record: content.record,
      assignments: content.assignments,
      note: content.note,
      links: content.links,
    }
  })

  app.post('/portal/:sessionId/done', { preHandler: studentOnly }, async (req) => {
    const me = student(req)
    const { sessionId } = parse(zSessionParam, req.params)
    const elig = await checkStudentEligibility(sessionId, me.id)
    if (!elig) throw notFound('补课内容不存在')
    const now = new Date()
    const content = await collectMakeupContent(elig.session, me.id, now)
    if (!content.hasContent) throw notFound('补课内容不存在')

    // 只写补课完成时间，不改点名状态
    const prog = await prisma.makeupProgress.upsert({
      where: { sessionId_studentId: { sessionId, studentId: me.id } },
      create: { sessionId, studentId: me.id, viewedAt: now, doneAt: now },
      update: { doneAt: now },
    })
    return { ok: true, done: true, doneAt: prog.doneAt }
  })
}
