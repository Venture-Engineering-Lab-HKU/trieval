import type { Judge, JudgeAuthoringMode } from '@/lib/types'
import type { JudgeEditorState } from './judge-editor-contracts'

// Existing normalization/validation arithmetic, moved without changing policy.
export function normalizeTraits(judge: Judge | null | undefined) {
  const traits = judge?.traits || {
    strictness: 3,
    risk_tolerance: 3,
    industry_focus: [],
    experience_level: 3,
  }

  return {
    strictness: String(traits.strictness ?? 3),
    risk_tolerance: String(traits.risk_tolerance ?? 3),
    experience_level: String(traits.experience_level ?? 3),
    industry_focus: Array.isArray(traits.industry_focus) ? traits.industry_focus.join(', ') : '',
    authoring_mode: (traits.authoring_mode === 'prompt' ? 'prompt' : 'form') as JudgeAuthoringMode,
    prompt_override: typeof traits.prompt_override === 'string' ? traits.prompt_override : '',
    form_notes: typeof traits.form_notes === 'string' ? traits.form_notes : '',
  }
}

export function buildEditorState(judge: Judge | null | undefined, nextJudgeId: string): JudgeEditorState {
  const traits = normalizeTraits(judge)

  return {
    judge_id: judge?.judge_id || nextJudgeId,
    name: judge?.name || '',
    role_label: judge?.role_label || '',
    title: judge?.title || '',
    firm: judge?.firm || '',
    expertise: judge?.expertise || '',
    personality: judge?.personality || '',
    investment_strategy: judge?.investment_strategy || '',
    years_in_vc: judge?.years_in_vc ? String(judge.years_in_vc) : '',
    age: judge?.age ? String(judge.age) : '',
    gender: judge?.gender || '',
    education: judge?.education || '',
    comparison_tracks: judge?.comparison_tracks && judge.comparison_tracks.length > 0
      ? judge.comparison_tracks
      : ['Others'],
    strictness: traits.strictness,
    risk_tolerance: traits.risk_tolerance,
    experience_level: traits.experience_level,
    industry_focus: traits.industry_focus,
    status: judge?.status === 'archived' ? 'archived' : 'active',
    is_default_pool: Boolean(judge?.is_default_pool),
    display_order: typeof judge?.display_order === 'number' ? String(judge.display_order) : '',
    persona_type: judge?.persona_type === 'synthetic' || judge?.persona_type === 'imported' || judge?.persona_type === 'legacy'
      ? judge.persona_type
      : 'synthetic',
    authoring_mode: traits.authoring_mode,
    prompt_override: traits.prompt_override,
    form_notes: traits.form_notes,
  }
}

export function getAuthoringMode(judge: Judge): JudgeAuthoringMode {
  return judge.traits?.authoring_mode === 'prompt' ? 'prompt' : 'form'
}

export function parseOptionalNumber(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

export function clampOneToFive(value: string, fallback: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(1, Math.min(5, Math.round(parsed)))
}

export function parseIndustryFocus(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

export function getNextJudgeId(judges: Judge[]): string {
  const maxNumericId = judges.reduce((maxValue, judge) => {
    const match = judge.judge_id.match(/^J(\d+)$/i)
    const numericId = match ? Number(match[1]) : 0
    return Math.max(maxValue, numericId)
  }, 0)

  return `J${maxNumericId + 1}`
}
