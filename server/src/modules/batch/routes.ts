import { createHash } from 'node:crypto'
import { crc32, inflateRawSync } from 'node:zlib'
import { Prisma } from '../../generated/prisma/client'
import { ident } from '../../lib/sql'
import ExcelJS from 'exceljs'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { RULES } from '../../dict'
import { pickLang, translate } from '../../i18n'
import { cleanCustomFields } from '../../lib/educonfig'
import { AppError, badRequest, conflict, forbidden } from '../../lib/errors'
import { safeExcelText, workbookBuffer } from '../../lib/excel'
import { parse, zId } from '../../lib/http'
import { generatePassword, hashPassword } from '../../lib/password'
import { prisma, type Tx } from '../../lib/prisma'
import { assertCampus, hasPerm, staff, staffOnly, type StaffPrincipal } from '../../plugins/auth'
import { atomic } from '../academic/shared'
import { change, lockedGrades, mark, roster } from '../academic-grades/service'
import { phoneKey } from '../crm/phone'
import { migrate, migrationTemplate } from './migration'
import { studentNumberSequence, profileData, studentSchema, validateStudentInput } from '../students/service'

const query = z.object({ kind: z.enum(['customers', 'students', 'grades', 'migration']), id: zId, confirm: z.string().length(64).optional() })
type Target = z.infer<typeof query>
const people = ['name', 'phone', 'wechat', 'email', 'note']
const marks = ['studentNo', 'name', 'score']
const limit = (kind: Target['kind']) => kind === 'students' ? 30 : 200
type Line = { row: number; name: string; phone?: string; wechat?: string; email?: string; note?: string;
  studentNo?: string; score?: number; error?: string; detail?: string; password?: string }

async function authorize(me: StaffPrincipal, { kind, id }: Target) {
  if (kind === 'grades') {
    if (!RULES.academicEnabled) throw forbidden()
    const data = await roster(prisma, me, id)
    if (!data.section.canTeach) throw forbidden()
    return data
  }
  if (!hasPerm(me, kind === 'customers' ? 'crm.customer.view' : kind === 'migration' ? 'student.import' : 'student.enroll')) throw forbidden()
  if (kind === 'migration' && me.readOnly) throw forbidden()
  assertCampus(me, id)
  if (!await prisma.campus.count({ where: { id, deletedAt: null } })) throw forbidden()
}

// 只接受单卷、非 ZIP64 的普通 XLSX。逐项核对实际内容，不能信任目录声明的展开大小。
function validateZip(buf: Buffer) {
  const invalid = () => badRequest('无法读取这个 Excel 文件，请使用 .xlsx 格式')
  const large = () => badRequest('文件过大（上限 20MB）')
  const end = buf.lastIndexOf(Buffer.from('504b0506', 'hex'))
  if (end < 0 || end + 22 + buf.readUInt16LE(end + 20) !== buf.length || buf.readUInt32LE(end + 4)) throw invalid()
  const count = buf.readUInt16LE(end + 10), directory = buf.readUInt32LE(end + 16)
  if (count > 256) throw large()
  if (!count || count !== buf.readUInt16LE(end + 8) || directory + buf.readUInt32LE(end + 12) !== end) throw invalid()
  let offset = directory, remaining = 20 * 1024 * 1024
  for (let i = 0; i < count; i++) {
    if (offset + 46 > end || buf.readUInt32LE(offset) !== 0x02014b50) throw invalid()
    const flags = buf.readUInt16LE(offset + 8), method = buf.readUInt16LE(offset + 10)
    const local = buf.readUInt32LE(offset + 42), length = buf.readUInt16LE(offset + 28)
    const next = offset + 46 + length + buf.readUInt16LE(offset + 30) + buf.readUInt16LE(offset + 32)
    if (next > end || flags & 1 || (method !== 0 && method !== 8) || buf.readUInt16LE(offset + 34) ||
        local + 30 > directory || buf.readUInt32LE(local) !== 0x04034b50 || buf.readUInt16LE(local + 6) !== flags ||
        buf.readUInt16LE(local + 8) !== method || buf.readUInt16LE(local + 26) !== length ||
        !buf.subarray(local + 30, local + 30 + length).equals(buf.subarray(offset + 46, offset + 46 + length))) throw invalid()
    const start = local + 30 + length + buf.readUInt16LE(local + 28)
    const stop = start + buf.readUInt32LE(offset + 20)
    if (stop > directory) throw invalid()
    const compressed = buf.subarray(start, stop)
    let content: Uint8Array = compressed
    if (method === 8) {
      try {
        content = inflateRawSync(compressed, { maxOutputLength: Math.max(1, remaining) })
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE') throw large()
        throw invalid()
      }
    }
    remaining -= content.length
    if (remaining < 0) throw large()
    if (content.length !== buf.readUInt32LE(offset + 24) || crc32(content) !== buf.readUInt32LE(offset + 16)) throw invalid()
    offset = next
  }
  if (offset !== end) throw invalid()
}

