import { INTERNAL_VISION_MODEL } from './constants'
import { normalizeDeckEvidence } from './deck-evidence'
import { EvaluationAgentError } from './errors'
import type { DeckEvidence } from './types'
import { fetchMaterial } from '@/lib/workspace/material-storage-server'

const DECK_READER_JSON_SHAPE = `{
  "startup_name": "detected project, company, topic, or submission name; use Unknown if absent",
  "summary": "short factual summary",
  "problem": "main issue, topic, or problem claimed",
  "solution": "main solution, message, argument, or explanation claimed",
  "market": "audience, context, scale, or impact evidence visible in the submission",
  "business_model": "model, mechanism, process, or call-to-action visible in the submission",
  "traction": "supporting facts, evidence, data points, citations, or examples visible in the submission",
  "team": "author, team, or creator evidence visible in the submission",
  "financials": "numbers, projections, quantities, or data visible in the submission",
  "ask": "explicit request, recommendation, or call-to-action visible in the submission",
  "visual_quality": "visual hierarchy, consistency, density, readability",
  "chart_quality": "chart/table readability and whether numbers are supported",
  "strengths": ["specific strength"],
  "risks": ["specific risk"],
  "missing_information": ["important missing item"]
}`

function firstBalancedJsonObject(text: string) {
  const start = text.indexOf('{')
  if (start < 0) return null
  let depth = 0
  let inString = false
  let escaped = false

  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      inString = !inString
      continue
    }
    if (inString) continue
    if (char === '{') depth += 1
    if (char === '}') depth -= 1
    if (depth === 0) return text.slice(start, index + 1)
  }

  return null
}

function parseJson<T>(content: string, label: string): T {
  const trimmed = content.trim()
  try {
    return JSON.parse(trimmed) as T
  } catch (firstError) {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)?.[1]?.trim()
    const balanced = fenced || firstBalancedJsonObject(trimmed)
    if (!balanced) {
      throw new EvaluationAgentError(
        `${label} returned non-JSON content`,
        'The deck could not be read clearly'
      )
    }

    try {
      return JSON.parse(balanced) as T
    } catch (secondError) {
      const message = secondError instanceof Error
        ? secondError.message
        : firstError instanceof Error
          ? firstError.message
          : 'invalid JSON'
      throw new EvaluationAgentError(
        `${label} returned invalid JSON: ${message}`,
        'The deck could not be read clearly'
      )
    }
  }
}

function getGeminiApiKey() {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new EvaluationAgentError('GEMINI_API_KEY is not configured', 'The deck reader is not configured')
  }
  return apiKey
}

async function fetchMaterialBytes(fileUrl: string): Promise<Uint8Array> {
  const response = await fetchMaterial(fileUrl)
  if (!response.ok) {
    throw new EvaluationAgentError(
      `Failed to download material: ${response.status}`,
      'We could not load this submission file'
    )
  }
  return new Uint8Array(await response.arrayBuffer())
}

