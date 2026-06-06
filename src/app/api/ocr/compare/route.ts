import { NextRequest, NextResponse } from 'next/server'
import { parsePdfWithModal } from '@/lib/ocr/modal-client'
import { requireRole } from '@/lib/server-auth'

export const runtime = 'nodejs'

type ParserResult = {
  ok: boolean
  provider: string
  duration_ms: number
  page_count: number | null
  model?: string
  text: string
  evaluation_text: string
  evaluation_text_truncated: boolean
  preview: string
  raw_preview?: string
  raw_truncated?: boolean
  truncated: boolean
  stats: TextStats
  quality: ParserQuality
  pages?: Array<{
    page_number: number
    char_count: number
    word_count: number
  }>
  error?: string
}

type ParserQuality = {
  status: 'good' | 'weak' | 'failed'
  message: string
}

type TextStats = {
  char_count: number
  word_count: number
  line_count: number
  unique_word_count: number
  avg_words_per_line: number
}

const PREVIEW_LIMIT = 30000
const EVALUATION_TEXT_LIMIT = 50000

function getTextStats(text: string): TextStats {
  const trimmed = text.trim()
  const words = trimmed.match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)?/g) || []
  const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0)
  const uniqueWords = new Set(words.map((word) => word.toLowerCase()))

  return {
    char_count: text.length,
    word_count: words.length,
    line_count: lines.length,
    unique_word_count: uniqueWords.size,
    avg_words_per_line: lines.length > 0 ? Number((words.length / lines.length).toFixed(1)) : 0,
  }
}

function previewText(text: string): Pick<ParserResult, 'preview' | 'truncated'> {
  if (text.length <= PREVIEW_LIMIT) {
    return { preview: text, truncated: false }
  }

  return {
    preview: text.slice(0, PREVIEW_LIMIT),
    truncated: true,
  }
}

function getEvaluationText(text: string): Pick<ParserResult, 'evaluation_text' | 'evaluation_text_truncated'> {
  if (text.length <= EVALUATION_TEXT_LIMIT) {
    return {
      evaluation_text: text,
      evaluation_text_truncated: false,
    }
  }

  return {
    evaluation_text: text.slice(0, EVALUATION_TEXT_LIMIT),
    evaluation_text_truncated: true,
  }
}

function getParserQuality(ok: boolean, stats: TextStats, pageCount: number | null, error?: string): ParserQuality {
  if (!ok) {
    return {
      status: 'failed',
      message: error || 'Parser failed.',
    }
  }

  if ((pageCount || 0) > 0 && stats.word_count === 0) {
    return {
      status: 'failed',
      message: 'No words were extracted. This parser is unusable for this PDF.',
    }
  }

  if ((pageCount || 0) > 0 && stats.word_count < (pageCount ?? 0) * 10) {
    return {
      status: 'weak',
      message: 'Very little text was extracted compared with the page count.',
    }
  }

  return {
    status: 'good',
    message: 'Parser returned usable text.',
  }
}

