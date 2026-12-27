export async function migrationWorkbook(rows: string[][]) {
  const ExcelJS = (await import('exceljs')).default
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Migration')
  sheet.columns = (rows[0].length === 2 ? [26, 32] : [14, 24, 28, 80]).map(width => ({ width, style: { numFmt: '@' } }))
  sheet.addRows(rows)
  sheet.getRow(1).font = { bold: true }
  return book.xlsx.writeBuffer()
}
