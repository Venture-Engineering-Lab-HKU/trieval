import type { AssistantHistoryItem, AssistantSourceSummary, AssistantSurfaceContext } from '@/lib/evaluation-profile-assistant/types'
import type { WorkspaceSessionMemory } from '@/lib/assistant/schemas/state'

export function normalizeText(value: string) {
  return value.toLowerCase().replace(/\s+/g, ' ').trim()
}

export function recentConversation(history: AssistantHistoryItem[], limit = 12) {
  return history
    .slice(-limit)
    .map((item) => `${item.role}: ${item.content}`)
    .join('\n')
}

export function sourceDigest(sources: AssistantSourceSummary[], activeSourceIds?: string[]) {
  const active = activeSourceIds?.length
    ? sources.filter((source) => activeSourceIds.includes(source.id))
    : sources

  if (!active.length) return 'No attached or active material.'

  return active
    .slice(0, 8)
    .map((source, index) => {
      const excerpt = source.text_excerpt?.trim().replace(/\s+/g, ' ').slice(0, 1200)
      return [
        `Source ${index + 1}: ${source.name}`,
        `Kind: ${source.kind}`,
        `Summary: ${source.summary}`,
        excerpt ? `Readable text excerpt: ${excerpt}` : 'Readable text excerpt: unavailable',
        source.risk_tags.length ? `Risk tags: ${source.risk_tags.join(', ')}` : null,
      ].filter(Boolean).join('\n')
    })
    .join('\n\n')
}

export function currentSourceIds(sources: AssistantSourceSummary[], count?: number, explicit?: string[]) {
  if (explicit?.length) return explicit
  if (!count) return []
  return sources.slice(-count).map((source) => source.id)
}

export function surfaceDigest(surfaceContext?: AssistantSurfaceContext) {
  if (!surfaceContext) return 'Surface: unknown'
  return [
    `Surface: ${surfaceContext.surface}`,
    surfaceContext.pageTitle ? `Page title: ${surfaceContext.pageTitle}` : null,
    surfaceContext.entityType ? `Entity type: ${surfaceContext.entityType}` : null,
    surfaceContext.entityName ? `Entity name: ${surfaceContext.entityName}` : null,
    surfaceContext.availableActions?.length ? `Available actions: ${surfaceContext.availableActions.join(', ')}` : null,
  ].filter(Boolean).join('\n')
}

export function memoryDigest(memory: WorkspaceSessionMemory) {
  return [
    memory.active_topic ? `Active topic: ${memory.active_topic}` : 'Active topic: none',
    memory.last_user_goal ? `Last user goal: ${memory.last_user_goal}` : null,
    memory.conversation_summary ? `Conversation summary: ${memory.conversation_summary}` : null,
    memory.active_source_ids.length ? `Active source ids: ${memory.active_source_ids.join(', ')}` : null,
    memory.confirmed_decisions.length
      ? `Confirmed decisions:\n${memory.confirmed_decisions.map((item) => `- ${item.key}: ${item.value}`).join('\n')}`
      : null,
    memory.open_questions.length
      ? `Open questions:\n${memory.open_questions.map((item) => `- ${item}`).join('\n')}`
      : null,
    memory.pending_action ? `Pending action: ${memory.pending_action}` : null,
  ].filter(Boolean).join('\n')
}

export function sourceNamesForIds(sources: AssistantSourceSummary[], ids: string[]) {
  const byId = new Map(sources.map((source) => [source.id, source.name]))
  return ids.map((id) => byId.get(id) || id)
}
