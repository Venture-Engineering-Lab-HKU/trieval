import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { evaluateWithDeepSeek } from '@/lib/deepseek'
import {
  calculatePassingScoreThreshold,
  calculateWeightedScore,
  generateEvaluationSchema,
  generatePromptFromTemplate,
  parseDynamicEvaluation,
} from '@/lib/prompt-generator'
import { getEffectiveEvaluationSettings, type EffectiveEvaluationSettings } from '@/lib/settings-manager'
import type { EvaluationMetric, Judge } from '@/lib/types'

export const runtime = 'nodejs'
export const maxDuration = 300

type TextStats = {
  char_count: number
  word_count: number
  line_count: number
}

type VisionDeckAnalysis = {
  startup_name: string
  summary: string
  problem: string
  solution: string
  market: string
  business_model: string
  traction: string
  team: string
  financials: string
  ask: string
  visual_quality: string
  chart_quality: string
  strengths: string[]
  risks: string[]
  missing_information: string[]
}

type TavilySearchResult = {
  title?: string
  url?: string
  content?: string
  score?: number
}

type TavilyQueryResult = {
  query: string
  answer: string
  results: TavilySearchResult[]
}

type ResearchMode = 'standard' | 'advanced'

type JudgeMethodEvaluation = {
  source: 'native' | 'vision'
  judge_id: string
  judge_name: string
  judge_title: string
  judge_firm: string
  overall_score: number
  pass_fail: boolean
  recommend_vote: 'Y' | 'N'
  criterion_scores: Record<string, number>
  criterion_reasoning: Record<string, string>
  comments: string
  rejection_reasons: string[]
  pros: string[]
  cons: string[]
  recommendations: string[]
  prompt_used: string
}

type SourceAggregate = {
  average_score: number
  pass_count: number
  pass_rate: number
  judge_count: number
  criteria_averages: Record<string, number>
  strongest_metric_id: string | null
  weakest_metric_id: string | null
}

type MethodComparison = {
  native: SourceAggregate
  vision: SourceAggregate
  native_judges: JudgeMethodEvaluation[]
  vision_judges: JudgeMethodEvaluation[]
  score_delta: number
  material_differences: string[]
  what_vision_added: string[]
  routing_recommendation: string
}

const DEFAULT_GEMINI_MODEL = process.env.GEMINI_PDF_MODEL || 'gemini-3-flash-preview'
const ALLOWED_GEMINI_MODELS = new Set([
  'gemini-3-flash-preview',
  'gemini-3.1-pro-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-3-flash',
  'gemini-3-pro',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
])
const TEXT_LIMIT = 50000
const PREVIEW_LIMIT = 12000
const MAX_UPLOAD_BYTES = 80 * 1024 * 1024

function getStats(text: string): TextStats {
  const trimmed = text.trim()
  const words = trimmed.match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)?/g) || []
  const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0)
  return {
    char_count: text.length,
    word_count: words.length,
    line_count: lines.length,
  }
}

function preview(text: string) {
  return {
    preview: text.slice(0, PREVIEW_LIMIT),
    truncated: text.length > PREVIEW_LIMIT,
  }
}

function trimForEvaluation(text: string) {
  return {
    text: text.slice(0, TEXT_LIMIT),
    truncated: text.length > TEXT_LIMIT,
  }
}

function parseJson<T>(content: string, label: string): T {
  try {
    return JSON.parse(content) as T
  } catch {
    const match = content.match(/\{[\s\S]*\}/)
    if (!match) throw new Error(`${label} returned non-JSON content`)
    return JSON.parse(match[0]) as T
  }
}

