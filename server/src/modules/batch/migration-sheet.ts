import ExcelJS from 'exceljs'
import { z } from 'zod'
import { DICTS, RULES } from '../../dict'
import { translate, type Lang } from '../../i18n'
import { languages } from '../../i18n/lang'
import { badRequest, forbidden } from '../../lib/errors'
import { hasPerm, type StaffPrincipal } from '../../plugins/auth'
import { cleanStudentNo, studentNoKey } from '../students/service'

const basic = ['studentNo', 'name', 'nameAlt', 'gender', 'birthday', 'nationality', 'phone', 'email', 'wechat', 'enrolledAt', 'classes', 'joinedAt', 'teacher', 'sales'] as const
const visa = ['status', 'expiresAt'] as const
export const canVisa = (me: StaffPrincipal) => RULES.residenceEnabled && hasPerm(me, 'residence.manage')
export const columns = (include: boolean) => [...basic, ...(include ? visa : []), 'note' as const]
type Field = ReturnType<typeof columns>[number]
export const labels = '学号,姓名,フリガナ或英文名,性别,生日,国籍,电话,邮箱,微信,入学日期,班级,入班日期,担当老师,销售顾问,在留资格,在留期限,备注'

export function migrationTemplate(book: ExcelJS.Workbook, me: StaffPrincipal, lang: Lang) {
  const sheet = book.addWorksheet('migration'), keys = columns(canVisa(me))
  sheet.columns = keys.map(key => ({ header: key, key, width: 22, style: { numFmt: '@' } }))
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  const guide = book.addWorksheet(translate('填写说明', lang))
  guide.columns = [{ width: 24 }, { width: 90 }]
  guide.addRow([translate('示例', lang), translate('请替换第一张表中的示例行。学号、姓名、入学日期必填，最多 500 人。', lang)])
  guide.addRow(['YYYY-MM-DD', '2026-04-01 / 2026/4/1 / R8.4.1'])
  const names = translate(labels, lang).split(',')
  const hint: Partial<Record<Field, string>> = { studentNo: '00123', phone: '09012345678', gender: 'M / F', classes: 'A；B', joinedAt: '— → enrolledAt',
    teacher: translate('工号或唯一姓名', lang), sales: translate('工号（可空）', lang), status: DICTS.residenceStatuses.join(' / ') }
  for (const key of keys) guide.addRow([key, [names[columns(true).indexOf(key)], hint[key]].filter(Boolean).join('   ')])
  guide.getColumn(2).alignment = { wrapText: true, vertical: 'middle' }
  guide.getRow(1).height = 46
  sheet.addRow({ studentNo: '00123', name: '山田 花子', nameAlt: 'ヤマダ ハナコ', gender: 'F', birthday: '2005-09-01', phone: '09012345678', enrolledAt: '2026-04-01', classes: hasPerm(me, 'class.manage') ? 'A；B' : '' })
}