async function uploadMaterialFile(
  fileBytes: Uint8Array,
  displayName: string,
  mimeType: string,
  apiKey: string
): Promise<{ uri: string; name: string; state: string }> {
  const boundary = `----GeminiBoundary${Date.now()}`
  const metadata = JSON.stringify({ file: { display_name: displayName } })
  const enc = new TextEncoder()

  const preamble = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`
  )
  const postamble = enc.encode(`\r\n--${boundary}--`)

  const body = new Uint8Array(preamble.length + fileBytes.length + postamble.length)
  body.set(preamble, 0)
  body.set(fileBytes, preamble.length)
  body.set(postamble, preamble.length + fileBytes.length)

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
      `Material upload failed: ${(payload as { error?: { message?: string } } | null)?.error?.message ?? response.status}`,
      'We could not upload this submission file'
    )
  }

  const file = (payload as { file?: { uri?: string; name?: string; state?: string } } | null)?.file
  if (!file?.uri || !file?.name) {
    throw new EvaluationAgentError('Material upload returned no file reference', 'We could not upload this submission file')
  }

  return { uri: file.uri, name: file.name, state: file.state ?? 'PROCESSING' }
}

async function waitForFileActive(fileName: string, apiKey: string): Promise<void> {
  // Typically takes < 5 s for a PDF/image file; cap at ~30 s total.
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
      throw new EvaluationAgentError('Submission file processing failed in Gemini', 'We could not process this submission file')
    }
  }
  throw new EvaluationAgentError('Submission file processing timed out', 'We could not process this submission file')
}

async function deleteGeminiFile(fileName: string, apiKey: string): Promise<void> {
  await fetch(
    `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`,
    { method: 'DELETE' }
  ).catch(() => undefined)
}

function buildDeckReaderPrompt() {
  return `You are reading a submitted PDF, document, or image for a customer-facing evaluation system.

Extract only factual evidence visible in the submission. Include visual, chart, and layout quality because the reviewer panel will score the work using configurable criteria later. The submission may be a startup pitch deck, an infographic, or another rubric-based visual document.

Return strictly valid JSON in this exact shape:
${DECK_READER_JSON_SHAPE}

Do not invent facts. If something is absent, write "Not stated".`
}

function buildDeckReaderRetryPrompt(previousOutput: string) {
  return `Your previous response was not valid JSON for the production deck reader.

Return exactly one raw JSON object and nothing else. The first character must be "{" and the last character must be "}".

Use this exact shape:
${DECK_READER_JSON_SHAPE}

Rules:
- Do not include markdown, code fences, headings, commentary, apologies, or explanations.
- Every key shown above is required.
- Array fields must be arrays of strings.
- If evidence is missing, write "Not stated".
- Do not invent facts.

Previous invalid output, for reference only:
${previousOutput.slice(0, 4000)}`
}

async function callGeminiDeckReader(input: {
  apiKey: string
  model: string
  mimeType: string
  fileUri: string
  prompt: string
}) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${input.model}:generateContent?key=${input.apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                file_data: {
                  mime_type: input.mimeType,
                  file_uri: input.fileUri,
                },
              },
              { text: input.prompt },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0,
          maxOutputTokens: 4096,
        },
      }),
    }
  )

  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const message = (payload as { error?: { message?: string } } | null)?.error?.message || `Deck reader failed with ${response.status}`
    throw new EvaluationAgentError(message, 'We could not read this pitch deck')
  }

  const text = (payload as { candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ text?: string }> } }> } | null)
    ?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim()

  if (!text) {
    throw new EvaluationAgentError(
      `Deck reader returned empty output${(payload as { candidates?: Array<{ finishReason?: string }> } | null)?.candidates?.[0]?.finishReason ? ` (${(payload as { candidates?: Array<{ finishReason?: string }> }).candidates?.[0]?.finishReason})` : ''}`,
      'We could not read this pitch deck'
    )
  }

  return { payload, text }
}

export async function readDeckWithVision(input: {
  fileUrl: string
  displayName?: string
  mimeType?: string
  model?: string
}): Promise<{
  evidence: DeckEvidence
  rawOutput: unknown
  model: string
  durationMs: number
}> {
  const mimeType = input.mimeType || 'application/pdf'
  const displayName = input.displayName ?? (mimeType.startsWith('image/') ? 'submission-image.png' : 'pitch-deck.pdf')
  const fileBytes = await fetchMaterialBytes(input.fileUrl)

  return readMaterialWithVision({
    fileBytes,
    displayName,
    mimeType,
    model: input.model,
  })
}

export async function readMaterialWithVision(input: {
  fileBytes: Uint8Array
  displayName?: string
  mimeType?: string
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
  const mimeType = input.mimeType || 'application/pdf'
  const displayName = input.displayName ?? (mimeType.startsWith('image/') ? 'submission-image.png' : 'pitch-material')

  const fileBytes = input.fileBytes
  const uploaded = await uploadMaterialFile(fileBytes, displayName, mimeType, apiKey)

  if (uploaded.state !== 'ACTIVE') {
    await waitForFileActive(uploaded.name, apiKey)
  }

  try {
    const first = await callGeminiDeckReader({
      apiKey,
      model,
      mimeType,
      fileUri: uploaded.uri,
      prompt: buildDeckReaderPrompt(),
    })

    let parsed: Partial<DeckEvidence>
    let rawOutput: unknown = first.payload
    try {
      parsed = parseJson<Partial<DeckEvidence>>(first.text, 'Deck reader')
    } catch (error) {
      console.warn('[evaluation-agent] Deck reader returned invalid JSON; retrying with stricter instructions')
      const retry = await callGeminiDeckReader({
        apiKey,
        model,
        mimeType,
        fileUri: uploaded.uri,
        prompt: buildDeckReaderRetryPrompt(first.text),
      })
      parsed = parseJson<Partial<DeckEvidence>>(retry.text, 'Deck reader JSON retry')
      rawOutput = {
        first_attempt: first.payload,
        first_attempt_text: first.text,
        retry_attempt: retry.payload,
      }
    }

    return {
      evidence: normalizeDeckEvidence(parsed),
      rawOutput,
      model,
      durationMs: Math.round(performance.now() - startedAt),
    }
  } finally {
    void deleteGeminiFile(uploaded.name, apiKey)
  }
}
