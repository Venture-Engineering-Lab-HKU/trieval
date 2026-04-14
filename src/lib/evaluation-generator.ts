/* eslint-disable @typescript-eslint/no-explicit-any */
import { evaluateWithOpenAI } from './openai'
import { evaluateWithDeepSeek } from './deepseek'
import { evaluateWithGroq, getGroqModel } from './groq'
import { supabase } from './supabase'
import { generateAdvancedEvaluation } from './advanced-scoring'
import { getEffectiveEvaluationSettings } from './settings-manager'
import { ensureVideoAnalysisForDeck } from './gemini-video'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  generatePromptFromTemplate,
  parseDynamicEvaluation,
  calculateWeightedScore,
  generateEvaluationSchema,
} from './prompt-generator'
import type { Judge, DetailedEvaluationResult, LLMProvider, EvaluationMetric } from './types'
import { generateVisualAnalysisReport } from './visual-analysis'

/**
 * Generate evaluation using dynamic metrics from user settings
 */
export async function generateDynamicEvaluation(
  assignmentId: string,
  judge: Judge,
  deckText: string,
  teamId: string,
  llmProvider: LLMProvider = 'openai-gpt4',
  evaluationOrder: number = 0,
  dbClient: SupabaseClient = supabase
): Promise<{
  criterion_scores: Record<string, number>
  metrics_config: EvaluationMetric[]
  prompt_used: string
  llm_model: string
  overall_score: number
  feedback_pros: string
  feedback_cons: string
  feedback_recommendations: string
  recommend_vote: 'Y' | 'N'
  pass_fail: boolean
  duration_sec?: number
}> {
  const settings = await getEffectiveEvaluationSettings(teamId, dbClient)
  const metrics = settings.evaluation_metrics
  const promptTemplate = settings.evaluation_prompt_template

  // Generate dynamic prompt
  const prompt = generatePromptFromTemplate(
    promptTemplate,
    judge,
    deckText,
    metrics,
    settings.guidance_prompt
  )
  
  // Generate JSON schema for structured outputs
  const schema = generateEvaluationSchema(metrics)
  console.log('[DEBUG] Using structured output schema with criterion IDs:', metrics.map(m => m.id))

  // Debug: Log first 500 chars of prompt to verify it has example_scores_json
  console.log('[DEBUG] Generated prompt preview:', prompt.substring(0, 500))
  console.log('[DEBUG] Has example_scores_json?', prompt.includes('"scores": {'))

  try {
    let llmResult: any

    // Call LLM with schema for structured outputs (reusing existing provider logic)
    switch (llmProvider) {
      case 'openai-gpt4':
      case 'openai-gpt3.5':
        llmResult = await evaluateWithOpenAI(
          prompt,
          llmProvider === 'openai-gpt3.5' ? 'gpt-3.5-turbo' : 'gpt-4',
          schema
        )
        break
      case 'openai-gpt4o':
      case 'openai-gpt4o-mini':
        llmResult = await evaluateWithOpenAI(
          prompt,
          llmProvider === 'openai-gpt4o-mini' ? 'gpt-4o-mini' : 'gpt-4o',
          schema
        )
        break
      case 'deepseek':
        llmResult = await evaluateWithDeepSeek(prompt, schema)
        break
      default:
        llmResult = await evaluateWithGroq(prompt, getGroqModel(llmProvider), schema)
        break
    }

    // no-op

    // Debug: Log LLM response
    console.log('[DEBUG] LLM raw response:', JSON.stringify(llmResult).substring(0, 500))

    // Parse dynamic evaluation
    const parsed = parseDynamicEvaluation(llmResult, metrics)

    // Debug: Log parsed scores
    console.log('[DEBUG] Parsed scores:', parsed.scores)

    // Calculate weighted score
    const overallScore = calculateWeightedScore(parsed.scores, metrics)

    // Simulate duration based on judge speed parameters
    const durationSec = Math.max(
      60,
      Math.floor(
        (judge.speed_mean_min_per_deck || 10) * 60 +
          (Math.random() - 0.5) * (judge.speed_sd_min || 2) * 60
      )
    )

    return {
      criterion_scores: parsed.scores,
      metrics_config: metrics,
      prompt_used: prompt,
      llm_model: llmProvider,
      overall_score: Number(overallScore.toFixed(2)),
      feedback_pros: Array.isArray(parsed.pros) ? parsed.pros.join('. ') + '.' : parsed.pros,
      feedback_cons: Array.isArray(parsed.cons) ? parsed.cons.join('. ') + '.' : parsed.cons,
      feedback_recommendations: Array.isArray(parsed.recommendations)
        ? parsed.recommendations.join('. ') + '.'
        : parsed.recommendations,
      recommend_vote: parsed.decision === 'pass' ? 'Y' : 'N',
      pass_fail: parsed.decision === 'pass',
      duration_sec: durationSec,
    }
  } catch (error) {
    console.error('Dynamic evaluation failed:', error)
    // Do NOT generate fake default scores - throw the error so user sees it
    throw error
  }
}

