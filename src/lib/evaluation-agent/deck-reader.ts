import { INTERNAL_VISION_MODEL } from './constants'
import { normalizeDeckEvidence } from './deck-evidence'
import { EvaluationAgentError } from './errors'
import type { DeckEvidence } from './types'

function parseJson<T>(content: string, label: string): T {
  try {
    return JSON.parse(content) as T
  } catch {
    const match = content.match(/\{[\s\S]*\}/)
    if (!match) throw new EvaluationAgentError(`${label} returned non-JSON content`, 'The deck could not be read clearly')
    return JSON.parse(match[0]) as T
  }
}

function getGeminiApiKey() {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new EvaluationAgentError('GEMINI_API_KEY is not configured', 'The deck reader is not configured')
  }
  return apiKey
}

async function fetchPdfBytes(fileUrl: string): Promise<Uint8Array> {
  const response = await fetch(fileUrl)
  if (!response.ok) {
    throw new EvaluationAgentError(
      `Failed to download PDF: ${response.status}`,
      'We could not load this pitch deck'
    )
  }
  return new Uint8Array(await response.arrayBuffer())
}

export async function readDeckWithVision(input: {
  fileUrl: string
  displayName?: string
  model?: string
}): Promise<{
  evidence: DeckEvidence
  rawOutput: unknown
  model: string
  durationMs: number
}> {
  const startedAt = performance.now()
  const apiKey = getGeminiApiKey()
  const model = input.model || INTERNAL_VISION_MODEL
  const pdfBytes = await fetchPdfBytes(input.fileUrl)
  const pdfBase64 = Buffer.from(pdfBytes).toString('base64')
  const prompt = `You are reading a startup pitch deck for a customer-facing evaluation system.

Extract only factual evidence visible in the deck. Include visual and chart quality because the reviewer panel will score the pitch using configurable criteria later.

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
      headers: { 'Content-Type': 'application/json' },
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
    const message = payload?.error?.message || `Deck reader failed with ${response.status}`
    throw new EvaluationAgentError(message, 'We could not read this pitch deck')
  }

  const responseText = payload?.candidates?.[0]?.content?.parts
    ?.map((part: { text?: string }) => part.text || '')
    .join('')
    .trim()

  if (!responseText) {
    throw new EvaluationAgentError('Deck reader returned empty output', 'We could not read this pitch deck')
  }

  const parsed = parseJson<Partial<DeckEvidence>>(responseText, 'Deck reader')

  return {
    evidence: normalizeDeckEvidence(parsed),
    rawOutput: payload,
    model,
    durationMs: Math.round(performance.now() - startedAt),
  }
}
