import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import {
  GEMINI_DIRECT_PROMPT_VARIANTS,
  type GeminiDirectJudge,
  type GeminiDirectPromptVariant,
  runGeminiDirectPdfLab,
} from '@/lib/evaluation-agent/gemini-direct-pdf-lab'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const MAX_FILE_BYTES = 80 * 1024 * 1024

function labIsEnabled() {
  return process.env.NODE_ENV !== 'production'
}

function allowedRoots() {
  return [
    path.resolve(process.env.TRIEVAL_EXPERIMENT_PDF_ROOT || path.join(process.cwd(), '..', 'pitch_deck_pdf_evaluation_workspace')),
    path.resolve(process.cwd(), 'public', 'examples'),
    path.resolve(process.cwd(), 'reports', 'trieval-experiment', 'pdf-variants'),
  ]
}

function isInside(candidate: string, root: string) {
  const relative = path.relative(root, candidate)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

function resolvePdfPath(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('file_path is required')
  const roots = allowedRoots()
  const candidate = path.resolve(path.isAbsolute(value) ? value : path.join(roots[0], value))
  if (!roots.some((root) => isInside(candidate, root))) {
    throw new Error('file_path must be inside the configured pitch-deck workspace or experiment report directory')
  }
  if (!candidate.toLowerCase().endsWith('.pdf')) throw new Error('file_path must reference a PDF')
  return candidate
}

function shortText(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`judge.${field} is required`)
  const normalized = value.trim()
  if (normalized.length > 600) throw new Error(`judge.${field} must be 600 characters or fewer`)
  return normalized
}

function parseJudge(value: unknown): GeminiDirectJudge | undefined {
  if (value === undefined || value === null) return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('judge must be an object')
  const judge = value as Record<string, unknown>
  return {
    id: shortText(judge.id, 'id'),
    name: shortText(judge.name, 'name'),
    role: shortText(judge.role, 'role'),
    title: shortText(judge.title, 'title'),
    expertise: shortText(judge.expertise, 'expertise'),
    personality: shortText(judge.personality, 'personality'),
    strategy: shortText(judge.strategy, 'strategy'),
  }
}

function parseStringList(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).map((item) => item.trim())
    : undefined
}

function parsePromptVariant(value: unknown): GeminiDirectPromptVariant | undefined {
  return GEMINI_DIRECT_PROMPT_VARIANTS.some((variant) => variant.id === value)
    ? value as GeminiDirectPromptVariant
    : undefined
}

export async function GET() {
  if (!labIsEnabled()) {
    return NextResponse.json({ error: 'TriEval experiment API is local-development only.' }, { status: 404 })
  }
  return NextResponse.json({
    ok: true,
    endpoint: '/api/dev/trieval-experiment',
    method: 'POST',
    allowed_roots: allowedRoots(),
    prompt_variants: GEMINI_DIRECT_PROMPT_VARIANTS,
    example: {
      file_path: 'downloads/assignment-list-drive-v1/cohort_1-_a5/example.pdf',
      model: 'gemini-3-flash-preview',
      run_mode: 'fast',
      prompt_variant: 'p3_structured',
      experiment_id: 'model-gemini-3-flash-preview',
    },
  })
}

export async function POST(request: NextRequest) {
  if (!labIsEnabled()) {
    return NextResponse.json({ error: 'TriEval experiment API is local-development only.' }, { status: 404 })
  }

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Expected a JSON request body.' }, { status: 400 })
  }

  try {
    const input = body as Record<string, unknown>
    const pdfPath = resolvePdfPath(input.file_path)
    const fileStat = await stat(pdfPath)
    if (!fileStat.isFile() || fileStat.size <= 0) throw new Error('file_path does not reference a non-empty file')
    if (fileStat.size > MAX_FILE_BYTES) throw new Error('PDF exceeds the 80 MB experiment limit')

    const judge = parseJudge(input.judge)
    const result = await runGeminiDirectPdfLab({
      fileBytes: new Uint8Array(await readFile(pdfPath)),
      fileName: path.basename(pdfPath),
      mimeType: 'application/pdf',
      model: typeof input.model === 'string' ? input.model : undefined,
      runMode: input.run_mode === 'full' ? 'full' : 'fast',
      promptVariant: parsePromptVariant(input.prompt_variant),
      rubricIds: parseStringList(input.rubric_ids),
      judges: judge ? [judge] : undefined,
      judgeIds: judge ? [judge.id] : parseStringList(input.judge_ids),
    })

    return NextResponse.json({
      experiment_id: typeof input.experiment_id === 'string' ? input.experiment_id : null,
      factor: typeof input.factor === 'string' ? input.factor : null,
      level: typeof input.level === 'string' ? input.level : null,
      source_file_path: pdfPath,
      ...result,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'TriEval experiment failed'
    console.error('[trieval-experiment] failed', message)
    const status = /required|must|exceeds|does not|expected/i.test(message) ? 400 : 500
    return NextResponse.json({ error: message }, { status })
  }
}
