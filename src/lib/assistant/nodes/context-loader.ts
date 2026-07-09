import { currentSourceIds } from '@/lib/assistant/memory/context-builder'
import { emptyWorkspaceMemory, type WorkspaceAssistantState } from '@/lib/assistant/schemas/state'

export async function loadContext(state: WorkspaceAssistantState): Promise<Partial<WorkspaceAssistantState>> {
  const previousBrief = state.taskState?.workingBrief
  const sourceIds = [
    ...new Set([
      ...(state.taskState?.workingBrief.materialSummary ? state.sources.map((source) => source.id) : []),
      ...currentSourceIds(state.sources, state.currentSourceCount, state.currentSourceIds),
    ]),
  ]

  const memory = {
    ...emptyWorkspaceMemory(),
    active_topic: previousBrief?.goal || null,
    conversation_summary: previousBrief
      ? [
          previousBrief.goal ? `Goal: ${previousBrief.goal}` : null,
          previousBrief.materialType ? `Material: ${previousBrief.materialType}` : null,
          previousBrief.criteria?.length ? `Criteria: ${previousBrief.criteria.join(', ')}` : null,
          previousBrief.judgeCount ? `Judges: ${previousBrief.judgeCount}` : null,
          previousBrief.scoringStyle ? `Scoring: ${previousBrief.scoringStyle}` : null,
        ].filter(Boolean).join('\n')
      : '',
    active_source_ids: sourceIds,
    confirmed_decisions: [
      previousBrief?.goal ? { key: 'review_goal', value: previousBrief.goal, source: 'user' as const } : null,
      previousBrief?.criteria?.length ? { key: 'criteria', value: previousBrief.criteria.join(', '), source: 'user' as const } : null,
      previousBrief?.judgeCount ? { key: 'judge_count', value: String(previousBrief.judgeCount), source: 'user' as const } : null,
      previousBrief?.scoringStyle ? { key: 'scoring_style', value: previousBrief.scoringStyle, source: 'user' as const } : null,
    ].filter((item): item is NonNullable<typeof item> => Boolean(item)),
    open_questions: previousBrief?.unresolvedQuestions || [],
    pending_action: state.taskState?.readiness === 'ready_to_draft' ? 'profile.create' : null,
    last_user_goal: previousBrief?.goal || null,
  }

  return {
    memory,
    toolEvents: [
      {
        id: crypto.randomUUID(),
        name: 'context_loader',
        label: 'Loaded assistant context',
        status: 'completed',
        detail: `${state.surfaceContext?.surface || 'unknown'} surface / ${sourceIds.length} active source${sourceIds.length === 1 ? '' : 's'}`,
      },
    ],
  }
}