function normalizeJudge(row: Partial<Judge>): Judge {
  const traits = row.traits && typeof row.traits === 'object' ? row.traits : {}
  return {
    judge_id: row.judge_id || 'unknown',
    name: row.name || 'Anonymous Judge',
    gender: row.gender,
    age: row.age,
    years_in_vc: row.years_in_vc || 5,
    education: row.education,
    corporate_exp: row.corporate_exp,
    founder_exp: row.founder_exp,
    family_status: row.family_status,
    personality: row.personality || 'Analytical',
    title: row.title || 'Venture Capitalist',
    firm: row.firm || 'Venture Capital Firm',
    expertise: row.expertise || 'General',
    investment_strategy: row.investment_strategy || 'Balanced growth and value',
    comparison_tracks: row.comparison_tracks,
    strictness_sd: row.strictness_sd,
    variability_sd_multiplier: row.variability_sd_multiplier,
    novelty_usefulness_bias_sd: row.novelty_usefulness_bias_sd,
    design_sensitivity_persd: row.design_sensitivity_persd,
    jargon_penalty_persd: row.jargon_penalty_persd,
    fatigue_rate_per50decks: row.fatigue_rate_per50decks,
    speed_mean_min_per_deck: row.speed_mean_min_per_deck,
    speed_sd_min: row.speed_sd_min,
    expertise_match_bonus_sd: row.expertise_match_bonus_sd,
    expertise_mismatch_penalty_sd: row.expertise_mismatch_penalty_sd,
    current_workload: row.current_workload || 0,
    traits: {
      strictness: Number((traits as { strictness?: unknown }).strictness || 3),
      risk_tolerance: Number((traits as { risk_tolerance?: unknown }).risk_tolerance || 3),
      industry_focus: Array.isArray((traits as { industry_focus?: unknown }).industry_focus)
        ? ((traits as { industry_focus?: string[] }).industry_focus || ['General'])
        : ['General'],
      experience_level: Number((traits as { experience_level?: unknown }).experience_level || 3),
      authoring_mode: (traits as Judge['traits']).authoring_mode,
      prompt_override: (traits as Judge['traits']).prompt_override,
      form_notes: (traits as Judge['traits']).form_notes,
    },
  }
}

function getGeminiApiKey() {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured')
  return apiKey
}

function resolveGeminiModel(value: unknown) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return DEFAULT_GEMINI_MODEL
  }

  const model = value.trim()
  if (!ALLOWED_GEMINI_MODELS.has(model)) {
    throw new Error(`Unsupported Gemini model: ${model}`)
  }

  return model
}

function resolveResearchMode(value: unknown): ResearchMode {
  return value === 'advanced' ? 'advanced' : 'standard'
}

async function parseRequestPayload(request: NextRequest): Promise<{
  deckId: string
  geminiModel: string
  researchMode: ResearchMode
  uploadedFile: File | null
}> {
  const contentType = request.headers.get('content-type') || ''

  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData()
    const deckId = typeof formData.get('deck_id') === 'string'
      ? (formData.get('deck_id') as string).trim()
      : ''
    const uploaded = formData.get('pdf')
    const uploadedFile = uploaded instanceof File ? uploaded : null
    return {
      deckId,
      geminiModel: resolveGeminiModel(formData.get('gemini_model')),
      researchMode: resolveResearchMode(formData.get('research_mode')),
      uploadedFile,
    }
  }

  const body = await request.json().catch(() => ({}))
  return {
    deckId: typeof body.deck_id === 'string' ? body.deck_id.trim() : '',
    geminiModel: resolveGeminiModel(body.gemini_model),
    researchMode: resolveResearchMode(body.research_mode),
    uploadedFile: null,
  }
}

