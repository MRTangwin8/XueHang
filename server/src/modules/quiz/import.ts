/**
 * 题库 JSON 导入。支持两种格式：
 *
 * 1. 本系统格式：{ "questions": [ { type, stem, options, answer, explanation, subject, level, tags, group? } ] }
 *    或直接是题目数组。options 可以是字符串数组；answer 可以写选项序号（从 1 开始）、选项 id，填空题写可接受答案。
 *    共用材料：题目里写 "group": { "title": "…", "content": "…" }，标题相同的题会归到同一份材料。
 *
 * 2. 「EJU 单词工具」的试卷格式：{ id, exam, level, year, month, sections: [ { part, mondai, type, instruction,
 *    passages?: [{ id, text }], items: [ { no, stem, options, answer(从 1 开始), point, explain, passage? } ] } ] }
 *    也可以是这种试卷的数组。阅读文章导入为共用材料；题目一律导入为单选题。
 */
import { z } from 'zod'
import ExcelJS from 'exceljs'
import { badRequest } from '../../lib/errors'
import { validateZip } from '../../lib/excel'
import { questionInput, type QuestionInput } from './service'

export interface ImportGroup { key: string; title: string; content: string | null; subject: string | null; level: string | null }
export interface ImportRow { q: QuestionInput; groupKey: string | null; where: string }
export interface ImportResult { rows: ImportRow[]; groups: ImportGroup[]; errors: string[]; papers: { title: string; keys: number[] }[] }

const str = (v: unknown) => (v == null ? '' : String(v)).trim()

/** 题型的中文 / 日文写法 → 题型代码（JSON 与 Excel 导入共用） */
const TYPE_ALIAS: Record<string, string> = {
  单选: 'single', 单选题: 'single', 單選: 'single', 多选: 'multi', 多选题: 'multi', 判断: 'judge', 判断题: 'judge', 排序: 'order', 排序题: 'order',
  填空: 'fill', 填空题: 'fill', 主观: 'essay', 主观题: 'essay', 问答: 'essay', 作文: 'essay',
  単一選択: 'single', 複数選択: 'multi', 正誤: 'judge', 並べ替え: 'order', 穴埋め: 'fill', 記述: 'essay',
}

/** answer 可以是序号（1 起）、选项 id、选项原文 → 统一换成选项 id（a, b, c…） */
function toOptionIds(answer: unknown, optionCount: number, optionTexts: string[]): string[] {
  const list = Array.isArray(answer) ? answer : answer == null || answer === '' ? [] : [answer]
  return list.map((v) => {
    if (typeof v === 'number' || /^\d+$/.test(str(v))) {
      const n = Number(v)
      if (n >= 1 && n <= optionCount) return String.fromCharCode(96 + n)
    }
    const s = str(v)
    if (/^[a-z]$/.test(s)) return s
    if (/^[A-Z]$/.test(s)) return s.toLowerCase()
    const at = optionTexts.indexOf(s)
    return at >= 0 ? String.fromCharCode(97 + at) : s
  })
}

