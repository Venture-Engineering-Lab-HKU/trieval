import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'

export const runtime = 'nodejs'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  try {
    const resolvedParams = await params
    const deckId = resolvedParams.id

    const body = await request.json().catch(() => ({}))
    const force = body?.force === true
    const whisperProvider = body?.whisper_provider === 'openai' ? 'openai' : undefined
    const model = typeof body?.model === 'string' ? body.model : undefined

    const { runVideoPipeline } = await import('@/lib/media/video-pipeline')
    const result = await runVideoPipeline(deckId, auth.supabase, {
      force,
      model,
      whisperProvider,
    })

    return NextResponse.json({
      success: true,
      cached: result.cached,
      summary: result.summary,
      evidence_text: result.evidenceText,
      normalized_output: result.normalizedOutput,
      model_used: result.modelUsed,
      transcript: result.transcript
        ? {
            text: result.transcript.text,
            provider: result.transcript.provider,
            model: result.transcript.model,
            segment_count: result.transcript.segments?.length ?? 0,
          }
        : null,
      visual_raw: result.visualRaw ?? null,
      gemini_file_name: result.geminiFileName ?? null,
      gemini_file_uri: result.geminiFileUri ?? null,
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to analyze video' },
      { status: 500 }
    )
  }
}
