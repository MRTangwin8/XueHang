import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { FastifyRequest } from 'fastify'
import { RULES } from '../../dict'
import { badRequest } from '../../lib/errors'
import { prisma, type Tx } from '../../lib/prisma'
import { uploadPath } from '../../lib/upload'
import { dayjs } from '../../lib/time'
import type { Principal } from '../../plugins/auth'
import { manage, scope, view } from './service'
export const pattern = /^\/uploads\/intake\/\d{6}\/[a-f0-9]{32}\.(pdf|jpg|png)$/
type FileRef = {
  url: string
  name: string
  source: 'staff' | 'link'
  at: string
  ip: string
}
export const files = (s: string): FileRef[] => JSON.parse(s)

export async function canRead(p: Principal, url: string) {
  if (!RULES.intakeEnabled || p.type !== 'staff' || !view(p) || !pattern.test(url))
    return false
  const rows = await prisma.applicantDoc.findMany({ where: { applicant: scope(p), files: { contains: url }, ...(!manage(p) && { category: { not: 'FINANCIAL' } }) }, select: { files: true } })
  return rows.some(d => files(d.files).some(f => f.url === url))
}
const prefix = 'intake.upload.'

export async function stage(req: FastifyRequest, docId: number, source: FileRef['source']) {
  const mb = source === 'link' ? Math.min(RULES.intakeUploadMB, RULES.uploadMaxMB) : RULES.uploadMaxMB
  const part = await req.file({ limits: { fileSize: mb * 1024 * 1024 + 1, files: 1, fields: 0, parts: 2 } })
  if (!part)
    throw badRequest('没有收到文件')
  const buf = await part.toBuffer()
  if (part.file.truncated || buf.length > mb * 1024 * 1024)
    throw badRequest('参数错误')
  const ext = buf.subarray(0, 5).equals(Buffer.from('%PDF-')) ? 'pdf' : buf.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) ? 'jpg' :
    buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'png' : null
  if (!ext)
    throw badRequest('文件内容与扩展名不符')
  const url = `/uploads/intake/${dayjs().format('YYYYMM')}/${randomBytes(16).toString('hex')}.${ext}`
  const file: FileRef = { url, name: part.filename.slice(0, 255), ip: req.ip, at: new Date().toISOString(), source }
  const ticket = prefix + Date.now() + ':' + url
  const path = uploadPath(url)
  await mkdir(dirname(path), { recursive: true })
  try {
    await writeFile(path, buf, { flag: 'wx' })
    if (source === 'staff')
      await prisma.setting.create({ data: { key: ticket, value: JSON.stringify({ docId, userId: req.user.id, file }) } })
    return { ticket, file }
  }
  catch (e) {
    await unlink(path).catch(() => { })
    throw e
  }
}

export async function claim(tx: Tx, ticket: string, userId: number, docId: number): Promise<FileRef> {
  if (!ticket.startsWith(prefix))
    throw badRequest('请重新上传文件')
  const row = await tx.setting.findUnique({ where: { key: ticket } })
  const data = row && JSON.parse(row.value)
  if (!data || data.docId !== docId || data.userId !== userId || !(await tx.setting.deleteMany({ where: { key: ticket } })).count)
    throw badRequest('请重新上传文件')
  return data.file
}
// Reapplications can reference the same confirmed document. Queue physical removal until after commit.
const pending = 'intake.unlink.'

export async function queueRemoval(tx: Tx, url: string) {
  if (!pattern.test(url))
    throw badRequest('参数错误')
  const key = pending + url
  const value = `${url}|${randomUUID()}`
  await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } })
}

export async function cleanup(now = Date.now()) {
  const expired = await prisma.setting.findMany({ where: { key: { startsWith: prefix, lt: prefix + (now - 3 * 86400000) } }, take: 300 })
  for (const { key } of expired) {
    const url = key.split(':')[1]
    if (!pattern.test(url))
      continue
    await prisma.$transaction(async (tx) => {
      if ((await tx.setting.deleteMany({ where: { key } })).count)
        await queueRemoval(tx, url)
    })
  }
  const rows = await prisma.setting.findMany({ where: { key: { startsWith: pending } }, take: 500 })
  for (const { key, value } of rows) {
    const [url] = value.split('|') // 兼容旧队列的纯 URL
    if (!pattern.test(url))
      continue
    const docs = await prisma.applicantDoc.findMany({ where: { files: { contains: url } }, select: { files: true } })
    if (!docs.some(d => files(d.files).some(f => f.url === url))) {
      try {
        await unlink(uploadPath(url))
      }
      catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
          continue
      }
    }
    await prisma.setting.deleteMany({ where: { key, value } })
  }
}
