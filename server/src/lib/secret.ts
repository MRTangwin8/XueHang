/**
 * 设置里的密码 / 密钥加密存储：AES-256-GCM，密钥由 JWT_SECRET 按用途派生。
 * JWT_SECRET 变更后无法解密（返回 null），需要重新填写。
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

const key = (scope: string) => createHash('sha256').update(`${scope}:${process.env.JWT_SECRET ?? 'dev-only-change-me'}`).digest()

export function sealSecret(scope: string, plain: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(scope), iv)
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.')
}

export function openSecret(scope: string, sealed: string): string | null {
  try {
    const [iv, tag, data] = sealed.split('.').map((s) => Buffer.from(s, 'base64'))
    const d = createDecipheriv('aes-256-gcm', key(scope), iv)
    d.setAuthTag(tag)
    return Buffer.concat([d.update(data), d.final()]).toString('utf8')
  } catch {
    return null
  }
}
