import type { SupabaseClient } from '@supabase/supabase-js'
import { SYSTEM_EVALUATION_PROFILE_ID } from './evaluation-profiles'
import { SYSTEM_PROMPT_ID, SYSTEM_RUBRIC_ID } from './user-evaluation-config'

export class ManualProfileWriteError extends Error {
  constructor(message: string, readonly status = 500) { super(message) }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown, fallback = '') => typeof value === 'string' ? value.trim() : fallback
const strings = (value: unknown): string[] => Array.isArray(value)
  ? value.filter((item): item is string => typeof item === 'string' && !!item.trim()) : []

function id(value: unknown, label: string, virtual?: string): string | null {
  if (value == null || value === '' || value === virtual) return null
  if (typeof value !== 'string' || !UUID.test(value)) throw new ManualProfileWriteError(`${label} is invalid`, 400)
  return value.toLowerCase()
}

function oneToFive(value: unknown) {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? Math.min(5, Math.max(1, Math.round(number))) : 3
}

function judgeRow(judge: Record<string, unknown>, index: number) {
  const number = typeof judge.years_in_vc === 'number' ? judge.years_in_vc : Number(judge.years_in_vc)
  const authoringMode = judge.authoring_mode === 'prompt' ? 'prompt' : 'form'
  const promptOverride = text(judge.prompt_override) || null
  const focus = judge.industry_focus ?? judge.expertise
  const industryFocus = (Array.isArray(focus) ? focus : typeof focus === 'string' ? focus.split(',') : [])
    .map(item => text(item)).filter(Boolean)
  return {
    custom_judge_id: id(judge.custom_judge_id, `Judge ${index + 1} id`),
    source_judge_id: typeof judge.source_judge_id === 'string' && /^J10[1-9]$|^J110$/.test(judge.source_judge_id) ? judge.source_judge_id : null,
    name: text(judge.name),
    role_label: text(judge.role_label) || null,
    title: text(judge.title) || null,
    firm: text(judge.firm) || null,
    expertise: text(judge.expertise) || null,
    personality: text(judge.personality) || null,
    investment_strategy: text(judge.investment_strategy) || null,
    years_in_vc: Number.isInteger(number) && number >= 0 && number <= 2147483647 ? number : null,
    traits: {
      strictness: oneToFive(judge.strictness),
      risk_tolerance: oneToFive(judge.risk_tolerance),
      experience_level: oneToFive(judge.experience_level),
      industry_focus: industryFocus.length ? industryFocus : ['General'],
      authoring_mode: authoringMode,
      training_examples: [],
      ...(promptOverride ? { prompt_override: promptOverride } : {}),
    },
    authoring_mode: authoringMode,
    prompt_override: promptOverride,
    display_order: index + 1,
  }
}

type SaveCommand = {
  action: 'save'
  profile_id: string | null
  rubric_version_id: string | null
  prompt_version_id: string | null
  profile: Record<string, unknown>
  rubric: Record<string, unknown> | null
  prompt: Record<string, unknown> | null
  judges: ReturnType<typeof judgeRow>[]
}
export type ManualProfileCommand = SaveCommand | { action: 'archive' | 'delete'; profile_id: string }

/** Normalize the existing editor payload. Ownership is derived in SQL from the
 * caller's verified JWT, never an owner id supplied in this command. */