async function read(buf: Buffer, kind: Target['kind']) {
  const keys = kind === 'grades' ? marks : people
  const lines: Line[] = []
  try {
    validateZip(buf)
    const book = new ExcelJS.Workbook()
    await book.xlsx.load(Uint8Array.from(buf).buffer)
    if (!book.worksheets.length) throw badRequest('Excel 文件里没有工作表')
    const sheet = book.getWorksheet(kind)
    if (!sheet) return []
    const header = sheet.getRow(1)
    if (header.cellCount > keys.length || keys.some((key, i) => header.getCell(i + 1).value !== key)) return []
    const rows: ExcelJS.Row[] = []
    sheet.eachRow(row => {
      if (row.number === 1) return
      if (rows.length >= (kind === 'grades' ? 20_000 : limit(kind))) throw badRequest('Excel 行数超过导入上限')
      rows.push(row)
    })
    for (const row of rows) {
      const n = row.number
      if (row.cellCount > keys.length) return []
      const cells = keys.map((_, i) => row.getCell(i + 1).value)
      const [a, b, c, d, e] = cells.map(v => String(v ?? '').trim())
      if (kind === 'grades' && !c) continue // 模板中的空分数保留原值
      if (lines.length >= limit(kind)) throw badRequest('Excel 行数超过导入上限')
      const invalid = cells.some(v => v != null && typeof v !== 'string' && typeof v !== 'number')
      if (kind === 'grades') {
        const score = Number(c)
        lines.push({ row: n, studentNo: a, name: b, score, ...(invalid || !/^\d+(\.\d{1,2})?$/.test(c) || score > 100 ? { error: 'invalid' } : {}) })
      } else {
        if (![a,b,c,d,e].some(Boolean)) continue
        const error = invalid || !a || a.length > 50 || !(b || c || d) || b.length > 50 || c.length > 100 || d.length > 200 ||
          (d && !z.email().safeParse(d).success) || e.length > 500
        lines.push({ row: n, name: a, phone: b || undefined, wechat: c || undefined, email: d || undefined, note: e || undefined,
          ...(error ? { error: 'invalid' } : {}) })
      }
    }
    return lines
  } catch (err) {
    if (err instanceof AppError) throw err
    throw badRequest('无法读取这个 Excel 文件，请使用 .xlsx 格式')
  }
}