export async function generateEvaluation(
  assignmentId: string,
  judge: Judge,
  deckText: string,
  llmProvider: LLMProvider = 'openai-gpt4',
  evaluationOrder: number = 0
): Promise<DetailedEvaluationResult> {
  const prompt = createEvaluationPrompt(judge, deckText)

  try {
    let llmResult: any

    // Use specified LLM provider
    switch (llmProvider) {
      case 'openai-gpt4':
      case 'openai-gpt3.5':
        llmResult = await evaluateWithOpenAI(prompt, llmProvider === 'openai-gpt3.5' ? 'gpt-3.5-turbo' : 'gpt-4')
        break
      case 'openai-gpt4o':
      case 'openai-gpt4o-mini':
        llmResult = await evaluateWithOpenAI(prompt, llmProvider === 'openai-gpt4o-mini' ? 'gpt-4o-mini' : 'gpt-4o')
        break
      case 'deepseek':
        llmResult = await evaluateWithDeepSeek(prompt)
        break
      case 'grok-beta':
        // Use Groq API for Grok models
        llmResult = await evaluateWithGroq(prompt, getGroqModel(llmProvider))
        break
      case 'openai-gpt-oss-120b':
      case 'openai-gpt-oss-20b':
        // Use exact Groq model IDs via mapping
        llmResult = await evaluateWithGroq(prompt, getGroqModel(llmProvider))
        break
      case 'qwen-qwen3-32b':
        // Use Groq API with mapped model for Qwen
        llmResult = await evaluateWithGroq(prompt, getGroqModel('qwen-qwen3-32b'))
        break
      case 'moonshot-kimi-k2-instruct':
        // Use Groq API with instruction-tuned model
        llmResult = await evaluateWithGroq(prompt, 'llama-3.1-8b-instant')
        break
      case 'meta-llama-guard-4-12b':
        // Use Groq API with Llama model
        llmResult = await evaluateWithGroq(prompt, 'llama-3.1-70b-versatile')
        break
      default:
        throw new Error(`Unknown LLM provider: ${llmProvider}`)
    }

    // Apply advanced scoring algorithm
    return generateAdvancedEvaluation(judge, deckText, llmResult, evaluationOrder)

  } catch (llmError) {
    console.error(`${llmProvider} failed:`, llmError)

    // Try fallback providers if primary fails
    if (llmProvider !== 'deepseek') {
      try {
        console.log('Trying DeepSeek fallback...')
        const fallbackResult = await evaluateWithDeepSeek(prompt)
        return generateAdvancedEvaluation(judge, deckText, fallbackResult, evaluationOrder)
      } catch (fallbackError) {
        console.error('DeepSeek fallback failed:', fallbackError)
      }
    }

    // Try Groq as final fallback
    if (llmProvider !== 'grok-beta') {
      try {
        console.log('Trying Groq fallback...')
        const groqFallbackResult = await evaluateWithGroq(prompt, 'llama-3.1-70b-versatile')
        return generateAdvancedEvaluation(judge, deckText, groqFallbackResult, evaluationOrder)
      } catch (groqFallbackError) {
        console.error('Groq fallback also failed:', groqFallbackError)
      }
    }

    // Generate a sophisticated fallback evaluation
    return generateAdvancedFallbackEvaluation(judge, evaluationOrder)
  }
}

