export type DeckAnalysisQuestion = {
  id: string
  question: string
}

export type DeckAnalysisResult = {
  detected_title: string
  page_count_observed: number | null
  estimated_total_words: number | null
  target_market: string
  customer_segments: string[]
  one_sentence_summary: string
  section_summaries: Record<string, string>
  slide_summaries: Array<{
    page_number: number
    likely_section: string
    summary: string
    key_facts: string[]
    visual_notes: string
    confidence: 'low' | 'medium' | 'high'
  }>
  visual_counts: {
    infographic_count: number
    chart_graph_count: number
    data_table_count: number
    comparison_matrix_count: number
    screenshot_count: number
    photo_count: number
    diagram_flow_count: number
    text_box_card_count: number
    visual_heavy_page_count: number
    text_heavy_page_count: number
  }
  notable_numbers: string[]
  missing_information: string[]
  custom_answers: Array<{
    question_id: string
    question: string
    answer: string
    confidence: 'low' | 'medium' | 'high'
    evidence: string[]
  }>
  confidence: 'low' | 'medium' | 'high'
  manual_review_flags: string[]
  counting_notes: string
}

export type DeckQuestionAnswer = {
  answer: string
  confidence: 'low' | 'medium' | 'high'
  evidence: string[]
  missing_context: string[]
}

function getGeminiApiKey() {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured')
  }
  return apiKey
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

async function uploadMaterialFile(input: {
  fileBytes: Uint8Array
  displayName: string
  mimeType: string
  apiKey: string
}): Promise<{ uri: string; name: string; state: string }> {
  const boundary = `----GeminiBoundary${Date.now()}${Math.random().toString(16).slice(2)}`
  const metadata = JSON.stringify({ file: { display_name: input.displayName } })
  const enc = new TextEncoder()
  const preamble = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${input.mimeType}\r\n\r\n`
  )
  const postamble = enc.encode(`\r\n--${boundary}--`)
  const body = new Uint8Array(preamble.length + input.fileBytes.length + postamble.length)
  body.set(preamble, 0)
  body.set(input.fileBytes, preamble.length)
  body.set(postamble, preamble.length + input.fileBytes.length)

  const response = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${input.apiKey}`,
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
    const message = (payload as { error?: { message?: string } } | null)?.error?.message || response.status
    throw new Error(`Gemini upload failed: ${message}`)
  }

  const file = (payload as { file?: { uri?: string; name?: string; state?: string } } | null)?.file
  if (!file?.uri || !file?.name) throw new Error('Gemini upload returned no file reference')
  return { uri: file.uri, name: file.name, state: file.state || 'PROCESSING' }
}

