import { z } from 'zod'
import {
  memoryDigest,
  normalizeText,
  recentConversation,
  sourceDigest,
  sourceNamesForIds,
  surfaceDigest,
} from '@/lib/assistant/memory/context-builder'
import { completeJson } from '@/lib/assistant/llm/structured-output'
import type { WorkspaceAssistantState } from '@/lib/assistant/schemas/state'
import type { AssistantMessage, AssistantTag } from '@/lib/evaluation-profile-assistant/types'

const responseSchema = z.object({
  answer: z.string(),
  tags: z.array(z.enum([
    'Needs goal',
    'Asking questions',
    'Analyzing material',
    'Drafting',
    'Draft ready',
    'Needs approval',
    'Applied',
    'Blocked',
    'Review required',
  ])).default([]),
  open_questions: z.array(z.string()).default([]),
})

type ResponsePayload = z.infer<typeof responseSchema>

const RESPONDER_SYSTEM = `You are the product assistant for VCDeck, an evaluation workspace.

You can:
- answer product and workflow questions
- discuss uploaded material
- recommend how to evaluate a problem
- prepare profile, rubric, judge, submission, or report actions for human approval

Rules:
- Answer the user's question first.
- Do not force the user into profile creation.
- If material is available and the user asks about it, use the readable text and file summaries.
- If the user is exploring, give practical recommendations and next options.
- If an action is needed but details are missing, ask focused questions.
- Be concise, specific, and conversational.`

function now() {
  return new Date().toISOString()
}

function assistantMessage(content: string, tags: AssistantTag[] = []): AssistantMessage {
  return {
    id: `msg_${crypto.randomUUID()}`,
    role: 'assistant',
    content,
    created_at: now(),
    tags,
  }
}

function fallbackResponse(state: WorkspaceAssistantState): ResponsePayload {
  const text = normalizeText(state.message)
  const contract = state.contract
  const activeSourceIds = contract?.active_source_ids || state.memory.active_source_ids
  const sourceNames = sourceNamesForIds(state.sources, activeSourceIds)

  if (/^(hi|hello|hey|yo|hey there)[!?.]*$/i.test(state.message.trim())) {
    return {
      answer: 'Hi. I can answer questions, discuss your material, recommend an evaluation approach, or prepare profile, rubric, and judge drafts for your approval.',
      tags: [],
      open_questions: [],
    }
  }

  if (/^(how are you|how are you doing|what'?s up|whats up)[!?.]*$/i.test(state.message.trim())) {
    return {
      answer: 'I am ready to help. You can ask me about the product, discuss a file, or ask me to prepare an evaluation setup.',
      tags: [],
      open_questions: [],
    }
  }

  if (/\b(who are you|what are you|intro|introduce yourself|what can you do)\b/i.test(state.message)) {
    return {
      answer: 'I am the VCDeck workspace assistant. On this page I can help you think through evaluation problems, inspect attached material, draft or edit evaluation profiles, create rubrics, and prepare judge groups. I will not save changes without your approval.',
      tags: [],
      open_questions: [],
    }
  }

  if (contract?.response_kind === 'material_discussion') {
    if (!state.sources.length) {
      return {
        answer: 'I do not have material attached in this conversation yet. Attach a PDF or file in the chat message, then I can inspect the extracted text and discuss it with you.',
        tags: ['Needs goal'],
        open_questions: [],
      }
    }

    return {
      answer: [
        `Yes. I can discuss the available material${sourceNames.length ? `: ${sourceNames.join(', ')}` : ''}.`,
        sourceDigest(state.sources, activeSourceIds),
        'We can either discuss what it says, decide what kind of evaluation makes sense, or turn it into a profile/rubric draft when you ask.',
      ].join('\n\n'),
      tags: ['Analyzing material'],
      open_questions: [],
    }
  }

  if (contract?.response_kind === 'workflow_plan' || /\b(recommend|suggest|not sure|help me decide|what should)\b/.test(text)) {
    return {
      answer: [
        'For this kind of work, I would first decide what the evaluation should help you do: improve the material, grade it, compare options, or make a go/no-go decision.',
        state.sources.length
          ? 'Because you have material attached, I can use it as context while we define the evaluation. I would start by identifying the intended audience, the decision the review supports, and the feedback style you want.'
          : 'You do not need material to start. We can design the evaluation from the problem statement, then later test it on examples.',
        'A good next step is to tell me the decision you want the review to support. If you want me to choose sensible defaults, say so and I will propose them before drafting.',
      ].join('\n\n'),
      tags: ['Asking questions'],
      open_questions: ['What decision should the evaluation support?'],
    }
  }

  return {
    answer: 'I can help with that. Tell me whether you want to discuss the problem, inspect material, create a profile, edit a rubric, or prepare judges. If you are unsure, describe what you are trying to evaluate and I will recommend a workflow.',
    tags: [],
    open_questions: [],
  }
}

export async function respondToTurn(state: WorkspaceAssistantState): Promise<Partial<WorkspaceAssistantState>> {
  const contract = state.contract
  const fallback = fallbackResponse(state)

  const payload = await completeJson({
    system: RESPONDER_SYSTEM,
    user: [
      surfaceDigest(state.surfaceContext),
      '',
      memoryDigest(state.memory),
      '',
      `Turn contract:\n${JSON.stringify(contract, null, 2)}`,
      '',
      `User message:\n${state.message || '[no text message]'}`,
      '',
      `Recent conversation:\n${recentConversation(state.history) || 'None'}`,
      '',
      `Relevant material:\n${sourceDigest(state.sources, contract?.active_source_ids)}`,
      '',
      'Write the assistant reply. If material text is present, reference concrete details from it. If only metadata is available, say that clearly.',
    ].join('\n'),
    schema: responseSchema,
    schemaName: 'workspace_assistant_response',
    fallback,
    temperature: 0.3,
  })

  return {
    messages: [assistantMessage(payload.answer, payload.tags)],
    status: payload.tags[0] || (contract?.response_kind === 'material_discussion' ? 'Analyzing material' : 'Needs goal'),
    approvalRequired: false,
    nextTaskState: {
      surface: state.surfaceContext?.surface || 'unknown',
      mode: contract?.requested_capabilities.includes('profile.create') ? 'create_profile' : 'help',
      targetEntityId: state.surfaceContext?.entityId || null,
      targetEntityType: state.surfaceContext?.entityType || null,
      workingBrief: {
        criteria: [],
        excludedCriteria: [],
        judgeCount: null,
        judgeLenses: [],
        assumptions: [],
        unresolvedQuestions: payload.open_questions,
        goal: contract?.user_goal_summary || undefined,
        materialSummary: state.sources.length ? `${state.sources.length} material source${state.sources.length === 1 ? '' : 's'} available.` : undefined,
      },
      readiness: payload.open_questions.length ? 'discussing' : 'discussing',
      updatedAt: now(),
    },
    toolEvents: [
      ...state.toolEvents,
      {
        id: crypto.randomUUID(),
        name: 'responder',
        label: 'Generated assistant response',
        status: 'completed',
        detail: contract?.response_kind || 'answer',
      },
    ],
  }
}
