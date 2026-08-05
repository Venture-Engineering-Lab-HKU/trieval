'use client'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ScoutPanel } from '@/components/assistant/scout-panel'
import { authFetch } from '@/lib/api-client'
import type { Message, RunResponse, SurfaceContext } from '@/lib/assistant/runtime/state'

type Props = {
  open: boolean
  visibleState: Record<string, unknown>
  onClose: () => void
}

function uid() {
  return crypto.randomUUID()
}

export function DashboardScoutPanel({ open, visibleState, onClose }: Props) {
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const runningRef = useRef(false)
  const [sessionId, setSessionId] = useState(() => uid())
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [running, setRunning] = useState(false)
  const canSend = !running && input.trim().length > 0

  useEffect(() => {
    if (!open) return
    messagesEndRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, running, open])

  if (!open) return null

  const resetConversation = () => {
    setSessionId(uid())
    setMessages([])
    setInput('')
    runningRef.current = false
    setRunning(false)
  }

  const appendResponse = (response: RunResponse) => {
    setSessionId(response.session_id)
    setMessages((current) => [...current, ...response.messages])
  }

  const requestAssistant = async (messageText: string, historyMessages = messages) => {
    const surfaceContext: SurfaceContext = {
      surface: 'dashboard',
      mode: 'help',
      visibleState,
      allowedTools: [],
    }
    const res = await authFetch('/api/user/dashboard-assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: sessionId,
        message: messageText,
        history: historyMessages.map(({ role, content }) => ({ role, content })),
        surface_context: surfaceContext,
      }),
    })
    const data = await res.json().catch(() => ({} as Partial<RunResponse> & { error?: unknown }))
    if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : 'Assistant failed')
    appendResponse(data as RunResponse)
  }

  const sendMessage = async () => {
    if (runningRef.current || !canSend) return
    runningRef.current = true
    const messageText = input.trim()
    const userMessage: Message = {
      id: uid(),
      role: 'user',
      content: messageText,
      created_at: new Date().toISOString(),
    }
    setMessages((current) => [...current, userMessage])
    setInput('')
    setRunning(true)

    try {
      await requestAssistant(messageText, [...messages, userMessage])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Assistant failed')
      setMessages((current) => [
        ...current,
        {
          id: uid(),
          role: 'assistant',
          content: 'I could not answer that. Try again from the dashboard.',
          tags: ['Blocked'],
        },
      ])
    } finally {
      runningRef.current = false
      setRunning(false)
    }
  }

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full justify-end bg-black/20 backdrop-blur-[1px] md:w-auto md:min-w-[420px]">
      <div className="h-full w-full bg-[#fbfcf8] shadow-[rgba(14,15,12,0.22)_-18px_0_48px] md:w-[460px] xl:w-[520px]">
        <ScoutPanel
          title="Dashboard guide"
          subtitle="Ask where to go next, how to start an evaluation, or where to manage profiles and teams."
          messages={messages}
          input={input}
          attachedFiles={[]}
          running={running}
          canSend={canSend}
          inputRef={inputRef}
          fileInputRef={fileInputRef}
          messagesEndRef={messagesEndRef}
          onClose={onClose}
          onInputChange={setInput}
          onSubmit={sendMessage}
          onAttachFiles={() => undefined}
          onRemoveFile={() => undefined}
          onReset={resetConversation}
          onApprove={() => undefined}
          onReject={() => undefined}
          onRevise={() => undefined}
          inputPlaceholder="Ask where to go or what to do next."
          attachmentsEnabled={false}
          emptyState={<DashboardScoutEmptyState onSelectPrompt={(prompt) => {
            setInput(prompt)
            requestAnimationFrame(() => inputRef.current?.focus())
          }}
          />}
        />
      </div>
    </div>
  )
}

function DashboardScoutEmptyState({ onSelectPrompt }: { onSelectPrompt: (prompt: string) => void }) {
  const actions = [
    ['Start evaluation', 'Where do I start a new pitch evaluation?'],
    ['Find reports', 'Where can I see completed reports?'],
    ['Manage profiles', 'Where do I edit rubrics, prompts, and judges?'],
    ['Team setup', 'Where do I manage team settings?'],
  ] as const

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[420px] flex-col justify-end gap-4 py-8">
      <div>
        <h3 className="text-xl font-black leading-tight text-[#0e0f0c]">Ask Scout where to go</h3>
        <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
          Scout can point you to submissions, reviews, teams, profile setup, and account pages.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {actions.map(([label, prompt]) => (
          <button
            key={label}
            type="button"
            onClick={() => onSelectPrompt(prompt)}
            className="rounded-[8px] bg-white px-3 py-2 text-left text-xs font-black text-[#0e0f0c] shadow-[rgba(14,15,12,0.10)_0_0_0_1px] transition hover:bg-[#e2f6d5] focus:outline-none focus:ring-2 focus:ring-[#0e0f0c]/15"
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