function fromNative(list: unknown[], res: ImportResult, base: string) {
  list.forEach((raw, i) => {
    const where = `${base}第 ${i + 1} 题`
    if (!raw || typeof raw !== 'object') return void res.errors.push(`${where}：格式不正确`)
    const r = raw as Record<string, unknown>
    const type = TYPE_ALIAS[str(r.type || 'single')] ?? str(r.type || 'single')
    const opts = Array.isArray(r.options) ? (r.options as unknown[]).map((o) => (o && typeof o === 'object' ? str((o as { text?: unknown }).text) : str(o))) : []
    let answer: string[]
    if (type === 'fill') answer = (Array.isArray(r.answer) ? r.answer : [r.answer]).map(str).filter(Boolean)
    else if (type === 'essay') answer = [str(Array.isArray(r.answer) ? r.answer[0] : r.answer)].filter(Boolean)
    else if (type === 'judge') {
      const v = str(Array.isArray(r.answer) ? r.answer[0] : r.answer).toLowerCase()
      if (['t', 'true', '1', '正确', '对', '○', 'o', '正しい'].includes(v)) answer = ['T']
      else if (['f', 'false', '0', '错误', '错', '×', 'x', '誤り', '間違い'].includes(v)) answer = ['F']
      else return void res.errors.push(`${str(r.source).match(/^Excel 第 \d+ 行$/)?.[0] ?? where}：判断题请选择「正确」或「错误」`)
    } else answer = toOptionIds(r.answer, opts.length, opts)
    let groupKey: string | null = null
    if (r.group && typeof r.group === 'object') {
      const g = r.group as Record<string, unknown>
      const title = str(g.title) || '共用材料'
      groupKey = `native:${title}`
      if (!res.groups.some((x) => x.key === groupKey))
        res.groups.push({ key: groupKey, title, content: str(g.content) || null, subject: str(r.subject) || null, level: str(r.level) || null })
    }
    const parsed = questionInput.safeParse({
      type, stem: r.stem, options: type === 'fill' || type === 'judge' || type === 'essay' ? [] : opts, answer,
      explanation: r.explanation ?? r.explain ?? null, subject: r.subject ?? null, level: r.level ?? null,
      tags: r.tags ?? null, difficulty: r.difficulty ?? 3, source: r.source ?? null,
      ...(typeof r.practice === 'boolean' ? { practiceOpen: r.practice } : {}),
    })
    if (!parsed.success) return void res.errors.push(`${where}：${parsed.error.issues[0]?.message ?? '格式不正确'}`)
    res.rows.push({ q: parsed.data, groupKey, where })
  })
}

const PART_LABEL: Record<string, string> = { vocab: '文字・語彙', grammar: '文法', reading: '読解', listening: '聴解' }
/** 「EJU 单词工具」的题型代码 → JLPT 官方的大题名称 */
const TYPE_LABEL: Record<string, string> = {
  kanji_reading: '漢字読み', orthography: '表記', word_formation: '語形成', context: '文脈規定', paraphrase: '言い換え類義', usage: '用法',
  grammar_form: '文法形式の判断', sentence_order: '文の組み立て', text_grammar: '文章の文法',
  reading_short: '内容理解（短文）', reading_mid: '内容理解（中文）', reading_long: '内容理解（長文）', reading_integrated: '統合理解',
  reading_opinion: '主張理解（長文）', reading_info: '情報検索',
  listening_task: '課題理解', listening_point: 'ポイント理解', listening_summary: '概要理解', listening_response: '即時応答', listening_integrated: '統合理解',
}

function fromEjuPaper(p: Record<string, unknown>, res: ImportResult) {
  const exam = str(p.exam) || 'JLPT'
  const level = str(p.level) || null
  const when = [p.year, p.month].filter(Boolean).join('-')
  const title = [exam, level, when && `${p.year}年${p.month ? `${p.month}月` : ''}`].filter(Boolean).join(' ')
  const keys: number[] = []
  const sections = Array.isArray(p.sections) ? (p.sections as Record<string, unknown>[]) : []
  for (const s of sections) {
    const mondai = s.mondai ?? ''
    const passages = new Map<string, string>()
    for (const ps of Array.isArray(s.passages) ? (s.passages as Record<string, unknown>[]) : []) passages.set(str(ps.id), str(ps.text))
    const items = Array.isArray(s.items) ? (s.items as Record<string, unknown>[]) : []
    for (const it of items) {
      const where = `${title} 問題${mondai} 第${str(it.no)}题`
      const opts = Array.isArray(it.options) ? (it.options as unknown[]).map(str) : []
      let groupKey: string | null = null
      const pid = str(it.passage)
      if (pid && passages.has(pid)) {
        groupKey = `eju:${str(p.id) || title}:${pid}`
        if (!res.groups.some((g) => g.key === groupKey))
          res.groups.push({ key: groupKey, title: `${title} 問題${mondai}（${pid}）`, content: passages.get(pid) || null, subject: exam, level })
      }
      const parsed = questionInput.safeParse({
        type: 'single',
        stem: str(it.stem),
        options: opts,
        answer: toOptionIds(it.answer, opts.length, opts),
        explanation: str(it.explain) || null,
        subject: exam,
        level,
        tags: [PART_LABEL[str(s.part)] ?? str(s.part), TYPE_LABEL[str(s.type)] ?? str(s.type), str(it.point)].filter(Boolean),
        source: where,
      })
      if (!parsed.success) {
        res.errors.push(`${where}：${parsed.error.issues[0]?.message ?? '格式不正确'}`)
        continue
      }
      keys.push(res.rows.length)
      res.rows.push({ q: parsed.data, groupKey, where })
    }
  }
  res.papers.push({ title: title || '导入的试卷', keys })
}

