'use client'

import { Button } from '@/components/ui/button'

import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ScoutPanel } from '@/components/assistant/scout-panel'
import { ScoutDrawer } from '@/components/assistant/scout-drawer'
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
    <ScoutDrawer label="Dashboard guide" onClose={onClose}>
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
    </ScoutDrawer>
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
        <h3 className="text-xl font-semibold leading-tight text-foreground">Ask Scout where to go</h3>
        <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
          Scout can point you to submissions, reviews, teams, profile setup, and account pages.
        </p>
      </div>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {actions.map(([label, prompt]) => (
          <Button variant="ghost" size="sm"
            key={label}
            type="button"
            onClick={() => onSelectPrompt(prompt)}
            className="inline-block h-auto min-w-0 whitespace-normal rounded-[var(--radius-control)] bg-card px-3 py-2 text-left text-xs font-semibold text-foreground shadow-sm transition hover:bg-success-surface focus:outline-none focus:ring-2 focus:ring-ring/15"
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  )
}

