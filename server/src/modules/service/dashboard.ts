import type { FastifyInstance } from 'fastify'
import { review, reviewPath } from '../rollcall/service'
import { attendanceMonthTodos } from '../residence/month'
import { inPeriod, periods } from '../../lib/membership'
import { RULES } from '../../dict'
import { alertTodoCount } from '../learning/service'
import { visibleTo } from '../application/access'
import { pendingHomework } from '../homework/service'
import { sections } from '../academic-grades/service'
import { followDue } from '../crm/util'
import { financeCounts } from '../operations/service'
import { prisma } from '../../lib/prisma'
import { campusLimit, staff, staffOnly, hasPerm, scopeWhere } from '../../plugins/auth'
import type { Prisma } from '../../generated/prisma/client'
import { dayjs, DEFAULT_TZ, zonedDateTime } from '../../lib/time'
import { documentScope } from './documents'
import { reviewWhere } from './wage'
import { staffNoticeVisible, staffVisible } from './notices'

interface Todo {
  key: string
  label: string
  count: number
  link: string
  tone: 'primary' | 'warning' | 'danger' | 'success' | 'info'
  icon: string
}

/** 首页看板：最新通知 / 资料 / 我的待办 / 今日课程 / 今日面谈 */
export default async function (app: FastifyInstance) {
  app.get('/dashboard', { preHandler: staffOnly }, async (req) => {
    const me = staff(req)
    const now = new Date()
    const day = dayjs(now).tz(DEFAULT_TZ)
    const today = { start: day.startOf('day').toDate(), end: zonedDateTime(day.add(1, 'day').format('YYYY-MM-DD'), '00:00') }
    const vis = staffVisible(me)

    const [notices, files, todaySessions, todayInterviews] = await Promise.all([
      prisma.notice.findMany({
        where: staffNoticeVisible(me),
        orderBy: [{ pinned: 'desc' }, { publishedAt: 'desc' }],
        take: 5,
        select: { id: true, title: true, pinned: true, publishedAt: true, audience: true, author: { select: { name: true } } },
      }),
      prisma.sharedFile.findMany({
        where: vis,
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, title: true, fileName: true, fileUrl: true, fileSize: true, createdAt: true },
      }),
      prisma.session.findMany({
        where: { teacherId: me.id, status: { not: 'CANCELLED' }, startAt: { gte: today.start, lt: today.end } },
        orderBy: { startAt: 'asc' },
        select: {
          id: true,
          kind: true,
          title: true,
          startAt: true,
          endAt: true,
          status: true,
          classGroupId: true,
          room: { select: { name: true } },
          classGroup: { select: { name: true } },
          vipPackage: { select: { student: { select: { name: true } } } },
          _count: { select: { attendances: true } },
        },
      }),
      prisma.interviewSlot.findMany({
        where: { hostId: me.id, deletedAt: null, status: { in: ['BOOKED', 'DONE'] }, startAt: { gte: today.start, lt: today.end } },
        orderBy: { startAt: 'asc' },
        select: { id: true, kind: true, title: true, startAt: true, endAt: true, status: true, location: true, online: true, student: { select: { id: true, name: true, studentNo: true } } },
      }),
    ])

    const classGroupIds = [...new Set(todaySessions.flatMap(s => s.classGroupId ? [s.classGroupId] : []))]
    const links = classGroupIds.length ? await periods(prisma, { classGroupIds, from: today.start, excludeDeleted: true }) : []
    const todos: Todo[] = []
    type Column = 'rollcall' | 'lateOrders' | 'renewDue'
    const columns: Column[] = []
    const counts = new Map<number, Partial<Record<Column, number>>>()
    function add(id: number, key: Column, n: number) {
      const row = counts.get(id) ?? {}
      row[key] = (row[key] ?? 0) + n
      counts.set(id, row)
    }
    if (hasPerm(me, 'attendance.manage')) {
      columns.push('rollcall')
      const missing = (await review(me, {}, now)).filter(r => r.missing)
      for (const row of missing) add(row.campusId, 'rollcall', 1)
      const count = missing.length
      if (count) todos.push({ key: 'rollcall', label: '漏点课次', count, link: reviewPath, tone: 'warning', icon: 'Checked' })
    }
    if (hasPerm(me, 'order.view') || hasPerm(me, 'order.all')) {
      columns.push('lateOrders', 'renewDue')
      let due = 0, overdue = 0
      for (const row of await financeCounts(me, now)) {
        add(row.campusId, 'renewDue', row.due)
        add(row.campusId, 'lateOrders', row.overdue)
        due += row.due
        overdue += row.overdue
      }
      if (due) todos.push({ key: 'renewDue', label: '续费待跟进', count: due, link: '/orders/renewals?due=1', tone: 'warning', icon: 'Phone' })
      if (overdue) todos.push({ key: 'lateOrders', label: '逾期订单', count: overdue, link: '/orders/debts?due=1', tone: 'danger', icon: 'Money' })
    }
    const [customers, pending, handling, homework, grades] = await Promise.all([
      hasPerm(me, 'crm.customer.view') ? prisma.customer.count({ where: { ...followDue(), ownerId: me.id, deletedAt: null } }) : 0,
      prisma.application.count({ where: visibleTo(me, true) }),
      hasPerm(me, 'application.review') ? prisma.application.count({ where: { status: 'APPROVED', student: { deletedAt: null, ...scopeWhere(me) } } }) : 0,
      hasPerm(me, 'homework.own') || hasPerm(me, 'homework.manage')
        ? pendingHomework(me).then(where => prisma.assignment.count({ where })) : 0,
      RULES.academicEnabled && hasPerm(me, 'academic.grade') ? sections(prisma, me, undefined, true) : [],
    ])
    if (customers) todos.push({ key: 'followDue', label: '待跟进客户', count: customers, link: '/crm/customers?due=1&sort=nextFollowAt', tone: 'warning', icon: 'Phone' })
    if (pending) todos.push({ key: 'reviewRequests', label: '待我审批的申请', count: pending, link: '/service/applications?pending=1', tone: 'primary', icon: 'Document' })
    if (handling) todos.push({ key: 'finishRequests', label: '待办理的申请', count: handling, link: '/service/applications?status=APPROVED', tone: 'warning', icon: 'Tickets' })
    if (homework) todos.push({ key: 'homeworkPending', label: '待批改作业', count: homework, link: '/teacher/grading', tone: 'warning', icon: 'EditPen' })
    if (grades.length) todos.push({ key: 'gradeReview', label: '待审核成绩的班级', count: grades.length, link: '/academic/grades?pending=1', tone: 'primary', icon: 'Medal' })
    const docBase: Prisma.DocumentRequestWhereInput = { deletedAt: null, AND: [documentScope(me)] }
    if (hasPerm(me, 'document.review') || hasPerm(me, 'document.manage')) {
      const n = await prisma.documentRequest.count({ where: { ...docBase, assignedTeacherId: me.id, status: 'ASSIGNED' } })
      todos.push({ key: 'docAssigned', label: '待我批改的文书', count: n, link: '/service/documents?mine=1&status=ASSIGNED', tone: 'warning', icon: 'EditPen' })
    }
    if (hasPerm(me, 'document.manage')) {
      const n = await prisma.documentRequest.count({ where: { ...docBase, status: 'SUBMITTED' } })
      todos.push({ key: 'docUnassigned', label: '待分配文书', count: n, link: '/service/documents?status=SUBMITTED', tone: 'danger', icon: 'Document' })
    }
    if (hasPerm(me, 'wage.review')) {
      const n = await prisma.wageClaim.count({ where: await reviewWhere(req, { status: 'PENDING' }) })
      todos.push({ key: 'wagePending', label: '待审核工资', count: n, link: '/hr/wage-review?status=PENDING&month=all', tone: 'primary', icon: 'Money' })
    }
    if (hasPerm(me, 'print.manage')) {
      const n = await prisma.printRequest.count({ where: { deletedAt: null, status: 'PENDING', student: scopeWhere(me) as Prisma.StudentWhereInput } })
      todos.push({ key: 'printPending', label: '待打印资料', count: n, link: '/service/prints?status=PENDING', tone: 'warning', icon: 'Printer' })
    }
    if (RULES.residenceEnabled && hasPerm(me, 'residence.manage')) {
      const count = await prisma.residenceCase.count({ where: { status: 'OPEN', student: { deletedAt: null, ...scopeWhere(me) } } })
      todos.push({ key: 'residence', label: '在留指导', count, link: '/students/residence-cases', tone: 'danger', icon: 'Bell' })
    }
    todos.push(...await attendanceMonthTodos(me))
    if ((hasPerm(me, 'teacher.students') || hasPerm(me, 'student.all')) && RULES.alertEnabled) {
      const n = await alertTodoCount(me)
      todos.push({ key: 'studentAlerts', label: '学员预警', count: n, link: '/teacher/alerts', tone: 'danger', icon: 'Bell' })
    }
    todos.push({ key: 'todaySessions', label: '今日我的课程', count: todaySessions.length, link: '#today', tone: 'success', icon: 'Calendar' })
    if (hasPerm(me, 'interview.manage') || todayInterviews.length)
      todos.push({ key: 'todayInterviews', label: '今日我的面谈', count: todayInterviews.length, link: '#today', tone: 'info', icon: 'ChatDotRound' })

    const limit = campusLimit(me)
    const campuses = columns.length ? await prisma.campus.findMany({
      where: { deletedAt: null, id: limit ? { in: limit } : undefined },
      select: { id: true, name: true }, orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    }) : []
    const empty = Object.fromEntries(columns.map(key => [key, 0]))
    const items = campuses.map(({ id, name }) => {
      const row = counts.get(id)
      counts.delete(id)
      return { campusId: id, campusName: name, ...empty, ...row }
    })
    // 本人负责的业务可能不在可管理校区内，只列余数，不披露其他校区。
    const remainder = Object.fromEntries(columns.map(key => [key, [...counts.values()].reduce((n, row) => n + (row[key] ?? 0), 0)]))
    return {
      campusExceptions: items.length >= 2 ? { asOf: now, columns, items, remainder: counts.size ? remainder : undefined } : undefined,
      notices,
      files,
      todos,
      todaySessions: todaySessions.map(({ classGroup, vipPackage, _count, ...s }) => ({
        ...s,
        classGroupName: classGroup?.name ?? null,
        studentCount: classGroup ? new Set(links.filter(p => p.classGroupId === s.classGroupId && inPeriod(p, s)).map(p => p.studentId)).size : (vipPackage ? 1 : 0),
        studentName: vipPackage?.student.name ?? null,
        attendanceRecorded: _count.attendances,
      })),
      todayInterviews,
    }
  })
}
