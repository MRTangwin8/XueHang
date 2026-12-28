import './env'

const port = Number(process.env.PORT || 3001)
const host = process.env.HOST || '0.0.0.0'
const sandbox = process.env.DEMO_SANDBOX === '1'
if (sandbox && process.send) process.once('disconnect', () => process.exit())

/** 正式应用（动态导入：安装模式下不加载数据库与业务模块） */
async function startApp() {
  const { buildApp } = await import('./app')
  const app = await buildApp({ logger: !sandbox })
  const address = await app.listen({ port, host })
  if (sandbox) process.send?.({ port: Number(new URL(address).port) })
}

if (process.env.DATABASE_URL) {
  await startApp()
} else if (sandbox) {
  throw new Error('体验站必须指定独立数据库')
} else {
  // 首次部署：尚未配置数据库 → 安装模式；安装完成后在同一进程内切换到正式应用
  const { buildInstallApp } = await import('./install/app')
  const installer = await buildInstallApp(async () => {
    await installer.close()
    await startApp()
  })
  await installer.listen({ port, host })
}
