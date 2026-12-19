import { z } from 'zod'

export type ScaleStep = { letter: string; min: number; gp?: number; pass?: boolean }

export const scaleSchema = z.array(z.object({
  letter: z.string().trim().min(1, '请填写等级').max(4, '等级最多四个字'),
  min: z.number().min(0).max(100), gp: z.number().nonnegative().optional(), pass: z.boolean().optional(),
})).min(1).max(12).refine(steps => steps.at(-1)?.min === 0 && steps.every((s, i) => !i || s.min < steps[i - 1].min),
  '等级分界线必须从高到低排列，最后一级为 0')

const five = (letters: string[], gp = false): ScaleStep[] => letters.map((letter, i) => ({
  letter, min: [90, 80, 70, 60, 0][i], pass: i < 4, ...(gp && { gp: 4 - i }),
}))
export const DEFAULT_SCALE = five(['A', 'B', 'C', 'D', 'F'])
export const SCALE_PRESETS = {
  standard: DEFAULT_SCALE,
  japanese: five(['秀', '優', '良', '可', '不可'], true),
  sabcf: five(['S', 'A', 'B', 'C', 'F']),
  passFail: [{ letter: '合格', min: 60, pass: true }, { letter: '不合格', min: 0, pass: false }],
} satisfies Record<string, ScaleStep[]>

export function letterFor(pct: number | null, scale?: readonly ScaleStep[] | null): string | null {
  return pct == null ? null : (scale?.length ? scale : DEFAULT_SCALE).find(s => pct >= s.min)?.letter ?? null
}
