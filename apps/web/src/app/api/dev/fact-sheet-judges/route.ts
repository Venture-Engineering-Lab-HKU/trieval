import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import { FACT_SHEET_VERSION } from '@/lib/evaluation-agent/fact-sheet/questions'
import { FACT_SHEET_READERS } from '@/lib/evaluation-agent/fact-sheet/readers'
import {
  DEFAULT_FACT_SHEET_RUNS,
  FACT_SHEET_RUN_OPTIONS,
  FACT_SHEET_TEXT_LIMIT,
  FactSheetInputError,
  MIN_FACT_SHEET_TEXT,
  missingReaderKeys,
  normalizeRunCount,
  runFactSheetJudges,
} from '@/lib/evaluation-agent/fact-sheet/run'
import type { FactJudgeLabConfig } from '@/lib/evaluation-agent/fact-sheet/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Vercel refuses request bodies over 4.5 MB before this route runs.
const MAX_PDF_BYTES = 4 * 1024 * 1024
const MAX_PASTED_CHARACTERS = 200_000
const DISABLED_MESSAGE = 'The fact-sheet judge lab is disabled. Set EVALUATION_LAB_ENABLED=1 to enable it.'

function labIsEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.EVALUATION_LAB_ENABLED === '1'
}

function failure(message: string, status: number) {
  return NextResponse.json({ error: message }, { status })
}

async function readPdfText(file: File): Promise<{ text: string; pages: number | null }> {
  const pdfParse = (await import('pdf-parse-fork')).default
  const data = await pdfParse(new Uint8Array(await file.arrayBuffer()))
  return {
    text: String(data?.text || ''),
    pages: typeof data?.numpages === 'number' ? data.numpages : null,
  }
}

export async function GET(request: NextRequest) {
  if (!labIsEnabled()) return failure(DISABLED_MESSAGE, 404)
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const config: FactJudgeLabConfig = {
    ok: true,
    version: FACT_SHEET_VERSION,
    readers: FACT_SHEET_READERS.map((reader) => ({
      id: reader.id,
      name: reader.name,
      model: reader.model,
      envKey: reader.envKey,
      configured: reader.configured(),
    })),
    runOptions: [...FACT_SHEET_RUN_OPTIONS],
    defaultRuns: DEFAULT_FACT_SHEET_RUNS,
    maxPdfBytes: MAX_PDF_BYTES,
    textLimit: FACT_SHEET_TEXT_LIMIT,
    minTextCharacters: MIN_FACT_SHEET_TEXT,
  }
  return NextResponse.json(config)
}

export async function POST(request: NextRequest) {
  if (!labIsEnabled()) return failure(DISABLED_MESSAGE, 404)
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const missing = missingReaderKeys()
  if (missing.length) return failure(`Set these server keys first: ${missing.join(', ')}`, 503)

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return failure('Send the deck as form data.', 400)
  }

  const file = formData.get('file')
  const pasted = formData.get('text')
  const label = formData.get('name')
  let text: string
  let source: 'pdf' | 'text'
  let name: string | null
  let pages: number | null = null

  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_PDF_BYTES) {
      return failure('The lab accepts PDFs up to 4 MB. For a bigger deck, paste its text instead.', 413)
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      return failure('Upload a PDF file.', 400)
    }
    try {
      const pdf = await readPdfText(file)
      text = pdf.text
      pages = pdf.pages
    } catch (error) {
      console.error('[fact-sheet-judges] PDF text extraction failed', error)
      return failure('Could not read text from this PDF. Paste the deck text instead.', 400)
    }
    source = 'pdf'
    name = file.name || 'deck.pdf'
  } else if (typeof pasted === 'string' && pasted.trim()) {
    if (pasted.length > MAX_PASTED_CHARACTERS) return failure('The pasted text is too long for the lab.', 413)
    text = pasted
    source = 'text'
    name = typeof label === 'string' ? label.trim().slice(0, 120) || null : null
  } else {
    return failure('Upload a PDF or paste the deck text.', 400)
  }

  try {
    const result = await runFactSheetJudges({
      text,
      source,
      name,
      pages,
      runsPerReader: normalizeRunCount(formData.get('runs')),
    })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof FactSheetInputError) return failure(error.message, 400)
    console.error('[fact-sheet-judges] run failed', error)
    return failure(error instanceof Error ? error.message : 'The fact-sheet run failed.', 500)
  }
}
