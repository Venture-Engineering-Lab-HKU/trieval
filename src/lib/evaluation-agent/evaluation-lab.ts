import fs from 'fs/promises'
import path from 'path'
import { getDefaultSettings, type EffectiveEvaluationSettings } from '@/lib/settings-manager'
import type { EvaluationMetric, Judge, LLMProvider } from '@/lib/types'
import { DEFAULT_LLM_PROVIDER, isKnownLLMProvider } from '@/lib/llm-providers'
import { UNTRUSTED_CONTENT_WARNING } from './constants'
import { runReviewerPanel } from './reviewer-panel'
import type { ReviewerEvaluationResult, SanitizedEvidencePackage } from './types'

type LabRunInput = {
  paths?: string[]
  directory?: string
  provider?: string
  judgeCount?: number
  runsPerFile?: number
  maxFiles?: number
  maxTextChars?: number
}

type ScoreStats = {
  mean: number
  min: number
  max: number
  range: number
  stdDev: number
  uniqueRounded: number
  compressed: boolean
}

type LabReviewerSummary = {
  judge_id: string
  judge_name: string
  overall_score: number
  score_range: number
  compressed_scores: boolean
  criterion_scores: Record<string, number>
  criterion_reasoning: Record<string, string>
  comments: string
  pros: string[]
  cons: string[]
  recommendations: string[]
}

type LabFileRun = {
  run_index: number
  judges: string[]
  reviewers: LabReviewerSummary[]
  overall_stats: ScoreStats
  criterion_stats: Record<string, ScoreStats>
  flags: string[]
}

type LabFileResult = {
  path: string
  name: string
  text_chars: number
  runs: LabFileRun[]
}

type LabResult = {
  provider: LLMProvider
  judge_count: number
  runs_per_file: number
  files: LabFileResult[]
  cross_file_flags: string[]
}

const PROJECT_ROOT = process.cwd()
const WORKSPACE_ROOT = path.resolve(PROJECT_ROOT, '..')
const DEFAULT_PDF_DIR = path.resolve(WORKSPACE_ROOT, 'pitch_deck_pdf_evaluation_workspace', 'downloads')
const ALLOWED_ROOTS = [
  PROJECT_ROOT,
  DEFAULT_PDF_DIR,
  path.resolve(WORKSPACE_ROOT, 'env'),
]

