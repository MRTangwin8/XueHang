import { z } from 'zod'
import type { Gradebook, Prisma } from '../../generated/prisma/client'
import { badRequest, forbidden, notFound } from '../../lib/errors'
import { SCALE_PRESETS, scaleSchema } from '../../lib/gradescale'
import { prisma, type Tx } from '../../lib/prisma'
import { digest } from '../../lib/version-guard'
import { campusLimit, hasPerm, type StaffPrincipal } from '../../plugins/auth'
import { scored, summarize, type Cell, type Settings } from './calc'
import { loadSources, type Group } from './sources'

export const categoryId = z.string().trim().min(1).max(80)
export const settingsSchema = z.object({
  categories: z.array(z.object({ id: categoryId, name: z.string().trim().min(1).max(60),
    weight: z.number().min(0).max(100), dropLowest: z.number().int().nonnegative().default(0) }))
    .min(1, '请保留至少一个分类').max(100).refine(a => new Set(a.map(c => c.id)).size === a.length, '分类编号不能重复'),
  quizBasis: z.enum(['first', 'best', 'last']).default('best'), missingPolicy: z.enum(['skip', 'zero']).default('skip'),
  scale: z.union([scaleSchema, z.tuple([]).transform(() => null)]).nullish().default(null),
})

export function settingsOf(book: Gradebook | null): Settings {
  const categories = book && JSON.parse(book.categories)
  return settingsSchema.parse({ categories: categories?.length ? categories : [{ id: 'general', name: '综合', weight: 100, dropLowest: 0 }],
    quizBasis: book?.quizBasis, missingPolicy: book?.missingPolicy, scale: book?.scale ? JSON.parse(book.scale) : null })
}

export function classScope(me: StaffPrincipal): Prisma.ClassGroupWhereInput {
  const OR: Prisma.ClassGroupWhereInput[] = []
  if (hasPerm(me, 'gradebook.manage')) {
    const limit = campusLimit(me)
    if (!limit) return { deletedAt: null }
    OR.push({ campusId: { in: limit } })
  }
  if (hasPerm(me, 'gradebook.own')) OR.push({ teacherId: me.id })
  return { deletedAt: null, OR }
}
export const groupFields = { id: true, name: true, campusId: true } as const
export async function managed(me: StaffPrincipal, id: number) {
  const group = await prisma.classGroup.findFirst({ where: { id, ...classScope(me) }, select: groupFields })
  if (!group) throw forbidden()
  return group
}

/** 在事务内先写父行，使同一本成绩册的分类、列、分数和有效调整串行变更。 */
export async function lockBook(db: Tx, groupId: number, userId: number) {
  const updated = await db.gradebook.updateMany({ where: { classGroupId: groupId }, data: { updatedById: userId } })
  if (!updated.count) throw badRequest('请先保存成绩册设置')
  return db.gradebook.findUniqueOrThrow({ where: { classGroupId: groupId } })
}

export async function grid(db: Tx, group: Group, studentId?: number, portal = false) {
  const [book, members] = await Promise.all([
    db.gradebook.findUnique({ where: { classGroupId: group.id, ...(portal && { published: true }) },
      include: { items: { where: portal ? { visible: true } : {}, orderBy: [{ sort: 'asc' }, { id: 'asc' }] } } }),
    db.classGroupStudent.findMany({ where: { classGroupId: group.id, studentId, student: { deletedAt: null } },
      select: { studentId: true, joinedAt: true, student: { select: { name: true, studentNo: true } } }, orderBy: { student: { studentNo: 'asc' } } }),
  ])
  if (portal && (!studentId || !members.length || !book)) throw notFound()
  const settings = settingsOf(book)
  const items = book?.items ?? []
  if (portal) settings.categories = settings.categories.filter(c => items.some(i => i.categoryId === c.id))
  const visible = items.filter(i => i.visible)
  const ids = members.map(m => m.studentId)
  const [sources, scores, history] = await Promise.all([
    loadSources(db, group, items, { ids, basis: settings.quizBasis, now: new Date() }),
    db.gradebookScore.findMany({ where: { itemId: { in: items.map(i => i.id) }, studentId: { in: ids } },
      select: { itemId: true, studentId: true, score: true, excused: true, updatedAt: true } }),
    book ? db.gradebookOverride.findMany({ where: { gradebookId: book.id, studentId: { in: ids }, ...(portal && { revokedAt: null }) },
      orderBy: { id: 'desc' } }) : [],
  ])
  const marks = new Map(scores.map(s => [s.itemId + ':' + s.studentId, s]))
  let ungraded = 0
  const rows = members.map(({ studentId, joinedAt, student }) => {
    const overrides = history.filter(o => o.studentId === studentId)
    const active = overrides.find(o => !o.revokedAt)
    const cells: Record<number, Cell & { manualExcuse?: boolean; updatedAt?: Date | null }> = {}
    for (const item of items) {
      const mark = marks.get(item.id + ':' + studentId)
      cells[item.id] = mark?.excused ? { status: 'excused', ...(!portal && { manualExcuse: true }) } : item.source === 'MANUAL'
        ? scored(mark?.score, item.maxScore) : sources.cell(item, studentId, joinedAt)
      if (!portal && (mark || item.source === 'MANUAL')) cells[item.id].updatedAt = mark?.updatedAt ?? null
      if (cells[item.id].status === 'ungraded') ungraded++
    }
    const all = summarize(settings, items, cells, active)
    const publicResult = items.length === visible.length ? all : summarize(settings, visible, cells, active)
    return { studentId, ...student, cells, ...all, updatedAt: digest([all.computed, active?.id]), visibleTotal: publicResult.total, visibleLetter: publicResult.letter, overrides }
  })
  return { group, settings, presets: SCALE_PRESETS, created: !!book, published: !!book?.published, items, rows,
    warnings: { unpublished: sources.unpublished(items), duplicates: sources.warnings(items), ungraded, hidden: items.length - visible.length } }
}

/** 显式白名单：学生响应不携带原始调整、教职工备注或来源元数据。 */
export async function portalGrid(group: Group, id: number) {
  const { settings, items, rows } = await grid(prisma, group, id, true)
  const { studentId, cells, total, letter, adjusted, categories } = rows[0]
  return { name: group.name, categories: settings.categories, missingPolicy: settings.missingPolicy,
    items: items.map(({ id, categoryId, source, name }) => ({ id, categoryId, source, name })),
    rows: [{ studentId, cells, total, letter, adjusted, categories }] }
}