function createEvaluationPrompt(judge: Judge, deckText: string): string {
  // Defensive programming - ensure all required fields exist
  const judgeName = judge?.name || 'Anonymous Judge'
  const traits = judge?.traits || {}
  const strictness = traits.strictness || 3
  const riskTolerance = traits.risk_tolerance || 3
  const industryFocus = traits.industry_focus || ['General']
  const experienceLevel = traits.experience_level || 3
  const yearsInVC = judge?.years_in_vc || 5
  const personality = judge?.personality || 'Analytical'

  return `You are ${judgeName}, a venture capital judge with the following characteristics:
- Strictness level: ${strictness}/5 (1=lenient, 5=very strict)
- Risk tolerance: ${riskTolerance}/5 (1=conservative, 5=high risk)
- Industry focus: ${Array.isArray(industryFocus) ? industryFocus.join(', ') : industryFocus}
- Experience level: ${experienceLevel}/5
- Years in VC: ${yearsInVC} years
- Personality: ${personality}

As an experienced VC evaluator, conduct a thorough analysis of this startup pitch deck across all 7 criteria and provide detailed, actionable feedback.

DECK CONTENT:
${deckText}

Provide your evaluation in the following JSON format:
{
  "score_novelty": <number between 1-7, innovation and uniqueness>,
  "score_usefulness": <number between 1-7, practical value and problem-solving>,
  "score_team": <number between 1-7, team experience and skills>,
  "score_market": <number between 1-7, market size and opportunity>,
  "score_traction": <number between 1-7, current progress and validation>,
  "score_financials": <number between 1-7, business model and revenue>,
  "score_story_design": <number between 1-7, presentation quality>,
  "overall_score": <calculated weighted average>,
  "feedback_pros": "<Provide 3-4 specific strengths separated by periods. Be detailed and specific about what works well, citing specific elements from the deck when possible>",
  "feedback_cons": "<Provide 3-4 specific weaknesses or concerns separated by periods. Be constructive and detailed about what needs improvement>",
  "feedback_recommendations": "<Provide 3-4 actionable recommendations separated by periods. Be specific about next steps, metrics to track, or changes to make>",
  "pass_fail": <boolean, true if you would invest>
}

DETAILED SCORING CRITERIA:
1. Novelty (15%): Evaluate innovation, uniqueness of solution, competitive differentiation, and technological advancement
2. Usefulness (15%): Assess practical value, problem-solving potential, customer pain point validation, and real-world application
3. Team (20%): Analyze team experience, complementary skills, track record, domain expertise, and execution capability
4. Market (15%): Examine market size, timing, growth potential, competition landscape, and go-to-market strategy
5. Traction (15%): Review current progress, customer validation, user growth, partnerships, and revenue metrics
6. Financials (10%): Evaluate business model viability, revenue streams, unit economics, funding requirements, and financial projections
7. Story/Design (10%): Assess presentation quality, narrative flow, visual design, clarity of communication, and persuasiveness

EVALUATION INSTRUCTIONS:
- Provide detailed, specific feedback that demonstrates deep analysis
- Reference specific elements from the deck in your feedback
- Consider your personality traits when scoring (stricter judges score lower, risk-tolerant judges favor innovation)
- Use periods to separate multiple points in pros, cons, and recommendations
- Make recommendations actionable and specific
- Focus on both immediate improvements and strategic considerations
- Consider the funding stage and context when evaluating`
}

