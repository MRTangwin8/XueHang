/**
 * 接口的 JSON / 文本响应按需 gzip 压缩。
 * 页面文件由 lib/webstatic.ts 发送构建时压缩好的版本；上传文件、导出的 Excel 等以二进制发送，不在此处理。
 */
import type { FastifyInstance } from 'fastify'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'

const gzipAsync = promisify(gzip)
/** 太小的响应压缩后省不了多少 */
const MIN_BYTES = 1024

const acceptsGzip = (header: string | string[] | undefined) =>
  String(header ?? '').split(',').some((item) => {
    const [name, ...params] = item.trim().toLowerCase().split(';')
    return name!.trim() === 'gzip' && !params.some((p) => /^\s*q=0(\.0*)?\s*$/.test(p))
  })

export function registerCompression(app: FastifyInstance) {
  app.addHook('onSend', async (req, reply, payload) => {
    if (typeof payload !== 'string' || reply.hasHeader('Content-Encoding')) return payload
    if (!/^(application\/json|text\/)/i.test(String(reply.getHeader('Content-Type') ?? ''))) return payload
    if (Buffer.byteLength(payload) < MIN_BYTES) return payload
    // 同一地址会因此返回两种内容，告诉中间的缓存按请求头区分
    const vary = String(reply.getHeader('Vary') ?? '')
    if (!/accept-encoding/i.test(vary)) reply.header('Vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding')
    if (req.method === 'HEAD' || !acceptsGzip(req.headers['accept-encoding'])) return payload
    const body = await gzipAsync(payload)
    reply.header('Content-Encoding', 'gzip').removeHeader('Content-Length')
    return body
  })
}
