import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, gzip } from 'node:zlib'

/** 构建后为脚本、样式生成 .br / .gz，由后端直接发送（server/src/lib/webstatic.ts 的 preCompressed） */
function precompress(): Plugin {
  return {
    name: 'precompress',
    apply: 'build',
    async writeBundle({ dir }) {
      const assets = path.join(dir!, 'assets')
      await Promise.all((await readdir(assets)).filter((f) => /\.(js|css|svg)$/.test(f)).map(async (f) => {
        const file = path.join(assets, f)
        const raw = await readFile(file)
        if (raw.length < 1024) return
        const [br, gz] = await Promise.all([promisify(brotliCompress)(raw), promisify(gzip)(raw, { level: 9 })])
        await Promise.all([writeFile(`${file}.br`, br), writeFile(`${file}.gz`, gz)])
      }))
    },
  }
}

/** 同一语言的词条、字典、模板名称合成一个文件，打开页面时只请求一次 */
function localeChunk(id: string) {
  const file = id.replaceAll('\\', '/')
  // application/api.ts 固定引用这份中文词条来识别预置名称，不能让它带上整个中文语言包
  if (file.endsWith('/modules/application/locales/zh-CN.ts')) return null
  const code = file.match(/\/src\/(?:i18n\/(?:locales|dicts|names)|modules\/[^/]+\/locales)\/([\w-]+)\.ts$/)?.[1]
  return code ? `lang-${code}` : null
}

export default defineConfig({
  plugins: [vue(), precompress()],
  build: { rolldownOptions: { output: { codeSplitting: { groups: [{ name: localeChunk, debugName: 'lang' }] } } } },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3001',
      '/uploads': 'http://localhost:3001',
    },
  },
})
