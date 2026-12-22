import type { ProfileJudge } from '@/lib/assistant/runtime/state'

// The house style for a judge Scout writes: the same short form the ready-made
// judges use and the template editor shows (Name, Lens, Background, How they
// judge, Strictness, Risk tolerance). A template's judges are scored on
// questions written when the template is saved, so a judge is a short
// description of a point of view, never a long prompt.

export const JUDGE_STYLE = {
  /** Lens is the judge's angle as a short role, e.g. "Early-Stage Vision Investor". */
  lensMaxCharacters: 60,
  nameMaxCharacters: 40,
  lineMaxCharacters: 400,
  /** "Extra instructions" is optional and short; anything longer is an old-style prompt. */
  extraInstructionsMaxCharacters: 300,
} as const

type JudgeInput = { [Key in keyof ProfileJudge]?: ProfileJudge[Key] | null }

function text(value: unknown) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

function cut(value: string, limit: number) {
  if (value.length <= limit) return value
  const clipped = value.slice(0, limit)
  const sentence = clipped.lastIndexOf('. ')
  return (sentence > limit * 0.5 ? clipped.slice(0, sentence + 1) : clipped.slice(0, clipped.lastIndexOf(' ') > 0 ? clipped.lastIndexOf(' ') : limit)).trim()
}

function oneToFive(value: unknown) {
  const parsed = Math.round(Number(value))
  return String(Number.isFinite(parsed) && parsed >= 1 && parsed <= 5 ? parsed : 3)
}

// "Dr. Mei-Ling Chan, PhD" reads as a real person; the ready-made judges are a
// first name and a lens.
function plainName(value: string, index: number) {
  const name = value.replace(/^(dr|prof|professor|mr|mrs|ms)\.?\s+/i, '').replace(/,.*$/, '').trim()
  return cut(name, JUDGE_STYLE.nameMaxCharacters) || `Judge ${index + 1}`
}

/** One judge in the house style. Missing fields stay empty for the person to fill in. */
export function styleJudge(judge: JudgeInput, index: number): ProfileJudge {
  const lens = cut(text(judge.role_label) || text(judge.title), JUDGE_STYLE.lensMaxCharacters)
  const extra = text(judge.prompt_override)
  return {
    custom_judge_id: text(judge.custom_judge_id) || null,
    source_judge_id: text(judge.source_judge_id) || null,
    name: plainName(text(judge.name), index),
    role_label: lens,
    title: cut(text(judge.title), JUDGE_STYLE.lensMaxCharacters) || lens,
    firm: '',
    expertise: cut(text(judge.expertise), JUDGE_STYLE.lineMaxCharacters),
    years_in_vc: text(judge.years_in_vc),
    investment_strategy: cut(text(judge.investment_strategy), JUDGE_STYLE.lineMaxCharacters),
    personality: cut(text(judge.personality), JUDGE_STYLE.lineMaxCharacters),
    strictness: oneToFive(judge.strictness),
    risk_tolerance: oneToFive(judge.risk_tolerance),
    experience_level: oneToFive(judge.experience_level),
    industry_focus: cut(text(judge.industry_focus), 160),
    authoring_mode: 'form',
    prompt_override: extra.length <= JUDGE_STYLE.extraInstructionsMaxCharacters ? extra : '',
  }
}

/** What is still missing from a judge, in the words the editor uses. */
export function judgeStyleGaps(judge: ProfileJudge): string[] {
  const gaps: string[] = []
  if (!judge.role_label.trim()) gaps.push('lens')
  if (!judge.expertise.trim()) gaps.push('background')
  if (!judge.investment_strategy.trim()) gaps.push('how they judge')
  return gaps
}
