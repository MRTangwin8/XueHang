export function filingDate(row: { dueOn: string; student: { campus: { timezone: string } } }, now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: row.student.campus.timezone }).format(now)
  return { today, days: (Date.parse(row.dueOn) - Date.parse(today)) / 86400000 }
}