async function analyzePdfWithGemini(pdfBytes: Uint8Array, displayName: string, model: string) {
  const startedAt = performance.now()
  const apiKey = getGeminiApiKey()
  const pdfBase64 = Buffer.from(pdfBytes).toString('base64')
  const prompt = `You are analyzing a startup pitch deck PDF for downstream venture evaluation.

Read the whole deck visually and textually. Focus on facts that affect evaluation: problem, solution, market, business model, traction, team, financials, ask, slide clarity, chart quality, missing evidence.

Return strictly valid JSON in this exact shape:
{
  "startup_name": "detected company name or Unknown",
  "summary": "short factual summary",
  "problem": "what problem is claimed",
  "solution": "what solution/product is claimed",
  "market": "market size/timing/customer evidence visible in the deck",
  "business_model": "revenue model/pricing/go-to-market visible in the deck",
  "traction": "users/revenue/pilots/partners visible in the deck",
  "team": "team/founder evidence visible in the deck",
  "financials": "financial projections/unit economics visible in the deck",
  "ask": "funding ask/use of funds visible in the deck",
  "visual_quality": "visual hierarchy, consistency, density, readability",
  "chart_quality": "chart/table readability and whether numbers are supported",
  "strengths": ["specific strength"],
  "risks": ["specific risk"],
  "missing_information": ["important missing item"]
}

Do not invent facts. If something is absent, write "Not stated".`

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                inline_data: {
                  mime_type: 'application/pdf',
                  data: pdfBase64,
                },
              },
              { text: prompt },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    }
  )

  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      payload?.error?.message ||
      payload?.message ||
      `Gemini PDF analysis failed with ${response.status}`
    throw new Error(message)
  }

  const responseText = payload?.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => part.text || '')
    .join('')
    .trim()

  if (!responseText) {
    throw new Error(`Gemini returned empty PDF analysis for ${displayName}`)
  }

  return {
    analysis: parseJson<VisionDeckAnalysis>(responseText, 'Gemini PDF analysis'),
    duration_ms: Math.round(performance.now() - startedAt),
  }
}

function formatVisionEvidence(analysis: VisionDeckAnalysis) {
  return [
    `Startup: ${analysis.startup_name}`,
    `Summary: ${analysis.summary}`,
    `Problem: ${analysis.problem}`,
    `Solution: ${analysis.solution}`,
    `Market: ${analysis.market}`,
    `Business model: ${analysis.business_model}`,
    `Traction: ${analysis.traction}`,
    `Team: ${analysis.team}`,
    `Financials: ${analysis.financials}`,
    `Ask: ${analysis.ask}`,
    `Visual quality: ${analysis.visual_quality}`,
    `Chart quality: ${analysis.chart_quality}`,
    `Strengths: ${(analysis.strengths || []).join('; ') || 'Not stated'}`,
    `Risks: ${(analysis.risks || []).join('; ') || 'Not stated'}`,
    `Missing information: ${(analysis.missing_information || []).join('; ') || 'Not stated'}`,
  ].join('\n')
}

function buildResearchQueries(analysis: VisionDeckAnalysis): string[] {
  const startup = analysis.startup_name && analysis.startup_name !== 'Unknown' ? analysis.startup_name : ''
  const market = analysis.market && analysis.market !== 'Not stated' ? analysis.market : ''
  const problem = analysis.problem && analysis.problem !== 'Not stated' ? analysis.problem : ''
  const businessModel = analysis.business_model && analysis.business_model !== 'Not stated' ? analysis.business_model : ''

  return Array.from(new Set([
    startup ? `${startup} startup company funding traction competitors` : '',
    market ? `${market} market size growth report 2025` : '',
    problem ? `${problem} market pain point industry report` : '',
    businessModel ? `${businessModel} business model competitors unit economics` : '',
  ].filter(Boolean))).slice(0, 4)
}

async function runTavilyResearch(analysis: VisionDeckAnalysis): Promise<{
  duration_ms: number
  queries: TavilyQueryResult[]
  evidenceText: string
}> {
  const apiKey = process.env.TAVILY_API_KEY
  if (!apiKey) throw new Error('TAVILY_API_KEY is not configured')

  const startedAt = performance.now()
  const queries = buildResearchQueries(analysis)
  if (queries.length === 0) {
    return {
      duration_ms: 0,
      queries: [],
      evidenceText: 'No external research queries could be generated from the deck.',
    }
  }

  const results = await Promise.all(
    queries.map(async (query): Promise<TavilyQueryResult> => {
      const response = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          query,
          topic: 'general',
          search_depth: 'advanced',
          chunks_per_source: 3,
          include_answer: 'advanced',
          max_results: 3,
        }),
      })

      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        const message = payload?.error || payload?.message || `Tavily search failed with ${response.status}`
        throw new Error(message)
      }

      return {
        query,
        answer: typeof payload?.answer === 'string' ? payload.answer : '',
        results: Array.isArray(payload?.results) ? payload.results.slice(0, 3) : [],
      }
    })
  )

  const evidenceText = results.map((item, index) => {
    const sourceLines = item.results.map((result, resultIndex) => {
      return `${resultIndex + 1}. ${result.title || 'Untitled'} - ${result.url || 'No URL'}\n${result.content || 'No snippet'}`
    }).join('\n')

    return `Research query ${index + 1}: ${item.query}
Answer: ${item.answer || 'No direct answer returned.'}
Sources:
${sourceLines || 'No sources returned.'}`
  }).join('\n\n')

  return {
    duration_ms: Math.round(performance.now() - startedAt),
    queries: results,
    evidenceText,
  }
}