function _processEvaluationResult(result: any, judge: Judge): DetailedEvaluationResult {
  // Apply judge traits to modify scores
  const strictnessAdjustment = judge.traits.strictness >= 4 ? -0.3 :
                              judge.traits.strictness <= 2 ? 0.3 : 0

  // Helper function to adjust and clamp scores
  const adjustScore = (score: number) => {
    const adjusted = score + strictnessAdjustment
    return Number(Math.max(1, Math.min(7, adjusted)).toFixed(2))
  }

  // Process individual criterion scores
  const scores = {
    score_novelty: adjustScore(result.score_novelty || 4),
    score_usefulness: adjustScore(result.score_usefulness || 4),
    score_team: adjustScore(result.score_team || 4),
    score_market: adjustScore(result.score_market || 4),
    score_traction: adjustScore(result.score_traction || 4),
    score_financials: adjustScore(result.score_financials || 4),
    score_story_design: adjustScore(result.score_story_design || 4)
  }

  // Calculate weighted overall score based on rubric weights
  const weights = {
    novelty: 0.15,
    usefulness: 0.15,
    team: 0.20,
    market: 0.15,
    traction: 0.15,
    financials: 0.10,
    story_design: 0.10
  }

  const overallScore =
    scores.score_novelty * weights.novelty +
    scores.score_usefulness * weights.usefulness +
    scores.score_team * weights.team +
    scores.score_market * weights.market +
    scores.score_traction * weights.traction +
    scores.score_financials * weights.financials +
    scores.score_story_design * weights.story_design

  return {
    ...scores,
    overall_score: Number(overallScore.toFixed(2)),
    feedback_pros: result.feedback_pros || 'No specific pros identified.',
    feedback_cons: result.feedback_cons || 'No specific cons identified.',
    feedback_recommendations: result.feedback_recommendations || 'No specific recommendations provided.',
    pass_fail: result.pass_fail || overallScore >= 4
  }
}

function generateAdvancedFallbackEvaluation(judge: Judge, evaluationOrder: number = 0): DetailedEvaluationResult {
  // Generate a sophisticated fallback using the advanced scoring system
  const mockLLMResponse = {
    score_novelty: 4 + (Math.random() - 0.5),
    score_usefulness: 4 + (Math.random() - 0.5),
    score_team: 4 + (Math.random() - 0.5),
    score_market: 4 + (Math.random() - 0.5),
    score_traction: 4 + (Math.random() - 0.5),
    score_financials: 4 + (Math.random() - 0.5),
    score_story_design: 4 + (Math.random() - 0.5),
    feedback_pros: 'Evaluation generated with limited analysis due to technical issues.',
    feedback_cons: 'Unable to provide detailed feedback at this time.',
    feedback_recommendations: 'Please resubmit for a more comprehensive evaluation.',
    pass_fail: Math.random() > 0.5
  }

  return generateAdvancedEvaluation(
    judge,
    'Fallback evaluation due to LLM service unavailability.',
    mockLLMResponse,
    evaluationOrder
  )
}

function _generateFallbackEvaluation(judge: Judge): DetailedEvaluationResult {
  // Generate a basic evaluation based on judge traits
  const baseScore = judge.traits.strictness <= 2 ? 5 : 3
  const variance = 0.5

  // Generate scores for each criterion with some randomness
  const generateScore = () => {
    const score = baseScore + (Math.random() - 0.5) * variance
    return Number(Math.max(1, Math.min(7, score)).toFixed(2))
  }

  const scores = {
    score_novelty: generateScore(),
    score_usefulness: generateScore(),
    score_team: generateScore(),
    score_market: generateScore(),
    score_traction: generateScore(),
    score_financials: generateScore(),
    score_story_design: generateScore()
  }

  // Calculate weighted average
  const weights = {
    novelty: 0.15,
    usefulness: 0.15,
    team: 0.20,
    market: 0.15,
    traction: 0.15,
    financials: 0.10,
    story_design: 0.10
  }

  const overallScore =
    scores.score_novelty * weights.novelty +
    scores.score_usefulness * weights.usefulness +
    scores.score_team * weights.team +
    scores.score_market * weights.market +
    scores.score_traction * weights.traction +
    scores.score_financials * weights.financials +
    scores.score_story_design * weights.story_design

  return {
    ...scores,
    overall_score: Number(overallScore.toFixed(2)),
    feedback_pros: 'Evaluation generated with limited analysis due to technical issues.',
    feedback_cons: 'Unable to provide detailed feedback at this time.',
    feedback_recommendations: 'Please resubmit for a more comprehensive evaluation.',
    pass_fail: overallScore >= 4
  }
}

