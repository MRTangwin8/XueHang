import type { FastifyRequest } from 'fastify'
import { unlink } from 'node:fs/promises'
import { z } from 'zod'
import { RULES } from '../../dict'
import { badRequest } from '../../lib/errors'
import { prisma, type Tx } from '../../lib/prisma'
import { saveUpload, uploadPath } from '../../lib/upload'
import type { Principal } from '../../plugins/auth'
import { visibleTo } from './access'

/** 各种申请的私有文件地址：/uploads/app/YYYYMM/<32 位 hex>.<扩展名> */
export const APP_URL = /^\/uploads\/app\/\d{6}\/[0-9a-f]{32}\.[a-z0-9]{1,5}$/

const attachment = z.object({ url: z.string().regex(APP_URL), name: z.string().min(1).max(255) })
type Attachment = z.infer<typeof attachment>
export const fileList = z.array(attachment.extend({ ticket: z.string().max(110).optional() })).max(5)
export const readFiles = (json: string | null): Attachment[] => json ? JSON.parse(json) : []

/** 模糊匹配只作预筛。文件名中出现别人的路径不能赋予读取权限。 */
export async function canReadApplicationFile(me: Principal, url: string): Promise<boolean> {
  if (!APP_URL.test(url) || (me.type === 'student' && !RULES.portalModules.includes('applications'))) return false
  const rows = await prisma.application.findMany({
    where: { AND: [visibleTo(me), { OR: [{ files: { contains: url } }, { resultFiles: { contains: url } }] }] },
    select: { files: true, resultFiles: true },
  })
  if (rows.some(r => [...readFiles(r.files), ...readFiles(r.resultFiles)].some(f => f.url === url))) return true
  // 重交日志保留旧版本，沿用原申请的可见范围，只检查附件字段。
  const logs = await prisma.applicationLog.findMany({
    where: { application: visibleTo(me), action: 'RESUBMIT', prevData: { contains: url } }, select: { prevData: true },
  })
  return logs.some(l => (JSON.parse(l.prevData!).files as Attachment[] | undefined)?.some(f => f.url === url))
}

// 暂存凭据与提交事务一起销毁。学生只能使用本人上传的附件，结果文件还绑定具体申请。
const prefix = 'application.upload.'
const ttl = 3 * 86400_000
const owner = (me: Principal, id?: number) => `${me.type}:${me.id}:${id ?? 0}`
export async function upload(req: FastifyRequest, id?: number) {
  const f = await saveUpload(req, 'application')
  const key = `${prefix}${Date.now()}:${f.url}`
  const data = { url: f.url, name: f.name.slice(0, 255) }
  try {
    await prisma.setting.create({ data: { key, value: JSON.stringify({ ...data, owner: owner(req.user, id) }) } })
    return { ...data, ticket: key }
  } catch (err) {
    await unlink(f.path).catch(() => undefined)
    throw err
  }
}

export async function claimFiles(tx: Tx, me: Principal, files: z.infer<typeof fileList>, previous?: string | null, id?: number) {
  const keep = readFiles(previous ?? null)
  const out: Attachment[] = []
  for (const { url, name, ticket } of files) {
    if (out.some(f => f.url === url)) throw badRequest('参数错误')
    const existing = keep.find(f => f.url === url)
    if (existing) { out.push(existing); continue }
    if (!ticket?.startsWith(prefix) || !ticket.endsWith(':' + url)) throw badRequest('请重新上传文件')
    const value = JSON.stringify({ url, name, owner: owner(me, id) })
    const claimed = await tx.setting.deleteMany({ where: { key: ticket, value } })
    if (!claimed.count) throw badRequest('请重新上传文件')
    out.push({ url, name })
  }
  return out.length ? JSON.stringify(out) : null
}

export async function cleanUnused(now = Date.now()) {
  const rows = await prisma.setting.findMany({
    where: { key: { startsWith: prefix, lt: prefix + (now - ttl) } }, select: { key: true }, take: 300,
  })
  for (const { key } of rows) {
    const url = key.split(':')[1]
    if (!url || !APP_URL.test(url)) continue
    const removed = await prisma.setting.deleteMany({ where: { key } })
    if (removed.count) await unlink(uploadPath(url)).catch(() => undefined)
  }
}
