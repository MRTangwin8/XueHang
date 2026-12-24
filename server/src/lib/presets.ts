/**
 * 行业模板导入：一键写入考试类型、成绩模板、档案字段、下拉选项与教授课程。
 * 安装向导与「系统设置 → 行业模板」共用。
 *
 * 导入规则（不破坏历史数据）：
 *   - 考试类型 / 成绩模板 / 档案字段：替换为模板内容；已有学员成绩的考试类型沿用原设置，模板里没有的设为「隐藏」
 *   - 下拉选项：模板选项排在前面并显示；原有但模板里没有的选项保留为「隐藏」（历史数据仍可显示）
 *   - 教授课程：只新增模板中缺少的课程，不删除、不停用已有课程
 */
import { DICTS, type EditableDictKey } from '../dict'
import type { Tx } from './prisma'
import { prisma } from './prisma'
import { badRequest } from './errors'
import { EDU, eduSchema, examCodesInUse, writeEdu, type EduConfig } from './educonfig'
import { applyDictConfig, dictSchema, readDictConfig } from './rules'
import { PRESET_PARTS, exam, findPreset, type PresetPart } from './presets-data'

export * from './presets-data'

/** 写入教授课程（只新增） */
export async function addPresetSubjects(tx: Tx | typeof prisma, subjects: Record<string, string[]>) {
  const max = await tx.teachingSubject.aggregate({ _max: { sort: true } })
  let sort = (max._max.sort ?? 0) + 1
  let added = 0
  for (const [category, names] of Object.entries(subjects))
    for (const name of names) {
      const exists = await tx.teachingSubject.findUnique({ where: { name } })
      if (exists) continue
      await tx.teachingSubject.create({ data: { name, category, sort: sort++ } })
      added++
    }
  return added
}

/** 导入行业模板 */
export async function applyPreset(id: string, parts: readonly PresetPart[] = PRESET_PARTS) {
  const p = findPreset(id)
  if (!p) throw badRequest('行业模板不存在')
  const result = { examTypes: 0, gradeTemplates: 0, dicts: 0, subjects: 0 }

  const next: EduConfig | null = parts.some((k) => k === 'exams' || k === 'grades' || k === 'profile') ? structuredClone(EDU) : null
  if (next) {
    next.preset = p.id
    if (parts.includes('exams')) {
      const used = await examCodesInUse()
      const types = structuredClone(p.edu.examTypes)
      // 已有学员成绩的类型沿用现在的设置：换成模板的回数、科目或等级会让旧成绩丢失、档案无法保存。模板里没有的设为隐藏
      for (const c of used) {
        const old = EDU.examTypes.find((t) => t.code === c) ?? exam({ code: c, name: c })
        const i = types.findIndex((t) => t.code.toUpperCase() === c.toUpperCase())
        if (i < 0) types.push({ ...old, hidden: true })
        else types[i] = { ...old, hidden: types[i].hidden }
      }
      next.examTypes = types
      result.examTypes = types.length
    }
    if (parts.includes('grades')) {
      next.gradeTemplates = structuredClone(p.edu.gradeTemplates)
      result.gradeTemplates = next.gradeTemplates.length
    }
    if (parts.includes('profile')) next.profileFields = structuredClone(p.edu.profileFields)
    const parsed = eduSchema.safeParse(next)
    if (!parsed.success) throw badRequest('合并历史考试后教学配置不符合要求', parsed.error.issues)
  }

  const all = parts.includes('dicts') ? await readDictConfig() : null
  if (all) {
    for (const [k, values] of Object.entries(p.dicts) as [EditableDictKey, string[]][]) {
      const current = [...(DICTS[k] as readonly string[])]
      const extra = current.filter((v) => !values.includes(v))
      all[k] = { values: [...values, ...extra], hidden: extra }
      if (!dictSchema.safeParse(all[k]).success) throw badRequest(`合并历史选项后下拉选项不符合要求：${k}`)
      result.dicts++
    }
  }

  if (next) await writeEdu(next)
  if (all) await applyDictConfig(all)
  if (parts.includes('subjects')) result.subjects = await addPresetSubjects(prisma, p.subjects)
  return result
}