const LAB_JUDGES: Judge[] = [
  {
    judge_id: 'LAB_STRICT_GROWTH',
    name: 'Strict Growth Partner',
    title: 'Managing Partner',
    firm: 'Growth Discipline Ventures',
    expertise: 'B2B SaaS, market expansion, GTM, revenue quality',
    personality: 'Conservative, analytical, data-driven',
    investment_strategy: 'Series A growth investing with a high bar for business development evidence',
    years_in_vc: 16,
    strictness_sd: 0.18,
    variability_sd_multiplier: 0.8,
    current_workload: 0,
    traits: {
      strictness: 5,
      risk_tolerance: 2,
      industry_focus: ['B2B SaaS', 'Enterprise', 'GTM'],
      experience_level: 5,
    },
  },
  {
    judge_id: 'LAB_EARLY_VISION',
    name: 'Early-Stage Vision Investor',
    title: 'Seed Investor',
    firm: 'Frontier Seed Fund',
    expertise: 'AI, consumer, early-stage products, founder insight',
    personality: 'Visionary, creative, aggressive',
    investment_strategy: 'Pre-seed and seed bets where differentiated insight can outweigh incomplete traction',
    years_in_vc: 7,
    strictness_sd: -0.08,
    variability_sd_multiplier: 1.25,
    current_workload: 0,
    traits: {
      strictness: 2,
      risk_tolerance: 5,
      industry_focus: ['AI', 'Consumer', 'Product'],
      experience_level: 3,
    },
  },
  {
    judge_id: 'LAB_TECHNICAL_DILIGENCE',
    name: 'Technical Diligence Partner',
    title: 'Technical Partner',
    firm: 'Deep Systems Capital',
    expertise: 'AI, infrastructure, R&D, technical defensibility',
    personality: 'Technical, scientific, methodical',
    investment_strategy: 'Invests when product claims are technically plausible and defensible',
    years_in_vc: 12,
    strictness_sd: 0.1,
    variability_sd_multiplier: 1.05,
    current_workload: 0,
    traits: {
      strictness: 4,
      risk_tolerance: 3,
      industry_focus: ['AI', 'R&D', 'Deep Tech'],
      experience_level: 5,
    },
  },
  {
    judge_id: 'LAB_DESIGN_STORY',
    name: 'Design Story Operator',
    title: 'Operating Partner',
    firm: 'Narrative Operators',
    expertise: 'Pitch clarity, customer storytelling, design quality, user experience',
    personality: 'Creative, operator-minded, direct',
    investment_strategy: 'Looks for clear customer pain, sharp narrative, and credible execution sequence',
    years_in_vc: 9,
    design_sensitivity_persd: 0.22,
    variability_sd_multiplier: 1.15,
    current_workload: 0,
    traits: {
      strictness: 3,
      risk_tolerance: 4,
      industry_focus: ['Design', 'Consumer', 'UX'],
      experience_level: 4,
    },
  },
  {
    judge_id: 'LAB_FINANCIAL_RISK',
    name: 'Financial Risk Reviewer',
    title: 'Investment Committee Member',
    firm: 'Risk Ledger Capital',
    expertise: 'Financial model quality, business model, pricing, unit economics',
    personality: 'Risk-averse, methodical, conservative',
    investment_strategy: 'Rejects unclear monetization and unsupported market claims',
    years_in_vc: 18,
    strictness_sd: 0.22,
    variability_sd_multiplier: 0.75,
    current_workload: 0,
    traits: {
      strictness: 5,
      risk_tolerance: 1,
      industry_focus: ['Fintech', 'Business Model', 'Pricing'],
      experience_level: 5,
    },
  },
  {
    judge_id: 'LAB_FOUNDER_OPERATOR',
    name: 'Founder Operator Judge',
    title: 'Venture Partner',
    firm: 'Builder Angels',
    expertise: 'Founder-market fit, team competency, execution milestones',
    personality: 'Operator, practical, balanced',
    founder_exp: true,
    investment_strategy: 'Backs teams with credible execution plans even when the deck is imperfect',
    years_in_vc: 10,
    variability_sd_multiplier: 1,
    current_workload: 0,
    traits: {
      strictness: 3,
      risk_tolerance: 4,
      industry_focus: ['Team', 'Operations', 'Execution'],
      experience_level: 4,
    },
  },
]

function round(value: number, digits = 2): number {
  return Number(value.toFixed(digits))
}

function stdDev(values: number[]): number {
  if (values.length <= 1) return 0
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
  return Math.sqrt(variance)
}

function scoreCompressionThreshold(metrics: EvaluationMetric[]): number {
  const maxScore = Math.max(...metrics.map((metric) => metric.max_score ?? 10), 10)
  return maxScore >= 10 ? 1.5 : 0.9
}

function stats(values: number[], metrics: EvaluationMetric[]): ScoreStats {
  if (values.length === 0) {
    return {
      mean: 0,
      min: 0,
      max: 0,
      range: 0,
      stdDev: 0,
      uniqueRounded: 0,
      compressed: true,
    }
  }

  const min = Math.min(...values)
  const max = Math.max(...values)
  const threshold = scoreCompressionThreshold(metrics)
  return {
    mean: round(values.reduce((sum, value) => sum + value, 0) / values.length),
    min: round(min),
    max: round(max),
    range: round(max - min),
    stdDev: round(stdDev(values)),
    uniqueRounded: new Set(values.map((value) => Math.round(value))).size,
    compressed: max - min <= threshold,
  }
}

