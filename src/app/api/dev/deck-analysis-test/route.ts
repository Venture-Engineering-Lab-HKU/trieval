import { NextRequest, NextResponse } from 'next/server'
import { analyzeDeckMaterial, answerDeckQuestion, type DeckAnalysisQuestion, type DeckAnalysisResult } from '@/lib/deck-analysis/test-analyzer'

export const runtime = 'nodejs'
export const maxDuration = 120

const MAX_FILE_BYTES = 30 * 1024 * 1024

function routeEnabled() {
  return process.env.NODE_ENV !== 'production' || process.env.DECK_ANALYSIS_TEST_ENABLED === '1'
}

function countWords(text: string): number {
  const matches = text.match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*/g)
  return matches ? matches.length : 0
}

function parseQuestions(value: FormDataEntryValue | null): DeckAnalysisQuestion[] {
  if (typeof value !== 'string') return []

  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 12)
    .map((question, index) => ({
      id: `question_${index + 1}`,
      question,
    }))
}

function supportedMimeType(file: File): string | null {
  const lowerName = file.name.toLowerCase()

  if (file.type === 'application/pdf' || lowerName.endsWith('.pdf')) return 'application/pdf'
  if (file.type === 'image/png' || lowerName.endsWith('.png')) return 'image/png'
  if (file.type === 'image/jpeg' || lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg'
  if (file.type === 'image/webp' || lowerName.endsWith('.webp')) return 'image/webp'

  return null
}

async function getDeterministicPdfStats(fileBytes: Uint8Array, mimeType: string) {
  if (mimeType !== 'application/pdf') {
    return {
      page_count: mimeType.startsWith('image/') ? 1 : null,
      word_count: null,
      char_count: null,
      extraction_status: mimeType.startsWith('image/') ? 'image_no_text_parse' : 'not_supported',
    }
  }

  try {
    const pdfParse = (await import('pdf-parse-fork')).default
    const parsed = await pdfParse(Buffer.from(fileBytes))
    const text = String(parsed?.text || '').trim()
    return {
      page_count: typeof parsed?.numpages === 'number' ? parsed.numpages : null,
      word_count: countWords(text),
      char_count: text.length,
      extraction_status: text.length >= 80 ? 'ok' : 'low_text',
    }
  } catch (error) {
    return {
      page_count: null,
      word_count: null,
      char_count: null,
      extraction_status: 'failed',
      extraction_error: error instanceof Error ? error.message : String(error),
    }
  }
}

async function handleAsk(request: NextRequest) {
  const body = await request.json().catch(() => null) as {
    action?: string
    analysis?: DeckAnalysisResult
    question?: string
  } | null

  const question = typeof body?.question === 'string' ? body.question.trim() : ''
  if (!body?.analysis || !question) {
    return NextResponse.json({ error: 'analysis and question are required' }, { status: 400 })
  }

  const answer = await answerDeckQuestion({
    analysis: body.analysis,
    question,
  })

  return NextResponse.json({
    ok: true,
    ...answer,
  })
}

async function handleAnalyze(request: NextRequest) {
  const formData = await request.formData().catch(() => null)
  if (!formData) {
    return NextResponse.json({ error: 'Expected multipart/form-data' }, { status: 400 })
  }

  const fileEntry = formData.get('file')
  if (!fileEntry || typeof fileEntry === 'string') {
    return NextResponse.json({ error: 'A PDF or image file is required' }, { status: 400 })
  }

  const file = fileEntry as File
  const mimeType = supportedMimeType(file)
  if (!mimeType) {
    return NextResponse.json({ error: 'Only PDF, PNG, JPG, and WebP files are supported for this test page' }, { status: 415 })
  }

  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ error: 'File is too large for the MVP test route. Use a file under 30 MB.' }, { status: 413 })
  }

  const fileBytes = new Uint8Array(await file.arrayBuffer())
  const deterministic = await getDeterministicPdfStats(fileBytes, mimeType)
  const questions = parseQuestions(formData.get('questions'))

  const analysis = await analyzeDeckMaterial({
    fileBytes,
    displayName: file.name || 'deck-analysis-test',
    mimeType,
    deterministicPageCount: deterministic.page_count,
    deterministicWordCount: deterministic.word_count,
    questions,
  })

  return NextResponse.json({
    ok: true,
    file: {
      name: file.name,
      size: file.size,
      type: mimeType,
    },
    deterministic,
    ...analysis,
  })
}

export async function POST(request: NextRequest) {
  if (!routeEnabled()) {
    return NextResponse.json({ error: 'Deck analysis test route is disabled' }, { status: 404 })
  }

  try {
    const contentType = request.headers.get('content-type') || ''
    if (contentType.includes('application/json')) return handleAsk(request)
    return handleAnalyze(request)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Deck analysis test failed'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
