import { Prisma } from '../generated/prisma/client'
import { providerOf } from './dbsetup'

export const provider = providerOf(process.env.DATABASE_URL ?? 'file:')
// 仅用于代码中固定的表名和字段名；值始终通过模板参数绑定。
export function ident(name: string) {
  if (!/^[a-zA-Z][a-zA-Z0-9]*$/.test(name)) throw new Error('Invalid SQL identifier')
  return Prisma.raw(provider === 'mysql' ? `\`${name}\`` : `"${name}"`)
}
