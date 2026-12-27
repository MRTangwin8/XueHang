export function reviewedAlert<T extends { id: number }>(current: T | undefined, rows: T[]) {
  return rows.find(row => row.id === current?.id)
}