export function manualProfileCommand(body: Record<string, unknown>): ManualProfileCommand {
  const profileId = id(body.profile_id, 'Profile id', SYSTEM_EVALUATION_PROFILE_ID)
  if (body.action === 'archive' || body.action === 'delete') {
    if (!profileId) throw new ManualProfileWriteError('Profile id is required', 400)
    return { action: body.action, profile_id: profileId }
  }

  const rubric = object(body.rubric) ? body.rubric : null
  const prompt = object(body.prompt) ? body.prompt : null
  const judges = Array.isArray(body.judge_group)
    ? body.judge_group.filter(object).map(judgeRow) : []
  const judgeIds = judges.map(judge => judge.custom_judge_id).filter(Boolean)
  if (new Set(judgeIds).size !== judgeIds.length) throw new ManualProfileWriteError('Judge ids must be unique', 400)
  const rubricId = id(rubric?.id ?? body.rubric_version_id, 'Rubric id', SYSTEM_RUBRIC_ID)
  const promptId = id(prompt?.id ?? body.prompt_version_id, 'Prompt id', SYSTEM_PROMPT_ID)
  return {
    action: 'save', profile_id: profileId, rubric_version_id: rubricId, prompt_version_id: promptId,
    profile: {
      name: text(body.name) || (body.action === 'duplicate-system' ? 'Venture Pitch Review copy' : 'Untitled profile'),
      description: text(body.description) || null,
      purpose: typeof body.purpose === 'string' ? text(body.purpose) || null : body.action === 'duplicate-system' ? 'Evaluate startup pitch decks.' : null,
      judge_selection: judges.length ? judges.length > 3 ? 'random' : 'manual' : body.judge_selection === 'manual' ? 'manual' : 'random',
      default_system_judge_ids: judges.length ? [] : strings(body.default_system_judge_ids),
      default_custom_judge_ids: judges.length ? [] : strings(body.default_custom_judge_ids)
        .map(value => id(value.replace(/^custom:/, ''), 'Custom judge id')),
      is_default: Boolean(body.is_default),
      source_profile_id: id(body.source_profile_id, 'Source profile id', SYSTEM_EVALUATION_PROFILE_ID),
    },
    rubric: rubric ? {
      name: text(rubric.name, `${text(body.name, 'Evaluation profile')} rubric`),
      description: text(rubric.description) || null,
      metrics: rubric.metrics,
      rejection_reasons: strings(rubric.rejection_reasons),
    } : null,
    prompt: prompt ? {
      name: text(prompt.name, `${text(body.name, 'Evaluation profile')} instructions`),
      description: text(prompt.description) || null,
      prompt_template: typeof prompt.prompt_template === 'string' ? prompt.prompt_template : '',
      visual_prompt_template: typeof prompt.visual_prompt_template === 'string' ? prompt.visual_prompt_template || null : null,
      guidance_prompt: typeof prompt.guidance_prompt === 'string' ? prompt.guidance_prompt : '',
    } : null,
    judges,
  }
}

/** One RPC = one PostgreSQL transaction. Never fall back to the old multi-write
 * path if the deployment is missing the migration or the transaction fails. */
export async function writeManualProfile(db: SupabaseClient, ownerUserId: string, command: ManualProfileCommand) {
  let result
  try { result = await db.rpc('write_manual_evaluation_profile', { p_command: command }) } catch {
    throw new ManualProfileWriteError('Save acknowledgement unavailable. Reload profiles before retrying.', 503)
  }
  const { data, error } = result
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') throw new ManualProfileWriteError('Manual profile saves are not configured. Apply database migration 50.', 503)
    if (error.code === '42501') throw new ManualProfileWriteError('You cannot change this profile configuration', 403)
    if (error.code === 'P0002') throw new ManualProfileWriteError('Profile configuration not found or not owned by this account', 404)
    if (error.code === '22023' || error.code === '22P02' || error.code === '23514') throw new ManualProfileWriteError('Profile configuration is invalid; no changes were saved', 400)
    if (error.code === '23503') throw new ManualProfileWriteError('This configuration is still referenced or a selected reference is unavailable; no changes were saved', 409)
    if (error.code === '23505') throw new ManualProfileWriteError('A concurrent configuration change conflicted; reload before retrying', 409)
    if (error.code === '55P03' || error.code === '57014') throw new ManualProfileWriteError('Profile configuration is busy; no changes were saved. Retry shortly.', 503)
    if (error.code === 'P0001') throw new ManualProfileWriteError('Unable to save profile configuration; no changes were saved')
    throw new ManualProfileWriteError('Save acknowledgement unavailable. Reload profiles before retrying.', 503)
  }
  if (command.action === 'save') {
    const profile = object(data) && object(data.profile) ? data.profile : null
    if (!profile || typeof profile.profile_id !== 'string' || !UUID.test(profile.profile_id) ||
        profile.owner_user_id !== ownerUserId || (command.profile_id && profile.profile_id !== command.profile_id)) {
      throw new ManualProfileWriteError('Save acknowledgement unavailable. Reload profiles before retrying.', 503)
    }
    return { profile }
  }
  if (!object(data) || data.ok !== true) throw new ManualProfileWriteError('Change acknowledgement unavailable. Reload profiles before retrying.', 503)
  return { ok: true }
}