async function evaluateJudgeSource(
  source: 'native' | 'vision',
  judge: Judge,
  deckText: string,
  settings: EffectiveEvaluationSettings
): Promise<JudgeMethodEvaluation> {
  const prompt = generatePromptFromTemplate(
    settings.evaluation_prompt_template,
    judge,
    deckText,
    settings.evaluation_metrics,
    settings.guidance_prompt,
    settings.rejection_reasons
  )
  const schema = generateEvaluationSchema(settings.evaluation_metrics, settings.rejection_reasons)
  const raw = await evaluateWithDeepSeek(prompt, schema) as unknown
  const parsed = parseDynamicEvaluation(raw as string, settings.evaluation_metrics, settings.rejection_reasons)
  const rawObject = raw && typeof raw === 'object' ? raw as { criterion_reasoning?: unknown } : {}
  const overallScore = Number(calculateWeightedScore(parsed.scores, settings.evaluation_metrics).toFixed(2))
  const passFail = overallScore >= calculatePassingScoreThreshold(settings.evaluation_metrics)

  return {
    source,
    judge_id: judge.judge_id,
    judge_name: judge.name,
    judge_title: judge.title || '',
    judge_firm: judge.firm || '',
    overall_score: overallScore,
    pass_fail: passFail,
    recommend_vote: passFail ? 'Y' : 'N',
    criterion_scores: parsed.scores,
    criterion_reasoning:
      rawObject.criterion_reasoning && typeof rawObject.criterion_reasoning === 'object'
        ? rawObject.criterion_reasoning as Record<string, string>
        : {},
    comments: parsed.comments,
    rejection_reasons: parsed.rejection_reasons,
    pros: parsed.pros,
    cons: parsed.cons,
    recommendations: parsed.recommendations,
    prompt_used: prompt,
  }
}

function aggregateReports(reports: JudgeMethodEvaluation[], metrics: EvaluationMetric[]): SourceAggregate {
  const judgeCount = reports.length || 1
  const averageScore = reports.reduce((sum, report) => sum + report.overall_score, 0) / judgeCount
  const criteriaAverages: Record<string, number> = {}

  for (const metric of metrics) {
    const total = reports.reduce((sum, report) => sum + Number(report.criterion_scores[metric.id] || 0), 0)
    criteriaAverages[metric.id] = Number((total / judgeCount).toFixed(2))
  }

  const ranked = Object.entries(criteriaAverages).sort((left, right) => right[1] - left[1])
  const passCount = reports.filter((report) => report.pass_fail).length

  return {
    average_score: Number(averageScore.toFixed(2)),
    pass_count: passCount,
    pass_rate: Number(((passCount / judgeCount) * 100).toFixed(0)),
    judge_count: reports.length,
    criteria_averages: criteriaAverages,
    strongest_metric_id: ranked[0]?.[0] || null,
    weakest_metric_id: ranked[ranked.length - 1]?.[0] || null,
  }
}

