import { PRINT_TYPE_EXTS, RULES } from '../dict'
import type { FastifyRequest } from 'fastify'
import { createWriteStream, mkdirSync, readdirSync, statSync } from 'node:fs'
import { open, stat, unlink } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { randomBytes } from 'node:crypto'
import path from 'node:path'
import { AppError, badRequest } from './errors'
import { Transform } from 'node:stream'
import { dayjs } from './time'
import { UPLOAD_DIR } from './paths'

export const UPLOAD_ROOT = UPLOAD_DIR
const MB = 1024 * 1024
// 「恢复原状」失败时会从原目录重启，已上传的量要接着算
let written = process.env.DEMO_SANDBOX === '1' ? used() : 0
function used() {
  try {
    return readdirSync(UPLOAD_ROOT, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
      .reduce((sum, f) => sum + statSync(path.join(f.parentPath, f.name)).size, 0)
  } catch { return 0 }
}
function countUpload(size: number) {
  if (written + size > 50 * MB) throw new AppError(413, '体验站累计上传不能超过 50 MB', 'DEMO_UPLOAD')
  written += size
}

// 招生附件和 Excel 导入直接调用 toBuffer；与流式上传共用单文件限制和写入额度。
export function limitDemoUpload(req: FastifyRequest) {
  const file = req.file.bind(req)
  req.file = async options => {
    const fileSize = Math.min(options?.limits?.fileSize ?? Infinity, 5 * MB + 1)
    const part = await file({ ...options, limits: { ...options?.limits, fileSize } })
    if (!part) return
    const read = part.toBuffer.bind(part)
    part.toBuffer = async () => {
      try {
        const data = await read()
        if (data.length > 5 * MB) throw tooLarge()
        if (req.routeOptions.url?.startsWith('/api/intake')) countUpload(data.length)
        return data
      } catch (err) {
        if (part.file.truncated && fileSize > 5 * MB) throw tooLarge()
        throw err
      }
    }
    return part
  }
}
const tooLarge = () => new AppError(413, '体验站单个文件不能超过 5 MB', 'DEMO_UPLOAD')
/** 唯一可匿名访问的子目录（只放站点 Logo） */
export const PUBLIC_DIR = 'public'

/** 预设的上传类型 → 允许的扩展名 */
export const UPLOAD_KINDS: Record<string, string[]> = {
  document: ['.txt'], // 文书修改：仅 txt
  print: ['.pdf', '.jpg', '.jpeg'], // 资料打印：默认 PDF / JPG，实际以业务规则 printFileTypes 为准
  image: ['.jpg', '.jpeg', '.png', '.webp', '.gif'],
  audio: ['.mp3', '.m4a', '.wav', '.ogg'], // 题库听力
  logo: ['.png', '.jpg', '.jpeg', '.webp'], // 站点 Logo：存公开目录 uploads/public，仅 system.site 可上传
  file: ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.jpg', '.jpeg', '.png', '.zip'],
  // 作业：存 uploads/hw/，按文件逐个鉴权（见 modules/homework）；含录音（口语作业）
  homework: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.zip', '.mp3', '.m4a', '.wav'],
  // 课程资料：存 uploads/course/，按文件逐个鉴权（见 modules/course）；视频只放外链，不上传
  course: ['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.txt', '.zip', '.jpg', '.jpeg', '.png', '.webp', '.gif', '.mp3', '.m4a', '.wav'],
  // 各种申请：附件和办理结果（证明书等）存 uploads/app/，按文件逐个鉴权（见 modules/application）
  application: ['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.doc', '.docx', '.xls', '.xlsx'],
}

/** 不走「登录即可访问」的私有子目录（由各模块自行鉴权） */
export const HOMEWORK_DIR = 'hw'
export const COURSE_DIR = 'course'
export const APPLICATION_DIR = 'app'

/** 资料打印当前允许的扩展名 */
export const printExts = () => RULES.printFileTypes.flatMap((t) => PRINT_TYPE_EXTS[t] ?? [])

export interface SavedFile {
  url: string
  name: string
  size: number
  /** 磁盘绝对路径（服务端内部用） */
  path: string
}

/** 读取 multipart 中的单个文件并保存到 uploads/YYYYMM/ */
export async function saveUpload(req: FastifyRequest, kind: string): Promise<SavedFile> {
  // 资料打印允许的格式来自「业务规则 → 资料打印」
  const allow = kind === 'print' ? printExts() : UPLOAD_KINDS[kind]
  if (!allow) throw badRequest(`未知上传类型 ${kind}`)
  const demo = process.env.DEMO_SANDBOX === '1'
  const file = await req.file({ limits: { fileSize: RULES.uploadMaxMB * MB + (demo ? 1 : 0) } })
  if (!file) throw badRequest('没有收到文件')
  const ext = path.extname(file.filename).toLowerCase()
  if (!allow.includes(ext)) {
    file.file.resume()
    throw badRequest(`仅支持 ${allow.join(' / ')} 格式`)
  }
  const month = dayjs().format('YYYYMM')
  const sub = kind === 'logo' ? PUBLIC_DIR : kind === 'homework' ? `${HOMEWORK_DIR}/${month}` : kind === 'course' ? `${COURSE_DIR}/${month}` : kind === 'application' ? `${APPLICATION_DIR}/${month}` : month
  const dir = path.join(UPLOAD_ROOT, sub)
  mkdirSync(dir, { recursive: true })
  // 128 位随机文件名，不可猜测；原始文件名只存在数据库里
  const stored = `${randomBytes(16).toString('hex')}${ext}`
  const full = path.join(dir, stored)
  if (demo) {
    let bytes = 0
    const meter = new Transform({ transform(chunk, _, done) {
      try {
        bytes += chunk.length
        if (bytes > 5 * MB) throw tooLarge()
        countUpload(chunk.length)
        done(null, chunk)
      } catch (err) { done(err as Error) }
    } })
    try { await pipeline(file.file, meter, createWriteStream(full)) } catch (err) {
      await unlink(full).catch(() => undefined)
      throw err
    }
  } else await pipeline(file.file, createWriteStream(full))
  if (file.file.truncated) {
    await unlink(full).catch(() => undefined)
    throw badRequest(`文件过大（上限 ${RULES.uploadMaxMB}MB）`)
  }
  if (!(await contentMatches(full, ext))) {
    await unlink(full).catch(() => undefined)
    throw badRequest('文件内容与扩展名不符')
  }
  const { size } = await stat(full)
  return { url: `/uploads/${sub}/${stored}`, name: file.filename, size, path: full }
}

/** 文件头校验：防止把可执行文件 / HTML 改扩展名后上传 */
const MAGIC: Record<string, number[][]> = {
  '.pdf': [[0x25, 0x50, 0x44, 0x46]],
  '.jpg': [[0xff, 0xd8, 0xff]],
  '.jpeg': [[0xff, 0xd8, 0xff]],
  '.png': [[0x89, 0x50, 0x4e, 0x47]],
  '.gif': [[0x47, 0x49, 0x46, 0x38]],
  '.webp': [[0x52, 0x49, 0x46, 0x46]],
  '.zip': [[0x50, 0x4b, 0x03, 0x04], [0x50, 0x4b, 0x05, 0x06]],
  '.docx': [[0x50, 0x4b, 0x03, 0x04]],
  '.xlsx': [[0x50, 0x4b, 0x03, 0x04]],
  '.pptx': [[0x50, 0x4b, 0x03, 0x04]],
  '.doc': [[0xd0, 0xcf, 0x11, 0xe0]],
  '.xls': [[0xd0, 0xcf, 0x11, 0xe0]],
  '.ppt': [[0xd0, 0xcf, 0x11, 0xe0]],
  '.mp3': [[0x49, 0x44, 0x33], [0xff, 0xfb], [0xff, 0xf3], [0xff, 0xf2]],
  '.wav': [[0x52, 0x49, 0x46, 0x46]],
  '.ogg': [[0x4f, 0x67, 0x67, 0x53]],
}

async function contentMatches(full: string, ext: string): Promise<boolean> {
  const fh = await open(full, 'r')
  try {
    const buf = Buffer.alloc(4096)
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0)
    const head = buf.subarray(0, bytesRead)
    if (ext === '.txt') {
      // 纯文本：不得含 NUL 字节，且不得以 HTML / 脚本标记开头
      return !head.includes(0) && !/^\s*<(!doctype|html|script|svg)/i.test(head.toString('utf8'))
    }
    // m4a：第 4–7 字节为 ftyp
    if (ext === '.m4a') return head.subarray(4, 8).toString('latin1') === 'ftyp'
    const sigs = MAGIC[ext]
    if (!sigs) return false
    return sigs.some((sig) => sig.every((b, i) => head[i] === b))
  } finally {
    await fh.close()
  }
}

/** 将 /uploads/... 的 url 转为磁盘路径 */
export function uploadPath(url: string): string {
  const rel = url.replace(/^\/uploads\//, '')
  const full = path.resolve(UPLOAD_ROOT, rel)
  if (!full.startsWith(UPLOAD_ROOT + path.sep)) throw badRequest('非法路径')
  return full
}