function wordSet(text: string): Set<string> {
  const words = text.toLowerCase().match(/[a-z0-9]+(?:[-'][a-z0-9]+)?/g) || []
  return new Set(words)
}

function compareWordOverlap(leftText: string, rightText: string) {
  const left = wordSet(leftText)
  const right = wordSet(rightText)
  if (left.size === 0 && right.size === 0) {
    return {
      shared_unique_words: 0,
      deepseek_only_unique_words: 0,
      native_only_unique_words: 0,
      jaccard_similarity: 0,
    }
  }

  let shared = 0
  left.forEach((word) => {
    if (right.has(word)) shared += 1
  })

  const union = left.size + right.size - shared
  return {
    shared_unique_words: shared,
    deepseek_only_unique_words: left.size - shared,
    native_only_unique_words: right.size - shared,
    jaccard_similarity: union > 0 ? Number((shared / union).toFixed(3)) : 0,
  }
}

function toPublicParserResult(result: ParserResult): Omit<ParserResult, 'text'> {
  const { text, ...publicResult } = result
  return publicResult
}

async function timedParser(
  provider: string,
  parser: () => Promise<{
    text: string
    page_count: number | null
    model?: string
    raw_text?: string
    pages?: ParserResult['pages']
  }>
): Promise<ParserResult> {
  const start = performance.now()

  try {
    const result = await parser()
    const duration = performance.now() - start
    const preview = previewText(result.text)
    const evaluationText = getEvaluationText(result.text)
    const rawPreview = result.raw_text ? previewText(result.raw_text) : null
    const stats = getTextStats(result.text)

    return {
      ok: true,
      provider,
      duration_ms: Math.round(duration),
      page_count: result.page_count,
      model: result.model,
      text: result.text,
      ...evaluationText,
      ...preview,
      raw_preview: rawPreview?.preview,
      raw_truncated: rawPreview?.truncated,
      stats,
      quality: getParserQuality(true, stats, result.page_count),
      pages: result.pages,
    }
  } catch (error) {
    const duration = performance.now() - start
    const message = error instanceof Error ? error.message : 'Parser failed'
    return {
      ok: false,
      provider,
      duration_ms: Math.round(duration),
      page_count: null,
      text: '',
      evaluation_text: '',
      evaluation_text_truncated: false,
      preview: '',
      truncated: false,
      stats: getTextStats(''),
      quality: getParserQuality(false, getTextStats(''), null, message),
      error: message,
    }
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['super_admin', 'admin', 'user', 'entrepreneur'])
  if ('response' in auth) return auth.response

  const body = await request.json().catch(() => ({}))
  const deckId = typeof body.deck_id === 'string' ? body.deck_id.trim() : ''
  if (!deckId) {
    return NextResponse.json({ error: 'deck_id is required' }, { status: 400 })
  }

  const { data: deck, error: deckError } = await auth.supabase
    .from('decks')
    .select('deck_id, file_url, content_type, submitted_by_user_id')
    .eq('deck_id', deckId)
    .single()

  if (deckError || !deck) {
    return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
  }

  if (auth.role === 'entrepreneur' && deck.submitted_by_user_id !== auth.user.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  if ((deck.content_type || 'pdf') !== 'pdf') {
    return NextResponse.json({ error: 'OCR comparison is only available for PDF decks' }, { status: 400 })
  }

  const [deepseek, native] = await Promise.all([
    timedParser('Modal DeepSeek-OCR', async () => {
      const result = await parsePdfWithModal({
        deckId,
        fileUrl: deck.file_url,
        maxPages: Number(process.env.OCR_MAX_PAGES || 40),
      })

      return {
        text: result.combined_markdown || '',
        raw_text: result.pages
          .map((page) => `## Page ${page.page_number}\n\n${String(page.raw_output?.raw_markdown || page.ocr_markdown || '')}`)
          .join('\n\n---\n\n'),
        page_count: result.page_count,
        model: result.model,
        pages: result.pages.map((page) => ({
          page_number: page.page_number,
          char_count: page.ocr_markdown.length,
          word_count: getTextStats(page.ocr_markdown).word_count,
        })),
      }
    }),
    timedParser('Native PDF text parser', async () => {
      const pdfResponse = await fetch(deck.file_url)
      if (!pdfResponse.ok) {
        throw new Error(`Failed to download PDF: ${pdfResponse.status}`)
      }

      const pdfBuffer = await pdfResponse.arrayBuffer()
      const { default: pdfParse } = await import('pdf-parse-fork')
      const pdfData = await pdfParse(new Uint8Array(pdfBuffer))

      return {
        text: (pdfData?.text || '').toString(),
        page_count: typeof pdfData?.numpages === 'number' ? pdfData.numpages : null,
      }
    }),
  ])

  return NextResponse.json({
    deck_id: deckId,
    generated_at: new Date().toISOString(),
    comparison: compareWordOverlap(deepseek.text, native.text),
    parsers: {
      deepseek: toPublicParserResult(deepseek),
      native: toPublicParserResult(native),
    },
  })
}
