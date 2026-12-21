import type { SupabaseClient } from '@supabase/supabase-js'
import type { EvaluationMetric, Judge } from '@/lib/types'
import { DEFAULT_PITCH_DECK_JUDGE_IDS } from '@/lib/profiles/default-pitch-judges'
import { readTemplateForQuestions } from '@/lib/profiles/evaluation-profiles'
import { loadTemplateJudges } from '../judge-selection'
import { DEFAULT_QUESTION_BANK, readQuestionBank, type QuestionBank } from './bank'
import {
  buildTemplateBank,
  templateCriteriaFrom,
  templateJudgeFrom,
  usesDefaultBank,
  type QuestionCache,
  type QuestionWriter,
  type TemplateSpec,
} from './template-bank'

// How a job gets its question bank. The default panel (default criteria and
// default judges) uses the tested bank. Any other panel, a template's or a
// team's own rubric, records its template spec when the job starts; the worker
// writes the bank from it (template-bank.ts, cached by content) and saves the
// bank on the job, so a retry, an audit or a re-read always uses the same
// questions.

export const QUESTION_SET_KEY = 'question_set'
export const TEMPLATE_SPEC_KEY = 'question_set_spec'

/**
 * A template's purpose as its questions are written from it: purpose, then
 * description, then its rubric's description (often the only place that says
 * what stage the submissions are at, such as ideas with no team or traction).
 */
export function templatePurpose(
  profile: { purpose?: string | null; description?: string | null } | null | undefined,
  rubricDescription?: string | null,
): string {
  const parts = profile ? [profile.purpose, profile.description, rubricDescription] : [rubricDescription]
  const seen = new Set<string>()
  return parts
    .map((part) => (typeof part === 'string' ? part.replace(/\s+/g, ' ').trim() : ''))
    .filter((part) => part && !seen.has(part.toLowerCase()) && seen.add(part.toLowerCase()))
    .join(' ')
}

/** The spec of the panel a job scores with: the rubric's criteria, its judges and the template's purpose. */
export function templateSpecFor(input: {
  metrics: readonly EvaluationMetric[]
  judges: readonly Judge[]
  purpose?: string | null
}): TemplateSpec {
  return {
    purpose: (input.purpose || '').trim(),
    criteria: templateCriteriaFrom(input.metrics),
    judges: input.judges.map(templateJudgeFrom),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function readTemplateSpec(value: unknown): TemplateSpec | null {
  if (!isRecord(value) || !Array.isArray(value.criteria) || !Array.isArray(value.judges)) return null
  return {
    purpose: typeof value.purpose === 'string' ? value.purpose : '',
    criteria: value.criteria as TemplateSpec['criteria'],
    judges: value.judges as TemplateSpec['judges'],
  }
}

/** Template questions DeepSeek wrote before, by content. Needs the service role; without it nothing is cached. */
export function supabaseQuestionCache(db: SupabaseClient | null): QuestionCache {
  if (!db) return { get: async () => null, put: async () => undefined }
  return {
    async get(key) {
      const { data, error } = await db.from('jev_question_cache').select('payload').eq('cache_key', key).maybeSingle()
      if (error) return null
      return (data as { payload?: unknown } | null)?.payload ?? null
    },
    async put(key, kind, payload, model) {
      await db.from('jev_question_cache').upsert({ cache_key: key, kind, payload, model }, { onConflict: 'cache_key', ignoreDuplicates: true })
    },
  }
}

/** The default judges as stored, to recognise unchanged copies of them in templates. */
export async function loadSystemJudges(db: SupabaseClient): Promise<Judge[]> {
  const { data } = await db
    .from('judges')
    .select('judge_id, name, role_label, title, firm, expertise, personality, investment_strategy, traits, current_workload')
    .in('judge_id', [...DEFAULT_PITCH_DECK_JUDGE_IDS])
  return (data || []) as Judge[]
}

/** The bank a template spec scores with: the tested one for the default panel, else written (cached). */
export async function questionBankForSpec(input: {
  db: SupabaseClient | null
  spec: TemplateSpec
  writer?: QuestionWriter
}): Promise<QuestionBank> {
  if (usesDefaultBank(input.spec)) return DEFAULT_QUESTION_BANK
  return buildTemplateBank(input.spec, {
    systemJudges: input.db ? await loadSystemJudges(input.db) : [],
    cache: supabaseQuestionCache(input.db),
    writer: input.writer,
  })
}

/**
 * The bank a job scores with. A bank saved on the job is used as it is; a
 * spec saved at the start is turned into a bank and saved on the job; a job
 * with neither (the default panel, or an older job retried) is scored from
 * its rubric snapshot and judges.
 */
export async function questionBankForJob(input: {
  db: SupabaseClient
  jobId: string
  profileSnapshot: Record<string, unknown> | undefined
  metrics: readonly EvaluationMetric[]
  judges: readonly Judge[]
  purpose?: string | null
  writer?: QuestionWriter
}): Promise<{ bank: QuestionBank; saved: boolean }> {
  const snapshot = input.profileSnapshot ?? {}
  const savedBank = readQuestionBank(snapshot[QUESTION_SET_KEY])
  if (savedBank) return { bank: savedBank, saved: true }
  const spec = readTemplateSpec(snapshot[TEMPLATE_SPEC_KEY]) ??
    templateSpecFor({ metrics: input.metrics, judges: input.judges, purpose: input.purpose })
  const bank = await questionBankForSpec({ db: input.db, spec, writer: input.writer })
  if (bank === DEFAULT_QUESTION_BANK) return { bank, saved: false }
  const { error } = await input.db
    .from('evaluation_jobs')
    .update({ evaluation_profile_snapshot: { ...snapshot, [QUESTION_SET_KEY]: bank } })
    .eq('job_id', input.jobId)
  if (error) throw new Error(`Could not save the template's questions on the job: ${error.message}`)
  return { bank, saved: true }
}

/**
 * Writes a saved template's questions ahead of its first deck, into the cache
 * its jobs read: the criteria's shared questions and each named judge's own.
 * A job then starts with them ready. Nothing is written for the default
 * template, a template on the tested questions, or one without judges.
 */
export async function prepareTemplateQuestions(input: {
  db: SupabaseClient
  ownerUserId: string
  profileId: string
  writer?: QuestionWriter
}): Promise<'written' | 'default' | 'skipped'> {
  const template = await readTemplateForQuestions({ db: input.db, ownerUserId: input.ownerUserId, profileId: input.profileId })
  if (!template || !template.judgeIds.length) return 'skipped'
  const judges = await loadTemplateJudges(input.db, input.ownerUserId, template.judgeIds)
  if (!judges.length) return 'skipped'
  const spec = templateSpecFor({ metrics: template.metrics, judges, purpose: templatePurpose(template.profile, template.rubricDescription) })
  const bank = await questionBankForSpec({ db: input.db, spec, writer: input.writer })
  return bank === DEFAULT_QUESTION_BANK ? 'default' : 'written'
}
