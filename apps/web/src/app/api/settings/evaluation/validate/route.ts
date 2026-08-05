import { NextRequest, NextResponse } from 'next/server'
import {
  validateMetrics,
  validatePromptTemplate,
  validateVisualPromptTemplate,
} from '@/lib/profiles/settings-manager'
import { isKnownLLMProvider } from '@/lib/llm/llm-providers'
import { EvaluationMetric } from '@/lib/types'
import { requireRole, superAdminOnly } from '@/lib/server-auth'

/**
 * POST /api/settings/evaluation/validate
 * Validate metrics and/or prompt template before saving (super_admin only)
 */
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) {
    return auth.response
  }

  try {
    const body = await request.json()
    const { metrics, promptTemplate, visualPromptTemplate, defaultLlmProvider } = body

    const results: {
      metricsValidation?: { valid: boolean; errors: string[]; warnings: string[] }
      promptValidation?: { valid: boolean; errors: string[]; warnings: string[] }
      visualPromptValidation?: { valid: boolean; errors: string[]; warnings: string[] }
      providerValidation?: { valid: boolean; errors: string[]; warnings: string[] }
    } = {}

    if (metrics) {
      results.metricsValidation = validateMetrics(metrics as EvaluationMetric[])
    }

    if (promptTemplate) {
      results.promptValidation = validatePromptTemplate(promptTemplate as string)
    }

    if (visualPromptTemplate) {
      results.visualPromptValidation = validateVisualPromptTemplate(visualPromptTemplate as string)
    }

    if (defaultLlmProvider !== undefined) {
      results.providerValidation = isKnownLLMProvider(defaultLlmProvider)
        ? { valid: true, errors: [], warnings: [] }
        : { valid: false, errors: ['Invalid LLM provider'], warnings: [] }
    }

    const allValid =
      (!results.metricsValidation || results.metricsValidation.valid) &&
      (!results.promptValidation || results.promptValidation.valid) &&
      (!results.visualPromptValidation || results.visualPromptValidation.valid) &&
      (!results.providerValidation || results.providerValidation.valid)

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