async function duplicates(tx: Tx, lines: Line[], kind: Target['kind'], campusId: number) {
  const seen = new Map<string, Line>()
  const contact = (key: string, value: string) => `${key}:${(key === 'phone' ? phoneKey(value) : value).toLowerCase()}`

  for (const line of lines) {
    for (const key of ['phone', 'wechat', 'email'] as const) {
      const value = line[key]
      if (!value) continue
      const id = contact(key, value)
      const prev = seen.get(id)
      if (prev) prev.error = line.error = 'duplicate'
      seen.set(id, line)
    }
  }
  const filters = (['wechat', 'email'] as const).flatMap(key => {
    const values = lines.flatMap(l => l[key] ? [l[key]!.toLowerCase()] : [])
    return values.length ? [Prisma.sql`LOWER(${ident(key)}) IN (${Prisma.join(values)})`] : []
  })
  if (lines.some(l => l.phone)) filters.push(Prisma.sql`phone IS NOT NULL`)
  if (!filters.length) return
  let after = 0
  for (;;) {
    const found = await tx.$queryRaw<{id:number;phone:string|null;wechat:string|null;email:string|null}[]>`SELECT id, phone, wechat, email
      FROM ${ident(kind === 'students' ? 'Student' : 'Customer')}
      WHERE ${ident('deletedAt')} IS NULL AND ${ident('campusId')} = ${campusId} AND id > ${after}
      AND (${Prisma.join(filters, ' OR ')}) ORDER BY id LIMIT 1000`
    for (const row of found) for (const key of ['phone', 'wechat', 'email'] as const) {
      const value = row[key]
      const line = value && seen.get(contact(key, value))
      if (line) line.error = 'duplicate'
    }
    if (found.length < 1000) break
    after = found[found.length - 1].id
  }
}

export async function retryImport<T>(fn: (tx: Tx) => Promise<T>, sectionId?: number) {
  for (let i = 0; ; i++) {
    try { return await (sectionId ? lockedGrades(sectionId, fn) : atomic(fn)) } catch (err) {
      // 并发发号也可能先触发学号唯一约束，回滚后重新查重、取号。
      if (!['P2034', 'P2002'].includes((err as { code?: string }).code ?? '')) throw err
      if (i === 3) throw conflict('记录已变化，请刷新后重试')
      await new Promise(resolve => setTimeout(resolve, (i + 1) * 20))
    }
  }
}

