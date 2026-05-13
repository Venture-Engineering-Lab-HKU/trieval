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

async function uploadPdfFile(
  pdfBytes: Uint8Array,
  displayName: string,
  apiKey: string
): Promise<{ uri: string; name: string; state: string }> {
  const boundary = `----GeminiBoundary${Date.now()}`
  const metadata = JSON.stringify({ file: { display_name: displayName } })
  const enc = new TextEncoder()

  const preamble = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`
  )
  const postamble = enc.encode(`\r\n--${boundary}--`)

  const body = new Uint8Array(preamble.length + pdfBytes.length + postamble.length)
  body.set(preamble, 0)
  body.set(pdfBytes, preamble.length)
  body.set(postamble, preamble.length + pdfBytes.length)

  const response = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${apiKey}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
        'X-Goog-Upload-Protocol': 'multipart',
      },
      body,
    }
  )

  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    throw new EvaluationAgentError(
      `PDF upload failed: ${(payload as { error?: { message?: string } } | null)?.error?.message ?? response.status}`,
      'We could not upload this pitch deck'
    )
  }

  const file = (payload as { file?: { uri?: string; name?: string; state?: string } } | null)?.file
  if (!file?.uri || !file?.name) {
    throw new EvaluationAgentError('PDF upload returned no file reference', 'We could not upload this pitch deck')
  }

  return { uri: file.uri, name: file.name, state: file.state ?? 'PROCESSING' }
}

async function waitForFileActive(fileName: string, apiKey: string): Promise<void> {
  // Typically takes < 5 s for a PDF deck; cap at ~30 s total.
  const delays = [1000, 2000, 3000, 3000, 3000, 5000, 5000, 5000]
  for (const delay of delays) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`
    )
    if (!response.ok) continue
    const file = (await response.json().catch(() => null)) as { state?: string } | null
    if (file?.state === 'ACTIVE') return
    if (file?.state === 'FAILED') {
      throw new EvaluationAgentError('PDF file processing failed in Gemini', 'We could not process this pitch deck')
    }
  }
  throw new EvaluationAgentError('PDF file processing timed out', 'We could not process this pitch deck')
}

async function deleteGeminiFile(fileName: string, apiKey: string): Promise<void> {
  await fetch(
    `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`,
    { method: 'DELETE' }
  ).catch(() => undefined)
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
  const displayName = input.displayName ?? 'pitch-deck.pdf'

  const pdfBytes = await fetchPdfBytes(input.fileUrl)
  const uploaded = await uploadPdfFile(pdfBytes, displayName, apiKey)

  if (uploaded.state !== 'ACTIVE') {
    await waitForFileActive(uploaded.name, apiKey)
  }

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

  try {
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
                  file_data: {
                    mime_type: 'application/pdf',
                    file_uri: uploaded.uri,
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
      const message = (payload as { error?: { message?: string } } | null)?.error?.message || `Deck reader failed with ${response.status}`
      throw new EvaluationAgentError(message, 'We could not read this pitch deck')
    }

    const responseText = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> } | null)
      ?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || '')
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
  } finally {
    void deleteGeminiFile(uploaded.name, apiKey)
  }
}