const required: Field[] = ['studentNo', 'name', 'enrolledAt']
const dates = new Set(['birthday', 'enrolledAt', 'joinedAt', 'expiresAt'])
export const nameKey = (s: string) => s.normalize('NFKC').replace(/\s/g, '').toLowerCase()
const headerKey = (s: string) => nameKey(s).replace(/[＊*'’_.-]/g, '')
const aliases = new Map<string, Field>()
const other: Partial<Record<Field, string[]>> = {
  studentNo: ['学籍番号', '学籍号', '学生证号', '学生ID', 'Student number', 'Student No.', '学番'],
  name: ['学生姓名', '学生氏名', '名前', 'Full name', 'Student name'], nameAlt: ['英文名', 'フリガナ', 'ふりがな', 'カナ', '氏名カナ', '氏名（カナ）', 'ローマ字', 'English name'],
  gender: ['Sex'], birthday: ['出生日期', 'DOB', '誕生日'], phone: ['手机号', '手机', '電話', '携帯番号', '携帯電話', 'Phone number', 'Tel'],
  email: ['邮件', 'メール', '電子メール'], enrolledAt: ['入学日', '入学年月日', '入校日', 'Admission date', 'Enrolment date'],
  classes: ['班', '班名', '班级名称', 'クラス名', '所属クラス', 'Class'], joinedAt: ['入班日', '入班年月日', 'クラス開始日', '編入日'],
  teacher: ['担当', '担任', '担当者', '担任教師', '担当教師', '班主任'], sales: ['顾问', '営業担当'],
  expiresAt: ['在留期間満了日', '在留期間（満了日）', '在留期限日', '在留到期日'], note: ['備考欄', '备注信息', 'Remarks'],
}
for (const [i, key] of columns(true).entries()) {
  for (const label of [key, ...languages.map(lang => translate(labels, lang).split(',')[i]), ...other[key] ?? []]) aliases.set(headerKey(label), key)
}

function dateText(value: string) {
  const s = value.normalize('NFKC').replace(/\s/g, '').toUpperCase().replace(/^昭和/, 'S').replace(/^平成/, 'H').replace(/^令和/, 'R')
  const m = /^(?:([SHR])(元|\d{1,2})|(\d{4}))(?:(?:年(\d{1,2})月(\d{1,2})日)|([./-])(\d{1,2})\6(\d{1,2}))$/.exec(s)
  if (!m) return null
  const era = { S: '1926-12-25', H: '1989-01-08', R: '2019-05-01' }
  const start = era[m[1] as keyof typeof era], end = m[1] === 'S' ? era.H : m[1] === 'H' ? era.R : undefined
  const year = m[3] || Number(start.slice(0, 4)) + (m[2] === '元' ? 1 : Number(m[2])) - 1
  const day = `${year}-${(m[4] || m[7]).padStart(2, '0')}-${(m[5] || m[8]).padStart(2, '0')}`
  return z.iso.date().safeParse(day).success && (!start || day >= start) && (!end || day < end) ? day : null
}

// 仅还原定长数字和字面分隔符，其他 Excel 格式不猜测。
function formatted(value: string, format = '') {
  const mask = format.split(';')[0].replace(/\\(.)/g, '$1').replace(/"([^"]*)"/g, '$1')
  if (!/^[0 ()+.-]{2,60}$/.test(mask)) return
  const width = mask.split('0').length - 1
  if (width < value.length) return
  const digits = value.padStart(width, '0')
  let index = 0
  return mask.replace(/0/g, () => digits[index++]).trim()
}

export type Row = { row: number; sources: number[]; data: Record<Field, string>; rawClasses: string[]; issues: string[]; warnings: string[] }
export async function readSheet(buf: Buffer, me: StaffPrincipal) {
  const book = new ExcelJS.Workbook()
  try { await book.xlsx.load(Uint8Array.from(buf).buffer) } catch { throw badRequest('无法读取这个 Excel 文件，请使用 .xlsx 格式') }
  const sheet = book.getWorksheet('migration') ?? book.worksheets[0]
  if (!sheet) throw badRequest('Excel 文件里没有工作表')
  let best = -1, header = 1
  for (let n = 1; n <= Math.min(10, sheet.rowCount); n++) {
    const keys = new Set<Field>()
    sheet.getRow(n).eachCell(cell => {
      const key = aliases.get(headerKey(cell.text))
      if (key) keys.add(key)
    })
    const score = required.filter(k => keys.has(k)).length * 20 + keys.size
    if (score > best) { best = score; header = n }
  }
  const mapping = new Map<Field, number>(), ignored: string[] = [], errors: string[] = []
  const enrollment: number[] = []
  sheet.getRow(header).eachCell((cell, i) => {
    const text = cell.text.trim(), key = aliases.get(headerKey(text))
    if (['学籍状態', '学籍状況', '学籍状态', '在籍状況', '在籍状態', 'enrollmentstatus'].includes(headerKey(text))) enrollment.push(i)
    if (!key) { if (text) ignored.push(text); return }
    if (mapping.has(key)) errors.push('duplicate:' + key)
    mapping.set(key, i)
  })
  if (visa.some(k => mapping.has(k)) && !canVisa(me)) throw forbidden()
  for (const key of required) if (!mapping.has(key)) errors.push('required:' + key)
  const merges = new Map<string, string>()
  for (const range of sheet.model.merges) {
    const [start, end] = range.split(':'), a = sheet.getCell(start), b = sheet.getCell(end)
    if (Number(b.row) < header) continue
    if (Number(a.row) <= header) errors.push('merge:' + range)
    else if (a.col !== b.col) merges.set(start, range)
  }
  const rows: Row[] = [], info = { sheet: sheet.name, header, ignored, errors, rows, defaultVisa: false, leftRows: 0 }
  if (errors.length) return info
  const majority = new Set<Field>()
  for (const [key, i] of mapping) if (dates.has(key)) {
    let total = 0, valid = 0
    sheet.getColumn(i).eachCell(cell => {
      if (Number(cell.row) <= header || !cell.text.trim()) return
      total++
      if (cell.value instanceof Date || (typeof cell.value === 'string' && dateText(cell.value))) valid++
    })
    if (valid * 2 > total) majority.add(key)
  }
  const footer = /^(?:合計|合计|总计|總計|総計|小計|小计|total|備考|备注|備註|注記|notes?)(?=$|[\s:：\d(（])/i
  sheet.eachRow(line => {
    if (line.number <= header) return
    const no = line.getCell(mapping.get('studentNo')!), name = line.getCell(mapping.get('name')!)
    const label = (cell: ExcelJS.Cell) => footer.test(cell.text.normalize('NFKC').trim())
    if (!no.text.trim() && label(name)) return
    if (!no.text.trim() && !name.text.trim()) {
      let summary = false
      line.eachCell(cell => { if (label(cell)) summary = true })
      if (summary) return
    }
    if (label(no) && (!name.text.trim() || name.master === no.master)) return
    if (enrollment.some(i => /^(退学|除籍|修了|卒業|毕业)$/.test(nameKey(line.getCell(i).text)))) { info.leftRows++; return }
    const data = Object.fromEntries(columns(true).map(key => [key, ''])) as Record<Field, string>
    const issues: string[] = [], warnings: string[] = []
    const person = ['studentNo', 'name'].some(k => {
      const cell = line.getCell(mapping.get(k as Field)!)
      return cell.master === cell && !!cell.text.trim()
    })
    for (const i of mapping.values()) {
      const cell = line.getCell(i)
      const range = merges.get(cell.master.address)
      if (range && !issues.includes('merge:' + range)) issues.push('merge:' + range)
    }
    for (const [key, i] of mapping) {
      const cell = line.getCell(i), v = cell.value
      if (cell.isMerged && (merges.has(cell.master.address) || (['classes', 'teacher', 'joinedAt'].includes(key) ? !person : cell.master !== cell))) continue
      let text = ''
      if (dates.has(key) && v instanceof Date && Number.isFinite(+v)) text = v.toISOString().slice(0, 10)
      else if (typeof v === 'string' || typeof v === 'number') text = String(v).trim()
      else if (v && typeof v === 'object' && ('richText' in v || 'hyperlink' in v)) text = cell.text.trim()
      else if (v != null) { issues.push((cell.formula ? 'formula:' : 'cell:') + key); continue }
      if (typeof v === 'number' && ['studentNo', 'phone'].includes(key)) {
        if (!Number.isSafeInteger(v) || v < 0 || text.length > 15) issues.push('cell:' + key)
        else {
          const display = formatted(text, cell.numFmt)
          if (display) text = display
          else warnings.push('numeric:' + key)
        }
      }
      if (dates.has(key) && text) {
        if (typeof v === 'number' && v >= 20000 && v <= 60000 && (majority.has(key) || /[yd]/i.test(cell.numFmt ?? ''))) {
          text = new Date((Math.floor(v) - (book.properties.date1904 ? 24107 : 25569)) * 86400000).toISOString().slice(0, 10)
        }
        const day = dateText(text)
        if (!day) issues.push('date:' + key)
        else text = day
      }
      const max = key === 'note' || key === 'classes' ? 5000 : key === 'studentNo' ? 50 : key === 'nationality' ? 100 : 191
      if (text.length > max || /\x00/.test(text)) issues.push('cell:' + key)
      data[key] = key === 'studentNo' ? cleanStudentNo(text) : text
    }
    if (!issues.length && !Object.values(data).some(Boolean)) return
    for (const key of required) if (!data[key] && !issues.some(s => s.endsWith(':' + key) || s.startsWith('merge:'))) issues.push('required:' + key)
    data.gender = data.gender.normalize('NFKC').toUpperCase().replace(/^男性?$/, 'M').replace(/^女性?$/, 'F')
    if (data.gender && !['M', 'F'].includes(data.gender)) issues.push('gender')
    if (data.email && !z.email().safeParse(data.email).success) issues.push('email')
    if (data.expiresAt && !data.status && !issues.includes('date:expiresAt') && !issues.some(s => s.endsWith(':status'))) {
      data.status = '留学'; info.defaultVisa = true
    }
    if (data.status && !(DICTS.residenceStatuses as readonly string[]).includes(data.status)) issues.push('visa')
    if (!data.joinedAt && data.classes) data.joinedAt = data.enrolledAt
    if (data.joinedAt && data.joinedAt < data.enrolledAt) issues.push('early')
    rows.push({ row: line.number, sources: [line.number], data, rawClasses: data.classes ? [data.classes] : [], issues, warnings })
  })
  const byNo = new Map<string, Row[]>()
  for (const r of rows) {
    const key = studentNoKey(r.data.studentNo) || `\0${r.row}`
    if (!byNo.has(key)) byNo.set(key, [])
    byNo.get(key)!.push(r)
  }
  const combined: Row[] = []
  for (const group of byNo.values()) {
    const first = group[0]
    if (group.length === 1) { combined.push(first); continue }
    const distinct = new Set(group.map(r => r.data.classes))
    if (distinct.size === group.length && !distinct.has('') && group.every(r => !r.issues.length && columns(true).every(k =>
      k === 'classes' || k === 'studentNo' || (k === 'name' ? nameKey(r.data.name) === nameKey(first.data.name) : r.data[k] === first.data[k])))) {
      combined.push({ ...first, sources: group.map(r => r.row), rawClasses: [...distinct], warnings: [...new Set(group.flatMap(r => r.warnings))] })
    } else for (const r of group) {
      r.issues.push('repeat:' + group.map(o => o.row).join(', ')); combined.push(r)
    }
  }
  if (combined.length > 500) throw badRequest('Excel 行数超过导入上限')
  const lengths = combined.map(r => r.data.studentNo.length).filter(Boolean)
  const width = [...new Set(lengths)].find(n => lengths.filter(l => l === n).length > lengths.length / 2)
  for (const r of combined) {
    const { studentNo, name, birthday } = r.data
    if (width && studentNo && studentNo.length === width - 1) {
      r.warnings = r.warnings.filter(w => w !== 'numeric:studentNo')
      r.warnings.push('zero')
    }
    if (birthday && combined.some(o => o.data.birthday === birthday && nameKey(o.data.name) === nameKey(name) && studentNoKey(o.data.studentNo) !== studentNoKey(studentNo))) r.warnings.push('same')
  }
  return { ...info, rows: combined.sort((a, b) => a.row - b.row) }
}