export function parseImport(data: unknown): ImportResult {
  const res: ImportResult = { rows: [], groups: [], errors: [], papers: [] }
  const isEju = (v: unknown) => !!v && typeof v === 'object' && Array.isArray((v as { sections?: unknown }).sections)
  if (Array.isArray(data) && data.length && data.every(isEju)) data.forEach((p) => fromEjuPaper(p as Record<string, unknown>, res))
  else if (isEju(data)) fromEjuPaper(data as Record<string, unknown>, res)
  else if (Array.isArray(data)) fromNative(data, res, '')
  else if (data && typeof data === 'object' && Array.isArray((data as { questions?: unknown }).questions)) fromNative((data as { questions: unknown[] }).questions, res, '')
  else throw badRequest('无法识别的题库格式：需要 { "questions": [...] } 或「EJU 单词工具」的试卷 JSON')
  if (res.rows.length > 3000) throw badRequest('一次最多导入 3000 道题，请分批导入')
  return res
}

export const importBody = z.object({
  data: z.unknown(),
  /** 只检查不写入 */
  dryRun: z.boolean().default(false),
  /** 同时为每份试卷生成一个草稿测验 */
  createPapers: z.boolean().default(false),
})

// ------------------------------------------------------------------
// Excel 导入：模板与解析
// ------------------------------------------------------------------

const COLS = ['题型', '题干', '选项A', '选项B', '选项C', '选项D', '选项E', '选项F', '正确答案', '解析', '科目', '等级', '标签', '难度', '材料标题', '材料正文', '开放自由练习']

/** 下载用的 Excel 模板：第一张表填题目，第二张表是填写说明 */
export async function excelTemplate(): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('题目')
  ws.columns = COLS.map((h) => ({ header: h, key: h, width: h === '题干' || h === '材料正文' ? 40 : h === '解析' ? 30 : 12 }))
  ws.addRows([
    ['单选', '「繁盛」的读音是？', 'はんじょう', 'はんせい', 'ばんじょう', 'はんしょう', '', '', 'A', '「繁盛」读作はんじょう。', 'JLPT', 'N1', '文字・語彙', 3, '', '', '否'],
    ['多选', '下列哪些是い形容词？', '高い', '静か', '美しい', '元気', '', '', 'AC', '「静か」「元気」是な形容词。', 'JLPT', 'N4', '文法', 2, '', '', '是'],
    ['判断', '「伺う」是「行く」的谦让语。', '', '', '', '', '', '', '正确', '', 'JLPT', 'N3', '敬語', 3, '', '', '是'],
    ['排序', '按正确顺序排列：この本を＿＿＿＿＿＿', '読み終わったら', 'この本を', '返してください', 'すぐに', '', '', 'BADC', '', 'JLPT', 'N4', '文法', 3, '', '', '否'],
    ['填空', '「学校」的读音（平假名）：', '', '', '', '', '', '', 'がっこう|ガッコウ', '', 'JLPT', 'N5', '', 1, '', '', '是'],
    ['主观', '请用 100 字左右写一写你来日本的理由。', '', '', '', '', '', '', '（参考答案，可不填）', '', 'EJU日语', 'EJU', '記述', 3, '', '', '否'],
    ['单选', '筆者が不安だったのはなぜか。', '来たばかりだったから', '友達が多かったから', '日本語が上手だったから', '', '', '', 'A', '', 'EJU日语', 'EJU', '読解', 3, '阅读：留学一年', '日本に来て一年になる。最初は不安だったが…', '否'],
  ])
  ws.getRow(1).font = { bold: true }
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  const help = wb.addWorksheet('填写说明')
  help.columns = [{ header: '列', key: 'c', width: 14 }, { header: '说明', key: 'd', width: 90 }]
  help.addRows([
    ['题型', '单选 / 多选 / 判断 / 排序 / 填空 / 主观'],
    ['题干', '可用 <u>文字</u> 加下划线、<b>文字</b> 加粗；单元格内换行即分段'],
    ['选项A–F', '单选、多选、排序题填写；判断、填空、主观题留空'],
    ['正确答案', '单选填字母（A）；多选填多个字母（AC 或 A,C）；排序按正确顺序填字母（BADC）；判断填 正确 / 错误；填空可写多个可接受答案，用 | 分隔；主观题可填参考答案'],
    ['难度', '1–5，可留空（默认 3）'],
    ['材料标题 / 材料正文', '阅读文章等共用材料：材料标题相同的题目会归到同一份材料，正文只需在第一行填写'],
    ['开放自由练习', '是 / 否；开放后学生端「自由练习」可以抽到这道题'],
  ])
  help.getRow(1).font = { bold: true }
  return wb
}