export default async function (app: FastifyInstance) {
  app.get('/template', { preHandler: staffOnly }, async (req, reply) => {
    const target = parse(query, req.query), data = await authorize(staff(req), target)
    const book = new ExcelJS.Workbook()
    reply.header('Cache-Control', 'no-store').type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    if (target.kind === 'migration') {
      migrationTemplate(book, staff(req), pickLang(req.headers['accept-language']))
      return reply.send(await workbookBuffer(book))
    }
    const sheet = book.addWorksheet(target.kind)
    sheet.columns = (data ? marks : people).map(key => ({ header: key, key, width: 25, style: { numFmt: key === 'score' ? 'General' : '@' } }))
    sheet.getRow(1).font = { bold: true }
    sheet.views = [{ state: 'frozen', ySplit: 1 }]
    if (data) for (const { student, grade } of data.rows) if (grade?.status === 'DRAFT') sheet.addRow([student.studentNo, student.name])
    return reply.send(await workbookBuffer(book))
  })
  app.post('/excel', { preHandler: staffOnly }, async (req, reply) => {
    const me = staff(req), target = parse(query, req.query), { kind, id, confirm } = target
    await authorize(me, target)
    reply.header('Cache-Control', 'no-store')
    if (kind === 'migration' && confirm && !req.isMultipart()) return migrate(req, undefined, id, confirm)
    const f = await req.file({ limits: { fileSize: 2 * 1024 * 1024 } })
    if (!f) throw badRequest('没有收到文件')
    if (!/\.xlsx$/i.test(f.filename)) throw badRequest('请上传 .xlsx 格式的 Excel 文件')
    const buf = await f.toBuffer()
    if (kind === 'migration') {
      validateZip(buf)
      return migrate(req, buf, id, confirm)
    }
    const lines = await read(buf, kind)
    if (!lines.length) return { lines, error: 'template' }
    const base = createHash('sha256').update(buf).update(JSON.stringify([me.id, kind, id]))
    const profiles: ReturnType<typeof profileData>[] = []
    if (kind === 'students') for (const line of lines) {
      if (line.error) continue
      const input = parse(studentSchema, { ...line, campusId: id })
      try {
        await validateStudentInput(input)
        profiles.push(profileData(input, cleanCustomFields(input.customFields)))
      } catch (e) {
        if (!(e instanceof AppError)) throw e
        line.error = 'invalid'; line.detail = translate(e.message, pickLang(req.headers['accept-language']))
      }
    }
    if (lines.some(l => l.error)) return { lines }
    const accounts: { password: string; hash: string }[] = []
    if (confirm && kind === 'students') {
      // 密码散列不持有数据库写锁，也不写入日志。
      if (confirm !== base.copy().digest('hex')) throw conflict('请重新上传文件')
      for (let i = 0; i < lines.length; i++) {
        const password = generatePassword()
        accounts.push({ password, hash: await hashPassword(password) })
      }
    }
    const original = lines
    return retryImport(async tx => {
      // 每次重试独立创建摘要和行副本，避免复用已 digest 的哈希或回滚的账号。
      const hash = base.copy(), lines = original.map(line => ({ ...line }))
      const ids: number[] = []
      if (kind === 'grades') {
        const { section, rows, scale } = await roster(tx, me, id)
        if (!section.canTeach || !RULES.academicEnabled) throw forbidden()
        const map = new Map(rows.map(r => [safeExcelText(r.student.studentNo).trim(), r]))
        const seen = new Set<string>()
        hash.update(JSON.stringify(scale))
        for (const line of lines) {
          const r = map.get(line.studentNo!)
          if (!r || r.grade?.status !== 'DRAFT' || r.grade.mark || await tx.courseGradeAttempt.count({ where: { gradeId: r.grade.id } }) || safeExcelText(r.student.name).trim() !== line.name) line.error = 'invalid'
          else if (seen.has(line.studentNo!)) line.error = 'duplicate'
          else {
            seen.add(line.studentNo!)
            hash.update(JSON.stringify([r.grade.id, r.grade.updatedAt, r.grade.score, r.grade.letter]))
          }
        }
        if (lines.some(l => l.error)) return { lines }
        const token = hash.digest('hex')
        if (!confirm) return { lines, token }
        if (token !== confirm) throw conflict('成绩状态已变化，请刷新后重试')
        for (const line of lines) {
          const grade = map.get(line.studentNo!)!.grade!
          await change(tx, me, grade, 'UPDATE', mark(scale, line.score!), 'Excel')
          ids.push(grade.id)
        }
      } else {
        if (!await tx.campus.count({ where: { id, deletedAt: null } })) throw forbidden()
        await duplicates(tx, lines, kind, id)
        if (lines.some(l => l.error)) return { lines }
        const token = hash.digest('hex')
        if (!confirm) return { lines, token }
        if (confirm !== token) throw conflict('请重新上传文件')
        const next = kind === 'students' ? await studentNumberSequence(tx) : null
        for (const [i, line] of lines.entries()) {
          if (kind === 'students') {
            const studentNo = next!()
            const created = await tx.student.create({ data: { ...profiles[i], studentNo, salesId: me.id, portalPasswordHash: accounts[i].hash }, select: { id: true } })
            ids.push(created.id); line.studentNo = studentNo; line.password = accounts[i].password
          } else {
            const { name, phone, wechat, email, note } = line
            const created = await tx.customer.create({ data: { name, phone, wechat, email, note, ownerId: me.id, campusId: id, assignedAt: new Date() }, select: { id: true } })
            ids.push(created.id)
          }
        }
      }
      await tx.operationLog.create({ data: { userId: me.id, action: 'import', entity: { students: 'Student', customers: 'Customer', grades: 'CourseGrade' }[kind],
        detail: JSON.stringify({ ids, count: ids.length }), ip: req.ip } })
      return { lines, count: ids.length }
    }, kind === 'grades' && confirm ? id : undefined)
  })
}
