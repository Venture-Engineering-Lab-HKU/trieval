import fs from 'fs/promises'
import path from 'path'
import { getDefaultSettings, type EffectiveEvaluationSettings } from '@/lib/settings-manager'
import type { EvaluationMetric, Judge, LLMProvider } from '@/lib/types'
import { DEFAULT_LLM_PROVIDER, isKnownLLMProvider } from '@/lib/llm-providers'
import { UNTRUSTED_CONTENT_WARNING } from './constants'
import { runCalibratedReviewerPanel } from './calibrated-reviewer'
import { runReviewerPanel } from './reviewer-panel'
import type { ReviewerEvaluationResult, SanitizedEvidencePackage } from './types'

type LabRunInput = {
  paths?: string[]
  directory?: string
  mode?: string
  provider?: string
  judgeCount?: number
  runsPerFile?: number
  maxFiles?: number
  maxTextChars?: number
  pipeline?: string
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
  pipeline: 'standard' | 'calibrated'
  judge_count: number
  runs_per_file: number
  files: LabFileResult[]
  cross_file_flags: string[]
}

const PROJECT_ROOT = process.cwd()
const WORKSPACE_ROOT = path.resolve(PROJECT_ROOT, '..')
const PITCH_WORKSPACE_ROOT = path.resolve(WORKSPACE_ROOT, 'pitch_deck_pdf_evaluation_workspace')
const DEFAULT_PDF_DIR = path.resolve(WORKSPACE_ROOT, 'pitch_deck_pdf_evaluation_workspace', 'downloads')
const ALLOWED_ROOTS = [
  PROJECT_ROOT,
  PITCH_WORKSPACE_ROOT,
  DEFAULT_PDF_DIR,
  path.resolve(WORKSPACE_ROOT, 'env'),
]

const INFOGRAPHIC_METRICS: EvaluationMetric[] = [
  {
    id: 'scientific_content',
    name: 'Scientific Content',
    description: "Accuracy and clarity of the chosen climate fact, including whether the infographic clearly states the fact, explains it correctly, and connects it to Earth's climate and humanity's role.",
    weight: 40,
    order: 1,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
  },
  {
    id: 'visual_originality_communication',
    name: 'Originality and Visual Communication',
    description: 'Effectiveness of the overall aesthetic, organization, logical flow, visual hierarchy, originality, audience engagement, readability, and whether the infographic communicates a clear memorable message with appropriate visual storytelling.',
    weight: 60,
    order: 2,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
  },
]

const INFOGRAPHIC_PROMPT = `You are {{judge_name}}, a {{judge_title}} for the ENVS1401 climate infographic assignment.

Your expertise: {{judge_expertise}}
Your review style: {{judge_personality}}
Your evaluation priority: {{judge_investment_strategy}}

Evaluate the submitted infographic using only the ENVS1401 rubric below. The submission may contain extracted text, chart evidence, citation text, and layout notes.

Rubric criteria:
{{criteria_list}}

Submission evidence:
{{deck_content}}

Additional instructor guidance:
{{guidance_prompt}}

Return a structured evaluation in this exact JSON shape:
{{example_scores_json}}

Important grading rules:
- This is an environmental science and climate communication assignment, not a startup pitch deck.
- Do not evaluate market size, founder quality, business model, investment potential, traction, or financials.
- Use 0-10 scores with one decimal place when useful.
- Score scientific_content based on factual accuracy, climate explanation, evidence support, and connection to climate/human impact.
- Score visual_originality_communication based on organization, visual hierarchy, flow, readability, originality, audience clarity, and visual storytelling.
- Give feedback in a teacher-facing tone: specific, concise, and usable for student feedback.`

const INFOGRAPHIC_GUIDANCE = `This is an ENVS1401 undergraduate climate infographic assignment. Students were asked to tell a climate story around one single powerful fact, idea, or concept. The goal is not to cover all of climate change, but to communicate one accurate and memorable idea to a general public audience.

Grade the final infographic using Christelle's rubric:
- Scientific Content: 40%
- Originality / Visual Aspect: 60%

The output should be useful to an instructor. Give clear score reasoning, identify factual concerns separately from design concerns, and provide concise student-facing feedback.`

