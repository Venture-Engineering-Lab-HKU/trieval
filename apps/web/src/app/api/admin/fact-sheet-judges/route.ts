import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import { FACT_SHEET_LAB_CONFIG } from '@/lib/evaluation-agent/fact-sheet/config'
import { jevTieBreaker } from '@/lib/evaluation-agent/fact-sheet/jev'
import { FACT_SHEET_VERSION } from '@/lib/evaluation-agent/fact-sheet/questions'
import { FACT_SHEET_READERS } from '@/lib/evaluation-agent/fact-sheet/readers'
import {
  FactSheetInputError,
  missingReaderKeys,
  normalizeRunCount,
  runFactSheetJudges,
} from '@/lib/evaluation-agent/fact-sheet/run'
import type { FactJudgeLabConfig } from '@/lib/evaluation-agent/fact-sheet/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// Next.js needs a literal here; the run budget in config.ts stays below it.
export const maxDuration = 300

// An admin lab, not a dev-only API: it serves super_admin on the deployment,
// and its on/off switch and limits are in config.ts, not the environment.
const LIMITS = FACT_SHEET_LAB_CONFIG.input
const RECOMMENDATION_WRITER = FACT_SHEET_READERS.find((reader) => reader.id === FACT_SHEET_LAB_CONFIG.recommendations.writer) ?? null

function failure(message: string, status: number) {
  return NextResponse.json({ error: message }, { status })
}

function labIsOff() {
  return failure('The fact-sheet judge lab is turned off.', 404)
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
  if (!FACT_SHEET_LAB_CONFIG.enabled) return labIsOff()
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
    tieBreaker: {
      name: jevTieBreaker.name,
      model: jevTieBreaker.model,
      envKey: jevTieBreaker.envKey,
      configured: jevTieBreaker.configured(),
    },
    recommendationWriter: RECOMMENDATION_WRITER ? { name: RECOMMENDATION_WRITER.name, model: RECOMMENDATION_WRITER.model } : null,
    runOptions: [...FACT_SHEET_LAB_CONFIG.runs.options],
    defaultRuns: FACT_SHEET_LAB_CONFIG.runs.default,
    maxPdfBytes: LIMITS.maxPdfBytes,
    textLimit: LIMITS.maxDeckCharacters,
    minTextCharacters: LIMITS.minDeckCharacters,
  }
  return NextResponse.json(config)
}

export async function POST(request: NextRequest) {
  if (!FACT_SHEET_LAB_CONFIG.enabled) return labIsOff()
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
    if (file.size > LIMITS.maxPdfBytes) {
      return failure(`The lab accepts PDFs up to ${LIMITS.maxPdfBytes / 1024 / 1024} MB. For a bigger deck, paste its text instead.`, 413)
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
    if (pasted.length > LIMITS.maxPastedCharacters) return failure('The pasted text is too long for the lab.', 413)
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
      // Optional: without its key, disputed facts keep the lower answer.
      jev: jevTieBreaker,
      writer: RECOMMENDATION_WRITER,
    })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof FactSheetInputError) return failure(error.message, 400)
    console.error('[fact-sheet-judges] run failed', error)
    return failure(error instanceof Error ? error.message : 'The fact-sheet run failed.', 500)
  }
}
