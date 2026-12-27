import { createHash } from 'node:crypto'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import { translate, pickLang } from '../../i18n'
import { badRequest, forbidden, conflict } from '../../lib/errors'
import { parse } from '../../lib/http'
import { withLock } from '../../lib/lock'
import { joinClass } from '../../lib/membership'
import { generatePassword, hashPassword } from '../../lib/password'
import { prisma, type Tx } from '../../lib/prisma'
import { dayjs, fmtZoned, zonedDateTime } from '../../lib/time'
import { digest, stale } from '../../lib/version-guard'
import { hasPerm, staff, type StaffPrincipal } from '../../plugins/auth'
import { studentAccess, studentNoKey } from '../students/service'
import { canVisa, columns, labels, nameKey, readSheet, type Row } from './migration-sheet'
export { migrationTemplate } from './migration-sheet'

async function inspect(db: Tx, me: StaffPrincipal, campusId: number, rows: Row[], fileKey: string) {
  const campus = await db.campus.findFirst({ where: { id: campusId, deletedAt: null }, select: { timezone: true } })
  if (!campus) throw forbidden()
  const groups = rows.some(r => r.rawClasses.length) ? await db.classGroup.findMany({ where: { campusId, deletedAt: null },
    select: { id: true, name: true, status: true, section: { select: { id: true } } } }) : []
  const users = rows.some(r => r.data.teacher || r.data.sales) ? await db.user.findMany({ where: { status: 'ACTIVE', deletedAt: null,
    OR: [{ campusId }, { manageCampuses: { some: { campusId } } }, { roles: { some: { role: { dataScope: 'ALL' } } } },
      { roles: { some: { role: { permissions: { some: { code: '*' } } } } } }] }, select: { id: true, staffNo: true, name: true, identity: true } }) : []
  // 各数据库的排序规则不同，旧学号还可能含全角字符或首尾空格。
  const numbers = await db.student.findMany({ select: { id: true, studentNo: true } })
  const lookup = new Map<string, number>(), ambiguous = new Set<string>()
  for (const s of numbers) {
    const key = studentNoKey(s.studentNo)
    if (lookup.has(key)) ambiguous.add(key)
    lookup.set(key, s.id)
  }
  const ids = rows.flatMap(r => lookup.get(studentNoKey(r.data.studentNo)) ?? [])
  const profiles = await db.student.findMany({ where: { campusId, deletedAt: null, OR: [
    { id: { in: ids } }, ...(rows.some(r => r.data.birthday) ? [{ birthday: { not: null } }] : []),
  ] }, select: { id: true, name: true, birthday: true, campusId: true, salesId: true, mainTeacherId: true, contractTeacherId: true } })
  const visible = profiles.filter(s => studentAccess(me, s).canView)
  const birthdays = new Set(visible.filter(s => s.birthday).map(s => `${nameKey(s.name)}:${fmtZoned(s.birthday!, 'YYYY-MM-DD')}`))
  const recent = new Set<number>()
  if (ids.length) {
    const logs = await db.operationLog.findMany({ where: { entity: 'Student', action: 'import', entityId: fileKey,
      createdAt: { gte: new Date(Date.now() - 86400000) } }, select: { detail: true } })
    for (const log of logs) {
      const entry = JSON.parse(log.detail ?? '{}')
      if (entry.campusId === campusId && entry.source === 'migration') for (const id of entry.ids) recent.add(id)
    }
  }
  const now = dayjs().tz(campus.timezone)
  const latest = now.add(1, 'year').format('YYYY-MM-DD'), expiry = now.add(10, 'year').format('YYYY-MM-DD')
  const missing = new Set<string>()
  const lines = rows.map(({ row, sources, data, rawClasses, issues, warnings }) => {
    const { studentNo, name, birthday, teacher, sales, enrolledAt, joinedAt, expiresAt } = data
    const key = studentNoKey(studentNo), id = lookup.get(key), found = profiles.find(s => s.id === id)
    const classes = [...new Set(rawClasses.flatMap(s => groups.some(g => g.name === s) ? [s] : s.split(/[;；、，,／/\r\n]/).map(c => c.trim()).filter(Boolean)))]
    const errors = [...issues], alerts = [...warnings], classIds: number[] = []
    const skip = found && !ambiguous.has(key) && !issues.some(i => i.startsWith('repeat:'))
    if (id && !skip) errors.push('taken')
    if (skip) {
      if (!studentAccess(me, found).canView) alerts.push('verify')
      else if (nameKey(found.name) !== nameKey(name) || (birthday && (!found.birthday || fmtZoned(found.birthday, 'YYYY-MM-DD') !== birthday))) alerts.push('mismatch')
    } else if (birthday && !alerts.includes('same') && birthdays.has(`${nameKey(name)}:${birthday}`)) alerts.push('same')
    for (const [field, value, min, max] of [['birthday', birthday, '1930-01-01', enrolledAt], ['enrolledAt', enrolledAt, '2000-01-01', latest],
      ['joinedAt', joinedAt, '2000-01-01', latest], ['expiresAt', expiresAt, '2000-01-01', expiry]]) {
      if (value && !errors.includes('date:' + field) && (value < min || value > max || (field === 'birthday' && value === max))) errors.push('range:' + field)
    }
    if (data.classes && (!classes.length || classes.some(c => c.length > 100))) errors.push('cell:classes')
    if (!id && !errors.length) for (const c of classes) {
      const candidates = groups.filter(g => g.name === c)
      if (!candidates.length) { missing.add(c); errors.push('missing:' + c) }
      else if (candidates.length > 1 || candidates[0].status !== 'ACTIVE') errors.push('ambiguous:' + c)
      else if (candidates[0].section) errors.push('section:' + c)
      else classIds.push(candidates[0].id)
    }
    const byNo = teacher && users.find(u => u.staffNo === teacher)
    const teachers = byNo ? [byNo] : users.filter(u => u.name === teacher && u.identity === 'TEACHER')
    const main = teacher && teachers.length === 1 && teachers[0].identity === 'TEACHER' ? teachers[0] : null
    const adviser = sales ? users.find(u => u.staffNo === sales) : null
    const mainTeacherId = main?.id ?? null, salesId = adviser?.id ?? null
    if (!id && teacher && !main) errors.push('teacher')
    if (!id && sales && !adviser) errors.push('sales')
    const status = skip ? 'skip' : errors.length ? 'problem' : 'add'
    const hidden = !studentAccess(me, { id: 0, campusId, mainTeacherId, salesId, contractTeacherId: null }).canView
    const recover = skip && recent.has(found.id) && !alerts.includes('mismatch')
    const resetId = recover && hasPerm(me, 'student.edit') && studentAccess(me, found).canView ? found.id : undefined
    const values = { ...data, classes: classes.join(' · '), teacher: main ? `${main.name} (${main.staffNo})` : teacher,
      sales: adviser ? `${adviser.name} (${adviser.staffNo})` : sales }
    const line = { row, sources, studentNo, name, classes, enrolledAt, values, status, hidden, recover, resetId, version: '', issues: errors, warnings: alerts, history: [] as { name: string; count: number }[] }
    return { line, data, classIds, mainTeacherId, salesId }
  })
  const targets = new Set(lines.filter(r => r.line.status === 'add').flatMap(r => r.classIds))
  const sessions = targets.size ? await db.session.findMany({ where: { campusId, kind: 'CLASS', status: { not: 'CANCELLED' },
    startAt: { lte: new Date() }, classGroupId: { in: [...targets] } }, select: { classGroupId: true, endAt: true } }) : []
  for (const { line, classIds, data, mainTeacherId, salesId } of lines) {
    if (line.status === 'add' && classIds.length) {
      const start = zonedDateTime(data.joinedAt, '00:00', campus.timezone)
      classIds.forEach((id, i) => {
        const count = sessions.filter(s => s.classGroupId === id && s.endAt > start).length
        if (count) line.history.push({ name: line.classes[i], count })
      })
    }
    line.version = digest([line.row, line.status, line.warnings, classIds, mainTeacherId, salesId, campus.timezone, line.history, line.hidden])
  }
  return { lines, missing: [...missing], timezone: campus.timezone }
}

