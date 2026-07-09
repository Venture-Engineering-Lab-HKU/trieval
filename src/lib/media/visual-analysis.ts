/* eslint-disable @typescript-eslint/no-explicit-any */
import { evaluateWithOpenAI } from '../llm/openai'
import { supabase } from '../supabase'
import { getEffectiveEvaluationSettings } from '../profiles/settings-manager'
import { DEFAULT_LLM_PROVIDER, LLM_CONFIGS, isKnownLLMProvider } from '../llm/llm-providers'
import type { LLMProvider, VisualAnalysisSlideFinding } from '../types'
import type { SupabaseClient } from '@supabase/supabase-js'

const DEFAULT_VISUAL_PROMPT = `You are an expert venture design partner who evaluates the visual quality of startup pitch decks. Review the deck content below plus the file reference and provide JSON feedback describing overall design strengths/weaknesses along with detailed slide notes.

Return JSON using this exact schema:
{
  "overall_visual_score": number (0-10),
  "summary": "short paragraph summary",
  "themes": ["theme 1", "theme 2"],
  "recommendations": ["action 1", "action 2"],
  "slides": [
    {
      "slide_number": number,
      "title_guess": "optional short slide name",
      "issues": ["issue 1", "issue 2"],
      "highlights": ["positive detail"],
      "severity": "low|medium|high"
    }
  ]
}

Deck content:
{{deck_content}}

Deck file URL (for reference if the model can inspect links): {{deck_url}}`

const VISUAL_ANALYSIS_SCHEMA = {
  type: 'object',
  required: ['overall_visual_score', 'summary', 'slides', 'themes', 'recommendations'],
  additionalProperties: false,
  properties: {
    overall_visual_score: { type: 'number' },
    summary: { type: 'string' },
    themes: {
      type: 'array',
      items: { type: 'string' }
    },
    recommendations: {
      type: 'array',
      items: { type: 'string' }
    },
    slides: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        required: ['slide_number', 'issues'],
        additionalProperties: false,
        properties: {
          slide_number: { type: 'number' },
          title_guess: { type: 'string' },
          issues: {
            type: 'array',
            items: { type: 'string' }
          },
          highlights: {
            type: 'array',
            items: { type: 'string' }
          },
          severity: {
            type: 'string',
            enum: ['low', 'medium', 'high']
          }
        }
      }
    }
  }
}

function buildVisualPrompt(template: string, deckText: string, fileUrl: string): string {
  const safeText = deckText.length > 15000 ? `${deckText.slice(0, 15000)}...` : deckText
  return template
    .replace('{{deck_content}}', safeText)
    .replace('{{deck_url}}', fileUrl || 'N/A')
}

export async function generateVisualAnalysisReport(params: {
  deckId: string
  teamId: string
  deckText: string
  fileUrl: string
  llmModel?: string
  dbClient?: SupabaseClient
}): Promise<void> {
  const { deckId, teamId, deckText, fileUrl, llmModel, dbClient } = params
  const db = dbClient || supabase

  if (!deckText || deckText.trim().length === 0) {
    console.warn('[VisualAnalysis] Skipping visual analysis because deck text is empty')
    return
  }

  const settings = await getEffectiveEvaluationSettings(teamId, db)
  const template = settings?.visual_analysis_prompt_template || DEFAULT_VISUAL_PROMPT
  const prompt = buildVisualPrompt(template, deckText, fileUrl)
  const requestedModel = isKnownLLMProvider(llmModel) ? llmModel : null
  const defaultModel = settings?.default_llm_provider || DEFAULT_LLM_PROVIDER
  const selectedModel = requestedModel || defaultModel
  const model = LLM_CONFIGS[selectedModel as LLMProvider]?.supportsVision
    ? selectedModel
    : process.env.VISUAL_ANALYSIS_MODEL || 'openai-gpt4o-mini'

  try {
    const response: any = await evaluateWithOpenAI(prompt, model, VISUAL_ANALYSIS_SCHEMA, {
      schemaName: 'visual_analysis'
    })
    const slideFindings: VisualAnalysisSlideFinding[] = Array.isArray(response?.slides)
      ? response.slides
      : []

    await db
      .from('visual_analyses')
      .upsert({
        deck_id: deckId,
        model_used: model,
        prompt_used: prompt,
        summary: response?.summary || 'Visual analysis generated.',
        themes: response?.themes || [],
        recommendations: response?.recommendations || [],
        slide_findings: slideFindings,
        overall_visual_score: response?.overall_visual_score ?? null,
      }, { onConflict: 'deck_id' })
  } catch (error) {
    console.error('[VisualAnalysis] Failed to generate visual analysis:', error)
  }
}