function compareJudgeResults(
  nativeReports: JudgeMethodEvaluation[],
  visionReports: JudgeMethodEvaluation[],
  metrics: EvaluationMetric[]
): MethodComparison {
  const native = aggregateReports(nativeReports, metrics)
  const vision = aggregateReports(visionReports, metrics)
  const materialDifferences = metrics.map((metric) => {
    const nativeAverage = native.criteria_averages[metric.id] || 0
    const visionAverage = vision.criteria_averages[metric.id] || 0
    const delta = Number((visionAverage - nativeAverage).toFixed(2))
    const sign = delta > 0 ? '+' : ''
    return `${metric.name}: ${nativeAverage.toFixed(2)} native vs ${visionAverage.toFixed(2)} vision (${sign}${delta.toFixed(2)})`
  })
  const whatVisionAdded = metrics
    .filter((metric) => (vision.criteria_averages[metric.id] || 0) > (native.criteria_averages[metric.id] || 0))
    .map((metric) => `${metric.name} improved when judges received visual deck evidence.`)

  return {
    native,
    vision,
    native_judges: nativeReports,
    vision_judges: visionReports,
    score_delta: Number((vision.average_score - native.average_score).toFixed(2)),
    material_differences: materialDifferences,
    what_vision_added: whatVisionAdded.length > 0 ? whatVisionAdded : ['Vision evidence did not improve average rubric scores.'],
    routing_recommendation:
      vision.average_score >= native.average_score
        ? 'Vision evidence produced equal or stronger judge scores under the active production rubric.'
        : 'Native text produced stronger judge scores under the active production rubric for this deck.',
  }
}

