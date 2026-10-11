import type { BranchPayload, EvaluationReport } from '@/components/submissions/submission-report-workspace'

export type RubricOption = {
  id: string
  name: string
  purpose: string
}

export type JudgeOption = {
  id: string
  name: string
  role: string
  title: string
  posture: string
}

export type ReviewRow = {
  file: string
  rubric_id: string
  rubric_name: string
  judge_id: string
  judge_name: string
  run_mode?: 'fast' | 'full'
  overall_score?: number
  scores?: Record<string, number | null>
  recommendation?: string
  strengths?: string[]
  concerns?: string[]
  recommendations?: string[]
  overall_visual_grounding?: string
  criterion_reasoning?: Record<string, string>
  slide_references?: Array<{ slide_number?: number | string; reason?: string }>
  judge_specific_take?: string
  repaired_json?: boolean
  error?: string | null
}

export type Summary = {
  valid_count: number
  error_count: number
  mean: number
  median: number | null
  min: number | null
  max: number | null
  stddev: number
  pct_ge_70: number
  pct_ge_80: number
  pct_ge_90: number
  nonzero_bins: number
  max_bin_share: number
  mean_panel_range: number
  differentiated_panel_pct: number
  histogram: Record<string, number>
}

export type LabResult = {
  ok: true
  file_name: string
  model: string
  run_mode: 'fast' | 'full'
  duration_ms: number
  rows: ReviewRow[]
  summary: Summary
  by_rubric: Array<{ name: string } & Summary>
  by_judge: Array<{ name: string } & Summary>
}

export const RUBRICS: RubricOption[] = [
  {
    id: 'investor_readiness',
    name: 'Investor Readiness',
    purpose: 'Opportunity, proof, business model, team, ask',
  },
  {
    id: 'evidence_traction',
    name: 'Evidence & Traction',
    purpose: 'Metrics, customers, pilots, revenue, repeatable validation',
  },
  {
    id: 'narrative_emotion',
    name: 'Narrative & Emotion',
    purpose: 'Pain, customer empathy, story flow, confidence, clarity',
  },
  {
    id: 'risk_execution',
    name: 'Risk & Execution',
    purpose: 'GTM, milestones, feasibility, risk mitigation, defensibility',
  },
  {
    id: 'visual_deck_quality',
    name: 'Visual Deck Quality',
    purpose: 'Slide design, hierarchy, demo quality, visual proof, professionalism',
  },
]

export const JUDGES: JudgeOption[] = [
  {
    id: 'LIVE_EARLY_VISION',
    name: 'Maya',
    role: 'Early-Stage Vision Investor',
    title: 'Seed Investor',
    posture: 'Upside tolerant',
  },
  {
    id: 'LIVE_FINANCIAL_RISK',
    name: 'Daniel',
    role: 'Financial Risk Reviewer',
    title: 'Investment Committee Member',
    posture: 'Commercially strict',
  },
  {
    id: 'LIVE_TECHNICAL_DILIGENCE',
    name: 'Priya',
    role: 'Technical Diligence Partner',
    title: 'Technical Partner',
    posture: 'Feasibility focused',
  },
  {
    id: 'LIVE_DESIGN_STORY',
    name: 'Elena',
    role: 'Design Story Operator',
    title: 'Operating Partner',
    posture: 'Narrative sensitive',
  },
  {
    id: 'LIVE_MARKET_ADOPTION',
    name: 'Marcus',
    role: 'Market Adoption Reviewer',
    title: 'GTM Partner',
    posture: 'Adoption focused',
  },
  {
    id: 'LIVE_PRODUCT_GROWTH',
    name: 'Nora',
    role: 'Product-Led Growth Reviewer',
    title: 'Growth Partner',
    posture: 'PLG focused',
  },
  {
    id: 'LIVE_ENTERPRISE_SALES',
    name: 'Isaac',
    role: 'Enterprise Sales Operator',
    title: 'Revenue Partner',
    posture: 'Sales-cycle strict',
  },
  {
    id: 'LIVE_IMPACT_MISSION',
    name: 'Sofia',
    role: 'Impact & Mission Reviewer',
    title: 'Impact Investor',
    posture: 'Mission sensitive',
  },
  {
    id: 'LIVE_FOUNDER_RESILIENCE',
    name: 'Omar',
    role: 'Founder Resilience Reviewer',
    title: 'Former Founder / Operator',
    posture: 'Execution empathetic',
  },
  {
    id: 'LIVE_DATA_METRICS',
    name: 'Lina',
    role: 'Data & Metrics Reviewer',
    title: 'Analytics Partner',
    posture: 'Quant strict',
  },
]

export const DEFAULT_GEMINI_MODEL = 'gemini-3-flash-preview'