type EvaluationOptions = {
  visualAnalysis?: boolean
}

export async function generateAllEvaluations(
  deckId: string,
  llmProvider: LLMProvider = 'openai-gpt4',
  options: EvaluationOptions = {},
  dbClient: SupabaseClient = supabase
): Promise<void> {
  try {
    // Get deck info including team_id
    const { data: deck, error: deckError } = await dbClient
      .from('decks')
      .select('extracted_text, file_url, team_id, enable_visual_analysis, content_type')
      .eq('deck_id', deckId)
      .single()

    if (deckError || !deck) {
      throw new Error('Deck not found')
    }

    const shouldRunVisualAnalysis =
      typeof options.visualAnalysis === 'boolean'
        ? options.visualAnalysis
        : (deck.enable_visual_analysis ?? false)

    let deckText = deck.extracted_text
    const EMPTY_FALLBACK = 'No text could be extracted from the PDF. The file may be scanned or image-based. Please upload a text-based PDF or use OCR.'

    if (deck.content_type === 'video') {
      const videoAnalysis = await ensureVideoAnalysisForDeck(deckId, dbClient)
      deckText = videoAnalysis.evidenceText
    } else if (!deckText || (typeof deckText === 'string' && deckText.trim().length === 0)) {
      try {
        // Import PDF parser and extract text directly
        // @ts-expect-error 555
        const pdfParse = (await import('pdf-parse-fork')).default

        // Download PDF from Supabase storage
        const pdfResponse = await fetch(deck.file_url)
        if (pdfResponse.ok) {
          const pdfBuffer = await pdfResponse.arrayBuffer()
          const uint8Array = new Uint8Array(pdfBuffer)

          // Extract text from PDF
          const pdfData = await pdfParse(uint8Array)
          const extracted = (pdfData?.text || '').toString()
          deckText = extracted.trim().length > 0 ? extracted : EMPTY_FALLBACK

          // Save extracted (or fallback) text to database for future use
          await dbClient
            .from('decks')
            .update({ extracted_text: deckText })
            .eq('deck_id', deckId)
        } else {
          throw new Error('Failed to download PDF')
        }
      } catch (extractError) {
        console.error('PDF extraction failed:', extractError)
        // Use fallback text for now
        deckText = EMPTY_FALLBACK
      }
    }

    // If extraction failed or was empty, abort without creating evaluations
    if (!deckText || (typeof deckText === 'string' && deckText.trim().length === 0) || deckText === EMPTY_FALLBACK) {
      console.warn('Aborting evaluations: text extraction failed or empty')
      await dbClient
        .from('decks')
        .update({ status: 'failed' })
        .eq('deck_id', deckId)
      return
    }

    // 1) Read pending assignments and keep only AI-type rows.
    const { data: pendingAssignments, error: pendingError } = await dbClient
      .from('assignments')
      .select(`
        assignment_id,
        assignment_type,
        judge_id,
        judges (*)
      `)
      .eq('deck_id', deckId)
      .eq('status', 'pending')

    if (pendingError) {
      throw new Error(`Failed to fetch pending assignments: ${pendingError.message}`)
    }

    const pendingAiAssignments = (pendingAssignments || []).filter(
      (assignment) =>
        (assignment.assignment_type || 'ai') === 'ai' && Boolean(assignment.judge_id)
    )

    if (pendingAiAssignments.length === 0) {
      throw new Error('No pending AI assignments available for evaluation')
    }

    const aiAssignmentIds = pendingAiAssignments.map((assignment) => assignment.assignment_id)

    // 2) Claim those AI assignments atomically.
    const { data: assignments, error: assignmentsError } = await dbClient
      .from('assignments')
      .update({ status: 'evaluating' })
      .in('assignment_id', aiAssignmentIds)
      .eq('status', 'pending')
      .select(`
        assignment_id,
        judge_id,
        judges (*)
      `)

    if (assignmentsError) {
      throw new Error(`Failed to claim assignments: ${assignmentsError.message}`)
    }

    if (!assignments || assignments.length === 0) {
      throw new Error('No pending AI assignments available to claim')
    }

    // Update deck status to evaluating
    await dbClient
      .from('decks')
      .update({ status: 'evaluating' })
      .eq('deck_id', deckId)

    // Generate evaluations for each assignment using DYNAMIC METRICS
    for (let i = 0; i < assignments.length; i++) {
      const assignment = assignments[i]
      try {
        // Handle judges data structure - could be object or array
        const judge = Array.isArray(assignment.judges)
          ? assignment.judges[0]
          : assignment.judges

        if (!judge || !judge.name) {
          console.error(`Invalid judge data for assignment ${assignment.assignment_id}:`, judge)
          continue // Skip this assignment
        }

        // Use dynamic evaluation with user settings
        const evaluation = await generateDynamicEvaluation(
          assignment.assignment_id,
          judge as Judge,
          deckText,
          deck.team_id,
          llmProvider,
          i, // evaluation order for fatigue calculation
          dbClient
        )

        // Save evaluation with dynamic fields
        await dbClient
          .from('evaluations')
          .insert({
            assignment_id: assignment.assignment_id,
            criterion_scores: evaluation.criterion_scores,
            metrics_config: evaluation.metrics_config,
            prompt_used: evaluation.prompt_used,
            llm_model: evaluation.llm_model,
            overall_score: evaluation.overall_score,
            feedback_pros: evaluation.feedback_pros,
            feedback_cons: evaluation.feedback_cons,
            feedback_recommendations: evaluation.feedback_recommendations,
            recommend_vote: evaluation.recommend_vote,
            pass_fail: evaluation.pass_fail,
            duration_sec: evaluation.duration_sec,
          })

        // Update assignment status
        await dbClient
          .from('assignments')
          .update({ status: 'completed' })
          .eq('assignment_id', assignment.assignment_id)

      } catch (evalError) {
        console.error(`Failed to evaluate assignment ${assignment.assignment_id}:`, evalError)

        // Mark assignment as failed
        await dbClient
          .from('assignments')
          .update({ status: 'failed' })
          .eq('assignment_id', assignment.assignment_id)
      }
    }

    // Update deck status to completed
    await dbClient
      .from('decks')
      .update({ status: 'completed' })
      .eq('deck_id', deckId)

    if (shouldRunVisualAnalysis) {
      await generateVisualAnalysisReport({
        deckId,
        teamId: deck.team_id,
        deckText,
        fileUrl: deck.file_url,
        llmModel: llmProvider,
        dbClient,
      })
    }

  } catch (error) {
    console.error('Error generating evaluations:', error)

    // Update deck status to failed
    await dbClient
      .from('decks')
      .update({ status: 'failed' })
      .eq('deck_id', deckId)

    // Release any assignments that were marked as evaluating so they can be retried
    await dbClient
      .from('assignments')
      .update({ status: 'pending' })
      .eq('deck_id', deckId)
      .eq('status', 'evaluating')

    throw error
  }
}
