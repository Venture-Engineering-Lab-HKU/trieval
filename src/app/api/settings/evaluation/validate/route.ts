import { NextRequest, NextResponse } from 'next/server'
import { validateMetrics, validatePromptTemplate } from '@/lib/settings-manager'
import { EvaluationMetric } from '@/lib/types'
import { requireRole } from '@/lib/server-auth'

/**
 * POST /api/settings/evaluation/validate
 * Validate metrics and/or prompt template before saving
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, ['admin'])
  if ('response' in auth) {
    return auth.response
  }

  try {
    const body = await request.json()
    const { metrics, promptTemplate } = body

    const results: {
      metricsValidation?: { valid: boolean; errors: string[]; warnings: string[] }
      promptValidation?: { valid: boolean; errors: string[]; warnings: string[] }
    } = {}

    if (metrics) {
      results.metricsValidation = validateMetrics(metrics as EvaluationMetric[])
    }

    if (promptTemplate) {
      results.promptValidation = validatePromptTemplate(promptTemplate as string)
    }

    const allValid =
      (!results.metricsValidation || results.metricsValidation.valid) &&
      (!results.promptValidation || results.promptValidation.valid)

    return NextResponse.json({
      valid: allValid,
      ...results,
    })
  } catch (error) {
    console.error('Error validating settings:', error)
    return NextResponse.json(
      { error: 'Failed to validate settings' },
      { status: 500 }
    )
  }
}
