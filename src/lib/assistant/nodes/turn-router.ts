import {
  currentSourceIds,
  memoryDigest,
  normalizeText,
  recentConversation,
  sourceDigest,
  surfaceDigest,
} from '@/lib/assistant/memory/context-builder'
import { completeJson } from '@/lib/assistant/llm/structured-output'
import type { AssistantSourceSummary } from '@/lib/evaluation-profile-assistant/types'
import {
  normalizeTurnContract,
  turnContractSchema,
  type TurnContract,
  type WorkspaceAssistantState,
} from '@/lib/assistant/schemas/state'

const ROUTER_SYSTEM = `You are the routing brain for a production workspace assistant.

The assistant can answer general questions, explain the product, discuss uploaded material, recommend workflows, and prepare actions for human approval.
The current page is context, not a restriction. If a user asks a normal question, answer it. If a user asks to discuss material, discuss it. Only prepare an action when the user asks for an action or clearly accepts one.

Do not reduce the user to a form flow. Users may be vague, casual, confused, or exploratory.`

function directSmallTalk(message: string, activeSourceIds: string[]): TurnContract | null {
  const text = normalizeText(message).replace(/[!?.]+$/g, '')

  if (/^(hi|hello|hey|yo|hey there)$/.test(text)) {
    return {
      response_kind: 'answer',
      requested_capabilities: ['product.answer'],
      should_take_action: false,
      needs_clarification: false,
      clarification_questions: [],
      active_source_ids: activeSourceIds,
      user_goal_summary: 'Greeting',
      assistant_strategy: 'Answer conversationally and offer useful help without starting a workflow.',
      confidence: 'high',
    }
  }

  if (/^(how are you|how are you doing|what'?s up|whats up)$/.test(text)) {
    return {
      response_kind: 'answer',
      requested_capabilities: ['product.answer'],
      should_take_action: false,
      needs_clarification: false,
      clarification_questions: [],
      active_source_ids: activeSourceIds,
      user_goal_summary: 'Assistant status question',
      assistant_strategy: 'Answer directly and briefly.',
      confidence: 'high',
    }
  }

  if (/^(who are you|what are you|give me your intro|introduce yourself|what can you do|what do you do)$/.test(text)) {
    return {
      response_kind: 'answer',
      requested_capabilities: ['product.answer'],
      should_take_action: false,
      needs_clarification: false,
      clarification_questions: [],
      active_source_ids: activeSourceIds,
      user_goal_summary: 'Assistant introduction request',
      assistant_strategy: 'Explain workspace assistant role and profile-page capabilities.',
      confidence: 'high',
    }
  }

  return null
}

function fallbackRouter(message: string, activeSourceIds: string[], sources: AssistantSourceSummary[]): TurnContract {
  const text = normalizeText(message)
  const mentionsMaterial = /\b(pdf|file|attachment|attached|material|document|scan|read|understand|analy[sz]e|look at|what does it say|discuss this)\b/.test(text)
  const asksForProfile = /\b(profile|evaluation setup|review setup|rubric|judge|judges|criteria|scoring)\b/.test(text)
  const actionVerb = /\b(create|make|build|draft|generate|prepare|edit|change|update|save)\b/.test(text)
  const exploratory = /\b(recommend|suggest|what should|help me decide|not sure|confused|think|ideas|discuss)\b/.test(text)
  const materialSourceIds = activeSourceIds.length ? activeSourceIds : sources.map((source) => source.id)

  if (mentionsMaterial && materialSourceIds.length) {
    return {
      response_kind: 'material_discussion',
      requested_capabilities: ['material.discuss'],
      should_take_action: false,
      needs_clarification: false,
      clarification_questions: [],
      active_source_ids: materialSourceIds,
      user_goal_summary: 'Discuss attached material',
      assistant_strategy: 'Answer about the available material first. Do not draft unless asked.',
      confidence: 'medium',
    }
  }

  if (asksForProfile && actionVerb) {
    return {
      response_kind: 'artifact_draft',
      requested_capabilities: text.includes('judge') && !text.includes('profile')
        ? ['judges.create']
        : text.includes('rubric') && !text.includes('profile')
          ? ['rubric.create']
          : ['profile.create'],
      should_take_action: true,
      needs_clarification: false,
      clarification_questions: [],
      active_source_ids: materialSourceIds,
      user_goal_summary: message,
      assistant_strategy: 'Prepare an artifact for human review, using reasonable assumptions if the user did not specify every detail.',
      confidence: 'medium',
    }
  }

  if (asksForProfile || exploratory) {
    return {
      response_kind: 'workflow_plan',
      requested_capabilities: asksForProfile ? ['workflow.recommend', 'profile.create'] : ['workflow.recommend'],
      should_take_action: false,
      needs_clarification: false,
      clarification_questions: [],
      active_source_ids: materialSourceIds,
      user_goal_summary: message,
      assistant_strategy: 'Help the user think through the evaluation problem before taking action.',
      confidence: 'medium',
    }
  }

  return {
    response_kind: 'answer',
    requested_capabilities: ['product.answer'],
    should_take_action: false,
    needs_clarification: false,
    clarification_questions: [],
    active_source_ids: materialSourceIds,
    user_goal_summary: message,
    assistant_strategy: 'Answer the user directly.',
    confidence: 'low',
  }
}

export async function routeTurn(state: WorkspaceAssistantState): Promise<Partial<WorkspaceAssistantState>> {
  const activeSourceIds = [
    ...new Set([
      ...state.memory.active_source_ids,
      ...currentSourceIds(state.sources, state.currentSourceCount, state.currentSourceIds),
    ]),
  ]

  const direct = directSmallTalk(state.message, activeSourceIds)
  if (direct) {
    return {
      contract: direct,
      toolEvents: [
        ...state.toolEvents,
        {
          id: crypto.randomUUID(),
          name: 'turn_router',
          label: 'Routed turn',
          status: 'completed',
          detail: `${direct.response_kind} / ${direct.requested_capabilities.join(', ')}`,
        },
      ],
    }
  }

  const fallback = fallbackRouter(state.message, activeSourceIds, state.sources)
  const user = [
    surfaceDigest(state.surfaceContext),
    '',
    memoryDigest(state.memory),
    '',
    `Current user message:\n${state.message || '[no text message]'}`,
    '',
    `Recent conversation:\n${recentConversation(state.history) || 'None'}`,
    '',
    `Available material:\n${sourceDigest(state.sources, activeSourceIds)}`,
    '',
    `Current attachment source ids: ${currentSourceIds(state.sources, state.currentSourceCount, state.currentSourceIds).join(', ') || 'none'}`,
    '',
    'Return the turn contract. Prefer answer/material_discussion/workflow_plan unless the user explicitly wants an artifact or action.',
  ].join('\n')

  const contract = normalizeTurnContract(await completeJson({
    system: ROUTER_SYSTEM,
    user,
    schema: turnContractSchema,
    schemaName: 'workspace_turn_contract',
    fallback,
    temperature: 0.1,
  }))

  return {
    contract,
    toolEvents: [
      ...state.toolEvents,
      {
        id: crypto.randomUUID(),
        name: 'turn_router',
        label: 'Routed turn',
        status: 'completed',
        detail: `${contract.response_kind} / ${contract.requested_capabilities.join(', ')}`,
      },
    ],
  }
}