function normalizeProvider(value: string | undefined): LLMProvider {
  if (value && isKnownLLMProvider(value)) return value
  return process.env.EVALUATION_AGENT_REVIEWER_PROVIDER && isKnownLLMProvider(process.env.EVALUATION_AGENT_REVIEWER_PROVIDER)
    ? process.env.EVALUATION_AGENT_REVIEWER_PROVIDER
    : DEFAULT_LLM_PROVIDER
}

function isAllowedPath(value: string): boolean {
  const resolved = path.resolve(PROJECT_ROOT, value)
  return ALLOWED_ROOTS.some((root) => resolved === root || resolved.startsWith(`${root}${path.sep}`))
}

async function listPdfPaths(input: LabRunInput): Promise<string[]> {
  const explicitPaths = (input.paths || []).filter(Boolean)
  if (explicitPaths.length > 0) {
    return explicitPaths
      .map((item) => path.resolve(PROJECT_ROOT, item))
      .filter((item) => item.toLowerCase().endsWith('.pdf') && isAllowedPath(item))
      .slice(0, input.maxFiles || explicitPaths.length)
  }

  const directory = path.resolve(PROJECT_ROOT, input.directory || DEFAULT_PDF_DIR)
  if (!isAllowedPath(directory)) {
    throw new Error(`Directory is outside the allowed evaluation lab roots: ${directory}`)
  }

  const files = await fs.readdir(directory)
  return files
    .filter((file) => file.toLowerCase().endsWith('.pdf'))
    .sort((left, right) => left.localeCompare(right))
    .map((file) => path.join(directory, file))
    .slice(0, input.maxFiles || files.length)
}

async function extractPdfText(filePath: string, maxTextChars: number): Promise<string> {
  const pdfParse = (await import('pdf-parse-fork')).default
  const bytes = await fs.readFile(filePath)
  const pdfData = await pdfParse(new Uint8Array(bytes))
  return String(pdfData?.text || '').trim().slice(0, maxTextChars)
}

function buildEvidencePackage(deckText: string): SanitizedEvidencePackage {
  const text = `${UNTRUSTED_CONTENT_WARNING}

Pitch deck evidence:
${deckText}`

  return {
    text,
    deckEvidence: {
      startup_name: 'Evaluation lab PDF',
      summary: deckText.slice(0, 800),
      problem: 'See raw extracted PDF evidence.',
      solution: 'See raw extracted PDF evidence.',
      market: 'See raw extracted PDF evidence.',
      business_model: 'See raw extracted PDF evidence.',
      traction: 'See raw extracted PDF evidence.',
      team: 'See raw extracted PDF evidence.',
      financials: 'See raw extracted PDF evidence.',
      ask: 'See raw extracted PDF evidence.',
      visual_quality: 'Native PDF text extraction does not preserve full visual layout.',
      chart_quality: 'Assess only chart/table evidence that survives text extraction.',
      strengths: [],
      risks: [],
      missing_information: [],
    },
    researchEvidence: null,
    userNotes: null,
    promptInjectionFindings: [],
  }
}

function selectJudges(runIndex: number, judgeCount: number): Judge[] {
  return Array.from({ length: judgeCount }, (_, index) => {
    const judge = LAB_JUDGES[(runIndex * judgeCount + index) % LAB_JUDGES.length]
    return { ...judge, traits: { ...judge.traits } }
  })
}

function summarizeReviewer(report: ReviewerEvaluationResult, metrics: EvaluationMetric[]): LabReviewerSummary {
  const values = metrics
    .map((metric) => report.criterion_scores[metric.id])
    .filter((value): value is number => typeof value === 'number')
  const scoreRange = values.length ? Math.max(...values) - Math.min(...values) : 0

  return {
    judge_id: report.judge.judge_id,
    judge_name: report.judge.name,
    overall_score: report.overall_score,
    score_range: round(scoreRange),
    compressed_scores: scoreRange <= scoreCompressionThreshold(metrics),
    criterion_scores: report.criterion_scores,
    criterion_reasoning: report.criterion_reasoning,
    comments: report.comments,
    pros: report.pros,
    cons: report.cons,
    recommendations: report.recommendations,
  }
}