export function formatDuration(ms: number) {
  if (!Number.isFinite(ms)) return '0s'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

export function toneForScore(score: number | undefined) {
  if (typeof score !== 'number') return 'border-border bg-danger-surface text-destructive'
  if (score >= 80) return 'border-border bg-success-surface text-success'
  if (score >= 70) return 'border-border bg-secondary text-secondary-foreground'
  if (score >= 50) return 'border-border bg-warning/20 text-warning-foreground'
  return 'border-border bg-danger-surface text-destructive'
}

export function formatScore(score: number | undefined | null) {
  return typeof score === 'number' ? score.toFixed(1) : 'N/A'
}

export function averageScore(rows: ReviewRow[]) {
  const valid = rows.filter((row) => typeof row.overall_score === 'number')
  if (!valid.length) return null
  return valid.reduce((sum, row) => sum + (row.overall_score || 0), 0) / valid.length
}

export function sentenceFrom(value: string | undefined | null) {
  return value?.trim().replace(/\s+/g, ' ') || ''
}

export function summarizeJudgeStrengths(rows: ReviewRow[]) {
  const strongest = [...rows]
    .filter((row) => !row.error && typeof row.overall_score === 'number')
    .sort((left, right) => (right.overall_score || 0) - (left.overall_score || 0))
    .slice(0, 2)

  if (!strongest.length) return 'No successful rubric reviews were returned for this judge.'

  return strongest
    .map((row) => {
      const note = sentenceFrom(row.strengths?.[0] || row.overall_visual_grounding || row.judge_specific_take)
      return `${row.rubric_name}: ${note || `score ${formatScore(row.overall_score)}`}`
    })
    .join(' ')
}

export function summarizeJudgeConcerns(rows: ReviewRow[]) {
  const errors = rows.filter((row) => row.error)
  if (errors.length) {
    return errors.map((row) => `${row.rubric_name}: ${row.error}`).join(' ')
  }

  const weakest = [...rows]
    .filter((row) => typeof row.overall_score === 'number')
    .sort((left, right) => (left.overall_score || 0) - (right.overall_score || 0))
    .slice(0, 2)

  return weakest
    .map((row) => {
      const note = sentenceFrom(row.concerns?.[0] || row.judge_specific_take || row.overall_visual_grounding)
      return `${row.rubric_name}: ${note || `score ${formatScore(row.overall_score)}`}`
    })
    .join(' ') || 'No concerns were returned.'
}

export function summarizeJudgeRecommendations(rows: ReviewRow[]) {
  const recommendations = rows
    .filter((row) => !row.error)
    .map((row) => `${row.rubric_name}: ${row.recommendations?.[0] || row.recommendation || 'borderline'}`)
    .join('. ')

  return recommendations || 'Run returned no actionable recommendation for this judge.'
}

export function buildProductionPreviewBranch(result: LabResult): BranchPayload {
  const judgeGroups = new Map<string, ReviewRow[]>()
  for (const row of result.rows) {
    if (!judgeGroups.has(row.judge_id)) judgeGroups.set(row.judge_id, [])
    judgeGroups.get(row.judge_id)?.push(row)
  }

  const reports: EvaluationReport[] = [...judgeGroups.entries()].map(([judgeId, rows]) => {
    const orderedRows = [...rows].sort((left, right) =>
      RUBRICS.findIndex((rubric) => rubric.id === left.rubric_id) - RUBRICS.findIndex((rubric) => rubric.id === right.rubric_id)
    )
    const validRows = orderedRows.filter((row) => !row.error && typeof row.overall_score === 'number')
    const average = validRows.length
      ? validRows.reduce((sum, row) => sum + (row.overall_score || 0), 0) / validRows.length
      : 0
    const meta = judgeMeta(judgeId)
    const judgeName = orderedRows[0]?.judge_name || (meta ? judgeDisplayName(meta) : judgeId)
    const metricWeight = orderedRows.length ? Number((100 / orderedRows.length).toFixed(1)) : 100

    return {
      evaluation_id: `gemini-production-preview-${judgeId}`,
      overall_score: Number(average.toFixed(1)),
      pass_fail: average >= 70,
      recommend_vote: average >= 70 ? 'Y' : 'N',
      feedback_pros: summarizeJudgeStrengths(orderedRows),
      feedback_cons: summarizeJudgeConcerns(orderedRows),
      feedback_recommendations: summarizeJudgeRecommendations(orderedRows),
      created_at: new Date().toISOString(),
      criterion_scores: Object.fromEntries(
        orderedRows
          .filter((row) => typeof row.overall_score === 'number')
          .map((row) => [row.rubric_id, row.overall_score as number])
      ),
      metrics_config: orderedRows.map((row, index) => ({
        id: row.rubric_id,
        name: row.rubric_name,
        description: `Gemini direct PDF score for ${row.rubric_name}`,
        weight: metricWeight,
        order: index + 1,
        min_score: 0,
        max_score: 100,
        score_step: 0.1,
      })),
      assignment_type: 'ai',
      panel_name: 'Gemini direct PDF panel',
      judge_name: judgeName,
      visual_evidence: orderedRows.map((row) => ({
        rubric_id: row.rubric_id,
        rubric_name: row.rubric_name,
        score: row.overall_score ?? null,
        recommendation: row.recommendation || null,
        visual_grounding: row.overall_visual_grounding || null,
        judge_specific_take: row.judge_specific_take || null,
        criterion_scores: row.scores || null,
        criterion_reasoning: row.criterion_reasoning || (
          row.strengths?.length || row.concerns?.length || row.recommendations?.length
            ? {
              strength: row.strengths?.[0] || '',
              concern: row.concerns?.[0] || '',
              recommendation: row.recommendations?.[0] || '',
            }
            : null
        ),
        slide_references: row.slide_references || null,
      })),
    }
  })

  const latestReport = reports.length
    ? [...reports].sort((left, right) => right.overall_score - left.overall_score)[0]
    : null

  return {
    branch_id: 'gemini-production-preview',
    branch_name: result.file_name,
    branch_order: 1,
    status: result.summary.valid_count > 0 ? 'completed' : 'failed',
    file_url: null,
    content_type: 'pdf',
    requested_evaluation_mode: 'ai',
    created_at: new Date().toISOString(),
    latest_report: latestReport,
    reports,
  }
}

export function judgeMeta(judgeId: string) {
  return JUDGES.find((judge) => judge.id === judgeId)
}

export function judgeDisplayName(judge: JudgeOption) {
  return `${judge.name} (${judge.role})`
}
