import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'

export const runtime = 'nodejs'

type ExtractionEvaluation = {
  overall_score: number
  decision: string
  score_novelty: number
  score_usefulness: number
  score_team: number
  score_market: number
  score_traction: number
  score_financials: number
  score_story_design: number
  strengths: string
  concerns: string
  recommendations: string
  evidence_quality: string
  missing_information: string[]
}

type EvaluationComparison = {
  deepseek_ocr: ExtractionEvaluation
  native_parser: ExtractionEvaluation
  score_delta: number
  material_differences: string[]
  extraction_recommendation: string
  production_routing_recommendation: string
}

const MAX_TEXT_CHARS = 50000

function sanitizeText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, MAX_TEXT_CHARS)
}

function parseJsonObject(content: string): EvaluationComparison {
  try {
    return JSON.parse(content) as EvaluationComparison
  } catch {
    const match = content.match(/\{[\s\S]*\}/)
    if (!match) {
      throw new Error('DeepSeek returned non-JSON content')
    }
    return JSON.parse(match[0]) as EvaluationComparison
  }
}

function createPrompt(deepseekText: string, nativeText: string): string {
  return `You are a venture capital evaluation auditor.

You will receive two extracted text versions from the same startup pitch deck:
1. DEEPSEEK_OCR_TEXT
2. NATIVE_PDF_TEXT

Evaluate the startup twice using the same rubric, once using only DEEPSEEK_OCR_TEXT and once using only NATIVE_PDF_TEXT. Then compare how the extraction quality changes the final evaluation.

Use this 1-7 scoring rubric:
- novelty: innovation and uniqueness
- usefulness: problem clarity and practical value
- team: team strength and execution ability
- market: market size, timing, and opportunity
- traction: validation, user/revenue progress, partnerships
- financials: business model, unit economics, revenue logic
- story_design: clarity, deck narrative, evidence presentation

Return valid JSON only in exactly this shape:
{
  "deepseek_ocr": {
    "overall_score": 0,
    "decision": "Recommended | Not recommended",
    "score_novelty": 0,
    "score_usefulness": 0,
    "score_team": 0,
    "score_market": 0,
    "score_traction": 0,
    "score_financials": 0,
    "score_story_design": 0,
    "strengths": "specific strengths visible in this extracted text",
    "concerns": "specific concerns visible in this extracted text",
    "recommendations": "specific recommendations based on this extracted text",
    "evidence_quality": "how complete/reliable this extracted text is",
    "missing_information": ["important missing evidence"]
  },
  "native_parser": {
    "overall_score": 0,
    "decision": "Recommended | Not recommended",
    "score_novelty": 0,
    "score_usefulness": 0,
    "score_team": 0,
    "score_market": 0,
    "score_traction": 0,
    "score_financials": 0,
    "score_story_design": 0,
    "strengths": "specific strengths visible in this extracted text",
    "concerns": "specific concerns visible in this extracted text",
    "recommendations": "specific recommendations based on this extracted text",
    "evidence_quality": "how complete/reliable this extracted text is",
    "missing_information": ["important missing evidence"]
  },
  "score_delta": 0,
  "material_differences": ["how the extracted text changed the evaluation"],
  "extraction_recommendation": "which extraction is more reliable and why",
  "production_routing_recommendation": "when to use native parser, when to use OCR, and what threshold should trigger OCR"
}

Do not invent facts that are not present in the extracted text. If an extracted text is empty or weak, say that clearly and score based on limited evidence.

DEEPSEEK_OCR_TEXT:
${deepseekText}

NATIVE_PDF_TEXT:
${nativeText}`
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['super_admin', 'admin', 'user', 'entrepreneur'])
  if ('response' in auth) return auth.response

  if (!process.env.DEEPSEEK_API_KEY) {
    return NextResponse.json({ error: 'DEEPSEEK_API_KEY is not configured' }, { status: 500 })
  }

  const body = await request.json().catch(() => ({}))
  const deepseekText = sanitizeText(body.deepseek_text)
  const nativeText = sanitizeText(body.native_text)

  if (!deepseekText && !nativeText) {
    return NextResponse.json({ error: 'At least one extraction text is required' }, { status: 400 })
  }

  const startedAt = performance.now()
  const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      messages: [
        {
          role: 'system',
          content: 'You are a VC pitch-deck evaluation auditor. Respond only with valid JSON.',
        },
        {
          role: 'user',
          content: createPrompt(deepseekText, nativeText),
        },
      ],
      temperature: 0.2,
      max_tokens: 4500,
      response_format: { type: 'json_object' },
    }),
  })

  const durationMs = Math.round(performance.now() - startedAt)
  if (!response.ok) {
    const errorText = await response.text().catch(() => '')
    return NextResponse.json(
      { error: `DeepSeek evaluation failed with ${response.status}: ${errorText || response.statusText}` },
      { status: 502 }
    )
  }

  const payload = await response.json()
  const content = payload.choices?.[0]?.message?.content
  if (!content) {
    return NextResponse.json({ error: 'DeepSeek returned no evaluation content' }, { status: 502 })
  }

  try {
    const comparison = parseJsonObject(content)
    return NextResponse.json({
      duration_ms: durationMs,
      model: payload.model || 'deepseek-chat',
      text_lengths: {
        deepseek_ocr: deepseekText.length,
        native_parser: nativeText.length,
      },
      comparison,
    })
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Failed to parse DeepSeek evaluation',
        raw_content: content,
      },
      { status: 502 }
    )
  }
}
