import { createHash } from 'node:crypto'
import { asOne } from '@/lib/evaluation/reports/relations'
import { QUESTION_PANEL_PART_IDS, QUESTION_PANEL_REPORT_VERSION } from '@/lib/evaluation-agent/question-panel/contract'
import type { DeckRow } from './summary-contracts'
import type { GroupCategoryRanking } from './ranking-contracts'

// Only these persisted contracts define category scores on a 1.0–10.0 scale.
// Direct-provider metadata describes other legacy outputs and is not this scale.
// v5, v6, v7 and the Jev question panel use different score math; the contract
// version is part of the model snapshot in every pool signature, so they never
// share a ranking.
const RANKABLE_CONTRACTS = new Set([
  'judge-owned-pitch-report-v5', 'judge-owned-pitch-report-v6', 'judge-owned-pitch-report-v7', QUESTION_PANEL_REPORT_VERSION,
])

/** The Jev question panel scores fixed rubric parts; other contracts score the saved rubric's categories. */
function savedCategory(job: RankingJob, rubricId: string): boolean {
  if (!record(job.rubric_snapshot) || !Array.isArray(job.rubric_snapshot.metrics)) return false
  if (record(job.model_snapshot) && job.model_snapshot.report_contract_version === QUESTION_PANEL_REPORT_VERSION) {
    return QUESTION_PANEL_PART_IDS.includes(rubricId)
  }
  return job.rubric_snapshot.metrics.some(metric => record(metric) && metric.id === rubricId)
}

export type RankingReportRow = {
  report_id: string
  job_id: string
  deck_id: string
  created_at: string
  evaluation_jobs?: RankingJob | RankingJob[] | null
}
type RankingJob = {
  status?: string
  model_snapshot?: unknown
  rubric_snapshot?: unknown
  prompt_snapshot?: unknown
  evaluation_profile_snapshot?: unknown
  evaluation_depth?: unknown
  user_notes?: unknown
}
export type RankingCategoryRow = {
  reviewer_rubric_evaluation_id: string
  report_id: string
  job_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: unknown
  rubric_id: string
  rubric_name: string
  overall_score?: number | null
  error?: string | null
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
// JSONB key order does not change comparison settings. Array order is retained.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (record(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  return JSON.stringify(value) ?? 'null'
}

export function latestRankingReports(reports: RankingReportRow[]): RankingReportRow[] {
  const invalidDates = new Set(reports.filter(report => !Number.isFinite(Date.parse(report.created_at))).map(report => report.deck_id))
  const latest = new Map<string, RankingReportRow>()
  for (const report of [...reports].sort((a, b) =>
    Date.parse(b.created_at) - Date.parse(a.created_at) || b.report_id.localeCompare(a.report_id))) {
    if (!invalidDates.has(report.deck_id) && !latest.has(report.deck_id)) latest.set(report.deck_id, report)
  }
  return [...latest.values()]
}

export function hasRankableContract(report: RankingReportRow): boolean {
  const model = asOne(report.evaluation_jobs)?.model_snapshot
  return record(model) && RANKABLE_CONTRACTS.has(String(model.report_contract_version)) && model.aggregation === 'none'
}

/** Compare saved category opinions only; never read compatibility aggregates. */
export function groupCategoryRankings(
  decks: DeckRow[], reports: RankingReportRow[], categories: RankingCategoryRow[],
): GroupCategoryRanking[] {
  const pdfs = new Map(decks.filter(deck => deck.content_type === 'pdf' && deck.status === 'completed').map(deck => [deck.deck_id, deck]))
  const latest = new Map(latestRankingReports(reports).map(report => [report.report_id, report]))
  const pools = new Map<string, GroupCategoryRanking>()
  const duplicates = new Set<string>()

  for (const row of categories) {
    const report = latest.get(row.report_id)
    const deck = report && pdfs.get(report.deck_id)
    const job = report && asOne(report.evaluation_jobs)
    const judge = row.judge_snapshot
    const model = job?.model_snapshot
    const judgeId = row.custom_judge_id ? `custom:${row.custom_judge_id}` : row.judge_id
    if (!report || !deck || !job || !hasRankableContract(report) || row.job_id !== report.job_id ||
      !['completed', 'partial'].includes(job.status || '') || !Number.isFinite(Date.parse(report.created_at)) ||
      !record(model) || typeof model.reviewer !== 'string' || !model.reviewer.trim() ||
      !savedCategory(job, row.rubric_id) ||
      typeof job.prompt_snapshot !== 'string' || !job.prompt_snapshot.trim() ||
      !record(job.evaluation_profile_snapshot) || !['fast', 'detailed'].includes(String(job.evaluation_depth)) ||
      (job.user_notes != null && typeof job.user_notes !== 'string') ||
      !record(judge) || typeof judge.name !== 'string' || !judge.name.trim() ||
      !judgeId || judge.judge_id !== judgeId || !row.rubric_name?.trim() ||
      row.error || typeof row.overall_score !== 'number' || !Number.isFinite(row.overall_score) ||
      row.overall_score < 1 || row.overall_score > 10 ||
      Number(row.overall_score.toFixed(1)) !== row.overall_score) continue

    // Workload increments as a batch runs. These administrative fields are not
    // inputs to the v5 category scoring contract and must not split every deck.
    const judgeSettings = { ...judge }
    for (const key of ['current_workload', 'status', 'display_order', 'is_default_pool']) delete judgeSettings[key]
    const signature = canonical({
      model: job.model_snapshot, rubric: job.rubric_snapshot, prompt: job.prompt_snapshot,
      profile: job.evaluation_profile_snapshot, depth: job.evaluation_depth, notes: job.user_notes ?? null,
      judge: judgeSettings, judge_id: row.judge_id ?? null, custom_judge_id: row.custom_judge_id ?? null,
      category_id: row.rubric_id, category_name: row.rubric_name,
    })
    const id = createHash('sha256').update(signature).digest('hex')
    let pool = pools.get(id)
    if (!pool) {
      pool = { id, category: row.rubric_name, judge: judge.name, model: model.reviewer, depth: String(job.evaluation_depth), rows: [] }
      pools.set(id, pool)
    }
    const duplicateKey = `${id}:${deck.deck_id}`
    if (pool.rows.some(existing => existing.deck_id === deck.deck_id)) duplicates.add(duplicateKey)
    pool.rows.push({ deck_id: deck.deck_id, team_name: asOne(deck.teams)?.team_name || 'Untitled submission', score: row.overall_score, rank: 0, tied: false })
  }

  for (const pool of pools.values()) {
    pool.rows = pool.rows.filter(row => !duplicates.has(`${pool.id}:${row.deck_id}`))
      .sort((a, b) => b.score - a.score || a.team_name.localeCompare(b.team_name) || a.deck_id.localeCompare(b.deck_id))
    const counts = new Map<number, number>()
    for (const row of pool.rows) counts.set(row.score, (counts.get(row.score) || 0) + 1)
    pool.rows.forEach((row, index) => {
      row.rank = index > 0 && row.score === pool.rows[index - 1].score ? pool.rows[index - 1].rank : index + 1
      row.tied = (counts.get(row.score) || 0) > 1
    })
  }
  return [...pools.values()].filter(pool => pool.rows.length >= 2)
    .sort((a, b) => b.rows.length - a.rows.length || a.category.localeCompare(b.category) || a.judge.localeCompare(b.judge) || a.id.localeCompare(b.id))
}
