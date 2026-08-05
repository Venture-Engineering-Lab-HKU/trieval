import type { HistoryItem, Message } from '@/lib/assistant/runtime/state'

export function historyFromMessages(messages: Pick<Message, 'role' | 'content'>[]): HistoryItem[] {
  return messages
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .map(({ role, content }) => ({ role, content }))
}
