import { NextRequest, NextResponse } from 'next/server'
import { adminRoles, requireRole } from '@/lib/server-auth'
import {
  GEMINI_DIRECT_JUDGES,
  GEMINI_DIRECT_PROMPT_VARIANTS,
  GEMINI_DIRECT_RUBRICS,
  runGeminiDirectPdfLab,
} from '@/lib/evaluation-agent/gemini-direct-pdf-lab'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const MAX_FILE_BYTES = 80 * 1024 * 1024

function labIsEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.EVALUATION_LAB_ENABLED === '1'
}

function parseList(value: FormDataEntryValue | null): string[] | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : undefined
  } catch {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }
}

function parseRunMode(value: FormDataEntryValue | null): 'fast' | 'full' {
  return value === 'full' ? 'full' : 'fast'
}

export async function GET() {
  if (!labIsEnabled()) {
    return NextResponse.json(
      { error: 'Gemini PDF lab is disabled. Set EVALUATION_LAB_ENABLED=1 to enable it.' },
      { status: 404 }
    )
  }

  return NextResponse.json({
    ok: true,
    endpoint: '/api/dev/gemini-direct-pdf-lab',
    run_modes: ['fast', 'full'],
    prompt_variants: GEMINI_DIRECT_PROMPT_VARIANTS,
    rubrics: GEMINI_DIRECT_RUBRICS.map((rubric) => ({
      id: rubric.id,
      name: rubric.name,
      purpose: rubric.purpose,
      criteria_count: rubric.criteria.length,
    })),
    judges: GEMINI_DIRECT_JUDGES.map((judge) => ({
      id: judge.id,
      name: judge.name,
      role: judge.role,
      title: judge.title,
    })),
  })
}

export async function POST(request: NextRequest) {
  if (!labIsEnabled()) {
    return NextResponse.json(
      { error: 'Gemini PDF lab is disabled. Set EVALUATION_LAB_ENABLED=1 to enable it.' },
      { status: 404 }
    )
  }

  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  try {
    const formData = await request.formData()
    const file = formData.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Upload a PDF file.' }, { status: 400 })
    }
    if (file.size <= 0) {
      return NextResponse.json({ error: 'The uploaded file is empty.' }, { status: 400 })
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'The uploaded file is too large for the lab.' }, { status: 400 })
    }

    const mimeType = file.type || 'application/pdf'
    if (mimeType !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      return NextResponse.json({ error: 'The Gemini PDF lab currently accepts PDF files only.' }, { status: 400 })
    }

    const model = typeof formData.get('model') === 'string'
      ? String(formData.get('model')).trim()
      : undefined

    const result = await runGeminiDirectPdfLab({
      fileBytes: new Uint8Array(await file.arrayBuffer()),
      fileName: file.name || 'manual-test.pdf',
      mimeType: 'application/pdf',
      model,
      runMode: parseRunMode(formData.get('run_mode')),
      promptVariant: typeof formData.get('prompt_variant') === 'string'
        ? String(formData.get('prompt_variant')) as Parameters<typeof runGeminiDirectPdfLab>[0]['promptVariant']
        : undefined,
      rubricIds: parseList(formData.get('rubric_ids')),
      judgeIds: parseList(formData.get('judge_ids')),
    })

    return NextResponse.json(result)
  } catch (error) {
    console.error('[gemini-direct-pdf-lab] failed', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Gemini direct PDF lab failed' },
      { status: 500 }
    )
  }
}
