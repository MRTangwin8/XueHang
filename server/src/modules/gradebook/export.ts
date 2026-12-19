import ExcelJS from 'exceljs'
import type { grid } from './service'

const labels = { missing: '未交', excused: '免计', ungraded: '未批改', notDue: '未到期', notAssigned: '不适用' }

export async function exportBook(book: Awaited<ReturnType<typeof grid>>) {
  const wb = new ExcelJS.Workbook()
  const sheet = wb.addWorksheet('成绩册', { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] })
  const groups = book.settings.categories.map(c => ({ ...c, items: book.items.filter(i => i.categoryId === c.id) }))
  const header = ['学号', '姓名', ...groups.flatMap(c => [...c.items.flatMap(i => {
    const name = i.name + (i.visible ? '' : '（未公开）')
    return [name, name + ' 满分']
  }), c.name + ' 平均 (%)']), '总分 (%)', '等级']
  if (book.warnings.hidden) header.push('学生可见 (%)', '学生可见等级')
  header.push('调整前 (%)', '手动调整')
  sheet.addRow(header).font = { bold: true }
  for (const row of book.rows) {
    const values: (string | number | null)[] = [row.studentNo, row.name]
    for (const [n, c] of groups.entries()) {
      for (const item of c.items) {
        const cell = row.cells[item.id]
        if (cell.status === 'scored') values.push(cell.score, cell.max)
        else values.push(labels[cell.status], null)
      }
      values.push(row.categories[n].average)
    }
    values.push(row.total, row.letter)
    if (book.warnings.hidden) values.push(row.visibleTotal, row.visibleLetter)
    values.push(row.computed, row.adjusted ? '是' : '')
    sheet.addRow(values)
  }
  sheet.columns.forEach((c, i) => { c.width = Math.min(55, Math.max(15, header[i].length * 2 + 3)) })
  return wb.xlsx.writeBuffer()
}
