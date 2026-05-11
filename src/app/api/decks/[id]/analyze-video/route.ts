import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'

export const runtime = 'nodejs'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }

  try {
    const resolvedParams = await params
    const deckId = resolvedParams.id
    const { ensureVideoAnalysisForDeck } = await import('@/lib/gemini-video')
    const analysis = await ensureVideoAnalysisForDeck(deckId, auth.supabase)

    return NextResponse.json({
      success: true,
      cached: analysis.cached,
      summary: analysis.summary,
      evidence_text: analysis.evidenceText,
      normalized_output: analysis.normalizedOutput,
      model_used: analysis.modelUsed,
      gemini_file_name: analysis.geminiFileName,
      gemini_file_uri: analysis.geminiFileUri,
    })
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Failed to analyze video',
      },
      { status: 500 }
    )
  }
}