export const LAB_JUDGES: Judge[] = [
  {
    judge_id: 'LAB_EARLY_VISION',
    name: 'Maya (Early-Stage Vision Investor)',
    title: 'Seed Investor',
    firm: 'Synthetic Pilot Panel',
    expertise: 'AI, consumer, early-stage products, founder insight',
    personality: 'Visionary, creative, aggressive, willing to accept early incompleteness when upside is credible',
    investment_strategy: 'Pre-seed and seed bets where differentiated insight and founder-market fit can outweigh incomplete traction.',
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
    judge_id: 'LAB_FINANCIAL_RISK',
    name: 'Daniel (Financial Risk Reviewer)',
    title: 'Investment Committee Member',
    firm: 'Synthetic Pilot Panel',
    expertise: 'Financial model quality, business model, pricing, unit economics',
    personality: 'Risk-averse, methodical, conservative, skeptical of unsupported market and monetization claims',
    investment_strategy: 'Rejects unclear monetization, weak financial logic, unsupported market sizing, and missing traction evidence.',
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
    judge_id: 'LAB_TECHNICAL_DILIGENCE',
    name: 'Priya (Technical Diligence Partner)',
    title: 'Technical Partner',
    firm: 'Synthetic Pilot Panel',
    expertise: 'AI, infrastructure, R&D, technical defensibility, product feasibility',
    personality: 'Technical, scientific, precise, methodical',
    investment_strategy: 'Invests when product claims are technically plausible, defensible, and executable by the team.',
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
    name: 'Elena (Design Story Operator)',
    title: 'Operating Partner',
    firm: 'Synthetic Pilot Panel',
    expertise: 'Pitch clarity, customer storytelling, design quality, user experience',
    personality: 'Creative, operator-minded, direct, customer-empathetic',
    investment_strategy: 'Looks for clear customer pain, sharp narrative, usable product explanation, and credible execution sequence.',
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
    judge_id: 'LAB_MARKET_ADOPTION',
    name: 'Marcus (Market Adoption Reviewer)',
    title: 'GTM Partner',
    firm: 'Synthetic Pilot Panel',
    expertise: 'Customer adoption, distribution, sales motion, partnerships, market entry',
    personality: 'Practical, adoption-focused, skeptical of hand-wavy growth claims',
    investment_strategy: 'Invests when the deck shows specific users, repeatable channels, willingness to pay, and a credible path to scale.',
    years_in_vc: 11,
    variability_sd_multiplier: 1.05,
    current_workload: 0,
    traits: {
      strictness: 4,
      risk_tolerance: 3,
      industry_focus: ['GTM', 'Customer Adoption', 'Sales'],
      experience_level: 4,
    },
  },
  {
    judge_id: 'LAB_PRODUCT_GROWTH',
    name: 'Nora (Product-Led Growth Reviewer)',
    title: 'Growth Partner',
    firm: 'Synthetic Pilot Panel',
    expertise: 'Product adoption loops, activation, retention, onboarding, PLG metrics',
    personality: 'Experiment-driven, user-focused, optimistic when product usage signals are specific',
    investment_strategy: 'Rewards clear product value, usage proof, activation loops, and credible paths from early users to scalable growth.',
    years_in_vc: 8,
    variability_sd_multiplier: 1.15,
    current_workload: 0,
    traits: {
      strictness: 3,
      risk_tolerance: 4,
      industry_focus: ['Product', 'Growth', 'Retention'],
      experience_level: 4,
    },
  },
  {
    judge_id: 'LAB_ENTERPRISE_SALES',
    name: 'Isaac (Enterprise Sales Operator)',
    title: 'Revenue Partner',
    firm: 'Synthetic Pilot Panel',
    expertise: 'Enterprise sales, procurement, pilots, pipeline quality, sales cycle risk',
    personality: 'Commercial, pragmatic, detail-oriented, skeptical of vague pipeline claims',
    investment_strategy: 'Looks for buyer clarity, concrete sales process, pilot conversion evidence, and realistic revenue timing.',
    years_in_vc: 14,
    variability_sd_multiplier: 0.9,
    current_workload: 0,
    traits: {
      strictness: 4,
      risk_tolerance: 2,
      industry_focus: ['Enterprise', 'Revenue', 'Sales'],
      experience_level: 5,
    },
  },
  {
    judge_id: 'LAB_IMPACT_MISSION',
    name: 'Sofia (Impact & Mission Reviewer)',
    title: 'Impact Investor',
    firm: 'Synthetic Pilot Panel',
    expertise: 'Climate, education, healthcare access, social impact, stakeholder value',
    personality: 'Mission-driven, patient, evidence-aware, willing to reward strong problem urgency',
    investment_strategy: 'Values meaningful outcomes, urgency, stakeholder trust, measurable impact, and ethical execution plans.',
    years_in_vc: 10,
    variability_sd_multiplier: 1.1,
    current_workload: 0,
    traits: {
      strictness: 3,
      risk_tolerance: 4,
      industry_focus: ['Impact', 'Climate', 'Healthcare', 'Education'],
      experience_level: 4,
    },
  },
  {
    judge_id: 'LAB_FOUNDER_RESILIENCE',
    name: 'Omar (Founder Resilience Reviewer)',
    title: 'Former Founder / Operator',
    firm: 'Synthetic Pilot Panel',
    expertise: 'Founder-market fit, team grit, operating cadence, hiring, execution under uncertainty',
    personality: 'Operator-minded, empathetic but direct, tolerant of early messiness when execution signals are real',
    founder_exp: true,
    investment_strategy: 'Invests when founders show speed, learning, domain insight, resilience, and credible next milestones.',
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
  {
    judge_id: 'LAB_DATA_METRICS',
    name: 'Lina (Data & Metrics Reviewer)',
    title: 'Analytics Partner',
    firm: 'Synthetic Pilot Panel',
    expertise: 'Metrics quality, experiment design, dashboards, cohort data, evidence integrity',
    personality: 'Quantitative, precise, skeptical of vanity metrics, generous toward clean measurable proof',
    investment_strategy: 'Rewards specific numbers, denominators, time windows, retention/usage quality, and honest measurement discipline.',
    years_in_vc: 13,
    variability_sd_multiplier: 0.85,
    current_workload: 0,
    traits: {
      strictness: 4,
      risk_tolerance: 3,
      industry_focus: ['Metrics', 'Analytics', 'Evidence'],
      experience_level: 5,
    },
  },
]

const INFOGRAPHIC_JUDGES: Judge[] = [
  {
    judge_id: 'INFO_LEAD_GRADER',
    name: 'ENVS1401 Lead Infographic Grader',
    title: 'Environmental Science Instructor',
    firm: 'ENVS1401 Course Team',
    expertise: 'Climate science teaching, environmental literacy, undergraduate assessment, climate communication',
    personality: 'Balanced, rubric-faithful, concise, consistent, fair, and evidence-based',
    investment_strategy: 'Grade exactly against the ENVS1401 rubric. Balance scientific accuracy with visual communication. Do not reward attractive design when the scientific explanation is inaccurate.',
    years_in_vc: 10,
    variability_sd_multiplier: 1.05,
    current_workload: 0,
    traits: {
      strictness: 4,
      risk_tolerance: 2,
      industry_focus: ['Climate science teaching', 'Environmental literacy', 'Undergraduate assessment', 'Climate communication'],
      experience_level: 4,
    },
  },
  {
    judge_id: 'INFO_SCIENCE_ACCURACY',
    name: 'Climate Science Accuracy Reviewer',
    title: 'Climate Science Content Reviewer',
    firm: 'ENVS1401 Course Team',
    expertise: 'Climate processes, climate impacts, ocean acidification, harmful algal blooms, renewable energy, greenwashing, environmental systems',
    personality: 'Careful, skeptical of unsupported claims, precise about causal explanations, strict on scientific accuracy',
    investment_strategy: 'Focus primarily on scientific_content. Penalize vague causal chains, incorrect terminology, unsupported numerical claims, misleading references, and overgeneralized statements.',
    years_in_vc: 8,
    strictness_sd: 0.16,
    variability_sd_multiplier: 1.1,
    current_workload: 0,
    traits: {
      strictness: 5,
      risk_tolerance: 1,
      industry_focus: ['Climate processes', 'Climate impacts', 'Environmental systems', 'Scientific accuracy'],
      experience_level: 4,
    },
  },
  {
    judge_id: 'INFO_VISUAL_DESIGN',
    name: 'Public Communication and Visual Design Reviewer',
    title: 'Climate Communication Designer',
    firm: 'ENVS1401 Course Team',
    expertise: 'Infographic design, visual hierarchy, public science communication, audience engagement, multimodal explanation',
    personality: 'Audience-focused, practical, design-sensitive, direct, and clear about readability problems',
    investment_strategy: 'Focus primarily on visual_originality_communication. Penalize clutter, weak hierarchy, unclear chart labels, decorative visuals that do not explain the science, and designs where key points are hard to identify.',
    years_in_vc: 7,
    design_sensitivity_persd: 0.22,
    variability_sd_multiplier: 1.2,
    current_workload: 0,
    traits: {
      strictness: 4,
      risk_tolerance: 3,
      industry_focus: ['Infographic design', 'Visual hierarchy', 'Public science communication', 'Audience engagement'],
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

export function buildEvidencePackage(deckText: string, mode: 'pitch' | 'infographic'): SanitizedEvidencePackage {
  const text = `${UNTRUSTED_CONTENT_WARNING}

${mode === 'infographic' ? 'Infographic evidence' : 'Pitch deck evidence'}:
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

function labMode(value: string | undefined): 'pitch' | 'infographic' {
  return value === 'infographic' ? 'infographic' : 'pitch'
}

function labPipeline(value: string | undefined): 'standard' | 'calibrated' {
  return value === 'calibrated' ? 'calibrated' : 'standard'
}

function selectJudges(runIndex: number, judgeCount: number, mode: 'pitch' | 'infographic'): Judge[] {
  const judgePool = mode === 'infographic' ? INFOGRAPHIC_JUDGES : LAB_JUDGES
  return Array.from({ length: judgeCount }, (_, index) => {
    const judge = judgePool[(runIndex * judgeCount + index) % judgePool.length]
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

function buildSettings(provider: LLMProvider, mode: 'pitch' | 'infographic'): EffectiveEvaluationSettings {
  const defaults = getDefaultSettings()
  if (mode === 'infographic') {
    return {
      evaluation_metrics: INFOGRAPHIC_METRICS,
      evaluation_prompt_template: INFOGRAPHIC_PROMPT,
      visual_analysis_prompt_template: defaults.visual_analysis_prompt_template,
      default_llm_provider: provider,
      guidance_prompt: INFOGRAPHIC_GUIDANCE,
      rejection_reasons: [
        'Scientific inaccuracies are present',
        'Climate connection is unclear',
        'Main message is not identifiable',
        'Visual organization blocks understanding',
        'Submission appears off topic',
        'Too much text for an infographic',
      ],
    }
  }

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
  const mode = labMode(input.mode)
  const pipeline = labPipeline(input.pipeline)
  const judgePoolSize = mode === 'infographic' ? INFOGRAPHIC_JUDGES.length : LAB_JUDGES.length
  const judgeCount = Math.max(1, Math.min(input.judgeCount || 3, judgePoolSize))
  const runsPerFile = Math.max(1, Math.min(input.runsPerFile || 2, 4))
  const maxTextChars = Math.max(2000, Math.min(input.maxTextChars || 20000, 50000))
  const settings = buildSettings(provider, mode)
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
      const judges = selectJudges(runIndex, judgeCount, mode)
      const runner = pipeline === 'calibrated' ? runCalibratedReviewerPanel : runReviewerPanel
      const reports = await runner({
        judges,
        evidence: buildEvidencePackage(deckText, mode),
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
    pipeline,
    judge_count: judgeCount,
    runs_per_file: runsPerFile,
    files,
    cross_file_flags: buildCrossFileFlags(files),
  }
}