async function evaluateMethodComparison(
  nativeText: string,
  visionText: string,
  judges: Judge[],
  settings: EffectiveEvaluationSettings
) {
  const startedAt = performance.now()
  const nativeReports = await Promise.all(
    judges.map((judge) => evaluateJudgeSource('native', judge, nativeText, settings))
  )
  const visionReports = await Promise.all(
    judges.map((judge) => evaluateJudgeSource('vision', judge, visionText, settings))
  )

  return {
    comparison: compareJudgeResults(nativeReports, visionReports, settings.evaluation_metrics),
    duration_ms: Math.round(performance.now() - startedAt),
    model: 'deepseek-chat',
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['super_admin', 'admin', 'user', 'entrepreneur'])
  if ('response' in auth) return auth.response

  let parsedPayload: Awaited<ReturnType<typeof parseRequestPayload>>

  try {
    parsedPayload = await parseRequestPayload(request)
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Invalid request payload' },
      { status: 400 }
    )
  }

  const { deckId, geminiModel, researchMode, uploadedFile } = parsedPayload
  if (!deckId && !uploadedFile) {
    return NextResponse.json({ error: 'deck_id or uploaded PDF is required' }, { status: 400 })
  }

  let resolvedDeckId = deckId
  let pdfBytes: Uint8Array
  let pdf_download_ms = 0
  let teamId: string | undefined
  let sourceLabel = 'existing_deck'

  if (uploadedFile) {
    if (uploadedFile.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: 'Uploaded PDF is too large for this test page' }, { status: 400 })
    }

    const looksLikePdf = uploadedFile.type === 'application/pdf' || uploadedFile.name.toLowerCase().endsWith('.pdf')
    if (!looksLikePdf) {
      return NextResponse.json({ error: 'Uploaded file must be a PDF' }, { status: 400 })
    }

    const startedAt = performance.now()
    pdfBytes = new Uint8Array(await uploadedFile.arrayBuffer())
    pdf_download_ms = Math.round(performance.now() - startedAt)
    resolvedDeckId = `uploaded:${uploadedFile.name}`
    sourceLabel = 'uploaded_pdf'
  } else {
    const { data: deck, error: deckError } = await auth.supabase
      .from('decks')
      .select('deck_id, file_url, content_type, submitted_by_user_id, team_id')
      .eq('deck_id', deckId)
      .single()

    if (deckError || !deck) return NextResponse.json({ error: 'Deck not found' }, { status: 404 })

    if (auth.role === 'entrepreneur' && deck.submitted_by_user_id !== auth.user.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    if ((deck.content_type || 'pdf') !== 'pdf') {
      return NextResponse.json({ error: 'This research test only supports PDF decks' }, { status: 400 })
    }

    teamId = deck.team_id
    const pdfStartedAt = performance.now()
    const pdfResponse = await fetch(deck.file_url)
    if (!pdfResponse.ok) {
      return NextResponse.json({ error: `Failed to download PDF: ${pdfResponse.status}` }, { status: 502 })
    }

    pdfBytes = new Uint8Array(await pdfResponse.arrayBuffer())
    pdf_download_ms = Math.round(performance.now() - pdfStartedAt)
  }

  try {
    let assignmentRows: Array<{ judges?: unknown }> = []
    if (deckId) {
      const { data } = await auth.supabase
        .from('assignments')
        .select('judge_id, judges (*)')
        .eq('deck_id', deckId)
        .not('judge_id', 'is', null)
        .limit(3)
      assignmentRows = data || []
    }

    let judges = (assignmentRows || [])
      .map((row) => {
        const nestedJudge = Array.isArray(row.judges) ? row.judges[0] : row.judges
        return nestedJudge ? normalizeJudge(nestedJudge as Partial<Judge>) : null
      })
      .filter((judge): judge is Judge => Boolean(judge))

    if (judges.length < 3) {
      const existingIds = new Set(judges.map((judge) => judge.judge_id))
      const { data: fallbackJudges, error: judgesError } = await auth.supabase
        .from('judges')
        .select('*')
        .order('current_workload', { ascending: true })
        .limit(3)

      if (judgesError || !fallbackJudges || fallbackJudges.length === 0) {
        throw new Error('No judges available for production-style comparison')
      }

      judges = [
        ...judges,
        ...fallbackJudges
          .map((judge) => normalizeJudge(judge as Partial<Judge>))
          .filter((judge) => !existingIds.has(judge.judge_id)),
      ].slice(0, 3)
    }

    if (judges.length < 3) {
      throw new Error('At least 3 judges are required for this production-style comparison')
    }

    const evaluationSettings = await getEffectiveEvaluationSettings(teamId, auth.supabase)
    const nativeStartedAt = performance.now()
    const { default: pdfParse } = await import('pdf-parse-fork')
    const pdfData = await pdfParse(pdfBytes)
    const nativeText = (pdfData?.text || '').toString()
    const nativeDurationMs = Math.round(performance.now() - nativeStartedAt)

    const vision = await analyzePdfWithGemini(pdfBytes, `${resolvedDeckId}.pdf`, geminiModel)
    const standardVisionText = formatVisionEvidence(vision.analysis)
    const tavilyResearch = researchMode === 'advanced'
      ? await runTavilyResearch(vision.analysis)
      : null
    const visionText = tavilyResearch
      ? `${standardVisionText}\n\nExternal web research:\n${tavilyResearch.evidenceText}`
      : standardVisionText
    const nativeEvalText = trimForEvaluation(nativeText)
    const visionEvalText = trimForEvaluation(visionText)
    const evaluation = await evaluateMethodComparison(nativeEvalText.text, visionEvalText.text, judges, evaluationSettings)

    return NextResponse.json({
      deck_id: resolvedDeckId,
      source: sourceLabel,
      generated_at: new Date().toISOString(),
      pdf_download_ms,
      research_mode: researchMode,
      rubric: {
        metrics: evaluationSettings.evaluation_metrics,
        rejection_reasons: evaluationSettings.rejection_reasons,
      },
      judges: judges.map((judge) => ({
        judge_id: judge.judge_id,
        name: judge.name,
        title: judge.title,
        firm: judge.firm,
        expertise: judge.expertise,
        personality: judge.personality,
      })),
      native: {
        provider: 'Native PDF text parser',
        duration_ms: nativeDurationMs,
        page_count: typeof pdfData?.numpages === 'number' ? pdfData.numpages : null,
        stats: getStats(nativeText),
        evaluation_text_truncated: nativeEvalText.truncated,
        ...preview(nativeText),
      },
      vision: {
        provider: 'Gemini PDF vision',
        model: geminiModel,
        duration_ms: vision.duration_ms,
        research_duration_ms: tavilyResearch?.duration_ms || 0,
        stats: getStats(visionText),
        evaluation_text_truncated: visionEvalText.truncated,
        analysis: vision.analysis,
        research: tavilyResearch,
        ...preview(visionText),
      },
      evaluation: {
        duration_ms: evaluation.duration_ms,
        model: evaluation.model,
        comparison: evaluation.comparison,
      },
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'PDF method comparison failed' },
      { status: 500 }
    )
  }
}