async function waitForFileActive(fileName: string, apiKey: string): Promise<void> {
  const delays = [1000, 2000, 3000, 5000, 5000, 8000, 8000]
  for (const delay of delays) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`)
    if (!response.ok) continue
    const payload = await response.json().catch(() => null) as { state?: string } | null
    if (payload?.state === 'ACTIVE') return
    if (payload?.state === 'FAILED') throw new Error('Gemini file processing failed')
  }
  throw new Error('Gemini file processing timed out')
}

async function deleteGeminiFile(fileName: string, apiKey: string): Promise<void> {
  await fetch(`https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${apiKey}`, {
    method: 'DELETE',
  }).catch(() => undefined)
}

function extractResponseText(payload: unknown): string {
  return ((payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> } | null)
    ?.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text || '')
    .join('')
    .trim()
}

function normalizeQuestions(rawQuestions: DeckAnalysisQuestion[]): DeckAnalysisQuestion[] {
  return rawQuestions
    .filter((item) => item.question.trim())
    .slice(0, 12)
    .map((item, index) => ({
      id: item.id || `question_${index + 1}`,
      question: item.question.trim(),
    }))
}

function analysisPrompt(input: {
  deterministicPageCount?: number | null
  deterministicWordCount?: number | null
  questions: DeckAnalysisQuestion[]
}) {
  const questions = normalizeQuestions(input.questions)

  return `You are testing a no-judge deck analysis mode for TriEval.

Use only visible content in the attached file. Do not score, judge, recommend, approve, reject, or simulate investor reviewers.
Extract factual answers that help a user understand the deck.

Parser facts, if available:
- deterministic_page_count: ${input.deterministicPageCount ?? 'unknown'}
- deterministic_word_count: ${input.deterministicWordCount ?? 'unknown'}

Return strictly valid compact JSON in this exact shape:
{
  "detected_title": "project, company, topic, or Unknown",
  "page_count_observed": 0,
  "estimated_total_words": 0,
  "target_market": "target market or Not stated",
  "customer_segments": ["segment"],
  "one_sentence_summary": "single factual sentence",
  "section_summaries": {
    "problem": "summary or Not stated",
    "solution": "summary or Not stated",
    "market": "summary or Not stated",
    "customer": "summary or Not stated",
    "business_model": "summary or Not stated",
    "traction": "summary or Not stated",
    "competition": "summary or Not stated",
    "team": "summary or Not stated",
    "financials": "summary or Not stated",
    "ask": "summary or Not stated"
  },
  "slide_summaries": [
    {
      "page_number": 1,
      "likely_section": "cover/problem/solution/market/customer/business_model/traction/competition/team/financials/ask/other",
      "summary": "short factual summary",
      "key_facts": ["specific visible fact"],
      "visual_notes": "short note about visuals, charts, screenshots, tables, or layout",
      "confidence": "low/medium/high"
    }
  ],
  "visual_counts": {
    "infographic_count": 0,
    "chart_graph_count": 0,
    "data_table_count": 0,
    "comparison_matrix_count": 0,
    "screenshot_count": 0,
    "photo_count": 0,
    "diagram_flow_count": 0,
    "text_box_card_count": 0,
    "visual_heavy_page_count": 0,
    "text_heavy_page_count": 0
  },
  "notable_numbers": ["number and what it refers to"],
  "missing_information": ["important missing item"],
  "custom_answers": [
    {
      "question_id": "string",
      "question": "string",
      "answer": "answer using only the file",
      "confidence": "low/medium/high",
      "evidence": ["visible evidence"]
    }
  ],
  "confidence": "low/medium/high",
  "manual_review_flags": ["reason for human review"],
  "counting_notes": "short note about ambiguous visual/word/page counts"
}

Counting definitions:
- infographic_count: composed explanatory visuals where icons, layout, numbers, and labels act as one explanation. Exclude single charts, tables, screenshots, or normal slide layouts.
- chart_graph_count: quantitative bar, line, pie, area, scatter, funnel, forecast, market-size, traction, or financial charts. Exclude standalone big numbers.
- data_table_count: true structured tables with rows and columns. Exclude simple card grids.
- comparison_matrix_count: competitor matrices, feature matrices, 2x2 maps, quadrant maps.
- screenshot_count: product, app, website, dashboard, prototype, or UI screenshots.
- diagram_flow_count: process flows, customer journeys, architecture maps, relationship diagrams.

Custom questions to answer:
${questions.length ? JSON.stringify(questions) : '[]'}`
}

export async function analyzeDeckMaterial(input: {
  fileBytes: Uint8Array
  displayName: string
  mimeType: string
  deterministicPageCount?: number | null
  deterministicWordCount?: number | null
  questions?: DeckAnalysisQuestion[]
  model?: string
}): Promise<{ analysis: DeckAnalysisResult; rawOutput: unknown; model: string; durationMs: number }> {
  const startedAt = performance.now()
  const apiKey = getGeminiApiKey()
  const model = input.model || process.env.DECK_ANALYSIS_TEST_MODEL || process.env.EVALUATION_AGENT_VISION_MODEL || 'gemini-2.5-flash'
  const uploaded = await uploadMaterialFile({
    fileBytes: input.fileBytes,
    displayName: input.displayName,
    mimeType: input.mimeType,
    apiKey,
  })

  try {
    if (uploaded.state !== 'ACTIVE') await waitForFileActive(uploaded.name, apiKey)

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { file_data: { mime_type: input.mimeType, file_uri: uploaded.uri } },
              {
                text: analysisPrompt({
                  deterministicPageCount: input.deterministicPageCount,
                  deterministicWordCount: input.deterministicWordCount,
                  questions: input.questions || [],
                }),
              },
            ],
          }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0,
            maxOutputTokens: 16384,
          },
        }),
      }
    )

    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      const message = (payload as { error?: { message?: string } } | null)?.error?.message || response.status
      throw new Error(`Gemini analysis failed: ${message}`)
    }

    const responseText = extractResponseText(payload)
    if (!responseText) throw new Error('Gemini analysis returned empty output')

    return {
      analysis: parseJson<DeckAnalysisResult>(responseText, 'Deck analysis'),
      rawOutput: payload,
      model,
      durationMs: Math.round(performance.now() - startedAt),
    }
  } finally {
    void deleteGeminiFile(uploaded.name, apiKey)
  }
}

export async function answerDeckQuestion(input: {
  analysis: DeckAnalysisResult
  question: string
  model?: string
}): Promise<{ result: DeckQuestionAnswer; model: string }> {
  const apiKey = getGeminiApiKey()
  const model = input.model || process.env.DECK_ANALYSIS_TEST_MODEL || 'gemini-2.5-flash'
  const compactAnalysis = JSON.stringify(input.analysis).slice(0, 60000)

  const prompt = `Answer one user question using only this saved deck analysis JSON.

Do not score, judge, recommend, approve, reject, or add outside facts. If the analysis does not contain enough evidence, say so.

Question: ${input.question}

Deck analysis JSON:
${compactAnalysis}

Return strictly valid JSON:
{
  "answer": "direct answer",
  "confidence": "low/medium/high",
  "evidence": ["specific evidence from the analysis"],
  "missing_context": ["missing context if any"]
}`

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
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
    const message = (payload as { error?: { message?: string } } | null)?.error?.message || response.status
    throw new Error(`Gemini question answer failed: ${message}`)
  }

  const responseText = extractResponseText(payload)
  if (!responseText) throw new Error('Gemini question answer returned empty output')

  return {
    result: parseJson<DeckQuestionAnswer>(responseText, 'Deck question answer'),
    model,
  }
}
