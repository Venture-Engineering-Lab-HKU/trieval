import { NextRequest, NextResponse } from 'next/server'
import { runEvaluationLab } from '@/lib/evaluation-agent/evaluation-lab'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function labIsEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.EVALUATION_LAB_ENABLED === '1'
}

export async function POST(request: NextRequest) {
  if (!labIsEnabled()) {
    return NextResponse.json(
      { error: 'Evaluation lab is disabled. Set EVALUATION_LAB_ENABLED=1 to enable it.' },
      { status: 404 }
    )
  }

  const body = await request.json().catch(() => ({}))

  try {
    const result = await runEvaluationLab({
      paths: Array.isArray(body.paths) ? body.paths : undefined,
      directory: typeof body.directory === 'string' ? body.directory : undefined,
      mode: typeof body.mode === 'string' ? body.mode : undefined,
      provider: typeof body.provider === 'string' ? body.provider : undefined,
      judgeCount: Number.isFinite(Number(body.judge_count)) ? Number(body.judge_count) : undefined,
      runsPerFile: Number.isFinite(Number(body.runs_per_file)) ? Number(body.runs_per_file) : undefined,
      maxFiles: Number.isFinite(Number(body.max_files)) ? Number(body.max_files) : undefined,
      maxTextChars: Number.isFinite(Number(body.max_text_chars)) ? Number(body.max_text_chars) : undefined,
      pipeline: typeof body.pipeline === 'string' ? body.pipeline : undefined,
    })

    return NextResponse.json(result)
  } catch (error) {
    console.error('[evaluation-lab] failed', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Evaluation lab failed' },
      { status: 500 }
    )
  }
}

export async function GET() {
  if (!labIsEnabled()) {
    return NextResponse.json(
      { error: 'Evaluation lab is disabled. Set EVALUATION_LAB_ENABLED=1 to enable it.' },
      { status: 404 }
    )
  }

  return NextResponse.json({
    ok: true,
    endpoint: '/api/dev/evaluation-lab',
    method: 'POST',
    example: {
      directory: '../pitch_deck_pdf_evaluation_workspace/downloads',
      provider: 'deepseek',
      judge_count: 3,
      runs_per_file: 2,
      max_files: 2,
      pipeline: 'calibrated',
    },
  })
}
