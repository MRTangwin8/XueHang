import type ExcelJS from 'exceljs'
import { crc32, inflateRawSync } from 'node:zlib'
import { badRequest } from './errors'

/** 以这些字符开头的文本会被 Excel / WPS 当作公式执行（CSV/公式注入） */
const DANGEROUS = /^[=+\-@\t\r]/
export const safeExcelText = (s: string) => DANGEROUS.test(s) ? `'${s}` : s

/**
 * 导出前调用：把所有「看起来像公式」的文本单元格前加 ' 变为纯文本。
 * 例如学员姓名填成 =HYPERLINK("http://evil",...) 时，打开导出表格不会执行。
 * 数字、日期等非字符串单元格不受影响。
 */
export function neutralizeFormulas(wb: ExcelJS.Workbook): ExcelJS.Workbook {
  wb.eachSheet((ws) => {
    ws.eachRow({ includeEmpty: false }, (row) => {
      row.eachCell({ includeEmpty: false }, (cell) => {
        if (typeof cell.value === 'string' && DANGEROUS.test(cell.value)) cell.value = safeExcelText(cell.value)
      })
    })
  })
  return wb
}

/** 统一的 xlsx 写出：先中和公式，再输出 Buffer */
export async function workbookBuffer(wb: ExcelJS.Workbook) {
  return neutralizeFormulas(wb).xlsx.writeBuffer()
}

// 只接受单卷、非 ZIP64 的普通 XLSX。逐项核对实际内容，不能信任目录声明的展开大小。
export function validateZip(buf: Buffer, maxEntries = 256) {
  const invalid = () => badRequest('无法读取这个 Excel 文件，请使用 .xlsx 格式')
  const large = () => badRequest('文件过大（上限 20MB）')
  const end = buf.lastIndexOf(Buffer.from('504b0506', 'hex'))
  if (end < 0 || end + 22 > buf.length || end + 22 + buf.readUInt16LE(end + 20) !== buf.length || buf.readUInt32LE(end + 4)) throw invalid()
  const count = buf.readUInt16LE(end + 10), directory = buf.readUInt32LE(end + 16)
  if (count > maxEntries) throw large()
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
