/** 学期内单独核算；累计结果按科目去重，先前及格取得的学分不会因重修失败而消失。 */
export interface GpaRules { includeFailed: boolean; retake: 'latest' | 'best' }
export interface Requirements { totalCredits: number; byCategory: { category: string; minCredits: number }[] }
export interface Result {
  mark?: string | null
  id: number; courseId: number; termId: number | null; status: string; kind: string
  credits: number; gp: number | null; passed: boolean; countsInGpa: boolean
  course: { category: string }; term: { startDate: Date } | null
}

function unique(rows: Result[], retake: GpaRules['retake']) {
  const selected = new Map<number, Result>()
  for (const row of rows) {
    const prev = selected.get(row.courseId)
    if (prev) {
      const rank = retake === 'best' ? (row.gp ?? -1) - (prev.gp ?? -1) : 0
      const recency = (row.term?.startDate.getTime() ?? -Infinity) - (prev.term?.startDate.getTime() ?? -Infinity)
      if ((rank || recency || row.id - prev.id) <= 0) continue
    }
    selected.set(row.courseId, row)
  }
  return [...selected.values()]
}

function average(rows: Result[], rules: GpaRules) {
  const graded = unique(rows.filter(r => r.kind === 'GRADE'), rules.retake)
  let weight = 0, sum = 0
  for (const row of graded) {
    if (!row.countsInGpa || row.gp == null || (!row.passed && !rules.includeFailed)) continue
    weight += row.credits
    sum += row.credits * row.gp
  }
  return weight ? Math.round(sum / weight * 100) / 100 : null
}

export function calculateGpa(rows: Result[], rules: GpaRules, requirements: Requirements | null, inProgress: number) {
  const confirmed = rows.filter(r => !r.mark && r.status === 'CONFIRMED')
  const terms = new Map<number, Result[]>()
  for (const row of confirmed) {
    if (row.termId == null) continue
    if (!terms.has(row.termId)) terms.set(row.termId, [])
    terms.get(row.termId)!.push(row)
  }
  const credits = new Map<string, number>()
  let earned = 0
  for (const row of unique(confirmed.filter(r => r.passed), rules.retake)) {
    const category = row.course.category
    credits.set(category, (credits.get(category) ?? 0) + row.credits)
    earned += row.credits
  }
  const progress = (actual: number, required: number) => ({ earned: actual, required, remaining: Math.max(0, required - actual) })
  const graduation = requirements && {
    ...progress(earned, requirements.totalCredits),
    byCategory: requirements.byCategory.map(({ category, minCredits }) => ({ category, ...progress(credits.get(category) ?? 0, minCredits) })),
  }
  return {
    gpa: average(confirmed, rules), earned, inProgress, graduation,
    byCategory: [...credits].map(([category, credits]) => ({ category, credits })),
    termGpa: Object.fromEntries([...terms].map(([id, grades]) => [id, average(grades, rules)])),
  }
}
