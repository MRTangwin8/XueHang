export function trustedProxies(value = '') {
  const config = value.trim()
  if (!config || config === '0') return false
  if (/^\d+$/.test(config)) {
    const hops = Number(config)
    if (!Number.isSafeInteger(hops) || hops < 1) throw new Error('Invalid TRUST_PROXY')
    // Fastify 从直连端（索引 0）向左遍历代理链，遇到首个不可信地址即停止。
    return (_address: string, index: number) => index < hops
  }
  return config.split(',').map(item => item.trim())
}