const cell = (v: ExcelJS.CellValue): string => {
  if (v == null) return ''
  if (typeof v === 'object') {
    if ('richText' in v) return v.richText.map((r) => r.text).join('')
    if ('text' in v) return String(v.text)
    if ('result' in v) return String(v.result ?? '')
  }
  return String(v)
}

/** 把 Excel 第一张表转成本系统 JSON 格式（{ questions }），再走同样的校验 */
export async function excelToQuestions(buf: Buffer): Promise<{ questions: Record<string, unknown>[] }> {
  validateZip(buf, 2000) // 只防解压炸弹；带图片、多工作表的文件条目会比较多
  const wb = new ExcelJS.Workbook()
  try {
    await wb.xlsx.load(buf as unknown as ArrayBuffer)
  } catch {
    throw badRequest('无法读取这个 Excel 文件，请使用 .xlsx 格式')
  }
  const ws = wb.worksheets[0]
  if (!ws) throw badRequest('Excel 文件里没有工作表')
  const head = (ws.getRow(1).values as ExcelJS.CellValue[]).map(cell)
  const col = (name: string) => head.indexOf(name)
  if (col('题型') < 0 || col('题干') < 0) throw badRequest('第一行需要「题型」「题干」等列名，请使用模板')
  const groups = new Map<string, string>()
  const questions: Record<string, unknown>[] = []
  ws.eachRow((row, n) => {
    if (n === 1) return
    const v = (name: string) => (col(name) >= 0 ? cell(row.getCell(col(name)).value).trim() : '')
    const stem = v('题干')
    if (!stem) return
    const type = TYPE_ALIAS[v('题型')] ?? (v('题型') || 'single')
    const options = ['A', 'B', 'C', 'D', 'E', 'F'].map((k) => v(`选项${k}`)).filter(Boolean)
    const raw = v('正确答案')
    let answer: string[]
    if (type === 'fill') answer = raw.split(/[|｜]/).map((x) => x.trim()).filter(Boolean)
    else if (type === 'essay' || type === 'judge') answer = raw ? [raw] : []
    else answer = (/[,，、\s]/.test(raw) ? raw.split(/[,，、\s]+/) : raw.split('')).map((x) => x.trim().toUpperCase()).filter(Boolean)
    const gTitle = v('材料标题')
    if (gTitle && v('材料正文') && !groups.has(gTitle)) groups.set(gTitle, v('材料正文'))
    questions.push({
      type, stem, options, answer, explanation: v('解析') || null, subject: v('科目') || null, level: v('等级') || null,
      tags: v('标签') || null, difficulty: Number(v('难度')) || 3, source: `Excel 第 ${n} 行`,
      ...(v('开放自由练习') ? { practice: ['是', 'yes', 'y', '1', 'true', '○', 'はい'].includes(v('开放自由练习').toLowerCase()) } : {}),
      ...(gTitle ? { group: { title: gTitle, content: null } } : {}),
    })
  })
  // 材料正文只写在第一行：补到每题的 group 上（同标题的题归到同一份材料）
  for (const q of questions) {
    const g = q.group as { title: string; content: string | null } | undefined
    if (g) g.content = groups.get(g.title) ?? null
  }
  if (!questions.length) throw badRequest('Excel 里没有读到题目')
  return { questions }
}