function summarizeRun(input: {
  runIndex: number
  reports: ReviewerEvaluationResult[]
  metrics: EvaluationMetric[]
}): LabFileRun {
  const criterionStats: Record<string, ScoreStats> = {}
  const flags: string[] = []

  for (const metric of input.metrics) {
    const metricValues = input.reports
      .map((report) => report.criterion_scores[metric.id])
      .filter((value): value is number => typeof value === 'number')
    criterionStats[metric.id] = stats(metricValues, input.metrics)
    if (criterionStats[metric.id].uniqueRounded <= 1) {
      flags.push(`metric_same_rounded_score:${metric.id}`)
    }
    if (criterionStats[metric.id].compressed) {
      flags.push(`metric_low_panel_spread:${metric.id}`)
    }
  }

  const reviewers = input.reports.map((report) => summarizeReviewer(report, input.metrics))
  for (const reviewer of reviewers) {
    if (reviewer.compressed_scores) {
      flags.push(`judge_compressed_scores:${reviewer.judge_id}`)
    }
  }

  const overallStats = stats(input.reports.map((report) => report.overall_score), input.metrics)
  if (overallStats.compressed) flags.push('panel_low_overall_spread')

  return {
    run_index: input.runIndex,
    judges: input.reports.map((report) => report.judge.judge_id),
    reviewers,
    overall_stats: overallStats,
    criterion_stats: criterionStats,
    flags,
  }
}

function buildSettings(provider: LLMProvider): EffectiveEvaluationSettings {
  const defaults = getDefaultSettings()
  return {
    evaluation_metrics: defaults.evaluation_metrics,
    evaluation_prompt_template: defaults.evaluation_prompt_template,
    visual_analysis_prompt_template: defaults.visual_analysis_prompt_template,
    default_llm_provider: provider,
    guidance_prompt: defaults.guidance_prompt || '',
    rejection_reasons: [],
  }
}

function buildCrossFileFlags(files: LabFileResult[]): string[] {
  const flags: string[] = []
  for (const file of files) {
    for (const run of file.runs) {
      if (run.flags.length >= 3) {
        flags.push(`${file.name}: ${run.flags.length} compression/variance flags in run ${run.run_index}`)
      }
    }
  }
  return flags
}

export async function runEvaluationLab(input: LabRunInput = {}): Promise<LabResult> {
  const provider = normalizeProvider(input.provider)
  const judgeCount = Math.max(1, Math.min(input.judgeCount || 3, LAB_JUDGES.length))
  const runsPerFile = Math.max(1, Math.min(input.runsPerFile || 2, 4))
  const maxTextChars = Math.max(2000, Math.min(input.maxTextChars || 20000, 50000))
  const settings = buildSettings(provider)
  const pdfPaths = await listPdfPaths(input)
  const files: LabFileResult[] = []

  for (const pdfPath of pdfPaths) {
    const deckText = await extractPdfText(pdfPath, maxTextChars)
    if (deckText.length < 50) {
      files.push({
        path: pdfPath,
        name: path.basename(pdfPath),
        text_chars: deckText.length,
        runs: [],
      })
      continue
    }

    const runs: LabFileRun[] = []
    for (let runIndex = 0; runIndex < runsPerFile; runIndex += 1) {
      const judges = selectJudges(runIndex, judgeCount)
      const reports = await runReviewerPanel({
        judges,
        evidence: buildEvidencePackage(deckText),
        settings,
      })
      runs.push(summarizeRun({
        runIndex,
        reports,
        metrics: settings.evaluation_metrics,
      }))
    }

    files.push({
      path: pdfPath,
      name: path.basename(pdfPath),
      text_chars: deckText.length,
      runs,
    })
  }

  return {
    provider,
    judge_count: judgeCount,
    runs_per_file: runsPerFile,
    files,
    cross_file_flags: buildCrossFileFlags(files),
  }
}