const action = z.object({ create: z.string().regex(/^[a-f0-9]{16}$/).optional(), batch: z.string().regex(/^\d+:[a-f0-9]{16}(,\d+:[a-f0-9]{16}){0,9}$/).optional(),
  checked: z.literal('1').optional() })

// 仅短时复用已解析的原表。进程切换或过期时客户端可重新附上文件。
type Sheet = Awaited<ReturnType<typeof readSheet>>
const previews = new Map<string, { sheet: Sheet; fileKey: string; visa: boolean; timer: NodeJS.Timeout }>()
function forget(key: string) {
  clearTimeout(previews.get(key)?.timer)
  previews.delete(key)
}

export async function migrate(req: FastifyRequest, buf: Buffer | undefined, campusId: number, confirm?: string) {
  const me = staff(req), { create, batch, checked } = parse(action, req.query)
  const token = buf ? createHash('sha256').update(buf).update(JSON.stringify([me.id, 'migration', campusId])).digest('hex') : confirm!
  if (confirm && confirm !== token) throw conflict('请重新上传文件')
  const key = `${me.id}:${campusId}:${token}`
  const cached = previews.get(key)
  if (!buf && (!cached || cached.visa !== canVisa(me))) return { upload: true }
  const sheet = buf ? await readSheet(buf, me) : cached!.sheet
  const { rows, ...info } = sheet
  const names = translate(labels, pickLang(req.headers['accept-language'])).split(',')
  const fields = Object.fromEntries(columns(canVisa(me)).map(k => [k, names[columns(true).indexOf(k)]]))
  if (!rows.length) return { ...info, fields, error: 'template', lines: [] }
  const fileKey = buf ? createHash('sha256').update(buf).digest('hex') : cached!.fileKey
  if (buf) {
    forget(key)
    if (previews.size >= 8) forget(previews.keys().next().value!)
    previews.set(key, { sheet, fileKey, visa: canVisa(me), timer: setTimeout(() => forget(key), 10 * 60_000).unref() })
  }
  if (!confirm) {
    const result = await inspect(prisma, me, campusId, rows, fileKey)
    return { ...info, fields, token, lines: result.lines.map(r => r.line), missing: result.missing, missingVersion: digest(result.missing) }
  }
  const log = (tx: Tx, entity: string, ids: number[]) => tx.operationLog.create({ data: { userId: me.id, action: 'import', entity,
    entityId: fileKey, detail: JSON.stringify({ ids, count: ids.length, campusId, source: 'migration' }), ip: req.ip } })
  if (create) {
    if (!hasPerm(me, 'class.manage')) throw forbidden()
    return withLock('schedule', async tx => {
      const { missing } = await inspect(tx, me, campusId, rows, fileKey)
      if (missing.length && digest(missing) !== create) throw stale()
      const ids: number[] = []
      for (const name of missing) ids.push((await tx.classGroup.create({ data: { campusId, name }, select: { id: true } })).id)
      if (ids.length) await log(tx, 'ClassGroup', ids)
      return { count: ids.length }
    })
  }
  if (!batch) throw badRequest('参数错误')
  const versions = new Map(batch.split(',').map(pair => { const [key, version] = pair.split(':'); return [Number(key), version] }))
  const selected = rows.filter(r => versions.has(r.row))
  if (selected.length !== versions.size) throw stale()
  // 每次只处理预览中的一小批，串行散列，不占排课锁。
  const accounts = new Map<number, { password: string; hash: string }>()
  for (const r of selected) {
    const password = generatePassword()
    accounts.set(r.row, { password, hash: await hashPassword(password) })
  }
  return withLock('schedule', async tx => {
    const { lines, timezone } = await inspect(tx, me, campusId, selected, fileKey)
    const joins = new Map<string, { classGroupId: number; studentIds: number[]; at: Date }>()
    const ids: number[] = [], results: { row: number; password?: string; recover?: boolean; resetId?: number; warnings?: string[]; issues?: string[] }[] = []
    for (const { line, data, mainTeacherId, salesId, classIds } of lines) {
      if (line.status === 'skip') { results.push({ row: line.row, recover: line.recover, resetId: line.resetId, warnings: line.warnings, issues: line.issues }); continue }
      if (line.issues.includes('taken')) throw conflict(`第 ${line.row} 行的学号已被使用`)
      if (line.status !== 'add' || line.version !== versions.get(line.row) || (line.warnings.length && !checked)) throw stale()
      const account = accounts.get(line.row)!
      const { studentNo, name, nameAlt, gender, birthday, nationality, phone, email, wechat, note, enrolledAt, joinedAt, status, expiresAt } = data
      const { id } = await tx.student.create({ data: { campusId, studentNo, name, nameAlt: nameAlt || null, gender: gender || null,
        birthday: birthday ? zonedDateTime(birthday, '00:00') : null, nationality: nationality || null, phone: phone || null, email: email || null,
        wechat: wechat || null, note: note || null, mainTeacherId, salesId, enrolledAt: zonedDateTime(enrolledAt, '00:00', timezone),
        portalPasswordHash: account.hash }, select: { id: true } }).catch(err => {
          if (err.code === 'P2002') throw conflict(`第 ${line.row} 行的学号已被使用`)
          throw err
        })
      if (status) {
        if (!canVisa(me)) throw forbidden()
        const info = await tx.residenceInfo.create({ data: { studentId: id, status, expiresAt: expiresAt ? new Date(expiresAt) : null, updatedById: me.id } })
        await tx.residenceLog.create({ data: { studentId: id, actorId: me.id, after: JSON.stringify(info) } })
      }
      for (const classGroupId of classIds) {
        const key = `${classGroupId}:${joinedAt}`
        if (!joins.has(key)) joins.set(key, { classGroupId, studentIds: [], at: zonedDateTime(joinedAt, '00:00', timezone) })
        joins.get(key)!.studentIds.push(id)
      }
      ids.push(id); results.push({ row: line.row, password: account.password })
    }
    for (const group of joins.values()) await joinClass(tx, { ...group, source: 'IMPORT', by: me.id })
    if (ids.length) await log(tx, 'Student', ids)
    return { results }
  }, { isolationLevel: 'Serializable' })
}
